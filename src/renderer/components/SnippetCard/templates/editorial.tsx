import briefStamp from '@assets/illustrations/brief-stamp.png?inline';
import { CalendarIcon } from 'lucide-react';
import { useMemo } from 'react';
import { useI18n } from '../../../i18n';
import { cn } from '../../../lib/utils';
import { Summary } from '../../Summary';
import { Visualization } from '../../Visualization';
import { Button } from '../../ui/button';
import { AnalysisSource } from '../AnalysisSource';
import { SnippetSummary } from '../SnippetSummary';
import type { SnippetTemplateProps } from '../index';
import { getIntentIcon } from '../utils';

const summaryClassName =
  '[&_.gpt-vis-summary]:bg-transparent! [&_.gpt-vis-summary]:p-0! [&_:is(.gpt-vis-summary,.t8-container,.t8-section,.t8-p)]:[font:inherit]! [&_.t8-p]:m-0! [&_.t8-p]:text-ink!';

export function EditorialTemplate({
  layout,
  data,
  createdAt,
  mode = 'view',
  card,
}: SnippetTemplateProps & { layout: 'observatory' | 'brief' }) {
  const i18n = useI18n();
  const observatory = layout === 'observatory';
  const IntentIcon = getIntentIcon(data.intent);
  const { editing, busy, title, titleId, summaryId } = card;
  const subtitle = typeof data.spec !== 'string' ? data.spec.subtitle : undefined;
  const insightLabel = i18n('snippet.insights.title');
  const chartSpec = useMemo(
    () =>
      typeof card.chartSpec === 'string'
        ? card.chartSpec
        : { ...card.chartSpec, style: { ...card.chartSpec.style, backgroundColor: 'transparent' } },
    [card.chartSpec],
  );
  const headlineClassName = cn(
    'leading-tight font-semibold text-balance wrap-anywhere',
    observatory
      ? 'font-sans text-[26px] @[560px]:text-[34px]'
      : 'font-serif text-[32px] @[560px]:text-[42px]',
  );
  const headline = editing ? (
    <div>
      <label htmlFor={titleId} className="text-xs font-medium text-muted-foreground">
        {i18n('common.fields.title')}
      </label>
      <textarea
        id={titleId}
        autoFocus
        value={title}
        disabled={busy}
        placeholder={i18n('snippet.editor.titlePlaceholder')}
        onChange={(event) => card.setTitle(event.target.value)}
        className={cn(
          'mt-1 block field-sizing-content min-h-10 w-full resize-y rounded-md border border-line bg-surface px-2 py-1 disabled:opacity-50',
          headlineClassName,
        )}
      />
    </div>
  ) : (
    <div>
      <div id={titleId} role="heading" aria-level={3} className={cn(headlineClassName, summaryClassName)}>
        <Summary syntax={data.title} />
      </div>
      {subtitle && (
        <p
          className={cn(
            'mt-2 mb-0 text-sm text-pretty wrap-anywhere text-muted-foreground',
            !observatory && 'font-serif text-base leading-snug text-ink/75',
          )}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
  const insight =
    editing || data.summary.trim() ? (
      <section
        aria-label={insightLabel}
        className={observatory ? undefined : 'border-t-2 border-ink/65 pt-2'}
      >
        <h4 className="m-0 font-mono text-xs font-semibold uppercase text-ink">
          {editing ? <label htmlFor={summaryId}>{insightLabel}</label> : insightLabel}
        </h4>
        {editing ? (
          <textarea
            id={summaryId}
            value={card.summary}
            disabled={busy}
            placeholder={i18n('snippet.editor.descriptionPlaceholder')}
            onChange={(event) => card.setSummary(event.target.value)}
            className="mt-2 block field-sizing-content min-h-24 w-full resize-y rounded-md border border-line bg-surface p-2 text-sm leading-relaxed text-ink disabled:opacity-50"
          />
        ) : (
          <div
            className={cn(
              'mt-2 text-[14px] leading-[1.6] text-pretty wrap-anywhere',
              observatory ? 'font-sans' : 'font-serif',
              summaryClassName,
            )}
          >
            <SnippetSummary
              syntax={data.summary}
              mode={mode}
              card={card}
              buttonClassName="-ms-1 mt-1 h-6 rounded-lg px-1 text-xs font-medium text-ink hover:bg-ink/8"
            />
          </div>
        )}
      </section>
    ) : null;
  const metrics = data.metrics.length ? (
    <dl
      aria-label={i18n('snippet.metrics.title')}
      className={cn(
        'm-0 grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 @[420px]:grid-cols-1',
        !observatory &&
          '@[420px]:border-s @[420px]:border-dashed @[420px]:border-(--sheet-rule) @[420px]:ps-3 @[560px]:ps-5',
      )}
    >
      {data.metrics.map((metric, index) => (
        <div key={index} className="min-w-0 border-t border-(--sheet-rule) pt-2">
          <dt className="text-xs text-pretty wrap-anywhere text-ink">{metric.label}</dt>
          <dd className="m-0 mt-0.5 flex flex-wrap items-baseline gap-x-1 tabular-nums">
            <span
              className={cn(
                'text-[24px] leading-tight font-semibold wrap-anywhere',
                observatory ? 'font-mono' : 'font-serif',
              )}
            >
              {metric.value}
            </span>
            {metric.unit && (
              <span className="text-xs wrap-anywhere text-muted-foreground">{metric.unit}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  ) : null;
  const figure = (
    <figure
      className={cn(
        'm-0 min-w-0 border-t border-(--sheet-rule)',
        !observatory && 'flex flex-col border-t-4 border-double border-t-ink/70 pt-2',
      )}
    >
      <figcaption
        className={cn(
          'mb-2 flex min-w-0 items-center gap-2 font-mono text-xs text-muted-foreground',
          !observatory && 'order-last m-0 border-t border-(--sheet-rule) pt-2',
        )}
      >
        <span
          className={cn(
            'px-2 py-1 font-semibold',
            observatory ? 'bg-(--sheet-rail) text-ink' : 'bg-ink text-surface',
          )}
        >
          {i18n('snippet.templates.figureLabel')}
        </span>
        <span>{i18n('snippet.chart.title')}</span>
        {!observatory && (
          <svg aria-hidden viewBox="0 0 80 12" className="ms-auto h-3 w-16 shrink-0 text-ink/45">
            <path d="M0 4h28m24 0h28M0 8h28m24 0h28" fill="none" stroke="currentColor" />
            <path d="m30 6 3-2 3 2-3 2zm7 0 3-4 3 4-3 4zm7 0 3-2 3 2-3 2z" fill="currentColor" />
          </svg>
        )}
      </figcaption>
      <div
        className={cn(
          observatory &&
            'relative px-1 before:pointer-events-none before:absolute before:start-0 before:top-0 before:size-2.5 before:border-s before:border-t before:border-accent/65 after:pointer-events-none after:absolute after:end-0 after:bottom-0 after:size-2.5 after:border-e after:border-b after:border-accent/65',
        )}
      >
        <Visualization spec={chartSpec} height={300} />
      </div>
    </figure>
  );

  return (
    <article
      aria-labelledby={titleId}
      style={card.style}
      className={cn(
        '@container relative isolate min-w-0 border border-(--sheet-rule) bg-surface text-ink [--sheet-rail:color-mix(in_oklab,var(--accent)_14%,var(--surface))] [--sheet-rule:color-mix(in_oklab,var(--ink)_24%,var(--surface))]',
        observatory
          ? 'rounded-sm shadow-[3px_3px_0_var(--sheet-rule)]'
          : 'border-t-4 border-t-ink shadow-[0_3px_0_-1px_var(--surface),0_4px_0_-1px_var(--sheet-rule),0_6px_0_-2px_var(--surface),0_7px_0_-2px_var(--sheet-rule)] [--font-serif:Georgia,"Songti_SC","Noto_Serif_CJK_SC",serif] before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[url(/textures/paper-grain.svg)] before:opacity-12 after:pointer-events-none after:absolute after:end-0 after:bottom-0 after:size-4 after:bg-(--sheet-rule) after:opacity-60 after:[clip-path:polygon(0_100%,100%_0,100%_100%)]',
      )}
    >
      <header
        className={cn(
          'flex min-h-12 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-(--sheet-rule) px-5 py-2 font-mono text-xs text-muted-foreground',
          !observatory && 'border-b-4 border-double',
        )}
      >
        <span
          className={cn(
            'grid size-6 shrink-0 place-items-center text-ink',
            observatory ? 'border border-(--sheet-rule) bg-(--sheet-rail)' : 'bg-ink text-surface',
          )}
        >
          <IntentIcon aria-hidden className="size-3.5" />
        </span>
        <span className="min-w-0 wrap-anywhere">{data.intent}</span>
        {data.tags.map((tag) => (
          <span
            key={tag}
            className={cn(
              'min-w-0 border border-(--sheet-rule) px-1.5 py-0.5 wrap-anywhere',
              observatory ? 'bg-(--sheet-rail)' : 'border-dashed',
            )}
          >
            {tag}
          </span>
        ))}
      </header>
      {observatory ? (
        <div
          className={cn('grid', (insight || metrics) && '@[420px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}
        >
          <div className="grid min-w-0 content-start gap-4 p-4 @[560px]:gap-5 @[560px]:p-5">
            {headline}
            {figure}
          </div>
          {(insight || metrics) && (
            <div className="relative flex min-w-0 flex-col gap-4 bg-(--sheet-rail) p-4 pt-6 before:pointer-events-none before:absolute before:start-8 before:-top-2 before:h-2 before:w-6 before:bg-(--sheet-rail) before:[clip-path:polygon(0_100%,50%_0,100%_100%)] @[420px]:pt-4 @[420px]:before:-start-3 @[420px]:before:top-8 @[420px]:before:h-6 @[420px]:before:w-3 @[420px]:before:[clip-path:polygon(100%_0,0_50%,100%_100%)] @[560px]:gap-5 @[560px]:p-5">
              {insight}
              {metrics}
              <svg
                aria-hidden
                viewBox="0 0 120 72"
                className="-me-4 -mb-4 mt-auto hidden w-27 self-end text-accent/55 @[420px]:block @[560px]:-me-5 @[560px]:-mb-5 @[560px]:w-34"
              >
                <path
                  d="M8 72h112M24 54h96M42 36h78M60 18h60M102 0v72M84 0v72M66 16v56M48 30v42M30 50v22"
                  fill="none"
                  stroke="currentColor"
                  opacity=".25"
                />
                <path
                  d="M12 72a90 90 0 0 1 36-72M34 72a68 68 0 0 1 68-68M56 72a46 46 0 0 1 46-46M79 72a23 23 0 0 1 23-23M102 72 51 16"
                  fill="none"
                  stroke="currentColor"
                />
                <circle cx="69" cy="37" r="3" fill="currentColor" />
              </svg>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 px-5 pt-3 pb-5 @[560px]:gap-5 @[560px]:px-7">
          <div className="flex items-center gap-3 font-mono text-xs text-ink/70 before:h-1 before:flex-1 before:border-y before:border-(--sheet-rule) after:h-1 after:flex-1 after:border-y after:border-(--sheet-rule)">
            {createdAt ? (
              <time dateTime={createdAt} className="tabular-nums">
                {new Date(createdAt).toLocaleDateString(i18n.locale, { dateStyle: 'long' })}
              </time>
            ) : (
              <span aria-hidden className="size-1.5 rotate-45 border border-current" />
            )}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 @[560px]:gap-5">
            {headline}
            <div
              aria-hidden
              className="pointer-events-none relative -mt-8 size-20 -rotate-6 text-accent @[560px]:size-24"
            >
              <svg
                viewBox="0 0 28 18"
                className="absolute -end-4 top-6 w-7 opacity-60 @[560px]:top-8"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
              >
                <path d="M1 3q4.3-3 8.7 0t8.6 0 8.7 0M1 9q4.3-3 8.7 0t8.6 0 8.7 0M1 15q4.3-3 8.7 0t8.6 0 8.7 0" />
              </svg>
              <span
                className="absolute inset-0 bg-current mask-contain mask-center mask-no-repeat"
                style={{ maskImage: `url(${briefStamp})` }}
              />
            </div>
          </div>
          {(insight || metrics) && (
            <div
              className={cn(
                'grid items-start gap-4',
                insight && metrics && '@[420px]:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]',
              )}
            >
              {insight}
              {metrics}
            </div>
          )}
          {figure}
        </div>
      )}
      {card.error && (
        <p role="alert" className="m-0 px-5 pb-3 text-sm text-danger">
          {card.error}
        </p>
      )}
      {editing && (
        <div className="flex justify-end gap-2 px-5 pb-3">
          <Button variant="ghost" size="sm" disabled={busy} onClick={card.cancelEditing}>
            {i18n('common.actions.cancel')}
          </Button>
          <Button
            variant="neutral"
            size="sm"
            disabled={busy || !title.trim()}
            onClick={() => void card.saveEdits()}
          >
            {i18n(busy ? 'common.status.saving' : 'common.actions.saveChanges')}
          </Button>
        </div>
      )}
      <footer
        className={cn(
          'flex items-start justify-between gap-3 border-t border-(--sheet-rule) px-5 py-2 font-mono text-xs text-muted-foreground',
          !observatory && '@[560px]:px-7',
        )}
      >
        {mode === 'export' ? (
          <span className="inline-flex items-center gap-1.5 leading-6">
            <span
              aria-hidden
              className="size-4 bg-current [mask:url('/sive.svg')_center/contain_no-repeat]"
            />
            {i18n('snippet.export.attribution')}
          </span>
        ) : (
          <AnalysisSource question={data.question} trace={data.trace} />
        )}
        {observatory && createdAt && (
          <time
            dateTime={createdAt}
            className="ms-auto inline-flex shrink-0 items-center gap-1.5 leading-6 tabular-nums"
          >
            <CalendarIcon aria-hidden className="size-3" />
            {new Date(createdAt).toLocaleDateString(i18n.locale, { month: 'short', day: 'numeric' })}
          </time>
        )}
      </footer>
    </article>
  );
}
