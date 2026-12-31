import { dirname } from 'node:path';
import { AVA } from '@antv/ava';
import { convertToModelMessages, type UIMessageChunk } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { expect, it, vi } from 'vitest';
import { createAnalysisAgent, type AnalysisAgent } from '../../../src/main/ai';
import { generateConversationTitle } from '../../../src/main/ai/completions';
import { createHistoryBudget } from '../../../src/main/ai/history';
import { createTools } from '../../../src/main/ai/tools';
import { createRepositories } from '../../../src/main/db/repository';
import { DBConnection } from '../../../src/main/db/repository/db-connection';
import { registerIpc } from '../../../src/main/ipc';
import type { Services } from '../../../src/main/services';
import { AnalysisService } from '../../../src/main/services/analysis';
import { buildModelContext } from '../../../src/main/services/analysis/context';
import { ConversationService } from '../../../src/main/services/conversation';
import type { AnalysisToolOutput } from '../../../src/shared/analysis-trace';
import { DEFAULT_PREFERENCES, type ChatMessage } from '../../../src/shared/api';
import { createTestDb } from '../../helpers/db';

vi.mock('../../../src/main/ai', () => ({ createAnalysisAgent: vi.fn() }));
vi.mock('../../../src/main/ai/completions', () => ({ generateConversationTitle: vi.fn() }));
vi.mock('../../../src/main/menu', () => ({ updateApplicationMenu: vi.fn() }));
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));

const question = (...datasetIds: string[]): ChatMessage => ({
  id: `q-${datasetIds.join('-')}`,
  role: 'user',
  metadata: { createdAt: 'now', datasetIds },
  parts: [{ type: 'text', text: '继续' }],
});

function followUp(history: ChatMessage[], ...ids: string[]) {
  return buildModelContext(
    [...history, question(...ids)],
    ids.map((id) => ({ id, name: `${id}.csv` })),
  ).messages;
}

it('keeps the full thread but reuses tools only in the uninterrupted ordered selection', async () => {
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
          sourceContext: role === 'user' ? { datasetIds } : null,
          ...timestamps,
        });
      }
    }

    const history = analysis.getMessages('chat');
    expect(history[4].metadata?.datasetIds).toEqual(['b', 'a']);
    expect(history[5].metadata?.datasetIds).toBeUndefined();

    const toolIds = (messages: ChatMessage[]) => messages.filter((m) => m.parts.length > 1).map((m) => m.id);

    expect(followUp(history)).toHaveLength(11);
    expect(toolIds(followUp(history))).toEqual([]);
    expect(toolIds(followUp(history, 'a', 'b'))).toEqual([]);
    expect(toolIds(followUp(history, 'b'))).toEqual(['9']);
    expect(toolIds(followUp(history.slice(0, 8), 'a', 'b'))).toEqual(['7']);
    expect(toolIds(history)).toEqual(['1', '3', '5', '7', '9']);
    conversations.archive('chat');
    expect(conversations.listArchived()[0].id).toBe('chat');
  } finally {
    db.close();
  }
});

