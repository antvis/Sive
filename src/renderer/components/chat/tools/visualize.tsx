import { useI18n } from '../../../i18n';
import { ChartLineIcon } from 'lucide-react';
import { useContext, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Snippet, SnippetContent } from '@shared/schema';
import { isOptimizableChart } from '@shared/chart-optimization';
import { ChartOptimizer, ChartUpdatedContext } from '../chart-optimizer';
import { SnippetCard } from '../../SnippetCard';
import { getToolErrorText, ToolOutput } from '../../ai-elements/tool';
import type { ToolPart } from '../../ai-elements/tool';
import { ToolCallView } from '../tool-call';

function VisualizeTool({
  visualization,
  messageId,
  toolCallId,
  snippets,
  isStreaming,
}: {
  visualization: SnippetContent;
  messageId: string;
  toolCallId: string;
  snippets: Snippet[];
  isStreaming: boolean;
}) {
  const i18n = useI18n();
  const savingRef = useRef(false);
  const onUpdated = useContext(ChartUpdatedContext);
  const [optimizing, setOptimizing] = useState(false);
  const saved = snippets.some(
    (snippet) => snippet.messageId === messageId && snippet.toolCallId === toolCallId,
  );

  const save = async () => {
    if (savingRef.current || saved || isStreaming) return;
    savingRef.current = true;
    try {
      await window.workbench.snippetSave({ ...visualization, messageId, toolCallId });
      toast.success(i18n('snippet.notifications.saved'));
    } finally {
      savingRef.current = false;
    }
  };

  const { spec } = visualization;
  const canOptimize = !isStreaming && onUpdated && isOptimizableChart(spec);
  return (
    <>
      <SnippetCard
        data={visualization}
        saved={saved}
        onSave={isStreaming ? undefined : save}
        onOptimize={canOptimize ? () => setOptimizing(true) : undefined}
      />
      {canOptimize && optimizing && (
        <ChartOptimizer
          messageId={messageId}
          toolCallId={toolCallId}
          spec={spec}
          onUpdated={onUpdated}
          onClose={() => setOptimizing(false)}
        />
      )}
    </>
  );
}

export function VisualizeToolCall({
  call,
  messageId,
  snippets,
  isStreaming,
}: {
  call: ToolPart;
  messageId: string;
  snippets: Snippet[];
  isStreaming: boolean;
}) {
  const i18n = useI18n();
  const errorText = getToolErrorText(i18n, call);
  const visualization = call.state === 'output-available' ? (call.output as SnippetContent | null) : null;
  const output =
    visualization?.spec && visualization.title ? (
      <VisualizeTool
        visualization={visualization}
        messageId={messageId}
        toolCallId={call.toolCallId}
        snippets={snippets}
        isStreaming={isStreaming}
      />
    ) : undefined;

  return (
    <ToolCallView
      call={call}
      title={i18n('analysis.tools.visualize')}
      icon={ChartLineIcon}
      expandOn={output || errorText ? 'completed' : 'never'}
    >
      <ToolOutput output={output} errorText={errorText} />
    </ToolCallView>
  );
}
