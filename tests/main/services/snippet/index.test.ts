import { AVA } from '@antv/ava';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alignYearProjection } from '../../../../src/shared/snippet-run';
import { DEFAULT_PREFERENCES } from '../../../../src/shared/api';
import type { AnalysisToolOutput, AnalysisTrace } from '../../../../src/shared/analysis-trace';
import type { SnippetSaveInput } from '../../../../src/shared/schema';
import { createRepositories } from '../../../../src/main/db/repository';
import { chartFields } from '../../../../src/main/util/chartFields';
import { setLocale } from '../../../../src/main/util/i18n';
import { ConversationService } from '../../../../src/main/services/conversation';
import { SnippetService } from '../../../../src/main/services/snippet';
import { refreshOriginalChart } from '../../../../src/main/services/snippet/chart';
import { createTestDb } from '../../../helpers/db';

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));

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
  result: {
    query: trace.query,
    text: '销售额为 120 万元。',
    data: [],
    schema: [],
    sql: 'SELECT amount FROM data',
  },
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

  it('uses the stored visualization binding on the first rerun even when two measures previously matched', async () => {
    const repos = createRepositories(testDb.database);
    const sql = 'SELECT * FROM data';
    const fields = { category: 'country', value: 'score' };
    const spec = { type: 'column' as const, data: [{ category: 'A', value: 1 }] };
    const output = { ...input, spec, chartSource: { sql, fields } };
    repos.messages.update(input.messageId, {
      parts: [
        {
          type: 'tool-visualize',
          toolCallId: input.toolCallId,
          state: 'output-available',
          input: { analysisId: trace.toolCallId },
          output,
        },
      ],
    });
    const request = { ...output, chartSource: { sql, fields: { ...fields, value: 'rank' } } };
    const saved = service.save(request);
    expect(saved.trace?.chartSource).toEqual({ sql, fields });
    expect(saved.trace?.execution).toBeUndefined();
    repos.datasets.insert({
      id: 'sales',
      name: 'Sales',
      sourceType: 'json',
      sourceConfig: { type: 'json', options: { data: [{ rank: 1, country: 'B', score: 8 }] } },
      schema: { models: [] },
      profile: { models: [] },
      semantic: {},
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });
    const query = service.query(saved.id);
    expect(query.sql).toBe(sql);
    const run = {
      id: saved.id,
      title: saved.title,
      question: saved.question,
      updatedAt: saved.updatedAt,
      preview: false,
    };
    await expect(
      service.run(
        { ...run, query: { ...query, sql: 'SELECT country, rank FROM data' } },
        DEFAULT_PREFERENCES.engine,
      ),
    ).rejects.toThrow('原图');
    expect(service.list()[0]).toEqual(saved);
    await service.run({ ...run, query }, DEFAULT_PREFERENCES.engine);
    expect(service.list()[0]).toMatchObject({
      spec: { data: [{ category: 'B', value: 8 }] },
      trace: { execution: { fields } },
    });
  });

  it('rejects ambiguous or cross-wired bindings and accepts reordered points', () => {
    const rows = [
      { country: 'A', score: 1, rank: 1 },
      { country: 'B', score: 2, rank: 2 },
    ];
    const data = [
      { category: 'B', value: 2 },
      { category: 'A', value: 1 },
    ];
    const spec = { type: 'column' as const, data };
    expect(chartFields(spec, rows)).toBeNull();
    const fields = { category: 'country', value: 'score' };
    expect(chartFields({ ...spec, sourceFields: fields }, rows)).toEqual(fields);
    const swapped = rows.map((row) => ({ ...row, score: 3 - row.score }));
    expect(chartFields({ ...spec, sourceFields: fields }, swapped)).toBeNull();
    expect(
      chartFields(
        spec,
        rows.map(({ country, score }) => ({ country, score })),
      ),
    ).toEqual(fields);
  });

  it('captures scalar, numeric array and dual-axis bindings in their native data shapes', () => {
    const rows = [
      { month: 'Jan', sales: 10, share: 0.4 },
      { month: 'Feb', sales: 15, share: 0.6 },
    ];
    expect(chartFields({ type: 'liquid', percent: 0.4 }, rows.slice(0, 1))).toEqual({ value: 'share' });
    expect(chartFields({ type: 'histogram', data: [10, 15] }, rows)).toEqual({ value: 'sales' });
    const dual = {
      type: 'dual-axes',
      categories: ['Jan', 'Feb'],
      series: [
        { type: 'column', data: [10, 15] },
        { type: 'line', data: [0.4, 0.6] },
      ],
    } satisfies SnippetSaveInput['spec'];
    expect(chartFields(dual, rows)).toEqual({ category: 'month', 0: 'sales', 1: 'share' });
  });

  it('keeps stacked bar options and annotations when SQL fields move and measures change', () => {
    const spec = {
      type: 'bar',
      axisXTitle: '地区',
      axisYTitle: '销售额（元）',
      label: { format: '.2f' },
      stack: true,
      annotations: [{ type: 'thresholdY', threshold: 50 }],
      data: [
        { category: 'East', group: 'Stores', value: 14 },
        { category: 'East', group: 'Web', value: 20 },
      ],
    } satisfies SnippetSaveInput['spec'];
    const saved = service.save({ ...input, spec });
    const history = [
      { qty: 2, amount: 14, region: 'East', channel: 'Stores' },
      { qty: 1, amount: 20, region: 'East', channel: 'Web' },
    ];
    const data = [
      { region: 'West', channel: 'Web', qty: 8, amount: '35.20' },
      { region: 'West', channel: 'Stores', qty: 4, amount: '17.30' },
    ];
    const result = {
      data,
      schema: Object.keys(data[0]).map((name) => ({ name })),
      datasetId: 'sales',
      sql: 'SELECT * FROM data',
      truncated: false,
      executedAt: saved.updatedAt,
    };
    expect(refreshOriginalChart(saved, result, history)?.spec).toEqual({
      ...spec,
      data: [
        { category: 'West', group: 'Web', value: 35.2 },
        { category: 'West', group: 'Stores', value: 17.3 },
      ],
    });
    expect(refreshOriginalChart(saved, result, [])).toBeNull();
  });

  it('respects saved row numbers and refuses to substitute a missing measure on older cards', () => {
    const saved = service.save(input);
    const query = service.query(saved.id);
    const chart = { type: 'column', x: null, y: 'amount' } as const;
    const execution = {
      query: { ...query, chart },
      executedAt: saved.updatedAt,
      previous: { ...input, at: saved.createdAt },
    };
    const card = { ...saved, trace: { ...trace, execution } };
    const result = {
      datasetId: 'sales',
      sql: query.sql,
      executedAt: saved.updatedAt,
      truncated: false,
      schema: [{ name: 'cost' }, { name: 'amount', type: 'DECIMAL' }],
      data: [
        { cost: 20, amount: null },
        { cost: 30, amount: '12.50' },
      ],
    };
    expect(refreshOriginalChart(card, result, [])).toMatchObject({
      spec: { ...input.spec, data: [{ category: '2', value: 12.5 }] },
      skipped: 1,
    });
    const missing = { ...result, schema: [{ name: 'cost' }], data: [{ cost: 20 }] };
    expect(refreshOriginalChart(card, missing, [])).toBeNull();
  });

  it('refreshes the original grouped radar channels instead of plotting unrelated numeric columns', async () => {
    const repositories = createRepositories(testDb.database);
    const original = ['A', 'B'].flatMap((country, i) =>
      ['Health', 'Freedom', 'Income', 'Support', 'Trust', 'Family', 'Economy', 'Other'].map((factor, j) => ({
        rank: i + 1,
        score: 7 - i,
        country,
        factor,
        contribution: i * 10 + j,
      })),
    );
    const sql = 'SELECT * FROM data';
    repositories.messages.update('analysis-message', {
      parts: [
        {
          type: 'tool-analyze',
          toolCallId: trace.toolCallId,
          state: 'output-available',
          input: { query: trace.query },
          output: { trace, result: { ...analysisOutput.result!, sql, data: original } },
        },
      ],
    });

    const points = (rows: typeof original) =>
      rows.map(({ country, factor, contribution }) => ({
        name: factor,
        group: country,
        value: contribution,
      }));
    const spec = {
      type: 'radar' as const,
      align: true,
      title: 'Factors',
      theme: 'paper' as const,
      style: { palette: ['#123456', '#abcdef'] },
      data: points(original).reverse(),
    };
    const saved = service.save({ ...input, spec });
    const updated = original.map((row) => ({ ...row, contribution: row.contribution + 100 }));
    repositories.datasets.insert({
      id: 'sales',
      name: 'Sales',
      sourceType: 'json',
      sourceConfig: { type: 'json', options: { data: updated } },
      schema: { models: [] },
      profile: { models: [] },
      semantic: {},
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });

    const run = (preview: boolean, query = service.query(saved.id)) =>
      service.run(
        {
          id: saved.id,
          title: saved.title,
          question: saved.question,
          updatedAt: service.list()[0].updatedAt,
          preview,
          query,
        },
        DEFAULT_PREFERENCES.engine,
      );
    const expected = { ...spec, data: points(updated) };
    expect((await run(true)).originalChart).toEqual(expected);
    expect(service.list()[0].spec).toEqual(spec);
    await run(false);
    expect(service.list()[0].spec).toEqual(expected);
    expect(service.list()[0].trace?.execution?.fields).toEqual({
      name: 'factor',
      group: 'country',
      value: 'contribution',
    });
    await run(false);
    const current = service.list()[0];
    expect(current.spec).toEqual(expected);
    const missing = { ...service.query(saved.id), sql: 'SELECT country, factor, rank, score FROM data' };
    expect((await run(true, missing)).originalChart).toBeNull();
    await expect(run(false, missing)).rejects.toThrow('原图');
    expect(service.list()[0]).toEqual(current);
    const staleRequest = { ...service.query(saved.id), chart: { type: 'scatter', x: 'score', y: 'rank' } };
    await run(false, staleRequest);
    expect(service.list()[0].spec).toEqual(expected);
    expect(service.query(saved.id)).not.toHaveProperty('chart');
  });

  it('updates the year label without rewriting filters, parameters or multi-year queries', () => {
    const sql = "SELECT '2015' AS 年份, score FROM data WHERE base = 2015";
    expect(alignYearProjection(sql, '2015', '2016')).toBe(sql.replace("'2015'", "'2016'"));
    for (const text of [
      sql.replace("'2015'", '{{year}}'),
      sql.replace('年份', '基准'),
      sql + ' UNION ALL ' + sql,
    ]) {
      expect(alignYearProjection(text, '2015', '2016')).toBe(text);
    }
    expect(alignYearProjection(sql, '2014', '2016')).toBe(sql);
  });

  it('refreshes the full comparison card from the same rows as the preview, even if the winner changes', async () => {
    const repos = createRepositories(testDb.database);
    const sql = "SELECT '2015' AS 年份, country, score FROM data ORDER BY country DESC";
    const title = '2015年乙得分领先甲。';
    const spec = {
      type: 'column' as const,
      group: true,
      axisYTitle: '得分',
      title: '2015年乙得分领先甲',
      subtitle: '乙7.119，甲5.14',
      data: [
        { category: '2015', group: 'A', value: 5.14 },
        { category: '2015', group: 'B', value: 7.119 },
      ],
    };
    const saved = service.save({
      ...input,
      title,
      spec,
      metrics: [
        { label: '2015年甲得分', value: '5.14', unit: '' },
        { label: '2015年乙得分', value: '7.119', unit: '' },
      ],
    });
    const source = { ...trace, start: { datasetId: 'sales', datasetName: '2015' } };
    repos.snippets.update(saved.id, { trace: source });
    repos.messages.update('analysis-message', {
      parts: [
        {
          type: 'tool-analyze',
          toolCallId: trace.toolCallId,
          state: 'output-available',
          input: { query: trace.query },
          output: {
            trace: source,
            result: {
              ...analysisOutput.result!,
              sql,
              data: spec.data.map((p) => ({ 年份: p.category, country: p.group, score: p.value })),
            },
          },
        },
      ],
    });
    repos.datasets.insert({
      id: 'new',
      name: '2016',
      sourceType: 'json',
      sourceConfig: {
        type: 'json',
        options: {
          data: [
            { country: 'A', score: 7.104 },
            { country: 'B', score: 5.245 },
          ],
        },
      },
      schema: { models: [] },
      profile: { models: [] },
      semantic: {},
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });
    const request = {
      id: saved.id,
      updatedAt: service.list()[0].updatedAt,
      title,
      question: input.question,
      query: { datasetIds: ['new'], sql, parameters: {} },
    };
    const preview = await service.run({ ...request, preview: true }, DEFAULT_PREFERENCES.engine);
    expect(service.list()[0].spec).toEqual(spec);
    expect(preview.title).toMatch(/2016.*甲.*高于.*乙/);
    service.applyPreview(preview.previewId!);
    const card = service.list()[0];
    expect(card.spec).toEqual(preview.originalChart);
    expect(card.spec).toMatchObject({
      subtitle: expect.stringContaining('1.859'),
      data: [
        { category: '2016', group: 'B', value: 5.245 },
        { category: '2016', group: 'A', value: 7.104 },
      ],
    });
    expect(card.title).toMatch(/2016.*甲.*高于.*乙/);
    expect(card.metrics.map((m) => [m.label, m.value])).toEqual([
      ['2016年乙得分', '5.245'],
      ['2016年甲得分', '7.104'],
    ]);
    expect(card.summary).toContain('1.859');
    expect(card.trace?.execution?.previous.spec).toEqual(spec);
    expect(service.query(saved.id).sql).toBe(sql.replace('2015', '2016'));
    expect(card.trace?.titleSource).toBe('generated');

    const latest = { ...request, updatedAt: card.updatedAt, title: card.title, preview: true };
    const query = service.query(saved.id);
    const tied = await service.run(
      {
        ...latest,
        query: { ...query, sql: query.sql.replace('country, score', 'country, 1 AS score') },
      },
      DEFAULT_PREFERENCES.engine,
    );
    expect(tied.title).toContain('相同');
    const single = await service.run(
      {
        ...latest,
        query: { ...query, sql: query.sql + ' LIMIT 1' },
      },
      DEFAULT_PREFERENCES.engine,
    );
    expect(single.title).toContain('得分');
    expect(single.title).not.toMatch(/领先|高于|相同/);
    const custom = '我的对比看板';
    service.update(saved.id, { title: custom });
    expect(() => service.applyPreview(single.previewId!)).toThrow('已变更');
    await service.run(
      {
        ...request,
        updatedAt: service.list()[0].updatedAt,
        query: service.query(saved.id),
        title: custom,
        preview: false,
      },
      DEFAULT_PREFERENCES.engine,
    );
    expect(service.list()[0]).toMatchObject({ title: custom, trace: { titleSource: 'user' } });
  });

  it('saves the exact preview once and rejects superseded previews and changed sources', async () => {
    const repos = createRepositories(testDb.database);
    const saved = service.save(input);
    repos.datasets.insert({
      id: 'sales',
      name: 'Sales',
      sourceType: 'json',
      sourceConfig: { type: 'json', options: { data: [{ channel: 'A' }, { channel: 'B' }] } },
      schema: { models: [] },
      profile: { models: [] },
      semantic: {},
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });
    const request = {
      id: saved.id,
      title: saved.title,
      question: saved.question,
      updatedAt: saved.updatedAt,
      preview: true,
      query: { ...service.query(saved.id), sql: 'SELECT channel AS category, random() AS value FROM data' },
    };

    const preview = () => service.run(request, DEFAULT_PREFERENCES.engine);
    const truncated = await service.run(
      {
        ...request,
        query: { ...request.query, sql: 'SELECT i AS category, i AS value FROM range(501) t(i)' },
      },
      DEFAULT_PREFERENCES.engine,
    );
    expect(truncated.truncated).toBe(true);
    expect(truncated.previewId).toBeUndefined();
    const stale = await preview();
    repos.datasets.update('sales', { updatedAt: 'changed' });
    expect(() => service.applyPreview(stale.previewId!)).toThrow('已变更');
    expect(service.list()[0]).toEqual(saved);
    const replaced = await preview();
    const execute = vi.spyOn(AVA.prototype, 'query');
    try {
      const result = await preview();
      expect(() => service.applyPreview(replaced.previewId!)).toThrow('已失效');
      service.applyPreview(result.previewId!);
      expect(execute).toHaveBeenCalledTimes(1);
      const card = service.list()[0];
      expect(card.spec).toEqual(result.originalChart);
      expect(card.title).toEqual(result.title);
      expect(card.trace?.execution?.executedAt).toBe(result.executedAt);
      expect(() => service.applyPreview(result.previewId!)).toThrow('已失效');
    } finally {
      execute.mockRestore();
    }
  });

  it('previews and reruns a parameterized chart on a replacement source without losing the previous result', async () => {
    const repos = createRepositories(testDb.database);
    const saved = service.save(input);
    const sql = 'SELECT channel, amount FROM data WHERE channel = {{渠道}} LIMIT {{count}}';
    for (const [id, amount] of [
      ['sales', 12],
      ['replacement', 25],
    ] as const) {
      repos.datasets.insert({
        id,
        name: id,
        sourceType: 'json',
        sourceConfig: { type: 'json', options: { data: [{ channel: '线上', amount }] } },
        schema: { models: [] },
        profile: { models: [] },
        semantic: {},
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
      });
    }
    const query = { ...service.query(saved.id), sql, parameters: { 渠道: '线上', count: '1' } };
    const request = {
      id: saved.id,
      updatedAt: saved.updatedAt,
      title: 'Sales',
      question: 'Online sales',
      query,
      preview: true,
    };

    const run = (args = request) => service.run(args, DEFAULT_PREFERENCES.engine);
    expect((await run()).data).toEqual([{ channel: '线上', amount: 12 }]);
    expect(service.list()).toEqual([saved]);
    await run({ ...request, preview: false });
    const first = service.list()[0];
    expect(first.question).toBe('Online sales');
    expect(first.trace?.titleSource).toBe('user');
    expect(first.trace?.execution?.previous.question).toBe(input.question);
    expect(first.trace?.execution?.previous.spec).toEqual(saved.spec);
    expect(first.metrics).toContainEqual({ label: 'amount', value: '12', unit: '' });
    expect(first.summary).not.toEqual(saved.summary);
    await run({
      ...request,
      updatedAt: first.updatedAt,
      preview: false,
      query: { ...query, datasetIds: ['replacement'] },
    });
    const second = service.list()[0];
    expect(second.title).toBe('Sales');
    expect(second.trace?.execution?.previous.spec).toEqual(first.spec);
    expect(second.trace?.execution?.previous.trace).not.toHaveProperty('execution');
    expect(second.spec).toEqual({ ...input.spec, data: [{ category: '线上', value: 25 }] });
    expect(service.query(saved.id).datasetIds).toEqual(['replacement']);
    const next = { ...request, updatedAt: second.updatedAt, preview: false };
    await expect(
      service.run(
        { ...next, query: { ...service.query(saved.id), sql: 'SELECT amount AS renamed FROM data' } },
        DEFAULT_PREFERENCES.engine,
      ),
    ).rejects.toThrow();
    await expect(
      run({ ...next, query: { ...query, parameters: { 渠道: "x' OR 1=1", count: '1' } } }),
    ).rejects.toThrow();
    await expect(
      run({ ...next, query: { ...query, sql: 'SELECT * FROM data WHERE FALSE' } }),
    ).rejects.toThrow();
    await expect(run({ ...next, query: { ...query, sql: 'DELETE FROM data' } })).rejects.toThrow();
    await expect(run({ ...next, query: { ...query, sql: 'SELECT * FROM range(501)' } })).rejects.toThrow();
    expect(service.list()).toEqual([second]);
  });

  it('persists the selected analysis trace from an earlier message and saves each chart once', () => {
    const saved = service.save({ ...input, trace: { ...trace, query: '替换来源查询' } });
    expect(saved).toMatchObject({ ...input, templateId: 'default', themeId: null });
    expect(service.query(saved.id)).toEqual({
      datasetIds: ['sales'],
      sql: 'SELECT amount FROM data',
      parameters: {},
    });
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
    const renamed = {
      ...saved,
      title: edits.title,
      trace: { ...saved.trace, titleSource: 'user' },
      updatedAt: expect.any(String),
    };
    expect(service.list()[0]).toEqual(renamed);
    service.update(saved.id, { summary: edits.summary });
    expect(service.list()[0]).toEqual({ ...renamed, summary: edits.summary });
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
