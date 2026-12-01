import { useMemo, useState } from 'react';
import { ChartNoAxesCombinedIcon, RotateCcwIcon, Table2Icon } from 'lucide-react';
import type { QueryResult } from '@shared/query';
import { DataGrid } from '../../components/DataGrid';
import { Visualization } from '../../components/Visualization';
import { Button } from '../../components/ui/button';
import { SelectField } from '../../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { useI18n } from '../../i18n';
import {
  defaultQueryChart,
  queryChartControls,
  queryChartFields,
  queryChartSpec,
  queryCharts,
  queryChartTypes,
  selectQueryChart,
} from '../../utils/query-chart';
import type { QueryChartSelection, QueryChartType } from '../../utils/query-chart';

export function QueryResults({
  result,
  modified,
  running,
}: {
  result: QueryResult;
  modified: boolean;
  running: boolean;
}) {
  const i18n = useI18n();
  const [override, setSelection] = useState<QueryChartSelection | null>(null);
  const fields = useMemo(() => queryChartFields(result), [result]);
  const selection = useMemo(
    () => (override ? selectQueryChart(override.type, fields, override) : defaultQueryChart(fields)),
    [fields, override],
  );
  const chart = useMemo(
    () => queryChartSpec(result, selection, i18n('query.chart.rowNumber'), fields),
    [result, selection, fields, i18n.locale],
  );
  const definition = queryCharts[selection.type];

  return (
    <Tabs
      defaultValue="table"
      aria-busy={running}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <TabsList aria-label={i18n('query.resultView')} className="bg-transparent p-0">
          <TabsTrigger value="table" className="font-normal">
            <Table2Icon aria-hidden="true" className="size-3.5" />
            {i18n('query.tableView')}
          </TabsTrigger>
          <TabsTrigger value="chart" className="font-normal">
            <ChartNoAxesCombinedIcon aria-hidden="true" className="size-3.5" />
            {i18n('query.chartView')}
          </TabsTrigger>
        </TabsList>
        <span className="ml-auto text-xs text-muted-foreground" role="status">
          {running && `${i18n('query.running')} · `}
          {i18n('query.resultInfo', [
            new Date(result.executedAt).toLocaleString(i18n.locale),
            result.data.length,
          ])}
        </span>
      </div>
      {(result.truncated || modified) && (
        <p className="m-0 shrink-0 border-b px-4 py-2 text-xs text-muted-foreground" role="status">
          {[result.truncated && i18n('query.truncated'), modified && i18n('query.modified')]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <TabsContent
        value="table"
        className="min-h-0 flex-1 data-[state=active]:flex data-[state=active]:flex-col"
      >
        <DataGrid
          rows={result.data}
          columns={result.schema}
          profile={undefined}
          resetKey={Date.parse(result.executedAt)}
        />
        {!result.data.length && <p className="p-4 text-sm text-muted-foreground">{i18n('query.empty')}</p>}
      </TabsContent>
      <TabsContent
        value="chart"
        className="min-h-0 flex-1 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
      >
        {!result.data.length || !fields.measures.length ? (
          <p role="status" className="p-6 text-center text-sm text-muted-foreground">
            {i18n(!result.data.length ? 'query.empty' : 'query.chart.noNumeric')}
          </p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
            <div className="flex shrink-0 flex-wrap items-end gap-3">
              <div className="grid min-w-28 flex-1 gap-1.5">
                <span className="text-xs text-muted-foreground">{i18n('query.chart.type')}</span>
                <SelectField
                  aria-label={i18n('query.chart.type')}
                  className="w-full"
                  value={selection.type}
                  options={queryChartTypes.map((type) => ({
                    value: type,
                    label: i18n(queryCharts[type].label),
                  }))}
                  onChange={(value) =>
                    setSelection(selectQueryChart(value as QueryChartType, fields, selection))
                  }
                />
              </div>
              {queryChartControls(selection.type, fields).map((axis) => (
                <div key={axis.key} className="grid min-w-28 flex-1 gap-1.5">
                  <span className="text-xs text-muted-foreground">{i18n(axis.label)}</span>
                  <SelectField
                    aria-label={i18n(axis.label)}
                    className="w-full"
                    value={selection[axis.key] === null ? 'rows' : `field:${selection[axis.key]}`}
                    options={[
                      ...(axis.rowNumber ? [{ value: 'rows', label: i18n('query.chart.rowNumber') }] : []),
                      ...axis.fields.map((field) => ({
                        value: `field:${field.name}`,
                        label: `${field.name} · ${i18n(`query.chart.fieldKind.${field.kind}`)}`,
                      })),
                    ]}
                    onChange={(value) =>
                      setSelection({ ...selection, [axis.key]: value === 'rows' ? null : value.slice(6) })
                    }
                  />
                </div>
              ))}
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 font-normal"
                disabled={override === null}
                onClick={() => setSelection(null)}
              >
                <RotateCcwIcon aria-hidden="true" className="size-3.5" />
                {i18n('query.chart.reset')}
              </Button>
            </div>
            {chart.spec ? (
              <div
                className="min-h-0 flex-1 overflow-hidden"
                role="img"
                aria-label={i18n('query.chart.description', [
                  i18n(definition.label),
                  selection.x ?? i18n('query.chart.rowNumber'),
                  selection.y ?? '',
                ])}
              >
                <Visualization spec={chart.spec} height="auto" />
              </div>
            ) : (
              <p
                role="status"
                className="m-0 flex min-h-0 flex-1 items-center justify-center px-3 text-center text-sm text-muted-foreground"
              >
                {i18n(chart.issue ?? 'query.chart.noData')}
              </p>
            )}
            {chart.skipped > 0 && (
              <p role="status" className="m-0 shrink-0 text-xs text-muted-foreground">
                {i18n('query.chart.skipped', [chart.skipped])}
              </p>
            )}
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}
