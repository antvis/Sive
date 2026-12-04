import { useI18n } from '../../i18n';
import type { ThemeSpec } from '@antv/gpt-vis';
import { THEME_PRESETS } from '@antv/gpt-vis/dist/esm/theme/presets';
import type { SnippetUpdateInput } from '@shared/schema';
import { CheckIcon, Grid2X2Icon } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { snippetLayouts, type SnippetLayout, type SnippetLayoutId } from './layout-config';

const optionsClassName =
  'min-h-0 auto-rows-max grid-cols-4 gap-2 overflow-y-auto overscroll-contain p-3 data-[state=active]:grid';

function LayoutThumbnail({
  layoutId,
  tokens,
  className,
}: {
  layoutId: SnippetLayoutId;
  tokens?: ThemeSpec['tokens'];
  className?: string;
}) {
  const poster = layoutId === 'pop';
  const terminal = layoutId === 'circuit';
  const observatory = layoutId === 'observatory';
  const brief = layoutId === 'brief';

  return (
    <span
      aria-hidden
      className={cn(
        'flex aspect-[8/5] w-full flex-col gap-1 overflow-hidden border border-line bg-surface p-1.5 text-ink',
        layoutId === 'default' && 'rounded-md',
        poster && 'border-current shadow-[1px_1px_0_currentColor]',
        terminal && '[clip-path:polygon(0_0,92%_0,100%_12%,100%_100%,8%_100%,0_88%)] border-current',
        observatory && 'grid grid-cols-[2fr_1fr] grid-rows-[auto_minmax(0,1fr)] gap-x-0',
        brief && 'border-t-2 border-t-current',
        className,
      )}
      style={{
        backgroundColor: tokens?.colorBackground,
        borderColor: tokens?.colorStroke,
        color: tokens?.colorText,
      }}
    >
      <span
        className={cn(
          'flex items-center gap-1',
          poster && 'order-last',
          terminal && 'border-b border-current/25 pb-1',
          observatory && 'col-span-2 border-b border-current/30 pb-0.5',
          brief && 'border-b border-current/50 pb-0.5',
        )}
      >
        {(observatory || brief) && <span className="size-1.5 bg-current opacity-75" />}
        {terminal && <span className="size-1.5 rounded-full bg-current opacity-70" />}
        <span
          className={cn('h-1.5 w-3/5 bg-current opacity-80', poster && 'w-4/5', !poster && 'rounded-sm')}
        />
      </span>
      <span
        className={cn(
          'flex w-3/4 flex-col gap-0.5 rounded-sm bg-page px-1 py-0.5',
          poster && 'w-3/5 self-end rounded-md border border-current/25',
          terminal && 'w-full border-l-2 border-current/50',
          observatory && 'col-start-2 row-start-2 w-full justify-center rounded-none bg-accent-soft',
          brief && 'w-full rounded-none border-s-2 border-current/50',
        )}
        style={{
          backgroundColor:
            observatory && tokens?.colorDefault && tokens.colorBackground
              ? `color-mix(in oklab, ${tokens.colorDefault} 18%, ${tokens.colorBackground})`
              : tokens?.colorSurface,
        }}
      >
        <span className="h-0.5 w-full rounded-full bg-current opacity-40" />
        <span className="h-0.5 w-2/3 rounded-full bg-current opacity-25" />
      </span>
      <span
        className={cn(
          'flex min-h-0 flex-1 items-end gap-1 border-b border-current/25 px-1',
          terminal && 'border border-current/25 pt-0.5',
          observatory && 'col-start-1 row-start-2 border-current/40 pt-0.5',
          brief && 'border-t border-current/30 pt-0.5',
        )}
      >
        {[42, 70, 54, 88, 65].map((height, index) => (
          <span
            key={height}
            className={cn('flex-1 bg-current opacity-55', !poster && 'rounded-t-sm')}
            style={{
              height: `${height}%`,
              backgroundColor: tokens?.category10?.[index] ?? tokens?.colorDefault,
            }}
          />
        ))}
      </span>
    </span>
  );
}

function PresetOption({
  label,
  selected,
  disabled,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="outline"
      aria-pressed={selected}
      aria-disabled={disabled}
      onClick={() => !disabled && !selected && onSelect()}
      className="relative min-w-0 flex-col items-stretch justify-start gap-1 p-1 text-[11px]/4 aria-disabled:opacity-60 aria-pressed:border-focus/50 aria-pressed:bg-accent-soft aria-pressed:text-accent"
    >
      {children}
      <span className="truncate px-0.5" title={label}>
        {label}
      </span>
      {selected && (
        <CheckIcon
          className="absolute top-1.5 right-1.5 size-3.5 rounded-full bg-accent p-0.5 text-accent-foreground"
          aria-hidden
        />
      )}
    </Button>
  );
}

