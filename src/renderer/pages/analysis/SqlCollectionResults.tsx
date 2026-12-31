import { useMemo, useState, type ReactElement } from 'react';
import { ChartNoAxesCombinedIcon, RotateCcwIcon, Table2Icon } from 'lucide-react';
import type { SqlCollectionResult } from '@shared/sql-collection';
import { DataGrid } from '../../components/DataGrid';
import { Visualization } from '../../components/Visualization';
import { Button } from '../../components/ui/button';
import { SelectField } from '../../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { useI18n } from '../../i18n';
import type { ChartSelection } from '@shared/sql-chart';
import { adviseChart } from '../../advisor';

type ResultProps = {
  result: SqlCollectionResult;
  modified?: boolean;
  running: boolean;
};

export function QueryResultTabs({
  result,
  modified,
  running,
  defaultView,
  children,
}: ResultProps & { defaultView: 'chart' | 'table'; children: ReactElement }) {
  const i18n = useI18n();
  return (
    <Tabs
      defaultValue={defaultView}
      aria-busy={running}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <TabsList aria-label={i18n('sqlCollection.resultView')} className="bg-transparent p-0">
          <TabsTrigger value="table" className="font-normal">
            <Table2Icon aria-hidden="true" className="size-3.5" />
            {i18n('sqlCollection.tableView')}
          </TabsTrigger>
          <TabsTrigger value="chart" className="font-normal">
            <ChartNoAxesCombinedIcon aria-hidden="true" className="size-3.5" />
            {i18n('sqlCollection.chartView')}
          </TabsTrigger>
        </TabsList>
        <span className="ml-auto text-xs text-muted-foreground" role="status">
          {running && `${i18n('sqlCollection.running')} · `}
          {i18n('sqlCollection.resultInfo', [
            new Date(result.executedAt).toLocaleString(i18n.locale),
            result.data.length,
          ])}
        </span>
      </div>
      {(result.truncated || modified) && (
        <p className="m-0 shrink-0 border-b px-4 py-2 text-xs text-muted-foreground" role="status">
          {[result.truncated && i18n('sqlCollection.truncated'), modified && i18n('sqlCollection.modified')]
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
        {!result.data.length && (
          <p className="p-4 text-sm text-muted-foreground">{i18n('sqlCollection.empty')}</p>
        )}
      </TabsContent>
      <TabsContent
        value="chart"
        className="min-h-0 flex-1 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
      >
        {children}
      </TabsContent>
    </Tabs>
  );
}

export function SqlCollectionResults(props: ResultProps) {
  const { result } = props;
  const i18n = useI18n();
  const rowLabel = i18n('sqlCollection.chart.rowNumber');
  const [override, setSelection] = useState<ChartSelection | null>(null);
  const chart = useMemo(() => adviseChart(result, rowLabel, override), [result, override, rowLabel]);
  const { selection } = chart;

  return (
    <QueryResultTabs {...props} defaultView="table">
      {!result.data.length || !chart.hasMeasures ? (
        <p role="status" className="p-6 text-center text-sm text-muted-foreground">
          {i18n(!result.data.length ? 'sqlCollection.empty' : 'sqlCollection.chart.noNumeric')}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          <div className="flex shrink-0 flex-wrap items-end gap-3">
            <div className="grid min-w-28 flex-1 gap-1.5">
              <span className="text-xs text-muted-foreground">{i18n('sqlCollection.chart.type')}</span>
              <SelectField
                aria-label={i18n('sqlCollection.chart.type')}
                className="w-full"
                value={selection.type}
                options={chart.types.map(({ value, label }) => ({ value, label: i18n(label) }))}
                onChange={(value) =>
                  setSelection(
                    adviseChart(result, rowLabel, {
                      ...selection,
                      type: value as ChartSelection['type'],
                    }).selection,
                  )
                }
              />
            </div>
            {chart.controls.map((axis) => (
              <div key={axis.key} className="grid min-w-28 flex-1 gap-1.5">
                <span className="text-xs text-muted-foreground">{i18n(axis.label)}</span>
                <SelectField
                  aria-label={i18n(axis.label)}
                  className="w-full"
                  value={selection[axis.key] === null ? 'rows' : `field:${selection[axis.key]}`}
                  options={[
                    ...(axis.rowNumber
                      ? [{ value: 'rows', label: i18n('sqlCollection.chart.rowNumber') }]
                      : []),
                    ...axis.fields.map((field) => ({
                      value: `field:${field.name}`,
                      label: `${field.name} · ${i18n(`sqlCollection.chart.fieldKind.${field.kind}`)}`,
                    })),
                  ]}
                  onChange={(value) =>
                    setSelection({
                      ...selection,
                      [axis.key]: value === 'rows' ? null : value.slice(6),
                    })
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
              {i18n('sqlCollection.chart.reset')}
            </Button>
          </div>
          {chart.spec ? (
            <div
              className="min-h-0 flex-1 overflow-hidden"
              role="img"
              aria-label={i18n('sqlCollection.chart.description', [
                i18n(chart.label),
                selection.x ?? i18n('sqlCollection.chart.rowNumber'),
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
              {i18n(chart.issue ?? 'chart.noData')}
            </p>
          )}
          {chart.skipped > 0 && (
            <p role="status" className="m-0 shrink-0 text-xs text-muted-foreground">
              {i18n('sqlCollection.chart.skipped', [chart.skipped])}
            </p>
          )}
        </div>
      )}
    </QueryResultTabs>
  );
}
