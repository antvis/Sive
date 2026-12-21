import type { UIMessageChunk } from 'ai';
import { expect, it, vi } from 'vitest';
import { createAnalysisAgent } from '../../../src/main/ai';
import { generateConversationTitle } from '../../../src/main/ai/completions';
import { createRepositories } from '../../../src/main/db/repository';
import { AnalysisService } from '../../../src/main/services/analysis';
import { ConversationService } from '../../../src/main/services/conversation';
import type { AnalysisToolOutput } from '../../../src/shared/analysis-trace';
import { DEFAULT_PREFERENCES } from '../../../src/shared/api';
import { createTestDb } from '../../helpers/db';

vi.mock('../../../src/main/ai', () => ({ createAnalysisAgent: vi.fn() }));
vi.mock('../../../src/main/ai/completions', () => ({ generateConversationTitle: vi.fn() }));
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));

it('keeps the full thread but scopes replies to the ordered selection across turns', async () => {
  const db = await createTestDb();
  try {
    const repos = createRepositories(db.database);
    const analysis = new AnalysisService(db.database, repos);
    const conversations = new ConversationService(db.database, repos);
    const timestamps = { createdAt: 'created', updatedAt: 'updated' };
    repos.conversations.insert({ id: 'chat', title: 'Sales', ...timestamps });
    let sequence = 0;
    for (const datasetIds of [['a'], ['a', 'b'], ['b', 'a'], ['a', 'b'], ['b']]) {
      for (const role of ['user', 'assistant'] as const) {
        repos.messages.insert({
          id: String(sequence),
          conversationId: 'chat',
          sequence: sequence++,
          role,
          parts:
            role === 'user'
              ? [{ type: 'text', text: 'question' }]
              : [
                  { type: 'text', text: 'reply' },
                  {
                    type: 'tool-schema',
                    toolCallId: String(sequence),
                    state: 'output-available',
                    input: {},
                    output: {},
                  },
                ],
          analysisOptions: role === 'user' ? { datasetIds } : {},
          ...timestamps,
        });
      }
    }

    const toolIds = (selection?: string[]) =>
      analysis
        .getMessages('chat', selection)
        .filter((m) => m.parts.length > 1)
        .map((m) => m.id);
    expect(analysis.getMessages('chat', [])).toHaveLength(10);
    expect(toolIds()).toEqual(['1', '3', '5', '7', '9']);
    expect(toolIds([])).toEqual([]);
    expect(toolIds(['a', 'b'])).toEqual(['3', '7']);
    expect(toolIds(['b'])).toEqual(['9']);
    conversations.archive('chat');
    expect(conversations.listArchived()[0].id).toBe('chat');
  } finally {
    db.close();
  }
});

it('starts without data and saves an explicit empty selection', async () => {
  const db = await createTestDb();
  try {
    const repos = createRepositories(db.database);
    const service = new AnalysisService(db.database, repos);
    vi.mocked(createAnalysisAgent).mockResolvedValue({
      stream: async () => ReadableStream.from([]),
      dispose: async () => {},
    });
    vi.mocked(generateConversationTitle).mockResolvedValue('Chat');
    const done = Promise.withResolvers<void>();
    await service.start(
      {
        chatId: 'chat',
        datasetIds: [],
        strategy: { type: 'direct' },
        message: { id: 'q', role: 'user', parts: [{ type: 'text', text: 'hello' }] },
      },
      { baseURL: 'https://example.com', model: 'test' },
      DEFAULT_PREFERENCES,
      (chunk) => {
        if (chunk === null) done.resolve();
      },
    );
    await done.promise;
    expect(createAnalysisAgent).toHaveBeenLastCalledWith(expect.objectContaining({ datasets: [] }));
    expect(repos.messages.listByConversationId('chat')[0].analysisOptions).toEqual({
      model: 'test',
      datasetIds: [],
    });
  } finally {
    db.close();
  }
});

