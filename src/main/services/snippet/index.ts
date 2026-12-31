import { randomUUID } from 'node:crypto';
import { getAnalysisTraces, isAnalysisToolResult, type AnalysisTrace } from '@shared/analysis-trace';
import type { DuckDBEngineConfig, SnippetRunResult } from '@shared/api';
import {
  alignYearProjection,
  parameterNames,
  plainSnippetText,
  type SnippetQuery,
  type SnippetRunInput,
} from '@shared/snippet-run';
import { SQL_MAX_LENGTH, type SqlCollectionResult } from '@shared/sql-collection';
import type { Snippet, SnippetSaveInput, SnippetUpdateInput, SnippetVisualization } from '@shared/schema';
import { i18n } from '../../util/i18n';
import type { MessageRow, SnippetUpdate } from '../../db/schema';
import type { Repositories } from '../../db/repository';
import type { DBConnection } from '../../db/repository/db-connection';
import { required } from '../../util/assert';
import { executeQuery } from '../../util/query';
import { refreshCard } from './content';
import { refreshOriginalChart } from './chart';

function bindParameters(template: string, values: SnippetQuery['parameters']) {
  let sql = template;
  const parameters: Record<string, string> = {};
  for (const key of parameterNames(sql)) {
    const value = values[key];
    // AVA takes SQL text, not driver bindings. Only accept simple scalar literals across dialects.
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      !/^[\p{L}\p{N} ._:,+-]+$/u.test(value) ||
      value.includes('--')
    )
      throw new Error(i18n('snippet.run.invalidParameter', [key]));
    const literal = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) ? value : `'${value}'`;
    const placeholder = `{{${key}}}`;
    if (
      sql.includes(`'${placeholder}`) ||
      sql.includes(`"${placeholder}`) ||
      sql.includes(`\`${placeholder}`)
    ) {
      throw new Error(i18n('snippet.run.invalidSql'));
    }
    sql = sql.replaceAll(placeholder, literal);
    parameters[key] = value;
  }
  if (sql.includes('{{') || sql.includes('}}') || sql.length > SQL_MAX_LENGTH)
    throw new Error(i18n('snippet.run.invalidSql'));
  return { sql, parameters };
}

function queryTrace(
  query: string,
  start: AnalysisTrace['start'],
  result: SqlCollectionResult,
  durationMs: number,
): AnalysisTrace {
  const timing = { status: 'completed', atMs: 0, durationMs } as const;
  return {
    toolCallId: randomUUID(),
    query,
    start,
    strategy: { type: 'direct' },
    status: 'completed',
    durationMs,
    steps: [
      {
        ...timing,
        id: 'run',
        kind: 'step',
        index: 0,
        parentStepIds: [],
        operations: [
          {
            ...timing,
            id: 'sql',
            kind: 'query',
            dsl: result.sql,
            result: { columns: result.schema, returnedRows: result.data.length },
          },
        ],
      },
    ],
  };
}

type PendingRun = {
  id: string;
  updatedAt: string;
  datasets: { id: string; updatedAt: string }[];
  changes: SnippetUpdate;
};

function visualization(message: MessageRow, toolCallId: string | null) {
  const part = message.parts.find((item) => item.type === 'tool-visualize' && item.toolCallId === toolCallId);
  if (part?.type !== 'tool-visualize' || part.state !== 'output-available') return;
  return {
    analysisId: (part.input as { analysisId?: string } | undefined)?.analysisId,
    output: part.output as SnippetVisualization | null,
  };
}

export class SnippetService {
  private running = new Set<string>();

  // The workspace has one run dialog. Keep only its latest savable result.
  private preview?: { token: string; run: PendingRun; timer: NodeJS.Timeout };

  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  list() {
    return this.repositories.snippets.list();
  }

  query(id: string): SnippetQuery {
    const snippet = required(this.repositories.snippets.get(id), i18n('errors.snippet.notFound'));
    return this.source(snippet).query;
  }