it('hands off analysis intent across source edits without replaying rows or tool IDs', async () => {
  const history: ChatMessage[] = [
    question('2015', '2016'),
    {
      id: 'answer',
      role: 'assistant',
      parts: [
        {
          type: 'tool-analyze',
          state: 'output-available',
          toolCallId: 'old-result',
          input: {},
          output: {
            result: { query: `按国家取幸福指数前十${'说明'.repeat(500)}仅限亚洲`, data: ['private-row'] },
          },
        },
        {
          type: 'tool-visualize',
          state: 'output-available',
          toolCallId: 'old-chart',
          input: {},
          output: { title: '年度趋势', spec: { type: 'line', data: ['private-chart-row'] } },
        },
      ],
    },
  ];
  const messages = await convertToModelMessages(followUp(history, '2015', '2016', '2017'));
  const context = JSON.stringify(messages);
  expect(context).toContain('按国家取幸福指数前十');
  expect(context).toContain('说明'.repeat(500));
  expect(context).toContain('仅限亚洲');
  expect(context).toContain('年度趋势 / line');
  expect(context).toContain('C: 2017.csv');
  expect(context).not.toMatch(/private-row|private-chart-row|old-result|old-chart/);
  expect(messages.at(-1)?.content).toEqual([{ type: 'text', text: '继续' }]);
  const reduced = JSON.stringify(followUp(history, '2016', '2017'));
  expect(reduced).toContain('已移除');
  expect(reduced).toContain('A: 2016.csv');
  expect(reduced).toContain('按国家取幸福指数前十');
  const retry: ChatMessage[] = [
    ...history,
    question('2015', '2016', '2017'),
    {
      id: 'failed',
      role: 'assistant',
      parts: [
        {
          type: 'tool-analyze',
          state: 'output-available',
          toolCallId: 'retry',
          input: {},
          output: { result: null },
        },
      ],
    },
  ];
  expect(JSON.stringify(followUp(retry, '2015', '2016', '2017'))).toContain('按国家取幸福指数前十');
  expect(JSON.stringify(followUp(retry, '2017', '2018'))).not.toContain('幸福指数');
  expect(JSON.stringify(followUp(history, '2018'))).not.toContain('幸福指数');
  expect(JSON.stringify(followUp([...history, question()], '2015'))).not.toContain('幸福指数');
});

it('resumes at the first uncovered question only within the same uninterrupted dataset scope', () => {
  const thread = [question('sales'), { ...question('sales'), id: 'next' }];
  const sources = [{ id: 'sales', name: 'sales.csv', updatedAt: 'v1' }];
  const save = vi.fn();
  const memory = { summary: 'Sales', partial: false };
  buildModelContext(thread, sources, undefined, save).memory.onSummary?.(memory, 1);
  const saved = save.mock.calls[0][0];
  const resumed = buildModelContext(thread, sources, saved);
  expect(resumed.messages.map((message) => message.id)).toEqual(['next-context', 'next']);
  expect(resumed.memory.previous).toEqual(memory);
  const edited = [{ ...sources[0], updatedAt: 'v2' }];
  expect(buildModelContext(thread, edited, saved).memory.previous).toBeUndefined();
  const switched = [...thread, question('other'), { ...question('sales'), id: 'back' }];
  expect(buildModelContext(switched, sources, saved).memory.previous).toBeUndefined();
});

const oversizedAnswer = 'x'.repeat(64 * 1024);

function summaryModel(text = 'Compare past sales using the corrected scope.') {
  return new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 5, text: 5, reasoning: 0 },
      },
      warnings: [],
    },
  });
}

it('counts the full active result against the history budget without clipping its rows', async () => {
  const model = summaryModel();
  const budget = createHistoryBudget(true, model);
  type Prompt = Parameters<typeof budget>[0]['prompt'];

  const user = (text: string): Prompt[number] => ({ role: 'user', content: [{ type: 'text', text }] });
  const answer = 'a'.repeat(30 * 1024) + 'corrected scope' + 'b'.repeat(30 * 1024);
  const chart = { toolCallId: 'chart', toolName: 'visualize' };
  const spec = { type: 'line', axisYTitle: 'Revenue', data: ['private-chart-row'] };
  const prompt: Prompt = [
    user('earlier question'),
    { role: 'assistant', content: [{ type: 'tool-call', ...chart, input: { analysisId: 'prior' } }] },
    {
      role: 'tool',
      content: [{ type: 'tool-result', ...chart, output: { type: 'json', value: { title: 'Sales', spec } } }],
    },
    { role: 'assistant', content: [{ type: 'text', text: answer }] },
    user('mapping'),
    user('sales'),
  ];
  expect(await budget({ prompt })).toBe(prompt);
  expect(model.doGenerateCalls).toHaveLength(0);
  const data = Array.from({ length: 20 }, (_, i) => ({ i, value: 'x'.repeat(800) }));
  const result = { data, query: 'sales', text: 'Sales figures', schema: [] };
  const call = { toolCallId: 'sales', toolName: 'analyze' };
  const active: Prompt = [
    { role: 'assistant', content: [{ type: 'tool-call', ...call, input: { query: 'sales' } }] },
    {
      role: 'tool',
      content: [
        { type: 'tool-result', ...call, output: { type: 'json', value: { analysisId: 'sales', result } } },
      ],
    },
  ];
  const output = await budget({ prompt: [...prompt, ...active] });
  expect(model.doGenerateCalls).toHaveLength(1);
  const request = JSON.stringify(model.doGenerateCalls[0].prompt);
  expect(request).toContain(answer);
  expect(request).toContain('Revenue');
  expect(request).not.toContain('private-chart-row');
  expect(request).not.toContain(data[0].value);
  expect(output.slice(-2)).toEqual(active);
  expect(JSON.stringify(output)).not.toContain(answer);
});

