import { isDeepStrictEqual } from 'node:util';
import type { Telemetry } from 'ai';
import { isAnalysisToolResult } from '@shared/analysis-trace';
import { parseToolValue } from '@shared/tool-output';
import { errorFields } from '../util/dev-log';
import { currentRun } from '../util/dev-trace';

function agentRun(callId: string) {
  const run = currentRun();
  return run?.agentCallId === callId ? run : undefined;
}

function outcome(reason: string) {
  return reason === 'error' || reason === 'interrupted' ? 'failed' : 'completed';
}

export const devTelemetry: Telemetry = {
  onStart(event) {
    const run = currentRun();
    // Only the agent streams. Title, snippet and AVA calls have their own SDK call IDs.
    if (!run?.agent || run.agentCallId || event.operationId !== 'ai.streamText') return;
    run.agentCallId = event.callId;
  },

  onStepStart({ callId, stepNumber }) {
    const run = agentRun(callId);
    if (!run) return;
    run.counts.steps++;
    run.stepNumber = stepNumber;
  },

  // This hook runs inside the SDK retry loop. Stream completion is reported separately.
  async executeLanguageModelCall({ callId, modelId, messages, instructions, execute }) {
    const run = currentRun();
    if (!run) return execute();
    run.startModel(callId, modelId, messages, instructions);
    try {
      return await execute();
    } catch (error) {
      const cancelled = callId === run.agentCallId && run.signal?.aborted;
      run
        .takeModel(callId)
        ?.fail(error, cancelled || (error instanceof Error && error.name === 'AbortError'));
      throw error;
    }
  },

  onLanguageModelCallEnd({ callId, content, finishReason, usage, performance }) {
    const run = currentRun();
    const span = run?.takeModel(callId);
    if (!run || !span) return;
    if (callId === run.agentCallId) run.toolResults.clear();
    const output = content
      .filter((part) => part.type === 'text' || part.type === 'tool-call' || part.type === 'tool-result')
      .map((part) => {
        if (part.type !== 'tool-call' || callId !== run.agentCallId || part.providerExecuted) return part;
        const { type, toolName, toolCallId, input } = part;
        run.proposals.set(toolCallId, { tool: toolName, input });
        return { type, toolName, toolCallId };
      });
    const analysis = run.analysis;
    const [first] = output;
    const analysisText =
      analysis &&
      span.isChildOf(analysis.span) &&
      output.length === 1 &&
      first.type === 'text' &&
      finishReason === 'stop';
    if (analysisText) analysis.texts.push(first.text);
    span.end(outcome(finishReason), {
      output: analysisText && analysis.span.name !== 'ava.step' ? undefined : output,
      finishReason,
      firstContentMs:
        performance.timeToFirstOutputMs === undefined
          ? undefined
          : Math.round(performance.timeToFirstOutputMs),
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    });
  },

  onStepEnd({ callId, toolCalls, finishReason }) {
    const run = agentRun(callId);
    if (!run) return;
    run.takeModel(callId)?.end('failed', { code: 'missing_finish' });
    for (const call of toolCalls) {
      if (call.invalid) {
        run.proposals.delete(call.toolCallId);
        run.agent?.event('tool.rejected', {
          stepNumber: run.stepNumber,
          tool: call.toolName,
          toolCallId: call.toolCallId,
          input: call.input,
          status: 'failed',
          code: 'invalid_call',
        });
      }
    }
    run.flushProposals();
    run.finishReason = finishReason;
    run.stepNumber = undefined;
  },

  onStepError({ callId, error }) {
    const run = currentRun();
    if (!run) return;
    run.takeModel(callId)?.fail(error, run.signal?.aborted);
    if (run.agentCallId === callId) {
      run.agent?.event('agent.step.error', {
        stepNumber: run.stepNumber,
        status: run.signal?.aborted ? 'cancelled' : 'failed',
        ...errorFields(error),
      });
      run.flushProposals();
      run.stepNumber = undefined;
    }
  },

  onToolExecutionStart({ callId, toolCall: { toolName, toolCallId, input } }) {
    const run = agentRun(callId);
    if (!run) return;
    const args = input as { dataId?: string; analysisId?: string } | undefined;
    const proposal = run.proposals.get(toolCallId);
    run.proposals.delete(toolCallId);
    run.tool = run.agent?.child('tool', {
      stepNumber: run.stepNumber,
      tool: toolName,
      toolCallId,
      input,
      proposedInput:
        proposal && !isDeepStrictEqual(parseToolValue(proposal.input), input) ? proposal.input : undefined,
      dataId: toolName === 'analyze' ? args?.dataId : undefined,
      analysisId: toolName === 'visualize' ? args?.analysisId : undefined,
    });
  },

  onToolExecutionEnd({ callId, toolOutput }) {
    const run = agentRun(callId);
    const span = run?.tool;
    if (!run || !span) return;
    run.tool = undefined;
    if (run.signal?.aborted) return span.end('cancelled');
    if (toolOutput.type === 'tool-error') {
      run.counts.failedTools++;
      return span.fail(toolOutput.error);
    }
    const { toolName, toolCallId, output } = toolOutput;
    if (toolName === 'analyze' && isAnalysisToolResult(output)) {
      if (!output.result) {
        run.counts.failedTools++;
        return span.end('failed', {
          code: 'analysis_failed',
          output: { result: null, error: output.trace?.error },
        });
      }
      const { result, trace } = output;
      run.toolResults.set(toolCallId, { analysisId: toolCallId, result });
      const query = trace?.steps
        .flatMap((step) => step.operations)
        .reverse()
        .find(
          (op) =>
            op.kind === 'query' && op.result?.returnedRows === result.data.length && op.dsl === result.sql,
        );
      const changes: Record<string, unknown> = {};
      if (result.data.length && !query?.result?.preview) changes.data = result.data;
      if (!trace?.steps.some((step) => step.text === result.text)) changes.text = result.text;
      if (trace?.query !== result.query) changes.query = result.query;
      return span.end('completed', {
        analysisId: toolCallId,
        queryId: query?.id,
        output: !query ? result : Object.keys(changes).length ? changes : undefined,
        rowCount: result.data.length,
        columnCount: result.schema.length,
      });
    }
    run.toolResults.set(toolCallId, output);
    span.end(toolName === 'visualize' && output === null ? 'skipped' : 'completed', { output });
  },
};
