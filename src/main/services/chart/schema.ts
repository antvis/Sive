import { vizInputSchema } from '@antv/ava';
import { isOptimizableChart } from '@shared/chart-optimization';
import { z } from 'zod';

const target = z.strictObject({ messageId: z.string().min(1), toolCallId: z.string().min(1) });

export const optimizeChartSchema = target.extend({ instruction: z.string().trim().max(1000) });

export const chartSpecSchema = z.looseObject({ type: z.string() }).transform((config, ctx) => {
  const result = vizInputSchema.safeParse({ chartType: config.type, config });
  if (!result.success || !isOptimizableChart(result.data.config)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid chart spec' });
    return z.NEVER;
  }
  return result.data.config;
});

export const applyChartSchema = target.extend({ version: z.string().min(1), spec: chartSpecSchema });
