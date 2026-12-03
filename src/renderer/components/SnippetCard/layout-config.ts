import type { MessageKey } from '@shared/i18n';
import { THEME_PRESETS } from '@antv/gpt-vis/dist/esm/theme/presets';

export const snippetLayouts = [
  { id: 'default', labelKey: 'snippet.templates.default.label', defaultThemeId: null },
  { id: 'pop', labelKey: 'snippet.templates.pop.label', defaultThemeId: 'pop' },
  { id: 'circuit', labelKey: 'snippet.templates.circuit.label', defaultThemeId: 'neon-circuit' },
] as const satisfies readonly {
  id: string;
  labelKey: MessageKey;
  defaultThemeId: (typeof THEME_PRESETS)[number]['id'] | null;
}[];

export type SnippetLayout = (typeof snippetLayouts)[number];

export type SnippetLayoutId = SnippetLayout['id'];

export function resolveSnippetTheme(layout: SnippetLayout, themeId: string | null) {
  return (
    THEME_PRESETS.find(({ id }) => id === themeId) ??
    THEME_PRESETS.find(({ id }) => id === layout.defaultThemeId)
  );
}
