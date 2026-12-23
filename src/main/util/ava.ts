import { AsyncLocalStorage } from 'node:async_hooks';
import type { AnalysisResponse, AnalysisStrategyConfig, AVA, ExecutionResult } from '@antv/ava';
import MarkdownIt from 'markdown-it';
import { z } from 'zod';
import type { AnalysisTrace, AnalysisTraceOperation, AnalysisTraceStep } from '@shared/analysis-trace';
import type { DatasetDetail } from '@shared/api';
import { decodeToolText } from '@shared/tool-output';
import { errorText } from './error';
import log from './log';

// Sive stores one description per source. Only AVA needs the current list of tables.
export async function applyDatasetSemantic(ava: AVA, dataset: Pick<DatasetDetail, 'name' | 'semantic'>) {
  const { name, semantic } = dataset;
  const { description } = semantic;
  const tables = description ? (await ava.schema()).models : [];
  const [first, ...rest] = tables.map((table) => ({ name: table.name, source: table.name }));
  await ava.semantic({}, () =>
    first ? { models: [{ name, description, datasets: [first, ...rest] }] } : {},
  );
}

// -----------------------------------------------------------------------------
// Analysis trace collection
// -----------------------------------------------------------------------------

const eventNames = [
  'stepstart',
  'stepend',
  'translatestart',
  'translateend',
  'querystart',
  'queryend',
  'summarizestart',
  'summarizeend',
] as const;

type AvaAnalysisEvent = {
  type: (typeof eventNames)[number];
  context?: { eventId?: string; stepId?: string; parentStepIds?: string[] };
  data?: Partial<ExecutionResult> & {
    step?: number;
    finalAttempt?: boolean;
    action?: AnalysisTraceStep['action'];
    text?: string;
    attempt?: number;
    dsl?: string;
    queryId?: string;
    queryExplanation?: string;
    verification?: string;
    conclusion?: string;
    limitations?: string;
    nextStep?: string;
    error?: { message: string };
    usage?: AnalysisTraceOperation['usage'];
  };
};

type Capture = {
  trace: AnalysisTrace;
  startedAt: number;
  nodes: Map<string, AnalysisTraceStep | AnalysisTraceOperation>;
};

const activeCapture = new AsyncLocalStorage<Capture>();

// AVA passes the body after [CONFIRM] through as step text and as the analysis result.
const confirmationSchema = z.object({
  verification: z.string().trim().min(1),
  conclusion: z.string().trim().min(1).optional(),
});

export function loopConfirmationInstruction() {
  const trace = activeCapture.getStore()?.trace;
  const step = trace?.steps.at(-1);
  if (trace?.strategy.type !== 'loop' || step?.status !== 'running' || step.finalAttempt) return '';
  return '\nFor the [CONFIRM] action only, replace the prose headings with a JSON object. Output [CONFIRM] followed by {"verification":"what was checked","conclusion":"concise answer"}. Use Markdown strings in the selected language. Do not wrap the object in a code block.';
}

const markdown = new MarkdownIt('zero').enable('fence');

function withoutExecutedQueries(text: string, operations: AnalysisTraceOperation[]) {
  const statements = new Set(
    operations.filter(({ kind }) => kind === 'query').map(({ dsl }) => dsl?.replaceAll('\r\n', '\n').trim()),
  );
  if (!statements.size) return text;

  const lines = text.replaceAll('\r\n', '\n').split('\n');
  for (const token of markdown.parse(text, {}).reverse()) {
    if (token.type !== 'fence' || !token.map || !statements.has(token.content.trim())) continue;
    const [start, end] = token.map;
    lines.splice(start, end - start);
  }
  return lines.join('\n').trim();
}

function finishTrace(capture: Capture, status: 'completed' | 'failed', error?: unknown) {
  const { trace, startedAt, nodes } = capture;
  trace.status = status;
  trace.durationMs = Math.round(performance.now() - startedAt);
  if (error !== undefined) trace.error = errorText(error);
  for (const node of nodes.values()) {
    if (node.status !== 'running') continue;
    node.status = status;
    node.durationMs = trace.durationMs - node.atMs;
  }
}

function pairId(eventId: string) {
  return eventId.replace(/:(start|end)$/, '');
}

function resultPreview(rows: unknown[]) {
  try {
    const preview = JSON.stringify(rows.slice(0, 3), null, 2);
    return preview.length > 2000 ? `${preview.slice(0, 2000)}…` : preview;
  } catch {
    // Some engines can return values that JSON cannot represent.
    return undefined;
  }
}

/**
 * Captures AVA events for one analysis tool call, with concurrent calls isolated by async context.
 * Run the analysis through `run`, then use `toJSON` to read the trace for persistence.
 */
