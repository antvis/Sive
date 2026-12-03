import { randomUUID } from 'node:crypto';
import { getAnalysisTraces } from '@shared/analysis-trace';
import type { SnippetSaveInput, SnippetUpdateInput } from '@shared/schema';
import { i18n } from '../../util/i18n';
import type { Repositories } from '../../db/repository';
import type { DBConnection } from '../../db/repository/db-connection';
import { required } from '../../util/assert';

export class SnippetService {
  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  list() {
    return this.repositories.snippets.list();
  }

  save(input: SnippetSaveInput) {
    return this.database.write(() => {
      const message = required(
        this.repositories.messages.get(input.messageId),
        i18n('errors.snippet.messageNotFound'),
      );
      const existing = this.repositories.snippets.getByMessageId(input.messageId);
      if (existing) return existing;

      const analysisId = input.trace?.toolCallId;
      const trace = analysisId
        ? (getAnalysisTraces(this.repositories.messages.listByConversationId(message.conversationId)).get(
            analysisId,
          ) ?? null)
        : null;
      const now = new Date().toISOString();
      return this.repositories.snippets.insert({
        id: randomUUID(),
        messageId: input.messageId,
        trace,
        question: input.question,
        intent: input.intent,
        title: input.title,
        summary: input.summary,
        spec: input.spec,
        tags: input.tags,
        metrics: input.metrics,
        templateId: 'default',
        createdAt: now,
        updatedAt: now,
      });
    });
  }

  update(messageId: string, input: SnippetUpdateInput) {
    this.database.write(() => {
      const snippet = required(
        this.repositories.snippets.getByMessageId(messageId),
        i18n('errors.snippet.notFound'),
      );
      const title = input.title?.trim();
      if (title === '') throw new Error(i18n('errors.snippetTitleRequired'));
      this.repositories.snippets.update(snippet.id, {
        title,
        summary: input.summary?.trim(),
        templateId: input.templateId,
        themeId: input.themeId,
      });
    });
  }

  remove(messageId: string) {
    this.database.write(() => {
      const snippet = this.repositories.snippets.getByMessageId(messageId);
      if (snippet) this.repositories.snippets.remove(snippet.id);
    });
  }
}