it('checks the 8 KiB summary limit including UTF-8 message framing before advancing', async () => {
  const onSummary = vi.fn();
  const prompt: Parameters<ReturnType<typeof createHistoryBudget>>[0]['prompt'] = [
    { role: 'user', content: [{ type: 'text', text: 'sales' }] },
    { role: 'assistant', content: [{ type: 'text', text: oversizedAnswer }] },
    { role: 'user', content: [{ type: 'text', text: 'compare' }] },
  ];
  const summary = '中'.repeat(1200);
  const budget = createHistoryBudget(false, summaryModel(summary), { onSummary });
  await budget({ prompt });
  expect(onSummary).toHaveBeenCalledWith({ summary, partial: false }, 1);

  // 8190 bytes before the message wrapper.
  const overLimit = createHistoryBudget(false, summaryModel('中'.repeat(2730)), { onSummary });
  expect(await overLimit({ prompt })).toBe(prompt);
  expect(onSummary).toHaveBeenCalledTimes(1);
});

it('summarizes past tool results once without replaying covered messages', async () => {
  const model = summaryModel();
  const budget = createHistoryBudget(true, model);
  type Prompt = Parameters<typeof budget>[0]['prompt'];

  const user = (text: string): Prompt[number] => ({ role: 'user', content: [{ type: 'text', text }] });
  const system = { role: 'system', content: 'instructions' } as const;
  const active = [user('source mapping'), user('current question')];
  const prompt: Prompt = [system];
  for (let i = 0; i < 40; i++) {
    const toolCallId = `call-${i}`;
    const query = `Sales ${i}`;
    prompt.push(
      user(query),
      {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId, toolName: 'analyze', input: { query } }],
      },
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolName: 'analyze',
            toolCallId,
            output: {
              type: 'json',
              value: {
                analysisId: toolCallId,
                result: { query, text: 'sales conclusion', data: ['x'.repeat(2000)], schema: [] },
              },
            },
          },
        ],
      },
    );
  }
  prompt.push(...active);
  const first = await budget({ prompt });
  expect(model.doGenerateCalls).toHaveLength(1);
  const input = JSON.stringify(model.doGenerateCalls[0].prompt);
  expect(input).toContain('current question');
  expect(input).toContain('Sales 0');
  expect(input).toContain('Sales 39');
  expect(input).toContain('sales conclusion');
  expect(input).not.toMatch(/call-0|xxxxxxxx|source mapping/);
  expect(JSON.stringify(first)).toContain('Compare past sales using the corrected scope.');
  expect(first[0]).toBe(system);
  expect(first.slice(-2)).toEqual(active);
  expect(JSON.stringify(first)).toContain('历史摘要');
  expect(first).toHaveLength(4);
  const step = { role: 'assistant' as const, content: [{ type: 'text' as const, text: 'more' }] };
  expect(await budget({ prompt: [...prompt, step] })).toEqual([...first, step]);
  expect(model.doGenerateCalls).toHaveLength(1);
});

