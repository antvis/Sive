import { statSync } from 'node:fs';
import { tool } from 'ai';
import type { LanguageModel, Tool } from 'ai';
import { z } from 'zod';
import type { AnalysisStrategyConfig, AVA, DataSourceConfig as AvaSource } from '@antv/ava';
import type { DataSourceConfig, DatasetSemantic, Profile, Schema } from '@shared/schema';
import { isAnalysisToolResult, requireAnalysisResult } from '@shared/analysis-trace';
import type { AnalysisToolOutput } from '@shared/analysis-trace';
import { analysisStartSchema } from '@shared/api';
import { datasetLabel } from '@shared/dataSource';
import type { Preferences, SnippetContent } from '@shared/api';
import { applyDatasetSemantic, createAnalysisTraceCollector } from '../util/ava';
import { errorText } from '../util/error';
import { localFilePath } from '../util/localFile';
import { getTextFromLastUserMessage } from '../util/message';
import { generateSnippet } from './snippet-agent';
import type { createMcpTools } from './mcp-tools';

export type ToolDataset = {
  id: string;
  name: string;
  sourceType: DataSourceConfig['type'];
  sourceConfig: DataSourceConfig;
  schema: Schema;
  profile: Profile;
  semantic: DatasetSemantic;
};

export type ToolOptions = {
  strategy: AnalysisStrategyConfig;
};

type ExecutableTool<T extends Tool = Tool> = T & Required<Pick<T, 'execute'>>;

type AnalyzeInput = { query: string; dataId?: string };

type AnalysisTools = Record<'source' | 'schema' | 'profile' | 'semantic', ExecutableTool> & {
  analyze: ExecutableTool<Tool<AnalyzeInput, AnalysisToolOutput, ToolOptions>>;
  visualize: ExecutableTool<Tool<{ analysisId: string; chartContext?: string }, SnippetContent | null>>;
};

function sourceSummary(dataset: ToolDataset, name: string) {
  let fileSize: number | undefined;
  const file = localFilePath(dataset.sourceConfig);
  if (file) {
    try {
      fileSize = statSync(file).size;
    } catch {
      fileSize = undefined;
    }
  }
  return {
    name,
    sourceType: dataset.sourceType,
    rowCount: dataset.profile.models.find((model) => model.name === dataset.schema.models[0]?.name)?.metrics
      .row_count,
    columnCount: dataset.schema.models[0]?.columns.length ?? 0,
    fileSize,
  };
}

