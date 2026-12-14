import { z } from 'zod';

const connection = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(100),
  url: z
    .string()
    .trim()
    .max(4096)
    .refine((value) => {
      const url = URL.parse(value);
      if (!url || url.username || url.password || url.hash) return false;
      return (
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      );
    }),
});

export const mcpConnectionInput = z.discriminatedUnion('transport', [
  connection.extend({ transport: z.enum(['sse', 'streamable-http']) }),
  connection.extend({
    transport: z.literal('sse-proxy'),
    command: z
      .string()
      .trim()
      .min(1)
      .max(1024)
      .regex(/^[^\p{Cc}]+$/u),
  }),
]);

export type McpConnectionInput = z.infer<typeof mcpConnectionInput>;

export type McpConnection = McpConnectionInput & { id: string };

export type McpDataTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpDataResult = {
  tables: { path: string; rows: Record<string, unknown>[] }[];
  responseText: string;
};