it('marks incomplete context when only part of a single large turn can be summarized', async () => {
  const model = summaryModel();
  const budget = createHistoryBudget(false, model);
  const longAnswer = Array.from({ length: 40 }, () => ({ type: 'text' as const, text: 'x'.repeat(2000) }));
  const chat = await budget({
    prompt: [
      { role: 'user', content: [{ type: 'text', text: 'original scope' }] },
      { role: 'assistant', content: [...longAnswer, { type: 'text', text: 'scope corrected' }] },
      { role: 'user', content: [{ type: 'text', text: 'compare again' }] },
    ],
  });
  const request = JSON.stringify(model.doGenerateCalls[0].prompt);
  expect(request).toContain('original scope');
  expect(request).toContain('scope corrected');
  expect(request).toContain('compare again');
  expect(JSON.stringify(chat)).toContain('Compare past sales using the corrected scope.');
  expect(JSON.stringify(chat)).toContain('部分历史已省略');
});

it('advances only through the contiguous prefix that fits the summary request', async () => {
  const model = summaryModel();
  const onSummary = vi.fn();
  const budget = createHistoryBudget(false, model, { onSummary });
  const prompt: Parameters<typeof budget>[0]['prompt'] = [];
  for (let i = 0; i < 10; i++) {
    prompt.push(
      { role: 'user', content: [{ type: 'text', text: `turn-${i}` }] },
      { role: 'assistant', content: [{ type: 'text', text: '中'.repeat(2400) }] },
    );
  }
  prompt.push({ role: 'user', content: [{ type: 'text', text: 'next' }] });
  const output = await budget({ prompt });
  const covered = onSummary.mock.calls[0][1];
  expect(covered).toBeGreaterThan(0);
  expect(covered).toBeLessThan(10);
  expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain('turn-0');
  expect(JSON.stringify(model.doGenerateCalls[0].prompt)).not.toContain(`turn-${covered}`);
  expect(output.slice(1)).toEqual(prompt.slice(covered * 2));
});

it('passes the original prompt through after a failed summary without retrying', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('Offline');
    },
  });
  const budget = createHistoryBudget(true, model);
  type Prompt = Parameters<typeof budget>[0]['prompt'];

  const user = (text: string): Prompt[number] => ({ role: 'user', content: [{ type: 'text', text }] });
  const history: Prompt = [
    user('说明'.repeat(250) + '只统计华东'),
    { role: 'assistant', content: [{ type: 'text', text: oversizedAnswer }] },
  ];
  const active: Prompt = [user('mapping'), user('继续比较')];
  const delta = [...history, ...active];
  expect(await budget({ prompt: delta })).toBe(delta);
  expect(await budget({ prompt: delta })).toBe(delta);
  expect(model.doGenerateCalls).toHaveLength(1);
  const onSummary = vi.fn();
  const retry = createHistoryBudget(true, model, {
    previous: { summary: 'existing', partial: false },
    onSummary,
  });
  const output = await retry({ prompt: delta });
  expect(JSON.stringify(output[0])).toContain('existing');
  expect(output.slice(1)).toEqual(delta);
  expect(onSummary).not.toHaveBeenCalled();
});

it('propagates cancellation during summary generation', async () => {
  const controller = new AbortController();
  const model = new MockLanguageModelV4({
    doGenerate: async ({ abortSignal }) => {
      controller.abort(new Error('cancelled'));
      throw abortSignal?.reason;
    },
  });
  const budget = createHistoryBudget(false, model);
  await expect(
    budget({
      prompt: [
        { role: 'user', content: [{ type: 'text', text: 'earlier question' }] },
        { role: 'assistant', content: [{ type: 'text', text: oversizedAnswer }] },
        { role: 'user', content: [{ type: 'text', text: 'follow up' }] },
      ],
      abortSignal: controller.signal,
    }),
  ).rejects.toThrow('cancelled');
});

