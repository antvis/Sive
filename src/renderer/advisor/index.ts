import { z } from 'zod';
import type { MessageKey } from '@shared/i18n';
import {
  buildSqlChart,
  chartNumericValue,
  isDimension,
  type ChartData,
  type ChartSelection,
} from '@shared/sql-chart';

type ChartType = ChartSelection['type'];
type FieldSelection = Pick<ChartSelection, 'x' | 'y'>;
type ChartField = ChartData['schema'][number] & {
  kind: 'number' | 'date' | 'category';
  unique: boolean;
  identifier: boolean;
};
type ChartFields = { dimensions: ChartField[]; measures: ChartField[]; dates: ChartField[] };
type AxisDefinition = { label: MessageKey; fields: keyof ChartFields; rowNumber: boolean };
type ChartDefinition = {
  label: MessageKey;
  axes: { x: AxisDefinition; y: AxisDefinition };
  defaults: (fields: ChartFields) => FieldSelection;
  score: (fields: ChartFields) => number;
};

const isoDate = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })]);

function isDate(value: unknown) {
  if (typeof value !== 'string') return false;
  // Normalize SQL timestamp separators and compact offsets; Zod validates the calendar and time.
  const normalized = value.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  return isoDate.safeParse(normalized).success;
}

function chartFields(result: ChartData): ChartFields {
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
  label: 'chart.x',
  fields: 'dimensions',
  rowNumber: true,
};
const measureAxis: AxisDefinition = { label: 'chart.y', fields: 'measures', rowNumber: false };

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

const charts = {
  column: {
    label: 'chart.column',
    axes: { x: dimensionAxis, y: measureAxis },
    defaults: categoryDefaults,
    score: (fields) =>
      fields.dimensions.some((field) => field.kind !== 'number' && field.unique) && fields.measures.length
        ? 2
        : 0,
  },
  bar: {
    label: 'chart.bar',
    axes: { x: dimensionAxis, y: measureAxis },
    defaults: categoryDefaults,
    score: () => 0,
  },
  line: {
    label: 'chart.line',
    axes: { x: { ...dimensionAxis, label: 'chart.orderedX' }, y: measureAxis },
    defaults: (fields) => ({
      ...categoryDefaults(fields),
      x: fields.dates.find((field) => field.unique)?.name ?? categoryDefaults(fields).x,
    }),
    score: (fields) => (fields.dates.some((field) => field.unique) && fields.measures.length ? 3 : 0),
  },
  scatter: {
    label: 'chart.scatter',
    axes: { x: { ...measureAxis, label: 'chart.numericX', rowNumber: true }, y: measureAxis },
    defaults: (fields) => {
      const measures = preferredMeasures(fields);
      return {
        x: measures.length > 1 ? measures[0].name : null,
        y: (measures[1] ?? measures[0])?.name ?? null,
      };
    },
    score: (fields) => (fields.measures.filter((field) => !field.identifier).length > 1 ? 1 : 0),
  },
} satisfies Record<ChartType, ChartDefinition>;

const chartTypes = Object.keys(charts) as ChartType[];

function chartControls(type: ChartType, fields: ChartFields) {
  return (['x', 'y'] as const).map((key) => {
    const axis = charts[type].axes[key];
    return { key, ...axis, fields: fields[axis.fields] };
  });
}

function selectChart(type: ChartType, fields: ChartFields, current?: FieldSelection): ChartSelection {
  const defaults = charts[type].defaults(fields);
  const selection = { type, ...defaults };
  for (const axis of chartControls(type, fields)) {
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
      charts[type].axes.x.fields === 'measures' ? preferredMeasures(fields) : fields.dimensions;
    selection.x = candidates.find((field) => field.name !== selection.y)?.name ?? null;
  }
  return selection;
}

function defaultChart(fields: ChartFields): ChartSelection {
  // Like Dory and Metabase, local defaults stay separate from renderability and user overrides.
  // See docs/query-result-visualization.md for the upstream design references.
  const type = chartTypes.reduce((best, candidate) =>
    charts[candidate].score(fields) > charts[best].score(fields) ? candidate : best,
  );
  return selectChart(type, fields);
}

export function adviseChart(result: ChartData, rowLabel: string, current?: ChartSelection | null) {
  const fields = chartFields(result);
  const selection = current ? selectChart(current.type, fields, current) : defaultChart(fields);

  return {
    selection,
    label: charts[selection.type].label,
    types: chartTypes.map((type) => ({ value: type, label: charts[type].label })),
    controls: chartControls(selection.type, fields),
    hasMeasures: fields.measures.length > 0,
    ...buildSqlChart(result, selection, rowLabel),
  };
}
