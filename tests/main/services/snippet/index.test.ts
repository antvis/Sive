import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AnalysisToolOutput, AnalysisTrace } from '../../../../src/shared/analysis-trace';
import type { SnippetSaveInput } from '../../../../src/shared/schema';
import { createRepositories } from '../../../../src/main/db/repository';
import { setLocale } from '../../../../src/main/util/i18n';
import { ConversationService } from '../../../../src/main/services/conversation';
import { SnippetService } from '../../../../src/main/services/snippet';
import { createTestDb } from '../../../helpers/db';

const trace: AnalysisTrace = {
  toolCallId: 'analysis-1',
  query: '按月统计销售额',
  strategy: { type: 'direct' },
  start: { datasetId: 'sales' },
  status: 'completed',
  steps: [
    {
      id: 'step-1',
      kind: 'step',
      status: 'completed',
      atMs: 0,
      index: 0,
      parentStepIds: [],
      operations: [{ id: 'query-1', kind: 'query', status: 'completed', atMs: 1 }],
    },
  ],
};
const analysisOutput: AnalysisToolOutput = {
  result: { query: trace.query, text: '销售额为 120 万元。', data: [], schema: [] },
  trace,
};

const input = {
  messageId: 'message-1',
  toolCallId: 'visualize-1',
  trace,
  question: '对比前5个月的销售额',
  intent: '趋势观察',
  title: '月度[销售额](metric_name)',
  summary: '销售额为 [120万元](metric_value)。',
  spec: { type: 'column', title: '月度销售额', data: [{ category: '一月', value: 120 }] },
  tags: ['月度'],
  metrics: [{ label: '一月销售额', value: '120', unit: '万元' }],
} satisfies SnippetSaveInput;

describe('SnippetService', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;
  let service: SnippetService;

  beforeEach(async () => {
    setLocale('zh-CN');
    testDb = await createTestDb();
    const repositories = createRepositories(testDb.database);
    const now = new Date().toISOString();
    repositories.messages.insert({
      id: 'analysis-message',
      conversationId: 'conversation-1',
      sequence: 0,
      role: 'assistant',
      parts: [
        {
          type: 'tool-analyze',
          toolCallId: trace.toolCallId,
          state: 'output-available',
          input: { query: trace.query },
          output: analysisOutput,
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
    repositories.messages.insert({
      id: input.messageId,
      conversationId: 'conversation-1',
      sequence: 1,
      role: 'assistant',
      parts: [
        {
          type: 'tool-analyze',
          toolCallId: 'analysis-2',
          state: 'output-available',
          input: { query: '总销售额' },
          output: { ...analysisOutput, trace: { ...trace, toolCallId: 'analysis-2' } },
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
    service = new SnippetService(testDb.database, repositories);
  });

  afterEach(() => testDb.close());

  it('persists the selected analysis trace from an earlier message and saves each chart once', () => {
    const saved = service.save({ ...input, trace: { ...trace, query: '替换来源查询' } });
    expect(saved).toMatchObject({ ...input, templateId: 'default', themeId: null });
    expect(service.list()).toEqual([saved]);
    expect(service.save({ ...input, title: '另一个标题' })).toEqual(saved);
  });

  it('saves, edits and removes charts from the same analysis and message independently', () => {
    const first = service.save(input);
    const other = { ...input, toolCallId: 'visualize-2', spec: '收入为 [120万元](metric_value)。' };
    const second = service.save(other);
    expect(second.id).not.toBe(first.id);
    expect(service.save(other)).toEqual(second);
    expect(service.list()).toHaveLength(2);

    service.update(second.id, { title: 'renamed', templateId: 'pop' });
    expect(service.save(other)).toMatchObject({ id: second.id, title: 'renamed', templateId: 'pop' });
    service.remove(second.id);
    expect(service.list()).toEqual([first]);
    expect(service.save(other).id).not.toBe(second.id);
    expect(service.list()).toHaveLength(2);
  });

  it('purges all saved charts when their archived conversation is deleted', () => {
    const repositories = createRepositories(testDb.database);
    const first = service.save(input);
    service.save({ ...input, toolCallId: 'visualize-2' });
    repositories.conversations.insert({
      id: 'conversation-1',
      datasetId: 'sales',
      title: 'Sales',
      createdAt: first.createdAt,
      updatedAt: first.updatedAt,
      archivedAt: first.updatedAt,
    });
    new ConversationService(testDb.database, repositories).purge(['conversation-1']);
    expect(service.list()).toEqual([]);
  });

  it('edits T8 text without changing the question, intent, tags or chart', () => {
    const saved = service.save(input);
    const edits = { title: '我的[销售额](metric_name)', summary: '收入为 [100万元](metric_value)。' };
    service.update(saved.id, { title: edits.title });
    expect(service.list()[0]).toEqual({ ...saved, title: edits.title, updatedAt: expect.any(String) });
    service.update(saved.id, { summary: edits.summary });
    expect(service.list()[0]).toEqual({ ...saved, ...edits, updatedAt: expect.any(String) });
  });

  it('updates the layout and theme independently without changing snippet content', () => {
    const saved = service.save(input);
    const updated = { ...saved, updatedAt: expect.any(String) };

    service.update(saved.id, { themeId: 'midnight' });
    expect(service.list()[0]).toEqual({ ...updated, themeId: 'midnight' });

    service.update(saved.id, { templateId: 'pop' });
    expect(service.list()[0]).toEqual({ ...updated, templateId: 'pop', themeId: 'midnight' });

    service.update(saved.id, { themeId: null });
    expect(service.list()[0]).toEqual({ ...updated, templateId: 'pop', themeId: null });
  });

  it('stores Summary chart specs independently from the T8 title and summary', () => {
    const spec = '收入为 [120万元](metric_value)。';
    const saved = service.save({ ...input, spec });
    expect(saved).toMatchObject({ ...input, spec });
    expect(service.list()[0]).toEqual(saved);
  });

  it('saves snippets without reliable metrics and keeps the chart when switching templates', () => {
    const saved = service.save({ ...input, metrics: [] });
    service.update(saved.id, { templateId: 'circuit' });
    expect(service.list()[0]).toEqual({ ...saved, templateId: 'circuit', updatedAt: expect.any(String) });
  });

  it('rejects a missing source message', () => {
    expect(() => service.save({ ...input, messageId: 'missing' })).toThrow('分析消息不存在。');
    expect(service.list()).toEqual([]);
  });

  it('saves a snippet with a null trace when no analysis is selected', () => {
    const saved = service.save({ ...input, trace: undefined });
    expect(saved.trace).toBeNull();
    expect(service.list()).toEqual([saved]);
  });

  it.each([
    ['zh-CN', '标题不能为空。'],
    ['en-US', 'Title is required.'],
  ] as const)('keeps saved content intact when an edit has an empty title in %s', (language, message) => {
    setLocale(language);
    const saved = service.save(input);
    expect(() => service.update(saved.id, { title: ' ', summary: '新洞察' })).toThrow(message);
    expect(service.list()[0]).toEqual(saved);
  });
});
