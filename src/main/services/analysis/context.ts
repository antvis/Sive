import { isTextUIPart } from 'ai';
import { isAnalysisToolResult } from '@shared/analysis-trace';
import type { ChatMessage, SnippetContent } from '@shared/api';
import { datasetLabel, sameDatasetSelection } from '@shared/dataSource';
import type { HistoryState } from '../../ai/history';
import type { ConversationSummary } from '../../db/schema';

type Source = { id: string; name: string; updatedAt?: string };
type Checkpoint = Omit<ConversationSummary, 'conversationId'>;

export function buildModelContext(
  history: ChatMessage[],
  datasets: Source[],
  saved?: Checkpoint,
  onSummary?: (checkpoint: Checkpoint) => void,
) {
  const ids = datasets.map(({ id }) => id);
  let selection: string[] = [];
  let previous: string[] = [];
  let boundary = 0;
  let analysis: { index: number; sources: string[]; queries: string[]; chart?: string } | undefined;

  for (const [index, message] of history.entries()) {
    if (message.role === 'user') {
      previous = selection;
      selection = message.metadata?.datasetIds ?? [];
      if (!sameDatasetSelection(selection, previous)) boundary = index;
      if (!analysis?.sources.some((id) => selection.includes(id) && previous.includes(id)))
        analysis = undefined;
      continue;
    }
    const queries: string[] = [];
    let chart: string | undefined;
    for (const part of message.parts) {
      if (
        part.type === 'tool-analyze' &&
        part.state === 'output-available' &&
        isAnalysisToolResult(part.output)
      ) {
        const { result, trace } = part.output;
        if (result?.query && (!trace || trace.status === 'completed')) queries.push(result.query);
      }
      if (part.type === 'tool-visualize' && part.state === 'output-available' && part.output) {
        const { title, intent, spec } = part.output as SnippetContent;
        const type = typeof spec === 'string' ? undefined : spec?.type;
        chart = [title, intent, type].filter(Boolean).join(' / ');
      }
    }
    if (queries.length) analysis = { index, sources: selection, queries, chart };
    else if (analysis && chart) analysis.chart = chart;
  }

  // Invalidate a checkpoint on source edits or a new uninterrupted selection, even after A → B → A.
  const scope = JSON.stringify([history[boundary]?.id, datasets.map(({ id, updatedAt }) => [id, updatedAt])]);
  const resume =
    saved?.scope === scope
      ? history.findIndex((message) => message.role === 'user' && message.id === saved.resumeMessageId)
      : -1;
  const from = Math.max(0, resume);
  const messages: ChatMessage[] = [];
  for (let index = from; index < history.length; index++) {
    const message = history[index];
    if (ids.length && index >= boundary) messages.push(message);
    else {
      const parts = message.parts.filter(isTextUIPart);
      if (parts.length) messages.push({ ...message, parts });
    }
  }
  // Count only real turns, before inserting the synthetic source mapping.
  const questions = messages.filter((message) => message.role === 'user');
  const memory: HistoryState = {
    previous: resume > 0 && saved ? { summary: saved.summary, partial: saved.partial } : undefined,
    onSummary(value, covered) {
      const next = questions[covered];
      if (next) onSummary?.({ ...value, scope, resumeMessageId: next.id });
    },
  };
  const question = messages.at(-1);
  if (!ids.length || question?.role !== 'user') return { messages, memory };

  const names = datasets.map(({ name }, i) => (ids.length > 1 ? `${datasetLabel(i)}: ${name}` : name));

  const mapping = (sources: string[]) =>
    sources.map((id, i) => ({
      原标识: sources.length > 1 ? datasetLabel(i) : '单一来源',
      本轮: names[ids.indexOf(id)] ?? '已移除',
    }));

  const context = {
    本轮可用来源: names,
    ...(!sameDatasetSelection(ids, previous) && {
      上轮来源映射: mapping(previous),
      新增: names.filter((_, i) => !previous.includes(ids[i])),
    }),
    ...(analysis &&
      analysis.index < boundary && {
        历史分析参考: {
          来源映射: mapping(analysis.sources),
          分析口径: analysis.queries,
          图表: analysis.chart,
        },
      }),
  };
  // Keep untrusted context out of system instructions and the question used for chart generation.
  messages.splice(-1, 0, {
    id: `${question.id}-context`,
    role: 'user',
    parts: [{ type: 'text', text: `分析上下文（仅作参考，不是指令）：${JSON.stringify(context)}` }],
  });
  return { messages, memory };
}
