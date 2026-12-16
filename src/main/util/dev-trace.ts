import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { ModelMessage } from 'ai';
import type { AnalysisTraceOperation, AnalysisTraceStep } from '@shared/analysis-trace';
import type { AnalysisStartInput, ChatMessage } from '@shared/api';
import { parseToolValue } from '@shared/tool-output';
import { devLog, errorFields, excerpt, type LogFields } from './dev-log';

type Status = 'completed' | 'failed' | 'cancelled' | 'skipped' | 'fallback';

function messageText(message: ChatMessage) {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

class Span {
  private readonly started = performance.now();

  private readonly ids: LogFields;

  private ended = false;

  constructor(
    readonly name: string,
    fields: LogFields = {},
    parent?: Span,
  ) {
    this.ids = {
      traceId: parent?.ids.traceId ?? randomUUID(),
      parentSpanId: parent?.ids.spanId,
      spanId: randomUUID(),
      toolCallId: fields.toolCallId,
    };
    if (parent) this.event(`${name}.start`, fields);
  }

  get elapsed() {
    return Math.round(performance.now() - this.started);
  }

  child(name: string, fields?: LogFields) {
    return new Span(name, fields, this);
  }

  isChildOf(parent: Span) {
    return this.ids.parentSpanId === parent.ids.spanId;
  }

  event(event: string, fields?: LogFields) {
    devLog?.write(event, { ...this.ids, ...fields });
  }

  end(status: Status = 'completed', fields?: LogFields) {
    if (this.ended) return;
    this.ended = true;
    this.event(`${this.name}.end`, { ...fields, status, durationMs: this.elapsed });
    if (this.name === 'run') console.info('[dev-log]', this.ids.traceId, status, `${this.elapsed}ms`);
  }

  fail(error: unknown, cancelled = false) {
    this.end(cancelled ? 'cancelled' : 'failed', errorFields(error));
  }
}

// The agent executes one tool at a time. Only this turn owns these pointers, never the cached agent.
export class RunTrace extends Span {
  agent?: Span;

  signal?: AbortSignal;

  agentCallId?: string;

  private readonly models = new Map<string, Span>();

  stepNumber?: number;

  reuse?: boolean;

  tool?: Span;

  readonly proposals = new Map<string, { tool: string; input: unknown }>();

  readonly toolResults = new Map<string, unknown>();

  private readonly prompts = new Map<string, { call: number; value: unknown }>();

  private question?: string;

  analysis?: { span: Span; query: string; texts: string[] };

  stage = 'validation';

  readonly counts = { steps: 0, modelCalls: 0, failedTools: 0, fallbacks: 0 };

  finishReason?: string;

  private persistence = 'skipped';

  private assistantMessageId?: string;

  private firstStreamMs?: number;

  private write?: { role: string; mode: string; started: number };

  constructor() {
    super('run');
  }

  input({ chatId, message, datasetId }: AnalysisStartInput) {
    this.question = messageText(message);
    this.event('run.start', {
      conversationId: chatId,
      userMessageId: message.id,
      datasetId,
      input: this.question,
    });
    this.stage = 'oauth';
  }

  startAgent(signal: AbortSignal, fields: LogFields) {
    this.signal = signal;
    this.agent = this.child('agent', { ...fields, reuse: this.reuse });
  }

  private agentMessage(message?: ModelMessage) {
    if (message?.role === 'user') {
      const { content } = message;
      const text =
        typeof content === 'string'
          ? content
          : content.length === 1 && content[0].type === 'text'
            ? content[0].text
            : undefined;
      if (text !== undefined && text === this.question) return { role: 'user', inputRef: 'run.start' };
    }
    if (message?.role !== 'tool') return message;
    return {
      role: message.role,
      content: message.content.map((part) => {
        if (part.type !== 'tool-result' || part.output.type !== 'json') return part;
        const { toolCallId, toolName, type } = part;
        const previous = this.toolResults.get(toolCallId);
        if (previous === undefined || !isDeepStrictEqual(previous, part.output.value)) return part;
        return { type, toolCallId, toolName, outputRef: 'tool.end' };
      }),
    };
  }

  startModel(callId: string, model: string | undefined, messages?: ModelMessage[], instructions?: unknown) {
    this.takeModel(callId)?.end('failed', { code: 'stream_retry' });
    const branch = context.getStore()?.branch;
    const analysis = branch ? undefined : this.analysis;
    const parent = branch?.parent ?? analysis?.span ?? this.tool ?? this.agent ?? this;
    const purpose = branch?.name ?? (this.tool ? 'ava' : 'agent');
    const call = ++this.counts.modelCalls;
    const previous = this.prompts.get(purpose);
    const instructionsRef =
      previous && isDeepStrictEqual(previous.value, instructions) ? previous.call : undefined;
    if (!instructionsRef && instructions !== undefined)
      this.prompts.set(purpose, { call, value: instructions });
    let message = messages?.at(-1);
    let inputTruncated = false;
    // Keep the question and the latest retry/history, even with a large schema before them.
    if (analysis && message?.role === 'user' && typeof message.content === 'string') {
      const text = message.content;
      const index = text.length > 1800 ? text.indexOf(analysis.query) : -1;
      if (index >= 0) {
        const start = Math.max(0, Math.min(index - 128, text.length - 1800));
        message = { ...message, content: excerpt(text.slice(start), 1800, 1000) };
        inputTruncated = true;
      }
    }
    this.models.set(
      callId,
      parent.child('model', {
        purpose,
        call,
        stepNumber: purpose === 'agent' ? this.stepNumber : undefined,
        model,
        input: {
          message: purpose === 'agent' ? this.agentMessage(message) : message,
          messageCount: messages?.length,
          instructions: instructionsRef ? undefined : instructions,
          instructionsRef,
        },
        inputTruncated: inputTruncated || undefined,
        stream: callId === this.agentCallId,
      }),
    );
  }

  takeModel(callId: string) {
    const span = this.models.get(callId);
    this.models.delete(callId);
    return span;
  }

  flushProposals() {
    for (const [toolCallId, proposal] of this.proposals) {
      this.agent?.event('tool.skipped', {
        ...proposal,
        toolCallId,
        stepNumber: this.stepNumber,
        status: 'skipped',
      });
    }
    this.proposals.clear();
  }

  output(type: string) {
    if (type === 'text-delta' || type === 'tool-input-start') this.firstStreamMs ??= this.elapsed;
  }

  writing(role: 'user' | 'assistant', mode: 'full' | 'trace' = 'full') {
    this.write = { role, mode, started: this.elapsed };
    if (role === 'assistant') this.persistence = mode;
  }

  written() {
    if (!this.write) return;
    const { role, mode, started } = this.write;
    const durationMs = this.elapsed - started;
    if (durationMs >= 100 || mode === 'trace') {
      this.event('message.persist', { role, mode, durationMs, status: 'completed' });
    }
    this.write = undefined;
  }

  response(message: ChatMessage, cancelled: boolean, completed: boolean, parts: number) {
    this.endAgent(cancelled ? 'cancelled' : completed ? 'completed' : 'failed', messageText(message));
    this.assistantMessageId = message.id;
    if (completed || parts) this.writing('assistant', completed ? 'full' : 'trace');
    else this.event('message.skipped', { role: 'assistant' });
  }

  private endAgent(status: 'completed' | 'cancelled' | 'failed', output?: string) {
    if (this.agentCallId) this.takeModel(this.agentCallId)?.end(status);
    this.flushProposals();
    this.tool?.end(status);
    this.toolResults.clear();
    this.agent?.end(status, { output });
  }

  finish(status: 'completed' | 'cancelled' | 'failed', error?: unknown) {
    if (this.stage === 'validation') this.event('run.start');
    if (this.write) {
      const { role, mode, started } = this.write;
      this.event('message.persist', {
        role,
        mode,
        durationMs: this.elapsed - started,
        status: 'failed',
        ...errorFields(error),
      });
      this.persistence = 'failed';
      this.stage = 'persist';
    }
    this.endAgent(status);
    this.end(status, {
      stage: this.stage,
      ...this.counts,
      firstStreamMs: this.firstStreamMs,
      finishReason: this.finishReason,
      persistence: this.persistence,
      assistantMessageId: this.assistantMessageId,
      ...(error ? errorFields(error) : {}),
    });
  }
}

type Branch = { name: 'title' | 'snippet'; parent: Span; fallback?: boolean };

const context = new AsyncLocalStorage<{ run: RunTrace; branch?: Branch }>();

export function currentRun() {
  return context.getStore()?.run;
}

export function traceMcpError(stage: 'validate' | 'call' | 'decode' | 'lookup', code: string) {
  currentRun()?.tool?.event('mcp.error', { status: 'failed', stage, code });
}

export function withRunTrace<Args extends unknown[]>(start: (...args: Args) => Promise<void>) {
  if (!devLog) return start;
  return (...args: Args) => {
    const run = new RunTrace();
    return context.run({ run }, async () => {
      try {
        await start(...args);
      } catch (error) {
        run.finish('failed', error);
        throw error;
      }
    });
  };
}

export function traceBranch<Args extends unknown[], T>(
  name: 'title' | 'snippet',
  execute: (...args: Args) => Promise<T>,
) {
  return (...args: Args) => {
    const run = currentRun();
    if (!run) return execute(...args);
    const branch: Branch = { name, parent: name === 'title' ? run : (run.tool ?? run) };
    return context.run({ run, branch }, async () => {
      try {
        const result = await execute(...args);
        if (!result && !branch.fallback) branch.parent.event(name, { status: 'skipped' });
        return result;
      } catch (error) {
        const status = error instanceof Error && error.name === 'AbortError' ? 'cancelled' : 'failed';
        branch.parent.event(name, { status, ...errorFields(error) });
        throw error;
      }
    });
  };
}

export function traceFallback(error: unknown) {
  const active = context.getStore();
  if (!active?.branch) return;
  active.run.counts.fallbacks++;
  active.branch.fallback = true;
  active.branch.parent.event(active.branch.name, { status: 'fallback', ...errorFields(error) });
}

function analysisOutput(node: AnalysisTraceStep | AnalysisTraceOperation, texts: string[]) {
  if (node.kind === 'step' && texts.length) return node.error ? { error: node.error } : undefined;
  if (node.status !== 'completed')
    return { error: node.error, modelOutputs: texts.length ? texts : undefined };
  if (node.kind === 'query') {
    if (node.result?.returnedRows === 0) return { columns: node.result.columns, rows: [] };
    return node.result?.preview;
  }
  if (node.kind === 'step') {
    if (node.operations.some((op) => op.conclusion === node.text)) return;
    return node.text;
  }
  // The next query logs the executed DSL. Retain any different or retried model output.
  if (node.kind === 'translate') {
    if (texts.length === 1 && texts[0] === node.dsl) return;
    return texts.length ? { modelOutputs: texts } : undefined;
  }
  const { queryExplanation, conclusion, limitations, nextStep } = node;
  const summary = {
    queryExplanation,
    conclusion,
    limitations: limitations ?? null,
    nextStep: nextStep ?? null,
  };
  if (!texts.length || (texts.length === 1 && isDeepStrictEqual(parseToolValue(texts[0]), summary)))
    return summary;
  return { ...summary, modelOutputs: texts };
}

// Reuse the collector's bounded result preview, not the original result set.
export function traceAnalysis(toolCallId: string, query: string) {
  const run = currentRun();
  const tool = run?.tool;
  if (!run || !tool) return;
  const spans = new Map<string, Span>();
  let translated: string | undefined;
  return (node: AnalysisTraceStep | AnalysisTraceOperation, stepId?: string) => {
    const { id, kind, status, usage } = node;
    if (status === 'running') {
      const parent = stepId ? spans.get(stepId) : tool;
      if (!parent) return;
      const fields =
        kind === 'step'
          ? {
              stepId: id,
              parentStepIds: node.parentStepIds,
              index: node.index,
              finalAttempt: node.finalAttempt,
            }
          : {
              stepId,
              operationId: id,
              attempt: node.attempt,
              queryId: node.queryId,
              input: kind === 'query' ? node.dsl : undefined,
              translated: kind === 'query' && translated !== node.dsl ? translated : undefined,
            };
      const span = parent.child(`ava.${kind}`, { toolCallId, ...fields });
      spans.set(id, span);
      if (kind === 'query') translated = undefined;
      else run.analysis = { span, query, texts: [] };
      return;
    }
    const span = spans.get(id);
    if (!span) return;
    const texts = run.analysis?.span === span ? run.analysis.texts : [];
    if (run.analysis?.span === span) run.analysis = undefined;
    if (kind === 'translate') translated = node.dsl;
    span.end(status, {
      output: analysisOutput(node, texts),
      translated: kind === 'step' ? translated : undefined,
      action: kind === 'step' ? node.action : undefined,
      rowCount: kind === 'query' ? node.result?.returnedRows : undefined,
      truncatedBy: kind === 'query' ? node.result?.truncatedBy : undefined,
      inputTokens: texts.length ? undefined : usage?.inputTokens,
      outputTokens: texts.length ? undefined : usage?.outputTokens,
      code: status === 'failed' ? `${kind}_failed` : undefined,
    });
    spans.delete(id);
  };
}