it('captures field bindings during visualization and keeps them out of the rendered chart and tool reply', async () => {
  const fields = { category: 'country', value: 'score' };
  const spec = {
    type: 'column' as const,
    data: [
      { category: 'B', value: 2 },
      { category: 'A', value: 1 },
    ],
  };
  const answers = [
    'column',
    JSON.stringify({ ...spec, sourceFields: fields }),
    JSON.stringify({ intent: 'Sales', title: 'Sales', tags: [], summary: 'Sales', metrics: [] }),
  ];
  const model = new MockLanguageModelV4({
    doGenerate: (params) => summaryModel(answers.shift()).doGenerate(params),
  });
  const ava = new AVA({ llm: { model } });
  const data = [
    { country: 'A', score: 1, rank: 1 },
    { country: 'B', score: 2, rank: 2 },
  ];
  const result = { query: 'Sales?', sql: 'SELECT * FROM data', data, schema: [], text: 'Sales' };
  const { visualize } = createTools(
    ava,
    [
      {
        id: 'sales',
        name: 'Sales',
        sourceType: 'json',
        sourceConfig: { type: 'json', options: { data } },
        schema: { models: [] },
        profile: { models: [] },
        semantic: {},
      },
    ],
    model,
    'en-US',
  );
  const input = { analysisId: 'analysis' };
  try {
    const output = await visualize.execute(input, {
      toolCallId: 'chart',
      messages: [
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolName: 'analyze',
              toolCallId: input.analysisId,
              output: { type: 'json', value: { result } },
            },
          ],
        },
      ],
    });
    if (!output || Symbol.asyncIterator in output) throw new Error('Expected a chart');
    expect(model.doGenerateCalls).toHaveLength(3);
    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('sourceFields');
    expect(output.chartSource).toEqual({ sql: result.sql, fields });
    expect(output.spec).toEqual(spec);
    const reply = await visualize.toModelOutput!({ input, output, toolCallId: 'chart' });
    expect(JSON.stringify(reply)).not.toMatch(/chartSource|sourceFields|SELECT/);
  } finally {
    await ava.dispose();
  }
});

it('retries incomplete preparation and reuses only a fully prepared dataset', async () => {
  const model = new MockLanguageModelV4();
  const ava = new AVA({ llm: { model } });
  const tools = createTools(
    ava,
    [
      {
        id: 'sales',
        name: 'Sales',
        sourceType: 'json',
        sourceConfig: { type: 'json', options: { data: [{ amount: 10 }] } },
        schema: { models: [] },
        profile: { models: [] },
        semantic: { description: 'Amounts are in cents' },
      },
    ],
    model,
    'en-US',
  );

  const run = async () => {
    const stream = tools.analyze.execute(
      { query: 'Sales?' },
      { toolCallId: 'analysis', messages: [], context: { strategy: { type: 'direct' } } },
    );
    if (!(Symbol.asyncIterator in stream)) throw new Error('Expected streaming analysis');
    return Array.fromAsync(stream);
  };

  try {
    expect(Object.keys(tools).sort()).toEqual(['analyze', 'visualize']);
    const profile = vi.spyOn(ava, 'profile').mockRejectedValueOnce(new Error('Profile failed'));
    const analyze = vi
      .spyOn(ava, 'analyze')
      .mockResolvedValue({ query: 'Sales?', text: '', data: [], schema: [] });
    expect((await run()).at(-1)).toMatchObject({ result: null, trace: { status: 'failed' } });
    expect(analyze).not.toHaveBeenCalled();

    const retry = await run();
    expect(retry.at(-1)?.preparation?.map((step) => step.name)).toEqual([
      'source',
      'schema',
      'profile',
      'semantic',
    ]);
    expect((await ava.semantic()).models?.[0].description).toBe('Amounts are in cents');
    expect(await run()).toHaveLength(1);
    expect(profile).toHaveBeenCalledTimes(2);
    expect(analyze).toHaveBeenCalledTimes(2);
  } finally {
    await ava.dispose();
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
    const message = repos.messages.listByConversationId('chat')[0];
    expect(message.sourceContext).toEqual({ datasetIds: [] });
    expect(message.analysisOptions).toEqual({ model: 'test' });
    expect(service.getMessages('chat')[0].metadata?.datasetIds).toEqual([]);
  } finally {
    db.close();
  }
});

