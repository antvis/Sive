import { describe, expect, it } from 'vitest';
import type { SqlCollectionResult } from '../../../src/shared/sql-collection';
import { adviseSqlCollectionChart } from '../../../src/renderer/advisor';

function result(
  schema: SqlCollectionResult['schema'],
  data: SqlCollectionResult['data'],
): SqlCollectionResult {
  return {
    datasetId: 'dataset',
    sql: 'SELECT * FROM data',
    executedAt: '2026-12-01T00:00:00Z',
    schema,
    data,
    truncated: false,
  };
}

const measures = result(
  [{ name: 'id' }, { name: 'revenue' }, { name: 'cost' }],
  [
    { id: 1, revenue: 20, cost: 8 },
    { id: 2, revenue: 10, cost: 4 },
  ],
);

describe('adviseSqlCollectionChart', () => {
  describe('default recommendations', () => {
    it('prefers dates over categories and multiple measures', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'date' }, { name: 'category' }, { name: 'revenue' }, { name: 'cost' }],
          [
            { date: '2026-12-02', category: 'B', revenue: 20, cost: 8 },
            { date: '2026-12-01', category: 'A', revenue: 10, cost: 4 },
          ],
        ),
        'Row',
      );

      expect(chart.selection).toEqual({ type: 'line', x: 'date', y: 'revenue' });
    });

    it('prefers unique categories over scatter plots', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'category' }, { name: 'revenue' }, { name: 'cost' }],
          [
            { category: 'B', revenue: 20, cost: 8 },
            { category: 'A', revenue: 10, cost: 4 },
          ],
        ),
        'Row',
      );

      expect(chart.selection).toEqual({ type: 'column', x: 'category', y: 'revenue' });
    });

    it('uses non-identifier measures for scatter axes', () => {
      expect(adviseSqlCollectionChart(measures, 'Row').selection).toEqual({
        type: 'scatter',
        x: 'revenue',
        y: 'cost',
      });
    });

    it('uses an identifier as the category when only one other measure exists', () => {
      const chart = adviseSqlCollectionChart(
        result([{ name: 'userId' }, { name: 'revenue' }], [{ userId: 7, revenue: 20 }]),
        'Row',
      );

      expect(chart.selection).toEqual({ type: 'column', x: 'userId', y: 'revenue' });
    });
  });

  describe('field recognition', () => {
    it('converts database numeric strings while preserving text identifiers', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [
            { name: 'code', type: 'VARCHAR' },
            { name: 'amount', type: 'DECIMAL(10,2)' },
          ],
          [
            { code: '001', amount: '12.50' },
            { code: '002', amount: '0' },
          ],
        ),
        'Row',
      );

      const yAxis = chart.controls.find((axis) => axis.key === 'y');

      expect(chart.selection).toEqual({ type: 'column', x: 'code', y: 'amount' });
      expect(yAxis?.fields.map((field) => field.name)).toEqual(['amount']);
      expect(chart.spec?.data).toEqual([
        { category: '001', value: 12.5 },
        { category: '002', value: 0 },
      ]);
    });

    it.each(['0x10', '0b10', '0o10', '1e999', 'invalid'])('does not treat %s as a measure', (value) => {
      const chart = adviseSqlCollectionChart(
        result([{ name: 'amount', type: 'NUMERIC' }], [{ amount: value }]),
        'Row',
      );

      expect(chart.hasMeasures).toBe(false);
      expect(chart.spec).toBeNull();
    });

    it.each([
      ['2024-02-29', 'date'],
      ['2023-02-29', 'category'],
      ['2026-12-01 12:30:00+0800', 'date'],
      ['2026-12-01T12:30:00Z', 'date'],
      ['2026-13-01', 'category'],
    ])('classifies %s as %s', (value, kind) => {
      const chart = adviseSqlCollectionChart(
        result([{ name: 'date' }, { name: 'amount' }], [{ date: value, amount: 1 }]),
        'Row',
      );

      const xAxis = chart.controls.find((axis) => axis.key === 'x');

      expect(xAxis?.fields.find((field) => field.name === 'date')?.kind).toBe(kind);
      expect(chart.selection.type).toBe(kind === 'date' ? 'line' : 'column');
    });

    it('excludes null-only and structured fields from controls', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'empty' }, { name: 'object' }, { name: 'array' }, { name: 'amount' }],
          [{ empty: null, object: { a: 1 }, array: [1], amount: 2 }],
        ),
        'Row',
      );

      const xAxis = chart.controls.find((axis) => axis.key === 'x');

      expect(xAxis?.fields.map((field) => field.name)).toEqual(['amount']);
    });
  });

  describe('selection overrides', () => {
    it('preserves valid user selections', () => {
      const current = { type: 'bar', x: 'cost', y: 'revenue' } as const;

      expect(adviseSqlCollectionChart(measures, 'Row', current).selection).toEqual(current);
    });

    it.each([
      { type: 'scatter', x: 'cost', y: 'removed' },
      { type: 'scatter', x: 'removed', y: 'revenue' },
    ] as const)('repairs missing fields without making both axes identical: %j', (current) => {
      expect(adviseSqlCollectionChart(measures, 'Row', current).selection).toEqual({
        type: 'scatter',
        x: 'cost',
        y: 'revenue',
      });
    });

    it('preserves deliberately identical scatter axes', () => {
      const current = { type: 'scatter', x: 'revenue', y: 'revenue' } as const;
      const chart = adviseSqlCollectionChart(measures, 'Row', current);

      expect(chart.selection).toEqual(current);
      expect(chart.spec?.data).toEqual([
        { x: 20, y: 20 },
        { x: 10, y: 10 },
      ]);
    });

    it('falls back to row numbers when no distinct numeric scatter X field is available', () => {
      const chart = adviseSqlCollectionChart(
        result([{ name: 'category' }, { name: 'amount' }], [{ category: 'A', amount: 2 }]),
        'Row',
        { type: 'scatter', x: 'category', y: 'amount' },
      );

      expect(chart.selection).toEqual({ type: 'scatter', x: null, y: 'amount' });
      expect(chart.spec?.data).toEqual([{ x: 1, y: 2 }]);
    });

    it('uses the same recommendation for null and omitted overrides', () => {
      expect(adviseSqlCollectionChart(measures, 'Row', null).selection).toEqual(
        adviseSqlCollectionChart(measures, 'Row').selection,
      );
    });
  });

  describe('chart configuration and validation', () => {
    it.each([
      [
        'column',
        [
          { category: '1', value: 20 },
          { category: '2', value: 10 },
        ],
      ],
      [
        'bar',
        [
          { category: '1', value: 20 },
          { category: '2', value: 10 },
        ],
      ],
      [
        'line',
        [
          { time: 1, value: 20 },
          { time: 2, value: 10 },
        ],
      ],
      [
        'scatter',
        [
          { x: 1, y: 20 },
          { x: 2, y: 10 },
        ],
      ],
    ] as const)('builds %s with row numbers and localized axis titles', (type, data) => {
      const chart = adviseSqlCollectionChart(measures, '行号', { type, x: null, y: 'revenue' });

      expect(chart.spec).toMatchObject({ type, axisXTitle: '行号', axisYTitle: 'revenue', data });
      expect(chart.skipped).toBe(0);
      expect(chart.issue).toBeUndefined();
    });

    it.each(['column', 'bar', 'line'] as const)('rejects duplicate X values for %s', (type) => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'category' }, { name: 'amount' }],
          [
            { category: 'A', amount: 1 },
            { category: 'A', amount: 2 },
          ],
        ),
        'Row',
        { type, x: 'category', y: 'amount' },
      );

      expect(chart.spec).toBeNull();
      expect(chart.issue).toBe('sqlCollection.chart.duplicateX');
    });

    it('allows duplicate X values for scatter plots', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'x' }, { name: 'y' }],
          [
            { x: 1, y: 2 },
            { x: 1, y: 3 },
          ],
        ),
        'Row',
        { type: 'scatter', x: 'x', y: 'y' },
      );

      expect(chart.spec?.data).toEqual([
        { x: 1, y: 2 },
        { x: 1, y: 3 },
      ]);
      expect(chart.issue).toBeUndefined();
    });

    it('skips null values without renumbering remaining rows', () => {
      const chart = adviseSqlCollectionChart(
        result([{ name: 'amount' }], [{ amount: null }, { amount: 0 }, { amount: 2 }]),
        'Row',
      );

      expect(chart.spec?.data).toEqual([
        { category: '2', value: 0 },
        { category: '3', value: 2 },
      ]);
      expect(chart.skipped).toBe(1);
    });

    it('reports no data when selected fields have no jointly valid rows', () => {
      const chart = adviseSqlCollectionChart(
        result(
          [{ name: 'x' }, { name: 'y' }],
          [
            { x: 1, y: null },
            { x: null, y: 2 },
          ],
        ),
        'Row',
        { type: 'scatter', x: 'x', y: 'y' },
      );

      expect(chart.spec).toBeNull();
      expect(chart.issue).toBe('sqlCollection.chart.noData');
      expect(chart.skipped).toBe(2);
    });

    it.each([result([{ name: 'amount' }], []), result([{ name: 'category' }], [{ category: 'A' }])])(
      'returns no chart when there are no usable measures',
      (input) => {
        const chart = adviseSqlCollectionChart(input, 'Row');

        expect(chart.hasMeasures).toBe(false);
        expect(chart.spec).toBeNull();
        expect(chart.issue).toBe('sqlCollection.chart.invalidFields');
      },
    );
  });
});
