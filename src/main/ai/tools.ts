import { statSync } from 'node:fs';
import { tool } from 'ai';
import type { LanguageModel, Tool } from 'ai';
import { z } from 'zod';
import type { AnalysisStrategyConfig, AVA, DataSourceConfig as AvaSource } from '@antv/ava';
import type {
  DataSourceConfig,
  DatasetSemantic,
  Profile,
  Schema,
  SnippetVisualization,
} from '@shared/schema';
import { isAnalysisToolResult, preparationSteps, requireAnalysisResult } from '@shared/analysis-trace';
import type { AnalysisProgress, AnalysisToolOutput, PreparationStep } from '@shared/analysis-trace';
import { analysisStartSchema } from '@shared/api';
import { datasetLabel } from '@shared/dataSource';
import type { Preferences } from '@shared/api';
import { applyDatasetSemantic, createAnalysisTraceCollector } from '../util/ava';
import { chartFields } from '../util/chartFields';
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

type AnalysisTools = {
  analyze: ExecutableTool<Tool<AnalyzeInput, AnalysisToolOutput | AnalysisProgress, ToolOptions>>;
  visualize: ExecutableTool<Tool<{ analysisId: string; chartContext?: string }, SnippetVisualization | null>>;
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

  // Ordinary tools live as long as the agent. MCP tables belong to a single tool result.
  let prepared = false;

  async function* ensurePrepared(steps: PreparationStep[], dataId?: string, signal?: AbortSignal) {
    if (prepared) return;
    const operations = {
      async source() {
        if (mcp) return ava.source({ type: 'json', options: { data: mcp.rows(dataId) } });
        const sources = datasets.map(({ sourceConfig }, index) => {
          const config = sourceConfig as AvaSource;
          return multiSource ? { ...config, name: datasetLabel(index) } : config;
        });
        await ava.source(multiSource ? sources : sources[0]);
        const summaries = datasets.map((item, index) => sourceSummary(item, names[index]));
        return multiSource ? summaries : summaries[0];
      },
      async schema() {
        // File view definitions contain absolute paths. Only expose public table metadata.
        const { models, relationships } = await ava.schema({}, undefined, signal);
        if (multiSource) await ava.schema({}, () => ({ models, relationships }));
        return { models, relationships };
      },
      profile: () =>
        ava.profile({ metrics: ['row_count', 'null_count', 'min', 'max', 'mean'] }, undefined, signal),
      async semantic() {
        await applyDatasetSemantic(ava, { name, semantic });
        return semantic;
      },
    };

    for (const name of preparationSteps) {
      signal?.throwIfAborted();
      if (mcp) {
        await operations[name]();
        continue;
      }
      yield { preparation: [...steps, { name }] };
      try {
        steps.push({ name, output: await operations[name]() });
      } catch (error) {
        steps.push({ name, error: errorText(error) });
        throw error;
      }
    }
    if (!mcp) {
      prepared = true;
      yield { preparation: steps };
    }
  }

  return {
    analyze: tool({
      description:
        'Analyze the configured data with automatic preparation and return the actual query, SQL, text conclusion and rows.',
      inputSchema: analyzeInput,
      contextSchema: z.object({ strategy: analysisStartSchema.shape.strategy }),
      async *execute(
        { query, dataId },
        { toolCallId, context: { strategy }, abortSignal },
      ): AsyncGenerator<AnalysisProgress | AnalysisToolOutput> {
        const preparation: PreparationStep[] = [];
        const options = {
          datasetIds: datasets.map(({ id }) => id),
          datasetName: name,
          query,
          strategy,
          toolCallId,
        };
        const collector = createAnalysisTraceCollector(ava, options);
        try {
          yield* ensurePrepared(preparation, dataId, abortSignal);
          const result = await collector.run(() => ava.analyze(query, { strategy }, abortSignal));
          yield { result, trace: collector.toJSON(), preparation };
        } catch (error) {
          collector.fail(error);
          yield { result: null, error: errorText(error), trace: collector.toJSON(), preparation };
        }
      },
      toModelOutput({ output, toolCallId }) {
        if (!isAnalysisToolResult(output)) return { type: 'error-text', value: '分析未完成。' };
        if (output.result === null) {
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
      async execute(
        { analysisId, chartContext },
        { abortSignal, messages },
      ): Promise<SnippetVisualization | null> {
        const analysis = requireAnalysisResult(messages, analysisId);
        if (!analysis.data.length) return null;

        const question = getTextFromLastUserMessage(messages)?.trim() || analysis.query;
        const query = [
          `用户要求：${question}`,
          chartContext && `沿用的绘图要求：${chartContext}`,
          analysis.query !== question && `分析口径：${analysis.query}`,
          '生成图表配置时，在 config 对象的顶层附带 sourceFields，记录每个数据字段直接取自哪一列，例如 {"category":"country","value":"score","group":"year"}。使用原始列名。直方图和水波图用 value，双轴图用 category 和从 0 开始的系列序号。无法直接对应则省略，不改变图表选择。',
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

        const config = visualization.config;
        const spec = typeof config === 'string' ? config : { ...config };
        const fields = chartFields(spec, analysis.data);
        if (typeof spec !== 'string') delete spec.sourceFields;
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
          chartSource: { sql: analysis.sql, fields },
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
        const { trace: _trace, chartSource: _source, ...content } = output;
        return { type: 'json', value: JSON.parse(JSON.stringify(content)) };
      },
    }),
  };
}
