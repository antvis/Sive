import { vizInputSchema } from '@antv/ava';
import type { Snippet } from '@shared/schema';
import type { SqlCollectionResult } from '@shared/sql-collection';
import { numericValue } from '@shared/number';
import { buildSqlChart } from '@shared/sql-chart';
import { chartFields } from '../../util/chartFields';
import { i18n } from '../../util/i18n';

type Row = Record<string, unknown>;
type Fields = Record<string, string>;

export function refreshOriginalChart(snippet: Snippet, result: SqlCollectionResult, history: Row[]) {
  const { spec } = snippet;
  if (!result.data.length || typeof spec === 'string' || spec.type === 'summary') return null;

  const validate = (config: unknown, fields: Fields | undefined, skipped: number) => {
    const parsed = vizInputSchema.safeParse({ chartType: spec.type, config });
    return parsed.success && typeof parsed.data.config !== 'string'
      ? { spec: parsed.data.config, fields, skipped }
      : null;
  };

  const saved = snippet.trace?.execution;
  // Manually configured charts have exact bindings, including the synthetic row axis.
  if (saved?.query.chart) {
    const selection = saved.query.chart;
    if (spec.type !== selection.type) return null;
    const chart = buildSqlChart(result, selection, i18n('sqlCollection.chart.rowNumber'));
    if (!chart.spec) return null;
    return validate({ ...spec, data: chart.spec.data }, undefined, chart.skipped);
  }

  const source = snippet.trace?.chartSource;
  const fields = source
    ? source.fields
    : (saved?.fields ??
      (history.length ? chartFields(spec, history) : chartFields(spec, result.data, 'replacement')));
  if (!fields) return null;
  const available = new Set(result.schema.map((column) => column.name));
  if (Object.values(fields).some((name) => !available.has(name))) return null;

  let config: unknown;
  if (spec.type === 'dual-axes') {
    config = {
      ...spec,
      categories: result.data.map((row) => row[fields.category]),
      series: spec.series.map((series, i) => ({
        ...series,
        data: result.data.map((row) => numericValue(row[fields[i]])?.toNumber()),
      })),
    };
  } else if (spec.type === 'histogram' || spec.type === 'liquid') {
    const histogram = spec.type === 'histogram';
    const values = result.data.map((row) => numericValue(row[fields.value])?.toNumber());
    if (!histogram && values.length !== 1) return null;
    config = histogram ? { ...spec, data: values } : { ...spec, percent: values[0] };
  } else {
    // Rebuild flat GPT-Vis observations, including group, bubble size and heatmap channels.
    // Leave the saved chart intact if we cannot reconstruct its data.
    if (!Array.isArray(spec.data) || !spec.data.length) return null;
    const points: Row[] = spec.data;
    const roles = Object.keys(fields);
    const numeric = new Set(roles.filter((role) => points.some((p) => typeof p[role] === 'number')));
    const data = result.data.map((row) =>
      Object.fromEntries(
        roles.map((role) => {
          const value = row[fields[role]];
          if (value == null || spec.type === 'table' || typeof value === 'boolean') return [role, value];
          return [role, numeric.has(role) ? numericValue(value)?.toNumber() : String(value)];
        }),
      ),
    );
    config = { ...spec, data };
  }
  return validate(config, fields, 0);
}