export function createTools(
  ava: AVA,
  datasets: ToolDataset[],
  model: LanguageModel,
  language: Preferences['language'],
  mcp?: ReturnType<typeof createMcpTools>,
): AnalysisTools {
  const query = z.object({ query: z.string().min(1) });
  const analyzeInput: z.ZodType<AnalyzeInput> = mcp
    ? query.extend({ dataId: z.string().describe('Table dataId from an MCP tool result in this turn.') })
    : query;

  const [dataset] = datasets;
  const multiSource = datasets.length > 1;
  const names = datasets.map(({ name }, index) => (multiSource ? `${datasetLabel(index)}: ${name}` : name));
  const name = names.join(', ');
  const semantic = multiSource
    ? {
        description: datasets
          .map((item, index) => `${names[index]} ${item.semantic.description ?? ''}`.trim())
          .join('\n'),
      }
    : dataset.semantic;

  async function loadSource(dataId?: string) {
    if (mcp) return ava.source({ type: 'json', options: { data: mcp.rows(dataId) } });
    const sources = datasets.map(({ sourceConfig }, index) => {
      const config = sourceConfig as AvaSource;
      return multiSource ? { ...config, name: datasetLabel(index) } : config;
    });
    await ava.source(multiSource ? sources : sources[0]);
    if (multiSource) {
      // File view definitions contain absolute paths. Keep only the public table metadata.
      const { models, relationships } = await ava.schema();
      await ava.schema({}, () => ({ models, relationships }));
    }
  }

  return {
    source: tool({
      description: 'Load the configured dataset before the first analysis.',
      inputSchema: z.object({}),
      async execute() {
        await loadSource();
        const summaries = datasets.map((item, index) => sourceSummary(item, names[index]));
        return multiSource ? summaries : summaries[0];
      },
    }),
    schema: tool({
      description: 'Infer the dataset schema after source is loaded.',
      inputSchema: z.object({}),
      execute: () => ava.schema(),
    }),
    profile: tool({
      description: 'Profile the dataset after schema is ready.',
      inputSchema: z.object({}),
      execute: () => ava.profile({ metrics: ['row_count', 'null_count', 'min', 'max', 'mean'] }),
    }),
    semantic: tool({
      description: 'Apply the configured business semantic layer after profiling.',
      inputSchema: z.object({}),
      async execute() {
        await applyDatasetSemantic(ava, { name, semantic });
        return semantic;
      },
    }),
    analyze: tool({
      description:
        'Analyze the configured dataset, loading and preparing it if no engine is loaded, and return the actual query, SQL, text conclusion and rows.',
      inputSchema: analyzeInput,
      contextSchema: z.object({ strategy: analysisStartSchema.shape.strategy }),
      async execute({ query, dataId }, { toolCallId, context: { strategy } }) {
        let failure: string | undefined;
        const options = {
          datasetIds: datasets.map(({ id }) => id),
          datasetName: name,
          query,
          strategy,
          toolCallId,
        };
        const collector = createAnalysisTraceCollector(ava, options);
        const result = await collector
          .run(async () => {
            // Persisted tool calls do not restore an in-memory engine after a restart.
            if (mcp || !ava.engine) {
              await loadSource(dataId);
              await ava.schema();
              await ava.profile({ metrics: ['row_count', 'null_count', 'min', 'max', 'mean'] });
              await applyDatasetSemantic(ava, { name, semantic });
            }
            return ava.analyze(query, { strategy });
          })
          .catch((error) => {
            failure = errorText(error);
            return null;
          });
        return failure
          ? { result, error: failure, trace: collector.toJSON() }
          : { result, trace: collector.toJSON() };
      },
      toModelOutput({ output, toolCallId }) {
        if (!isAnalysisToolResult(output) || output.result === null) {
          return {
            type: 'error-text',
            value: output.error ? `分析未完成：${output.error}` : '分析未完成。',
          };
        }
        return {
          type: 'json',
          value: JSON.parse(JSON.stringify({ analysisId: toolCallId, result: output.result })),
        };
      },
    }),
    visualize: tool({
      description: 'Create a chart for a relevant analysis result using the analysisId returned by analyze.',
      inputSchema: z.object({
        analysisId: z.string().min(1),
        chartContext: z
          .string()
          .trim()
          .optional()
          .describe('For follow-ups, describe what to keep from the previous chart. Omit for a new request.'),
      }),
      async execute({ analysisId, chartContext }, { abortSignal, messages }): Promise<SnippetContent | null> {
        const analysis = requireAnalysisResult(messages, analysisId);
        if (!analysis.data.length) return null;

        const question = getTextFromLastUserMessage(messages)?.trim() || analysis.query;
        const query = [
          `用户要求：${question}`,
          chartContext && `沿用的绘图要求：${chartContext}`,
          analysis.query !== question && `分析口径：${analysis.query}`,
        ]
          .filter(Boolean)
          .join('\n\n');
        const visualization = await ava.visualize({ query, data: analysis.data });
        if (!visualization) {
          throw new Error(
            language === 'zh-CN'
              ? '查询有数据，但未生成图表。'
              : 'The query returned data, but no chart was generated.',
          );
        }

        const spec = visualization.config;
        const title = (typeof spec !== 'string' && typeof spec.title === 'string' && spec.title) || question;
        const formatted = await generateSnippet({
          model,
          question,
          analysis,
          title,
          spec,
          language,
          abortSignal,
        });
        return {
          question,
          intent: formatted?.intent ?? (language === 'zh-CN' ? '数据笔记' : 'Data note'),
          title: formatted?.title ?? title,
          summary: formatted?.summary ?? analysis.text,
          spec,
          tags: formatted?.tags ?? [],
          metrics: formatted?.metrics ?? [],
        };
      },
      toModelOutput({ output }) {
        // Historical null outputs do not distinguish empty rows from a missing chart.
        if (!output)
          return {
            type: 'text',
            value: 'No chart was generated. If the linked analysis has no rows, report no matching data.',
          };
        const { trace: _trace, ...content } = output;
        return { type: 'json', value: JSON.parse(JSON.stringify(content)) };
      },
    }),
  };
}