  private source({ trace, messageId }: Snippet) {
    const start = trace?.start;
    if (trace?.execution) {
      const { query, previous } = trace.execution;
      const { datasetIds, parameters } = query;
      // Repair old single-file runs that retained the previous file's year label.
      const sql =
        datasetIds.length === 1 && previous.query?.datasetIds.length === 1 && query.sql === previous.query.sql
          ? alignYearProjection(query.sql, previous.trace?.start.datasetName, start?.datasetName)
          : query.sql;
      return { query: { datasetIds, sql, parameters }, rows: [] };
    }

    const datasetIds = !start ? [] : 'datasetIds' in start ? start.datasetIds : [start.datasetId];
    let sql = trace?.chartSource?.sql ?? '';
    let rows: Record<string, unknown>[] = [];
    const message = trace?.chartSource ? undefined : this.repositories.messages.get(messageId);
    if (message && trace?.status === 'completed') {
      const messages = this.repositories.messages.listByConversationId(message.conversationId);
      for (const { parts, sequence } of messages) {
        if (sequence > message.sequence) break;
        for (const part of parts) {
          if (
            part.type === 'tool-analyze' &&
            part.toolCallId === trace.toolCallId &&
            part.state === 'output-available' &&
            isAnalysisToolResult(part.output)
          ) {
            sql = part.output.result?.sql ?? '';
            rows = part.output.result?.data ?? [];
          }
        }
      }
    }
    if (!sql && trace?.status === 'completed') {
      // Never guess which of several queries supplied a chart.
      const queries = trace.steps
        .flatMap((step) => step.operations)
        .filter((op) => op.kind === 'query' && op.status === 'completed');
      if (queries.length === 1) sql = queries[0].dsl ?? '';
    }
    return { query: { datasetIds, sql, parameters: {} }, rows };
  }

  private titleSource(current: Snippet, title: string) {
    if (title !== current.title.trim()) return 'user';
    if (current.trace?.titleSource) return current.trace.titleSource;

    // Older cards didn't record edits. Compare with the original formatted card
    // in the message, which can differ from the chart title even before edits.
    const message = this.repositories.messages.get(current.messageId);
    const generated = message && visualization(message, current.toolCallId)?.output?.title;
    const spec = current.spec;
    if (current.trace?.execution && typeof spec !== 'string' && plainSnippetText(title) === spec.title)
      return 'generated';
    return generated && generated !== current.title ? 'user' : 'generated';
  }

  private clearPreview() {
    clearTimeout(this.preview?.timer);
    this.preview = undefined;
  }

  applyPreview(token: string) {
    if (!this.preview || this.preview.token !== token) throw new Error(i18n('snippet.run.previewExpired'));
    const { run } = this.preview;
    this.clearPreview();
    this.persist(run);
  }

  private persist({ id, updatedAt, datasets, changes }: PendingRun) {
    this.database.write(() => {
      if (
        this.repositories.snippets.get(id)?.updatedAt !== updatedAt ||
        datasets.some(
          (dataset) => this.repositories.datasets.get(dataset.id)?.updatedAt !== dataset.updatedAt,
        )
      ) {
        throw new Error(i18n('snippet.run.conflict'));
      }
      this.repositories.snippets.update(id, changes);
    });
  }

