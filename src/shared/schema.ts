// Types for database entities and IPC messages.

import type { AnalysisStrategyConfig, ChartConfig, DataSourceConfig as AvaSource } from '@antv/ava';
import type { AnalysisTrace } from './analysis-trace';

export type { Profile, Schema } from '@antv/ava';

export type DatasetSemantic = { description?: string };

type McpToolInfo = { name: string; description: string; readOnly: boolean };

export type DataSourceConfig = AvaSource | { type: 'mcp'; options: { json: string } };

export type StoredSourceConfig = AvaSource | { type: 'mcp'; options: { json: string; tools: McpToolInfo[] } };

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

export type Snippet = SnippetContent & {
  id: string;
  messageId: string;
  toolCallId: string | null;
  trace: AnalysisTrace | null;
  templateId: string;
  themeId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};