export function TemplatePicker({
  layout,
  theme,
  themeId,
  disabled,
  onChange,
}: {
  layout: SnippetLayout;
  theme?: ThemeSpec;
  themeId: string | null;
  disabled: boolean;
  onChange: (input: Pick<SnippetUpdateInput, 'templateId' | 'themeId'>) => void;
}) {
  const i18n = useI18n();
  const tabListRef = useRef<HTMLDivElement>(null);
  const layoutLabel = i18n(layout.labelKey);
  const themeLabel = theme?.label ?? i18n('snippet.templates.appTheme');
  const followsLayout = themeId === null;
  const pickerLabel = i18n('snippet.templates.pickerLabel');
  const switchLabel = i18n('snippet.templates.switchLabel', [layoutLabel]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={switchLabel}
          title={switchLabel}
          className="text-black/50 dark:text-white/50"
        >
          <Grid2X2Icon className="size-[14px]" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={pickerLabel}
        aria-busy={disabled}
        align="end"
        className="flex w-[352px] flex-col overflow-hidden p-0"
      >
        <div className="shrink-0 px-3 pt-3 pb-2">
          <h2 className="m-0 mb-2 text-sm font-semibold text-balance">{pickerLabel}</h2>
          <div className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-page p-2">
            <LayoutThumbnail layoutId={layout.id} tokens={theme?.tokens} className="w-24 shrink-0" />
            <div className="min-w-0">
              <div role="status">
                <p className="m-0 text-sm font-semibold wrap-break-word">
                  {i18n('snippet.templates.selection', [layoutLabel, themeLabel])}
                </p>
                <p className="m-0 mt-0.5 text-xs text-muted-foreground">
                  {i18n(followsLayout ? 'snippet.templates.defaultTheme' : 'snippet.templates.customTheme')}
                </p>
              </div>
              {!followsLayout && (
                <Button
                  variant="link"
                  aria-disabled={disabled}
                  onClick={() => {
                    if (disabled) return;
                    tabListRef.current
                      ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
                      ?.focus({ preventScroll: true });
                    onChange({ themeId: null });
                  }}
                  className="mt-1 text-xs aria-disabled:opacity-60"
                >
                  {i18n('snippet.templates.resetTheme')}
                </Button>
              )}
            </div>
          </div>
        </div>
        <Tabs defaultValue="layout" className="flex min-h-0 flex-col">
          <TabsList ref={tabListRef} aria-label={pickerLabel} className="mx-3 shrink-0">
            <TabsTrigger value="layout" className="flex-1 text-xs">
              {i18n('snippet.templates.layoutLabel')}
            </TabsTrigger>
            <TabsTrigger value="theme" className="flex-1 text-xs">
              {i18n('snippet.templates.themeLabel')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="layout" className={optionsClassName}>
            {snippetLayouts.map((option) => (
              <PresetOption
                key={option.id}
                label={i18n(option.labelKey)}
                selected={layout.id === option.id}
                disabled={disabled}
                onSelect={() => onChange({ templateId: option.id })}
              >
                <LayoutThumbnail layoutId={option.id} className="gap-0.5 p-1" />
              </PresetOption>
            ))}
          </TabsContent>
          <TabsContent value="theme" className={optionsClassName}>
            {THEME_PRESETS.map((preset) => (
              <PresetOption
                key={preset.id}
                label={preset.label}
                selected={themeId === preset.id}
                disabled={disabled}
                onSelect={() => onChange({ themeId: preset.id })}
              >
                <span
                  aria-hidden
                  className="flex aspect-[8/5] flex-col justify-center gap-1.5 rounded-md border p-1.5"
                  style={{
                    backgroundColor: preset.tokens?.colorBackground,
                    borderColor: preset.tokens?.colorStroke,
                  }}
                >
                  <span
                    className="h-1 w-2/3 rounded-full"
                    style={{ backgroundColor: preset.tokens?.colorText }}
                  />
                  <span className="flex gap-0.5 overflow-hidden rounded-sm">
                    {preset.tokens?.category10?.slice(0, 4).map((color, index) => (
                      <span key={index} className="h-2 flex-1" style={{ backgroundColor: color }} />
                    ))}
                  </span>
                </span>
              </PresetOption>
            ))}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