it.each(
  (['zh-CN', 'en-US'] as const).flatMap((language) =>
    [undefined, '新建分析', 'New analysis'].map((title) => ({ language, title })),
  ),
)('uses $language for titles and agents with initial title $title', async ({ language, title }) => {
  vi.mocked(createAnalysisAgent).mockClear();
  vi.mocked(generateConversationTitle).mockClear();
  const testDb = await createTestDb();
  try {
    const repositories = createRepositories(testDb.database);
    const now = new Date().toISOString();
    const dataset = repositories.datasets.insert({
      id: 'sales',
      name: '销量',
      sourceType: 'csv',
      sourceConfig: { type: 'csv', options: { path: 'https://example.com/sales.csv' } },
      schema: { models: [] },
      profile: { models: [] },
      semantic: {},
      createdAt: now,
      updatedAt: now,
    });
    const query = '销量是多少？';
    if (title) {
      repositories.conversations.insert({
        id: 'chat',
        title,
        createdAt: now,
        updatedAt: now,
      });
    }
    const strategy = { type: 'direct' } as const;
    const output: AnalysisToolOutput = {
      result: { query, text: '销量为 10。', data: [], schema: [] },
      trace: {
        toolCallId: 'analysis',
        query,
        strategy,
        start: { datasetId: dataset.id },
        status: 'completed',
        steps: [],
      },
    };
    const toolResult = {
      type: 'tool-output-available',
      toolCallId: output.trace.toolCallId,
      output,
    } as const;
    const reply = { type: 'text-delta', id: 'reply', delta: '销量为 10。' } as const;
    const dispose = vi.fn(async () => {});
    vi.mocked(createAnalysisAgent).mockResolvedValue({
      stream: async () => ReadableStream.from([toolResult, reply]),
      dispose,
    });
    const service = new AnalysisService(testDb.database, repositories);
    const chunks: (UIMessageChunk | null)[] = [];
    const generatedTitle = Promise.withResolvers<string>();
    const analysisFinished = Promise.withResolvers<void>();
    vi.mocked(generateConversationTitle).mockReturnValue(generatedTitle.promise);

    const titleUpdate = service.start(
      {
        chatId: 'chat',
        datasetIds: [dataset.id],
        strategy,
        message: { id: 'user', role: 'user', parts: [{ type: 'text', text: query }] },
      },
      { baseURL: 'https://example.com', model: 'test' },
      { ...DEFAULT_PREFERENCES, language },
      (chunk) => {
        chunks.push(chunk);
        if (chunk === null) analysisFinished.resolve();
      },
    );
    await analysisFinished.promise;
    expect(chunks).toEqual([toolResult, reply, null]);
    expect(repositories.conversations.get('chat')?.title).toBe(query);
    expect(createAnalysisAgent).toHaveBeenCalledWith(expect.objectContaining({ language }));
    expect(generateConversationTitle).toHaveBeenCalledWith(
      query,
      { baseURL: 'https://example.com', model: 'test' },
      language,
    );

    generatedTitle.resolve('🔍 销量查询');
    await expect(titleUpdate).resolves.toBe(true);
    expect(repositories.conversations.get('chat')?.title).toBe('🔍 销量查询');

    const nextTurn = async (id: string, nextLanguage: 'zh-CN' | 'en-US') => {
      const finished = Promise.withResolvers<void>();
      service.start(
        {
          chatId: 'chat',
          datasetIds: [dataset.id],
          strategy,
          message: { id, role: 'user', parts: [{ type: 'text', text: query }] },
        },
        { baseURL: 'https://example.com', model: 'test' },
        { ...DEFAULT_PREFERENCES, language: nextLanguage },
        (chunk) => {
          if (chunk === null) finished.resolve();
        },
      );
      await finished.promise;
    };

    await nextTurn('same-language', language);
    expect(createAnalysisAgent).toHaveBeenCalledTimes(1);
    expect(dispose).not.toHaveBeenCalled();

    const nextLanguage = language === 'zh-CN' ? 'en-US' : 'zh-CN';
    await nextTurn('changed-language', nextLanguage);
    expect(createAnalysisAgent).toHaveBeenCalledTimes(2);
    expect(createAnalysisAgent).toHaveBeenLastCalledWith(expect.objectContaining({ language: nextLanguage }));
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(generateConversationTitle).toHaveBeenCalledTimes(1);
  } finally {
    testDb.close();
  }
});
