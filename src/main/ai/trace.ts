import type { Telemetry } from 'ai';
import { isAnalysisToolResult } from '@shared/analysis-trace';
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
      run.failModel(callId, error);
      throw error;
    }
  },

  onLanguageModelCallEnd({ callId, content, finishReason, usage, performance: { timeToFirstOutputMs } }) {
    const run = currentRun();
    const span = run?.takeModel(callId);
    if (!run || !span) return;
    const output = content
      .filter((part) => part.type === 'text' || part.type === 'tool-call' || part.type === 'tool-result')
      .map((part) => {
        if (part.type !== 'tool-call' || callId !== run.agentCallId || part.providerExecuted) return part;
        const { type, toolName, toolCallId, input, invalid } = part;
        run.pendingTools.set(toolCallId, { tool: toolName, input, invalid });
        return { type, toolName, toolCallId };
      });
    span.end(outcome(finishReason), {
      output,
      finishReason,
      firstContentMs: timeToFirstOutputMs === undefined ? undefined : Math.round(timeToFirstOutputMs),
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    });
  },

  onStepEnd({ callId, finishReason }) {
    const run = agentRun(callId);
    if (!run) return;
    run.takeModel(callId)?.end('failed', { code: 'missing_finish' });
    run.finishReason = finishReason;
    run.endStep();
  },

  onStepError({ callId, error }) {
    const run = currentRun();
    if (!run) return;
    run.failModel(callId, error);
    if (run.agentCallId === callId) run.endStep(error);
  },

  onToolExecutionStart({ callId, toolCall: { toolName, toolCallId, input } }) {
    const run = agentRun(callId);
    if (!run) return;
    const args = input as { dataId?: string; analysisId?: string } | undefined;
    run.pendingTools.delete(toolCallId);
    run.tool = run.agent?.child('tool', {
      stepNumber: run.stepNumber,
      tool: toolName,
      toolCallId,
      input,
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
      return span.end('completed', {
        analysisId: toolCallId,
        output: trace?.status === 'completed' && run.previewedAnalysisId === toolCallId ? undefined : result,
        rowCount: result.data.length,
        columnCount: result.schema.length,
      });
    }
    // analyze and visualize transform their output before it reaches the model.
    if (toolName !== 'visualize') run.loggedToolIds.add(toolCallId);
    span.end(toolName === 'visualize' && output === null ? 'skipped' : 'completed', { output });
  },
};
