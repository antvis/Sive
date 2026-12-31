import type { ChartConfig } from '@antv/ava';
import type { MessageKey } from './i18n';
import { numericValue } from './number';

type ChartColumn = { name: string; type?: string };

export type ChartData = {
  schema: ChartColumn[];
  data: Record<string, unknown>[];
};

export type ChartSelection = {
  type: 'column' | 'bar' | 'line' | 'scatter';
  x: string | null;
  y: string | null;
};

type ChartPoint = { x: string | number | boolean; value: number };

export function chartNumericValue(value: unknown, column?: ChartColumn): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  // DECIMAL and large integer results may arrive as strings. Text identifiers stay categorical.
  if (
    typeof value === 'string' &&
    /^(u?(tinyint|smallint|mediumint|int(eger)?|bigint|hugeint)|u?int\d+|float\d*|double( precision)?|real|decimal|numeric|number)\b/i.test(
      column?.type ?? '',
    ) &&
    !/^[+-]?0[bxo]/i.test(value.trim())
  ) {
    const number = numericValue(value)?.toNumber();
    return number !== undefined && Number.isFinite(number) ? number : null;
  }
  return null;
}

export function isDimension(value: unknown): value is ChartPoint['x'] {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

// Use the supplied axes exactly. Only the SQL editor may choose replacements.
export function buildSqlChart(
  result: ChartData,
  selection: ChartSelection,
  rowLabel: string,
): { spec: Exclude<ChartConfig, string> | null; skipped: number; issue?: MessageKey } {
  const { type, x, y } = selection;
  const xColumn = result.schema.find((column) => column.name === x);
  const yColumn = result.schema.find((column) => column.name === y);
  const invalid = { spec: null, skipped: 0, issue: 'chart.invalidFields' } as const;
  if (!yColumn || (x !== null && !xColumn)) return invalid;

  const points: ChartPoint[] = [];
  for (const [index, row] of result.data.entries()) {
    const rawX = xColumn ? row[xColumn.name] : index + 1;
    const rawY = row[yColumn.name];
    const dimension = type === 'scatter' ? chartNumericValue(rawX, xColumn) : rawX;
    const value = chartNumericValue(rawY, yColumn);
    if (rawY != null && value === null) return invalid;
    if (!isDimension(dimension)) {
      if (rawX != null) return invalid;
      continue;
    }
    if (value !== null) points.push({ x: dimension, value });
  }
  const skipped = result.data.length - points.length;
  if (!points.length) return { spec: null, skipped, issue: 'chart.noData' };
  if (type !== 'scatter' && new Set(points.map((point) => String(point.x))).size !== points.length) {
    return { spec: null, skipped, issue: 'chart.duplicateX' };
  }

  const titles = { axisXTitle: x ?? rowLabel, axisYTitle: yColumn.name };
  if (type === 'scatter') {
    const data = points.map(({ x, value }) => ({ x: Number(x), y: value }));
    return { skipped, spec: { type, ...titles, data } };
  }
  if (type === 'line') {
    const data = points.map(({ x, value }) => ({ time: typeof x === 'boolean' ? String(x) : x, value }));
    return { skipped, spec: { type, ...titles, data } };
  }
  const data = points.map(({ x, value }) => ({ category: String(x), value }));
  return { skipped, spec: { type, ...titles, label: false, data } };
}
