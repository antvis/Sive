import type { ChartConfig } from '@antv/ava';
import { z } from 'zod';
import type { MessageKey } from '@shared/i18n';
import type { SqlCollectionResult } from '@shared/sql-collection';
import { numericValue } from '../utils/number';

type SqlCollectionColumn = SqlCollectionResult['schema'][number];
type ChartField = SqlCollectionColumn & {
  kind: 'number' | 'date' | 'category';
  unique: boolean;
  identifier: boolean;
};
type ChartFields = { dimensions: ChartField[]; measures: ChartField[]; dates: ChartField[] };
type FieldSelection = { x: string | null; y: string | null };
type ChartPoint = { x: string | number | boolean; value: number };
type AxisTitles = { axisXTitle: string; axisYTitle: string };
type AxisDefinition = { label: MessageKey; fields: keyof ChartFields; rowNumber: boolean };
type ChartDefinition = {
  label: MessageKey;
  axes: { x: AxisDefinition; y: AxisDefinition };
  uniqueX: boolean;
  defaults: (fields: ChartFields) => FieldSelection;
  score: (fields: ChartFields) => number;
  build: (points: ChartPoint[], titles: AxisTitles) => ChartConfig;
};

const isoDate = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })]);

function chartNumericValue(value: unknown, column?: SqlCollectionColumn): number | null {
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

function isDimension(value: unknown): value is ChartPoint['x'] {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

function isDate(value: unknown) {
  if (typeof value !== 'string') return false;
  // Normalize SQL timestamp separators and compact offsets; Zod validates the calendar and time.
  const normalized = value.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  return isoDate.safeParse(normalized).success;
}

function sqlCollectionChartFields(result: SqlCollectionResult): ChartFields {
  const dimensions = result.schema.flatMap((column): ChartField[] => {
    const values = result.data.map((row) => row[column.name]).filter((value) => value != null);
    if (!values.length || !values.every(isDimension)) return [];
    const kind = values.every(isDate)
      ? 'date'
      : values.every((value) => chartNumericValue(value, column) !== null)
        ? 'number'
        : 'category';
    return [
      {
        ...column,
        kind,
        unique: new Set(values.map(String)).size === values.length,
        // This is a default-selection hint only; identifiers remain available in the field controls.
        identifier:
          /(^|_)(id|uuid|guid)$/i.test(column.name) || /(Id|ID|Uuid|UUID|Guid|GUID)$/.test(column.name),
      },
    ];
  });
  return {
    dimensions,
    measures: dimensions.filter((field) => field.kind === 'number'),
    dates: dimensions.filter((field) => field.kind === 'date'),
  };
}

const dimensionAxis: AxisDefinition = {
  label: 'sqlCollection.chart.x',
  fields: 'dimensions',
  rowNumber: true,
};
const measureAxis: AxisDefinition = { label: 'sqlCollection.chart.y', fields: 'measures', rowNumber: false };

function categoryDefaults(fields: ChartFields): FieldSelection {
  const y = preferredMeasures(fields)[0]?.name ?? null;
  return {
    x:
      fields.dimensions.find((field) => field.kind !== 'number' && field.unique)?.name ??
      fields.dimensions.find((field) => field.identifier && field.unique && field.name !== y)?.name ??
      null,
    y,
  };
}

function preferredMeasures(fields: ChartFields) {
  const measures = fields.measures.filter((field) => !field.identifier);
  return measures.length ? measures : fields.measures;
}

const sqlCollectionCharts = {
  column: {
    label: 'sqlCollection.chart.column',
    axes: { x: dimensionAxis, y: measureAxis },
    uniqueX: true,
    defaults: categoryDefaults,
    score: (fields) =>
      fields.dimensions.some((field) => field.kind !== 'number' && field.unique) && fields.measures.length
        ? 2
        : 0,
    build: (points, titles) => ({
      type: 'column',
      ...titles,
      label: false,
      data: points.map(({ x, value }) => ({ category: String(x), value })),
    }),
  },
  bar: {
    label: 'sqlCollection.chart.bar',
    axes: { x: dimensionAxis, y: measureAxis },
    uniqueX: true,
    defaults: categoryDefaults,
    score: () => 0,
    build: (points, titles) => ({
      type: 'bar',
      ...titles,
      label: false,
      data: points.map(({ x, value }) => ({ category: String(x), value })),
    }),
  },
  line: {
    label: 'sqlCollection.chart.line',
    axes: { x: { ...dimensionAxis, label: 'sqlCollection.chart.orderedX' }, y: measureAxis },
    uniqueX: true,
    defaults: (fields) => ({
      ...categoryDefaults(fields),
      x: fields.dates.find((field) => field.unique)?.name ?? categoryDefaults(fields).x,
    }),
    score: (fields) => (fields.dates.some((field) => field.unique) && fields.measures.length ? 3 : 0),
    build: (points, titles) => ({
      type: 'line',
      ...titles,
      data: points.map(({ x, value }) => ({ time: typeof x === 'boolean' ? String(x) : x, value })),
    }),
  },
  scatter: {
    label: 'sqlCollection.chart.scatter',
    axes: { x: { ...measureAxis, label: 'sqlCollection.chart.numericX', rowNumber: true }, y: measureAxis },
    uniqueX: false,
    defaults: (fields) => {
      const measures = preferredMeasures(fields);
      return {
        x: measures.length > 1 ? measures[0].name : null,
        y: (measures[1] ?? measures[0])?.name ?? null,
      };
    },
    score: (fields) => (fields.measures.filter((field) => !field.identifier).length > 1 ? 1 : 0),
    build: (points, titles) => ({
      type: 'scatter',
      ...titles,
      data: points.map(({ x, value }) => ({ x: Number(x), y: value })),
    }),
  },
} satisfies Record<string, ChartDefinition>;

type SqlCollectionChartType = keyof typeof sqlCollectionCharts;

type SqlCollectionChartSelection = FieldSelection & { type: SqlCollectionChartType };

const sqlCollectionChartTypes = Object.keys(sqlCollectionCharts) as SqlCollectionChartType[];

function sqlCollectionChartControls(type: SqlCollectionChartType, fields: ChartFields) {
  return (['x', 'y'] as const).map((key) => {
    const axis = sqlCollectionCharts[type].axes[key];
    return { key, ...axis, fields: fields[axis.fields] };
  });
}

function selectSqlCollectionChart(
  type: SqlCollectionChartType,
  fields: ChartFields,
  current?: FieldSelection,
): SqlCollectionChartSelection {
  const defaults = sqlCollectionCharts[type].defaults(fields);
  const selection = { type, ...defaults };
  for (const axis of sqlCollectionChartControls(type, fields)) {
    const value = current?.[axis.key];
    if ((value === null && axis.rowNumber) || axis.fields.some((field) => field.name === value)) {
      selection[axis.key] = value ?? null;
    }
  }
  // Replacing a missing Y should not silently turn a scatter plot into X against itself.
  if (selection.x !== null && selection.x === selection.y && current?.y !== selection.y) {
    selection.y = preferredMeasures(fields).find((field) => field.name !== selection.x)?.name ?? selection.y;
  }
  // Preserve deliberate same-field selections, but keep automatic replacements distinct.
  if (
    selection.x !== null &&
    selection.x === selection.y &&
    (current?.x !== selection.x || current?.y !== selection.y)
  ) {
    const candidates =
      sqlCollectionCharts[type].axes.x.fields === 'measures' ? preferredMeasures(fields) : fields.dimensions;
    selection.x = candidates.find((field) => field.name !== selection.y)?.name ?? null;
  }
  return selection;
}

function defaultSqlCollectionChart(fields: ChartFields): SqlCollectionChartSelection {
  // Like Dory and Metabase, local defaults stay separate from renderability and user overrides.
  // See docs/query-result-visualization.md for the upstream design references.
  const type = sqlCollectionChartTypes.reduce((best, candidate) =>
    sqlCollectionCharts[candidate].score(fields) > sqlCollectionCharts[best].score(fields) ? candidate : best,
  );
  return selectSqlCollectionChart(type, fields);
}

function sqlCollectionChartSpec(
  result: SqlCollectionResult,
  selection: SqlCollectionChartSelection,
  rowLabel: string,
  fields: ChartFields,
): { spec: ChartConfig | null; skipped: number; issue?: MessageKey } {
  const definition = sqlCollectionCharts[selection.type];
  if (
    sqlCollectionChartControls(selection.type, fields).some(
      (axis) =>
        !(selection[axis.key] === null && axis.rowNumber) &&
        !axis.fields.some((field) => field.name === selection[axis.key]),
    )
  )
    return { spec: null, skipped: 0, issue: 'sqlCollection.chart.invalidFields' };

  const xColumn = result.schema.find((column) => column.name === selection.x);
  const yColumn = result.schema.find((column) => column.name === selection.y);
  const points = result.data.flatMap((row, index) => {
    const value = yColumn ? chartNumericValue(row[yColumn.name], yColumn) : null;
    const rawX = selection.x === null ? index + 1 : xColumn ? row[xColumn.name] : null;
    const x = definition.axes.x.fields === 'measures' ? chartNumericValue(rawX, xColumn) : rawX;
    return value !== null && isDimension(x) ? [{ x, value }] : [];
  });
  const skipped = result.data.length - points.length;
  if (!points.length) return { spec: null, skipped, issue: 'sqlCollection.chart.noData' };
  if (definition.uniqueX && new Set(points.map((point) => String(point.x))).size !== points.length) {
    return { spec: null, skipped, issue: 'sqlCollection.chart.duplicateX' };
  }
  return {
    spec: definition.build(points, { axisXTitle: selection.x ?? rowLabel, axisYTitle: selection.y ?? '' }),
    skipped,
  };
}

export function adviseSqlCollectionChart(
  result: SqlCollectionResult,
  rowLabel: string,
  current?: SqlCollectionChartSelection | null,
) {
  const fields = sqlCollectionChartFields(result);
  const selection = current
    ? selectSqlCollectionChart(current.type, fields, current)
    : defaultSqlCollectionChart(fields);

  return {
    selection,
    label: sqlCollectionCharts[selection.type].label,
    types: sqlCollectionChartTypes.map((type) => ({ value: type, label: sqlCollectionCharts[type].label })),
    controls: sqlCollectionChartControls(selection.type, fields),
    hasMeasures: fields.measures.length > 0,
    ...sqlCollectionChartSpec(result, selection, rowLabel, fields),
  };
}
