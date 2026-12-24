import { isTextUIPart } from 'ai';
import type { ToolUIPart, UIMessage } from 'ai';
import { getAnalysisTraces } from '@shared/analysis-trace';
import type { AnalysisProgress } from '@shared/analysis-trace';
import type { ChatMessage, DatasetSummary } from '@shared/api';
import { datasetLabel } from '@shared/dataSource';

/**
 * Joins the text parts of a UI message in order, preserving whitespace.
 */
export function getTextFromUIMessage(message: UIMessage, separator = ''): string {
  return message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join(separator);
}

export type DisplayMessage = ChatMessage & {
  sourceChanges?: string[];
  sourceNames?: ReadonlyMap<string, string>;
};

// Expand progress only for display. The stored message has one real analyze call.
function expandPreparation(part: ChatMessage['parts'][number]): ChatMessage['parts'] {
  if (part.type !== 'tool-analyze' || part.state !== 'output-available') return [part];
  const output = part.output as Partial<AnalysisProgress> | null;
  if (!Array.isArray(output?.preparation) || !output.preparation.length) return [part];

  const steps = output.preparation.map<ToolUIPart>(({ name, output, error }) => {
    const call = { type: `tool-${name}` as const, toolCallId: `${part.toolCallId}:${name}`, input: {} };
    if (error) return { ...call, state: 'output-error', errorText: error };
    if (output === undefined) return { ...call, state: 'input-available' };
    return { ...call, state: 'output-available', output };
  });
  if (steps.at(-1)?.state !== 'input-available') steps.push(part);
  return steps;
}

/**
 * Derive changed labels without modifying the snapshots used for follow-ups.
 * Attach the selected trace to chart output for rendering and pinning.
 */
export function getMessagesForDisplay(
  messages: ChatMessage[],
  datasetsById: ReadonlyMap<string, DatasetSummary>,
): DisplayMessage[] {
  const traces = getAnalysisTraces(messages);
  let previous: string[] = [];

  return messages.map((message) => {
    if (message.role === 'user' && message.metadata?.datasetIds) {
      const { datasetIds } = message.metadata;
      const sourceChanges = [
        ...previous.filter((id) => !datasetIds.includes(id)),
        ...datasetIds.filter((id) => !previous.includes(id)),
      ];
      previous = datasetIds;
      return sourceChanges.length ? { ...message, sourceChanges } : message;
    }
    if (message.role !== 'assistant') return message;
    const expanded = message.parts.flatMap(expandPreparation);
    const sourceNames = new Map<string, string>();
    if (previous.length > 1) {
      previous.forEach((id, index) => {
        const name = datasetsById.get(id)?.name;
        if (name) sourceNames.set(datasetLabel(index), name);
      });
    }
    // Prefer the names captured when the files were loaded, even after a rename or deletion.
    for (const part of expanded) {
      if (part.type !== 'tool-source' || part.state !== 'output-available' || !Array.isArray(part.output)) continue;
      for (const source of part.output) {
        const match = typeof source?.name === 'string' && /^([A-Z]+): (.+)$/.exec(source.name);
        if (match) sourceNames.set(match[1], match[2]);
      }
    }
    const parts = expanded.map((part) => {
      if (part.type !== 'tool-visualize' || part.state !== 'output-available') return part;
      const { input, output } = part;
      if (
        !input ||
        typeof input !== 'object' ||
        !('analysisId' in input) ||
        typeof input.analysisId !== 'string'
      )
        return part;

      const trace = traces.get(input.analysisId);
      if (!trace || !output || typeof output !== 'object') return part;
      return { ...part, output: { ...output, trace } };
    });
    return { ...message, parts, sourceNames };
  });
}
