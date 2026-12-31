import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ThemeSpec } from '@antv/gpt-vis';
import type { SnippetContent, SnippetUpdateInput } from '@shared/schema';
import { errorMessage } from '../../utils';

// GPT-Vis abbreviates default labels to two decimals. Keep short decimal
// measurements readable alongside the card metrics without changing stored options.
export function displayChart(spec: SnippetContent['spec']) {
  if (
    typeof spec !== 'string' &&
    (spec.type === 'column' || spec.type === 'bar') &&
    spec.label === true &&
    spec.data.every(
      ({ value }) =>
        typeof value === 'number' && Math.abs(value) < 1000 && Number(value.toFixed(6)) === value,
    ) &&
    spec.data.some(({ value }) => Number(value.toFixed(2)) !== value)
  ) {
    return { ...spec, label: { format: '.6~f' } };
  }
  return spec;
}

export function useSnippetCard(
  data: SnippetContent,
  templateId: string,
  onUpdate?: (input: SnippetUpdateInput) => Promise<void>,
  theme?: ThemeSpec,
) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(data.title);
  const [summary, setSummary] = useState(data.summary);
  const [pending, setPending] = useState<'save' | 'refresh' | null>(null);
  const [error, setError] = useState('');
  const titleId = useId();
  const summaryId = useId();
  const summaryRef = useRef<HTMLDivElement>(null);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [summaryOverflow, setSummaryOverflow] = useState(false);

  useEffect(() => {
    setSummaryExpanded(false);
    const content = summaryRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => {
      setSummaryOverflow(content.scrollHeight > content.clientHeight);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [data.summary, editing, templateId, theme]);
  const tokens = theme?.tokens;
  const style = tokens
    ? ({
        '--surface': tokens.colorBackground,
        '--page': tokens.colorSurface,
        '--ink': tokens.colorText,
        '--muted': tokens.colorTextSecondary,
        '--muted-foreground': tokens.colorTextSecondary,
        '--line': tokens.colorStroke,
        '--accent': tokens.colorDefault,
        '--accent-secondary': tokens.category10?.[1],
        '--accent-soft': tokens.colorSurface,
        '--danger': tokens.colorNegative,
        fontFamily: tokens.fontFamily,
        colorScheme: theme.baseTheme === 'dark' ? 'dark' : 'light',
      } as CSSProperties)
    : undefined;
  const subtitle = typeof data.spec !== 'string' ? data.spec.subtitle : undefined;
  const chartSpec = useMemo(() => {
    const spec = displayChart(data.spec);
    return typeof spec === 'string' ? spec : { ...spec, title: undefined, subtitle: undefined };
  }, [data.spec]);

  const run = async (action: () => Promise<void>, kind: 'save' | 'refresh' = 'save') => {
    setPending(kind);
    setError('');
    try {
      await action();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setPending(null);
    }
  };

  const startEditing = () => {
    setTitle(data.title);
    setSummary(data.summary);
    setError('');
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setError('');
  };

  const saveEdits = async () => {
    if (onUpdate && (await run(() => onUpdate({ title: title.trim(), summary: summary.trim() })))) {
      setEditing(false);
    }
  };

  return {
    editing,
    title,
    subtitle: typeof subtitle === 'string' ? subtitle : undefined,
    setTitle,
    summary,
    setSummary,
    busy: pending !== null,
    refreshing: pending === 'refresh',
    error,
    titleId,
    summaryId,
    summaryRef,
    summaryExpanded,
    setSummaryExpanded,
    summaryOverflow,
    style,
    chartSpec,
    run,
    startEditing,
    cancelEditing,
    saveEdits,
  };
}
