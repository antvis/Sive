import { ChevronDownIcon } from 'lucide-react';
import { useI18n } from '../../i18n';
import { cn } from '../../lib/utils';
import { Summary } from '../Summary';
import type { SnippetTemplateProps } from './index';

export function SnippetSummary({
  syntax,
  mode,
  card,
  buttonClassName,
}: Pick<SnippetTemplateProps, 'mode' | 'card'> & { syntax: string; buttonClassName?: string }) {
  const i18n = useI18n();
  const { summaryId, summaryRef, summaryExpanded, summaryOverflow, setSummaryExpanded } = card;
  const preview = mode !== 'export';

  return (
    <>
      <div
        id={summaryId}
        ref={summaryRef}
        className={preview && !summaryExpanded ? 'line-clamp-3' : undefined}
      >
        <Summary syntax={syntax} />
      </div>
      {preview && (summaryOverflow || summaryExpanded) && (
        <button
          type="button"
          aria-expanded={summaryExpanded}
          aria-controls={summaryId}
          onClick={() => setSummaryExpanded(!summaryExpanded)}
          className={cn(
            'mt-2 inline-flex items-center gap-1 p-0 text-sm leading-5 text-muted-foreground hover:text-ink focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-focus',
            buttonClassName,
          )}
        >
          {i18n(summaryExpanded ? 'snippet.insights.collapse' : 'snippet.insights.expand')}
          <ChevronDownIcon size={12} aria-hidden className={summaryExpanded ? 'rotate-180' : undefined} />
        </button>
      )}
    </>
  );
}
