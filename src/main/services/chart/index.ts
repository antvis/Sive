import { isDeepStrictEqual } from 'node:util';
import type { ChatMessage, Preferences, SnippetContent } from '@shared/api';
import {
  isOptimizableChart,
  type ApplyChartInput,
  type ChartPreview,
  type ChartSpec,
  type ChartTarget,
  type OptimizeChartInput,
} from '@shared/chart-optimization';
import { generateChartSpec } from '../../ai/completions';
import type { Repositories } from '../../db/repository';
import type { DBConnection } from '../../db/repository/db-connection';
import { i18n } from '../../util/i18n';
import type { ModelConfig } from '../model';
import { chartSpecSchema } from './schema';

function validateEdit(original: ChartSpec, edited: ChartSpec) {
  if (isDeepStrictEqual(original, edited)) throw new Error(i18n('errors.chart.unsupported'));
}

export class ChartService {
  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  private getChart({ messageId, toolCallId }: ChartTarget) {
    const message = this.repositories.messages.get(messageId);
    const part = message?.parts.find(
      (item) => item.type === 'tool-visualize' && item.toolCallId === toolCallId,
    );
    if (
      message?.role === 'assistant' &&
      part?.type === 'tool-visualize' &&
      part.state === 'output-available'
    ) {
      const content = part.output as SnippetContent | null;
      if (content?.spec && isOptimizableChart(content.spec))
        return { message, part, content, spec: content.spec };
    }
    throw new Error(i18n('errors.chart.unavailable'));
  }

  async optimize(
    input: OptimizeChartInput,
    model: ModelConfig,
    language: Preferences['language'],
  ): Promise<ChartPreview> {
    const { message, spec } = this.getChart(input);
    const result = chartSpecSchema.safeParse(
      await generateChartSpec(spec, input.instruction, model, language),
    );
    if (!result.success) throw new Error(i18n('errors.chart.invalid'));
    validateEdit(spec, result.data);
    return { version: message.updatedAt, spec: result.data };
  }

  apply(input: ApplyChartInput): ChatMessage {
    return this.database.write(() => {
      const { message, part, content, spec } = this.getChart(input);
      if (message.updatedAt !== input.version) throw new Error(i18n('errors.chart.stale'));
      validateEdit(spec, input.spec);
      const output = { ...content, spec: input.spec };
      const parts = message.parts.map((item) => (item === part ? { ...part, output } : item));
      this.repositories.messages.update(message.id, { parts });
      // Keep the old snapshot and free this call's unique save slot for the edited chart.
      this.repositories.snippets.detachChart(message.id, input.toolCallId);
      return { id: message.id, role: message.role, parts, metadata: { createdAt: message.createdAt } };
    });
  }
}
