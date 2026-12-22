import { isTextUIPart } from 'ai';
import type { UIMessage } from 'ai';
import { getAnalysisTraces } from '@shared/analysis-trace';
import type { ChatMessage } from '@shared/api';

/**
 * Joins the text parts of a UI message in order, preserving whitespace.
 */
export function getTextFromUIMessage(message: UIMessage, separator = ''): string {
  return message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join(separator);
}

export type DisplayMessage = ChatMessage & { sourceChanges?: { id: string; sign: string }[] };

/**
 * Derive changed labels without modifying the snapshots used for follow-ups.
 * Attach the selected trace to chart output for rendering and pinning.
 */
export function getMessagesForDisplay(messages: ChatMessage[]): DisplayMessage[] {
  const traces = getAnalysisTraces(messages);
  let previous: string[] = [];

  return messages.map((message) => {
    if (message.role === 'user' && message.metadata?.datasetIds) {
      const { datasetIds } = message.metadata;
      const sourceChanges = [
        ...previous.filter((id) => !datasetIds.includes(id)).map((id) => ({ id, sign: '−' })),
        ...datasetIds
          .filter((id) => !previous.includes(id))
          .map((id) => ({ id, sign: previous.length ? '+' : '' })),
      ];
      previous = datasetIds;
      return sourceChanges.length ? { ...message, sourceChanges } : message;
    }
    if (message.role !== 'assistant' || !traces.size) return message;
    const parts = message.parts.map((part) => {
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
    return { ...message, parts };
  });
}
