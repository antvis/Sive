import { numericValue } from '@shared/number';
import type { Snippet, SnippetMetric, SnippetSpec } from '@shared/schema';
import { plainSnippetText, type SnippetRunInput } from '@shared/snippet-run';
import type { SqlCollectionResult } from '@shared/sql-collection';
import { i18n } from '../../util/i18n';
import type { refreshOriginalChart } from './chart';

type Chart = NonNullable<ReturnType<typeof refreshOriginalChart>>;
type Row = Record<string, unknown>;

function points(spec: SnippetSpec): Row[] {
  if (typeof spec === 'string' || !('data' in spec) || !Array.isArray(spec.data)) return [];
  const data: unknown[] = spec.data;
  return data.filter((point): point is Row => !!point && typeof point === 'object');
}

// Only reuse a localized label if an old metric identifies exactly one point
// and the same series still exists. Never bind metrics by result row order.
function seriesLabels(snippet: Snippet, measure: string) {
  const previous = snippet.trace?.execution?.previous;
  const labels = new Map<string, string>();
  for (const source of [previous, snippet]) {
    if (!source?.metrics.length) continue;
    const data = points(source.spec);
    for (const metric of source.metrics) {
      const matches = data.filter((point) => numericValue(point.value)?.eq(metric.value));
      if (matches.length !== 1) continue;
      const { category, group } = matches[0];
      if (!group || !/^\d{4}$/.test(String(category)) || !metric.label.endsWith(measure)) continue;
      const name = metric.label
        .slice(0, -measure.length)
        .replace(/^\d{4}\s*[年·]?\s*/, '')
        .trim();
      if (name && metric.label.startsWith(String(category))) labels.set(String(group), name);
    }
  }
  return labels;
}

function singleRowMetrics(result: SqlCollectionResult, category?: string | null, group?: string) {
  const columns = result.schema.filter(
    ({ name }) => name !== category && name !== group && !name.endsWith('_unit'),
  );
  return columns
    .flatMap(({ name }) => {
      const item = result.data[0][name];
      if (typeof item !== 'number' && typeof item !== 'string') return [];
      const unit = result.data[0][name + '_unit'];
      return [{ label: name, value: String(item), unit: typeof unit === 'string' ? unit : '' }];
    })
    .slice(0, 3);
}

export function refreshCard(
  current: Snippet,
  input: SnippetRunInput,
  result: SqlCollectionResult,
  chart: Chart,
) {
  const { data } = result;
  const { spec, fields, skipped } = chart;
  const selection = current.trace?.execution?.query.chart;
  const value = fields?.value ?? fields?.y ?? selection?.y;
  const category = fields?.category ?? fields?.time ?? fields?.name ?? fields?.x ?? selection?.x;
  const group = fields?.group;
  const year =
    category &&
    /^(year|年份|年度)$/i.test(category) &&
    /^\d{4}$/.test(String(data[0][category])) &&
    data.every((row) => row[category] === data[0][category])
      ? String(data[0][category])
      : '';
  const period = year ? i18n('snippet.run.year', [year]) : '';
  const oldPoints = points(current.spec);
  const oldYear = oldPoints.every((p) => p.category === oldPoints[0]?.category)
    ? oldPoints[0]?.category
    : undefined;

  const updateYear = (text: string) =>
    year && /^\d{4}$/.test(String(oldYear))
      ? text.replace(/(?<!\d)\d{4}(?!\d)/g, (v) => (v === String(oldYear) ? year : v))
      : text;
  const question = input.question === current.question ? updateYear(input.question) : input.question;
  const tags = current.tags.map(updateYear);
  const measure = typeof spec.axisYTitle === 'string' ? spec.axisYTitle : value || '';
  const comparisonTitle =
    typeof spec.title === 'string' && /高于|低于|相同|higher|lower|same/i.test(spec.title);
  let chartTitle = typeof spec.title === 'string' ? updateYear(spec.title) : undefined;
  // A previous comparison is no longer a valid headline when a group disappears.
  if (comparisonTitle && measure) chartTitle = period + measure;
  let comparison = '';
  let subtitle: string | undefined;
  let metrics: SnippetMetric[] = [];

  if (data.length === 1) {
    metrics = singleRowMetrics(result, category, group);
  } else if (value && !skipped) {
    const labels = year && group ? seriesLabels(current, measure) : new Map<string, string>();
    const observations = data.flatMap((row) => {
      const number = numericValue(row[value]);
      if (!number) return [];
      const series = group ? String(row[group]) : '';
      const name = [category && !year ? row[category] : '', labels.get(series) ?? series]
        .filter((v) => v != null && v !== '')
        .join(' · ');
      const unit = row[value + '_unit'];
      const label = i18n('snippet.run.metric', [period, name, measure]).trim();
      return [{ number, name, label, value: String(row[value]), unit: typeof unit === 'string' ? unit : '' }];
    });
    const distinct = new Set(observations.map((o) => o.name)).size === data.length;
    if (observations.length === data.length && data.length <= 3 && distinct) {
      metrics = observations.map(({ label, value, unit }) => ({ label, value, unit }));
    }
    if (observations.length === data.length && new Set(observations.map((o) => o.unit)).size === 1) {
      const ordered = [...observations].sort((a, b) => a.number.comparedTo(b.number) ?? 0);
      const low = ordered[0];
      const high = ordered[ordered.length - 1];
      if (!metrics.length) {
        metrics = [
          { label: i18n('snippet.run.min', [low.label]), value: low.value, unit: low.unit },
          { label: i18n('snippet.run.max', [high.label]), value: high.value, unit: high.unit },
        ];
      }
      if (data.length === 2 && distinct && low.name && high.name) {
        const gap = high.number.minus(low.number);
        subtitle = i18n('snippet.run.gap', [
          high.name,
          high.value + high.unit,
          low.name,
          low.value + low.unit,
          gap.toFixed() + high.unit,
        ]);
        comparison = gap.isZero()
          ? i18n('snippet.run.tied', [high.name, low.name])
          : i18n('snippet.run.difference', [high.name, low.name, gap.toFixed() + high.unit]);
        if (comparisonTitle) {
          chartTitle = i18n(gap.isZero() ? 'snippet.run.equal' : 'snippet.run.higher', [
            period,
            high.name,
            measure,
            low.name,
          ]);
        }
      }
    }
  }
  const summary = metrics.length
    ? [
        ...metrics.map((m) => i18n('snippet.run.fact', [m.label, m.value + m.unit])),
        comparison,
        year && i18n('snippet.run.singleYear', [year]),
      ]
        .filter(Boolean)
        .join(' ')
    : i18n('snippet.run.summary', [data.length, data.length - skipped]);
  const title =
    input.title !== current.title
      ? input.title
      : comparisonTitle && chartTitle && plainSnippetText(current.title) === spec.title
        ? chartTitle
        : updateYear(input.title);
  const refreshed = { ...spec };
  if (chartTitle) refreshed.title = plainSnippetText(chartTitle);
  if (spec.subtitle) refreshed.subtitle = subtitle ?? plainSnippetText(summary);
  return { title, question, tags, metrics, summary, spec: refreshed };
}
