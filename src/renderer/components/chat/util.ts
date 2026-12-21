import { isTextUIPart } from 'ai';
import type { UIMessage } from 'ai';
import { getAnalysisTraces } from '@shared/analysis-trace';
import { sameDatasetSelection } from '@shared/dataSource';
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

/**
 * Show sources only when the ordered selection changes. Keep the original snapshots for follow-ups.
 * Attach the selected trace to chart output for rendering and pinning.
 */
export function getMessagesForDisplay(messages: ChatMessage[]): ChatMessage[] {
  const traces = getAnalysisTraces(messages);
  let previous: string[] = [];

  return messages.map((message) => {
    if (message.role === 'user' && message.metadata?.datasetIds) {
      const { datasetIds, ...metadata } = message.metadata;
      if (sameDatasetSelection(datasetIds, previous)) {
        return { ...message, metadata };
      }
      previous = datasetIds;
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
