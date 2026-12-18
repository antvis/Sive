import type { SnippetSpec } from './schema';

// GPT-Vis does not render AVA heatmaps.
const excluded = ['summary', 'table', 'heatmap'] as const;

export type ChartSpec = Exclude<SnippetSpec, string | { type: (typeof excluded)[number] }>;

export function isOptimizableChart(spec: SnippetSpec): spec is ChartSpec {
  return typeof spec !== 'string' && excluded.every((type) => type !== spec.type);
}

export type ChartTarget = { messageId: string; toolCallId: string };

export type OptimizeChartInput = ChartTarget & { instruction: string };

export type ChartPreview = { spec: ChartSpec; version: string };

export type ApplyChartInput = ChartTarget & ChartPreview;
