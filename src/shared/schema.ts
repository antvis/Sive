// Types for database entities and IPC messages.

import type { AnalysisStrategyConfig, ChartConfig, DataSourceConfig as AvaSource } from '@antv/ava';
import type { AnalysisTrace } from './analysis-trace';
import type { SnippetQuery } from './snippet-run';
import type { ChartSelection } from './sql-chart';

export type { Profile, Schema } from '@antv/ava';

export type DatasetSemantic = { description?: string };

export type McpToolInfo = { name: string; description: string; enabled: boolean };

export type DataSourceConfig = AvaSource | { type: 'mcp'; options: { json: string } };

export type SourceContext = {
  datasetIds: string[];
};

export type AnalysisOptions = {
  strategy?: AnalysisStrategyConfig;
  model?: string;
};

export type SnippetSpec = ChartConfig;

export type SnippetMetric = {
  label: string;
  value: string;
  unit: string;
};

export type SnippetContent = {
  trace?: AnalysisTrace | null;
  question: string;
  intent: string;
  title: string;
  summary: string;
  spec: SnippetSpec;
  tags: string[];
  metrics: SnippetMetric[];
};

export type SnippetSaveInput = SnippetContent & { messageId: string; toolCallId: string };

export type SnippetUpdateInput = Partial<Pick<SnippetContent, 'title' | 'summary'>> & {
  templateId?: string;
  themeId?: string | null;
};

type SnippetExecution = {
  // Older saved executions may carry explicit SQL axes. Only the stored chart can supply them.
  query: SnippetQuery & { chart?: ChartSelection };
  // Original GPT-Vis point keys mapped to SQL column names across refreshes.
  fields?: Record<string, string>;
  executedAt: string;
  previous: Pick<SnippetContent, 'question' | 'title' | 'spec' | 'summary' | 'metrics' | 'trace'> & {
    at: string;
    tags?: string[];
    query?: SnippetQuery;
  };
};

export type SnippetTrace = AnalysisTrace & {
  titleSource?: 'generated' | 'user';
  // A null mapping marks a generated chart that cannot be replayed safely.
  chartSource?: { sql?: string; fields: Record<string, string> | null };
  execution?: SnippetExecution;
};

export type SnippetVisualization = SnippetContent & Pick<SnippetTrace, 'chartSource'>;

export type Snippet = SnippetContent & {
  id: string;
  messageId: string;
  toolCallId: string | null;
  trace: SnippetTrace | null;
  templateId: string;
  themeId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};
