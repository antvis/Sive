import { numericValue } from '@shared/number';
import type { SnippetSpec } from '@shared/schema';

type Row = Record<string, unknown>;

function namedColumn(candidates: string[], role: string, title: unknown) {
  for (const hint of [title, role]) {
    if (typeof hint !== 'string') continue;
    const named = candidates.filter((key) => key.toLowerCase() === hint.toLowerCase());
    if (named.length === 1) return named[0];
  }
}

// AVA may reorder points. Verify the complete rows, including group and size,
// so matching the values of each column separately cannot swap associations.
export function chartFields(spec: SnippetSpec, rows: Row[], source: 'original' | 'replacement' = 'original') {
  if (!rows.length || typeof spec === 'string' || spec.type === 'summary') return null;
  const hints = spec.sourceFields;
  const columns = Object.keys(rows[0]);
  if (spec.type === 'table') {
    const keys = new Set(spec.data.flatMap((row) => Object.keys(row)));
    if (!keys.size || [...keys].some((key) => !columns.includes(key))) return null;
    return Object.fromEntries([...keys].map((key) => [key, key]));
  }
  const fields: Record<string, string> = Object.create(null);
  const expected = rows.map((): unknown[] => []);
  const actual = rows.map((): unknown[] => []);

  const bind = (role: string, values: unknown[], title?: unknown) => {
    if (values.some((v) => v != null && typeof v === 'object')) return false;
    const numeric = values.some((v) => typeof v === 'number');

    const normalize = (v: unknown) => (v == null ? null : numeric ? numericValue(v)?.toString() : String(v));
    const target = values.map(normalize);
    const hint =
      hints && typeof hints === 'object' && Object.hasOwn(hints, role) ? (hints as Row)[role] : undefined;
    let column: string | undefined;
    if (typeof hint === 'string') {
      if (!columns.includes(hint)) return false;
      column = hint;
    } else {
      const signature = JSON.stringify([...target].sort());
      const matches = columns.filter(
        (key) => JSON.stringify(rows.map((row) => normalize(row[key])).sort()) === signature,
      );
      column = matches.length === 1 ? matches[0] : namedColumn(matches, role, title);
      // Only old cards without the original result can fall back to the new schema.
      if (!matches.length && source === 'replacement') {
        column = namedColumn(columns, role, title);
        if (!column) {
          const compatible = columns.filter((key) => {
            const sample = rows.find((row) => row[key] != null)?.[key];
            return numeric ? typeof sample === 'number' : typeof sample === 'string';
          });
          if (compatible.length === 1) column = compatible[0];
        }
      }
    }
    if (!column) return false;
    fields[role] = column;
    if (source === 'replacement') return true;
    if (target.length !== rows.length) return false;
    for (const [index, row] of rows.entries()) {
      const value = normalize(row[column]);
      if (value === undefined) return false;
      expected[index].push(target[index]);
      actual[index].push(value);
    }
    return true;
  };

  if (spec.type === 'dual-axes') {
    if (!bind('category', spec.categories, spec.axisXTitle)) return null;
    for (const [i, series] of spec.series.entries()) {
      if (!bind(String(i), series.data, series.axisYTitle)) return null;
    }
  } else if (spec.type === 'histogram' || spec.type === 'liquid') {
    if (!bind('value', spec.type === 'histogram' ? spec.data : [spec.percent], spec.axisXTitle)) return null;
  } else {
    if (!Array.isArray(spec.data) || !spec.data.length) return null;
    const points: Row[] = spec.data;
    for (const role of new Set(points.flatMap((point) => Object.keys(point)))) {
      const title = ['category', 'time', 'x', 'column'].includes(role)
        ? spec.axisXTitle
        : ['value', 'y', 'row'].includes(role)
          ? spec.axisYTitle
          : undefined;
      const values = points.map((point) => point[role]);
      if (!bind(role, values, title)) return null;
    }
  }
  const bound = Object.values(fields);
  if (!bound.length || new Set(bound).size !== bound.length) return null;

  const signature = (data: unknown[][]) => JSON.stringify(data.map((row) => JSON.stringify(row)).sort());
  return source === 'replacement' || signature(actual) === signature(expected) ? fields : null;
}
