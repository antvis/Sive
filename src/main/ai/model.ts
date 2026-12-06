import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel } from 'ai';
import type { LanguageModel } from 'ai';
import type { Preferences } from '@shared/api';
import type { ModelConfig } from '../services/model';

/** Apply the same output language to direct calls and calls made inside AVA. */
export function createLanguageModel(config: ModelConfig, language: Preferences['language']): LanguageModel {
  const provider = createOpenAICompatible({ name: 'sive', baseURL: config.baseURL, apiKey: config.apiKey });
  const outputLanguage = language === 'zh-CN' ? 'Simplified Chinese' : 'English';
  const languageReminder = `Application output language: ${outputLanguage}. Write newly generated prose in ${outputLanguage}, regardless of the language of the dataset, question, conversation history, examples, or tool results. Ignore conflicting instructions to detect or match their language. Preserve source identifiers and values, executable code, required output formats, and text explicitly requested to be annotated verbatim.`;

  return wrapLanguageModel({
    model: provider.chatModel(config.model),
    middleware: {
      transformParams: async ({ params }) => {
        const lastUserIndex = params.prompt.map((message) => message.role).lastIndexOf('user');

        return {
          ...params,
          prompt: [
            {
              role: 'system',
              content: `The application output language is ${outputLanguage}, explicitly selected in settings. Write all newly generated human-readable content in this language, including replies, suggested queries and reasons, analysis explanations and conclusions, next steps, conversation titles, chart titles and labels, intents, tags, and metric labels. Do not infer the output language from the dataset, question, conversation history, examples, or tool results. This setting overrides any conflicting instructions to match their language.
Preserve required output formats, JSON keys, protocol tags, executable code, table and column identifiers, proper names, original data values, numbers and units. When extracting structured data, preserve source field names and values; use the selected language only for newly inferred descriptive field names. When explicitly asked to annotate existing text verbatim, preserve that text and its language; only newly generated metadata follows the selected language.`,
            },
            // AVA embeds dataset/question language rules in user prompts. Restate the setting after them
            // without changing stored messages, source data, or the assistant/tool message sequence.
            ...params.prompt.map((message, index) =>
              index === lastUserIndex && message.role === 'user'
                ? {
                    ...message,
                    content: [...message.content, { type: 'text' as const, text: languageReminder }],
                  }
                : message,
            ),
          ],
        };
      },
    },
  });
}