async function conversationFixture(
  onStream?: (input: Parameters<AnalysisAgent['stream']>[0]) => Promise<void>,
) {
  const db = await createTestDb();
  const repos = createRepositories(db.database);
  const analysis = new AnalysisService(db.database, repos);
  const conversation = new ConversationService(db.database, repos);
  const update: Pick<Services['update'], 'onUpdateAvailable'> = { onUpdateAvailable: vi.fn() };
  const dispose = vi.fn(async () => {});
  const create = vi.mocked(createAnalysisAgent).mockClear();
  create.mockImplementation(async () => ({
    dispose,
    async stream(input) {
      await onStream?.(input);
      return new ReadableStream({ start: (controller) => controller.close() });
    },
  }));
  vi.mocked(ipcMain.handle).mockClear();
  registerIpc({ analysis, conversation, update } as Services, {
    open: vi.fn(),
    close: vi.fn(),
  });
  const handlers = Object.fromEntries(vi.mocked(ipcMain.handle).mock.calls);

  const invoke = (channel: string, value: string | string[]) =>
    handlers[channel]({} as IpcMainInvokeEvent, value);

  const ask = (chatId: string, id = chatId) => {
    const done = Promise.withResolvers<void>();
    analysis.start(
      { chatId, datasetIds: [], strategy: { type: 'direct' }, message: { ...question(), id } },
      { baseURL: 'https://example.com', model: 'test' },
      DEFAULT_PREFERENCES,
      (chunk) => {
        if (chunk === null) done.resolve();
      },
    );
    return done.promise;
  };
  return { db, repos, conversation, invoke, ask, create, dispose };
}

it('persists and advances a summary only on completed replies, without replacing original messages', async () => {
  const model = summaryModel();
  const prompts: string[] = [];
  const { db, repos, ask, conversation } = await conversationFixture(async ({ messages, memory, onEnd }) => {
    const id = messages.at(-1)!.id;
    const budget = createHistoryBudget(false, model, memory);
    const prompt: Parameters<typeof budget>[0]['prompt'] = messages.map((message) => ({
      role: message.role === 'user' ? 'user' : 'assistant',
      content: message.parts
        .filter((part) => part.type === 'text')
        .map(({ text }) => ({ type: 'text', text })),
    }));
    prompts.push(JSON.stringify(await budget({ prompt })));
    const text = `answer-${id}` + (id === 'first' || id === 'third' ? oversizedAnswer : '');
    await onEnd({
      messages: [],
      isContinuation: false,
      isAborted: id === 'cancelled',
      outcome: { status: 'completed' },
      responseMessage: { id: `reply-${id}`, role: 'assistant', parts: [{ type: 'text', text }] },
    });
  });
  try {
    await ask('chat', 'first');
    expect(repos.conversations.getSummary('chat')).toBeUndefined();
    await ask('chat', 'second');
    const saved = repos.conversations.getSummary('chat');
    expect(saved).toMatchObject({ resumeMessageId: 'second', partial: false });
    const reopened = await DBConnection.connect(dirname(db.database.connection.$client.name));
    try {
      expect(createRepositories(reopened).conversations.getSummary('chat')).toEqual(saved);
    } finally {
      reopened.close();
    }
    await ask('chat', 'third');
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(prompts[2]).toContain(saved!.summary);
    expect(prompts[2]).toContain('answer-second');
    expect(prompts[2]).not.toContain('answer-first');
    await ask('chat', 'cancelled');
    expect(repos.conversations.getSummary('chat')).toEqual(saved);
    await ask('chat', 'fourth');
    const merge = JSON.stringify(model.doGenerateCalls.at(-1)?.prompt);
    expect(merge).toContain(saved!.summary);
    expect(merge).toContain('answer-second');
    expect(merge).not.toContain('answer-third');
    expect(merge).not.toContain('answer-first');
    expect(prompts.at(-1)).toContain('answer-third' + oversizedAnswer);
    expect(repos.conversations.getSummary('chat')?.resumeMessageId).toBe('third');
    await ask('chat', 'fifth');
    const next = JSON.stringify(model.doGenerateCalls.at(-1)?.prompt);
    expect(next).toContain('answer-third' + oversizedAnswer);
    expect(next).not.toContain('answer-second');
    expect(repos.conversations.getSummary('chat')?.resumeMessageId).toBe('cancelled');
    const originals = repos.messages.listByConversationId('chat');
    expect(originals).toHaveLength(11);
    expect(JSON.stringify(originals)).not.toContain(saved!.summary);
    conversation.archive('chat');
    conversation.purge(['chat']);
    expect(repos.conversations.getSummary('chat')).toBeUndefined();
  } finally {
    db.close();
  }
});

