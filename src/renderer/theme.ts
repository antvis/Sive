import type { BuiltinThemeName, ThemeSpec } from '@antv/gpt-vis';
import { createContext } from 'react';

export const ChartThemeContext = createContext<BuiltinThemeName | ThemeSpec>('light');
