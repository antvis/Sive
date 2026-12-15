import { QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { McpToolInfo } from '@shared/schema';
import type { DatasetSummary } from '../types';

const client = new QueryClient();

type McpToolsKey = Pick<DatasetSummary, 'id' | 'updatedAt'>;

function mcpToolsQuery({ id, updatedAt }: McpToolsKey) {
  return queryOptions({
    queryKey: ['mcp-tools', id, updatedAt],
    queryFn: () => window.workbench.datasetListMcpTools(id),
    staleTime: 5 * 60 * 1000,
    retry: false,
    networkMode: 'always',
  });
}

export function cacheMcpTools(saved: McpToolsKey & { tools: McpToolInfo[] }) {
  client.setQueryData(mcpToolsQuery(saved).queryKey, saved.tools);
}

export function useMcpTools(dataset: DatasetSummary, visible: boolean) {
  const options = mcpToolsQuery(dataset);
  const query = useQuery({ ...options, enabled: visible }, client);

  const setEnabled = async (name: string, enabled: boolean) => {
    await window.workbench.datasetToggleMcpTool(dataset.id, name, enabled);
    client.setQueryData(
      options.queryKey,
      (tools) => tools?.map((tool) => (tool.name === name ? { ...tool, enabled } : tool)),
      { updatedAt: query.dataUpdatedAt },
    );
  };

  return { query, setEnabled };
}