it('evicts only archived agents and recreates them on the next turn after restore', async () => {
  const { db, invoke, ask, create, dispose } = await conversationFixture();
  try {
    await ask('a');
    await ask('b');
    await invoke('conversationArchive', 'a');
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(() => ask('a', 'late')).toThrow();
    await invoke('conversationRestore', 'a');
    await ask('b', 'second-b');
    expect(create).toHaveBeenCalledTimes(2);
    await ask('a', 'second-a');
    expect(create).toHaveBeenCalledTimes(3);
  } finally {
    db.close();
  }
});

it('evicts a batch of cached agents only after purge commits', async () => {
  const { db, conversation, invoke, ask, dispose } = await conversationFixture();
  try {
    await ask('a');
    await ask('b');
    // Bypass archive IPC to exercise purge with agents still cached.
    conversation.archive('a');
    await expect(invoke('conversationPurge', ['a', 'b'])).rejects.toThrow();
    expect(dispose).not.toHaveBeenCalled();
    conversation.archive('b');
    await invoke('conversationPurge', ['a', 'b']);
    expect(dispose).toHaveBeenCalledTimes(2);
  } finally {
    db.close();
  }
});

it.each([false, true])('releases an active agent only after streaming ends (purge: %s)', async (purge) => {
  const started = Promise.withResolvers<AbortSignal>();
  const finish = Promise.withResolvers<void>();
  const { db, repos, invoke, ask, dispose } = await conversationFixture(async ({ abortSignal, onEnd }) => {
    started.resolve(abortSignal);
    await finish.promise;
    await onEnd({
      messages: [],
      isContinuation: false,
      isAborted: abortSignal.aborted,
      outcome: { status: 'completed' },
      responseMessage: {
        id: 'reply',
        role: 'assistant',
        parts: [
          {
            type: 'tool-analyze',
            toolCallId: 'analysis',
            state: 'output-available',
            input: {},
            output: { result: null, trace: {} },
          },
        ],
      },
    });
  });
  try {
    const done = ask('chat');
    const signal = await started.promise;
    await invoke('conversationArchive', 'chat');
    if (purge) await invoke('conversationPurge', ['chat']);
    expect(dispose).not.toHaveBeenCalled();
    finish.resolve();
    await done;
    expect(signal.aborted).toBe(purge);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(repos.messages.listByConversationId('chat')).toHaveLength(purge ? 0 : 2);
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
      stream: async () => ReadableStream.from([{ ...toolResult, preliminary: true }, toolResult, reply]),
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
    const saved = repositories.messages.listByConversationId('chat')[0];
    expect(saved.sourceContext).toEqual({ datasetIds: [dataset.id] });
    expect(saved.analysisOptions).toEqual({ model: 'test', strategy });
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