  async run(input: SnippetRunInput, engine: DuckDBEngineConfig): Promise<SnippetRunResult> {
    const { id, query, updatedAt } = input;
    const current = required(this.repositories.snippets.get(id), i18n('errors.snippet.notFound'));
    if (this.running.has(id)) throw new Error(i18n('errors.sqlCollection.running'));
    if (current.updatedAt !== updatedAt) throw new Error(i18n('snippet.run.conflict'));
    if (input.preview || this.preview?.run.id === id) this.clearPreview();
    const datasets = query.datasetIds.map((key) =>
      required(this.repositories.datasets.get(key), i18n('errors.dataset.notFound')),
    );
    const execution = current.trace?.execution;
    const source = this.source(current);
    const unchanged = query.sql === (execution?.query.sql ?? source.query.sql);
    const template =
      unchanged && datasets.length === 1 && source.query.datasetIds.length === 1
        ? alignYearProjection(source.query.sql, current.trace?.start.datasetName, datasets[0].name)
        : query.sql;
    const { sql, parameters } = bindParameters(template, query.parameters);

    this.running.add(id);
    try {
      const started = performance.now();
      const result = await executeQuery(datasets, sql, engine);
      if (!input.preview && result.truncated) throw new Error(i18n('snippet.run.truncated'));
      const original = refreshOriginalChart(current, result, source.rows);
      if (!original) {
        if (input.preview) return { ...result, originalChart: null };
        throw new Error(i18n('snippet.run.unmatched'));
      }
      const card = refreshCard(current, input, result, original);
      const titleSource = this.titleSource(current, input.title);
      if (titleSource === 'user') card.title = input.title;
      const output = { ...result, originalChart: card.spec, title: card.title };
      if (result.truncated) return output;

      // Keep a single comparison snapshot without nesting older executions in its trace.
      const previousTrace = current.trace ? { ...current.trace } : null;
      if (previousTrace) delete previousTrace.execution;
      const previous = {
        question: current.question,
        title: current.title,
        summary: current.summary,
        spec: current.spec,
        metrics: current.metrics,
        tags: current.tags,
        trace: previousTrace,
        at: execution?.executedAt ?? current.createdAt,
        query: execution?.query ?? source.query,
      };
      const { datasetIds } = query;
      const start = { datasetIds, datasetName: datasets.map((d) => d.name).join(', ') };
      const trace = queryTrace(card.question, start, result, performance.now() - started);
      const run: PendingRun = {
        id,
        updatedAt,
        datasets: datasets.map(({ id, updatedAt }) => ({ id, updatedAt })),
        changes: {
          ...card,
          trace: {
            ...trace,
            titleSource,
            execution: {
              query: { datasetIds, sql: template, parameters, chart: execution?.query.chart },
              fields: original.fields,
              executedAt: result.executedAt,
              previous,
            },
          },
        },
      };
      if (input.preview) {
        this.clearPreview();
        const token = randomUUID();
        const timer = setTimeout(() => this.clearPreview(), 10 * 60_000).unref();
        this.preview = { token, run, timer };
        return { ...output, previewId: token };
      }
      this.persist(run);
      return output;
    } finally {
      this.running.delete(id);
    }
  }

  save(input: SnippetSaveInput) {
    return this.database.write(() => {
      const message = required(
        this.repositories.messages.get(input.messageId),
        i18n('errors.snippet.messageNotFound'),
      );
      const existing = this.repositories.snippets.getByChart(input.messageId, input.toolCallId);
      if (existing) return existing;

      // Bind to the persisted tool call, never to field names supplied over IPC.
      const chart = visualization(message, input.toolCallId);
      const output = chart?.output;
      const analysisId = chart?.analysisId ?? input.trace?.toolCallId;
      const trace = analysisId
        ? (getAnalysisTraces(this.repositories.messages.listByConversationId(message.conversationId)).get(
            analysisId,
          ) ?? null)
        : null;
      const now = new Date().toISOString();
      return this.repositories.snippets.insert({
        id: randomUUID(),
        messageId: input.messageId,
        toolCallId: input.toolCallId,
        trace:
          trace && output?.chartSource
            ? { ...trace, chartSource: output.chartSource, titleSource: 'generated' }
            : trace,
        question: input.question,
        intent: input.intent,
        title: input.title,
        summary: input.summary,
        spec: output?.spec ?? input.spec,
        tags: input.tags,
        metrics: input.metrics,
        templateId: 'default',
        createdAt: now,
        updatedAt: now,
      });
    });
  }

  update(snippetId: string, input: SnippetUpdateInput) {
    this.database.write(() => {
      const current = required(this.repositories.snippets.get(snippetId), i18n('errors.snippet.notFound'));
      const title = input.title?.trim();
      if (title === '') throw new Error(i18n('errors.snippetTitleRequired'));
      this.repositories.snippets.update(snippetId, {
        title,
        trace:
          title && title !== current.title && current.trace
            ? { ...current.trace, titleSource: 'user' }
            : undefined,
        summary: input.summary?.trim(),
        templateId: input.templateId,
        themeId: input.themeId,
      });
    });
  }

  remove(snippetId: string) {
    this.database.write(() => this.repositories.snippets.remove(snippetId));
  }
}