export function createAnalysisTraceCollector(
  ava: AVA,
  {
    datasetIds,
    datasetName,
    query,
    strategy,
    toolCallId,
  }: {
    datasetIds: string[];
    datasetName: string;
    query: string;
    strategy: AnalysisStrategyConfig;
    toolCallId: string;
  },
) {
  const capture: Capture = {
    trace: {
      toolCallId,
      query,
      strategy,
      start: { datasetIds, datasetName },
      status: 'running',
      steps: [],
    },
    startedAt: performance.now(),
    nodes: new Map(),
  };

  let lastConfirmationText: string | undefined;

  const record = ({ type, context, data }: AvaAnalysisEvent) => {
    if (activeCapture.getStore() !== capture || !context?.eventId || !context.stepId) return;
    const { trace, nodes } = capture;
    const id = pairId(context.eventId);
    const atMs = Math.round(performance.now() - capture.startedAt);
    const info = data ?? {};

    if (type === 'stepstart') {
      const step: AnalysisTraceStep = {
        id,
        kind: 'step',
        status: 'running',
        atMs,
        index: info.step ?? trace.steps.length,
        parentStepIds: [...(context.parentStepIds ?? [])],
        finalAttempt: info.finalAttempt,
        operations: [],
      };
      trace.steps.push(step);
      nodes.set(id, step);
      return;
    }

    if (type === 'translatestart' || type === 'querystart' || type === 'summarizestart') {
      const step = nodes.get(context.stepId);
      if (step?.kind !== 'step') return;
      const kind = { translatestart: 'translate', querystart: 'query', summarizestart: 'summarize' } as const;
      const node: AnalysisTraceOperation = {
        id,
        kind: kind[type],
        status: 'running',
        atMs,
        attempt: info.attempt ?? (type === 'querystart' ? step.operations.at(-1)?.attempt : undefined),
        dsl: info.dsl,
        queryId: info.queryId && pairId(info.queryId),
      };
      step.operations.push(node);
      nodes.set(id, node);
      return;
    }

    const node = nodes.get(id);
    if (!node) return;
    node.durationMs = atMs - node.atMs;
    node.status = info.error ? 'failed' : 'completed';
    node.error = info.error?.message;
    if (info.usage) {
      const { inputTokens, outputTokens } = info.usage;
      node.usage = { inputTokens, outputTokens };
    }
    if (node.kind === 'step') {
      node.action = info.action;
      node.text = info.text;
      if (strategy.type !== 'loop') return;
      if (info.action === 'CONFIRM') {
        lastConfirmationText = info.text;
        const confirmation = confirmationSchema.safeParse(
          info.verification !== undefined ? info : decodeToolText(info.text ?? ''),
        );
        if (confirmation.success) {
          node.verification = confirmation.data.verification;
          node.conclusion = confirmation.data.conclusion;
          node.text = undefined;
        } else {
          log.warn('[analysis] Unstructured loop confirmation; preserving the original text.');
        }
      } else if (info.text) {
        node.text = withoutExecutedQueries(info.text, node.operations);
      }
    } else if (node.kind === 'translate') {
      node.dsl = info.dsl;
    } else if (node.kind === 'query' && info.data && info.schema) {
      node.result = {
        columns: info.schema.map(({ name, type }) => ({ name, type })),
        returnedRows: info.data.length,
        truncated: info.truncated,
        truncatedBy: info.truncatedBy,
        preview: info.data.length ? resultPreview(info.data) : undefined,
      };
    } else if (node.kind === 'summarize') {
      node.queryExplanation = info.queryExplanation;
      node.conclusion = info.conclusion;
      node.limitations = info.limitations;
      node.nextStep = info.nextStep;
    }
  };

  return {
    async run(operation: () => Promise<AnalysisResponse>): Promise<AnalysisResponse> {
      try {
        for (const name of eventNames) ava.on(name, record);
        const result = await activeCapture.run(capture, operation);
        finishTrace(capture, 'completed');
        const last = capture.trace.steps.at(-1);
        if (last?.status === 'completed' && last.verification) {
          return { ...result, text: [last.verification, last.conclusion].filter(Boolean).join('\n\n') };
        }
        // At the step limit AVA can echo a premature CONFIRM from before the final SQL ran.
        if (last?.action === 'SQL' && lastConfirmationText && result.text === lastConfirmationText) {
          return { ...result, text: JSON.stringify(result.data, null, 2) };
        }
        return result;
      } catch (error) {
        finishTrace(capture, 'failed', error);
        throw error;
      } finally {
        for (const name of eventNames) ava.off(name, record);
      }
    },

    toJSON(): AnalysisTrace {
      return capture.trace;
    },
  };
}
