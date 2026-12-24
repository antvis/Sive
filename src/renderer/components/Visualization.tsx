import { GPTVis } from '@antv/gpt-vis';
import type { SnippetSpec } from '@shared/schema';
import sizeSensor from 'size-sensor';
import { useContext, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { ChartThemeContext } from '../theme';
import { Summary } from './Summary';

export function Visualization({
  spec,
  height = 320,
  preserveSpec = false,
}: {
  spec: SnippetSpec;
  height?: number | 'auto';
  preserveSpec?: boolean;
}) {
  const i18n = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const theme = useContext(ChartThemeContext);
  const [failedSpec, setFailedSpec] = useState<SnippetSpec>();
  const failed = failedSpec === spec;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof spec === 'string' || failed) return;
    let chart: GPTVis | undefined;
    let width = 0;
    let chartHeight = 0;

    const render = () => {
      const nextWidth = container.clientWidth;
      const nextHeight = height === 'auto' ? container.clientHeight : height;
      if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === chartHeight)) return;
      width = nextWidth;
      chartHeight = nextHeight;
      chart?.destroy();
      try {
        chart = new GPTVis({ container, width: nextWidth, height: nextHeight, theme });
        chart.render(preserveSpec ? spec : { ...spec, theme });
      } catch {
        // A saved chart may use a type the installed renderer does not recognize.
        setFailedSpec(spec);
      }
    };

    render();
    const unbind = sizeSensor.bind(container, render);
    return () => {
      unbind();
      chart?.destroy();
    };
  }, [spec, height, preserveSpec, theme, failed]);

  if (typeof spec === 'string') {
    const syntax = preserveSpec ? spec : spec.replace(/^theme\s+(light|dark)\s*$/gim, '');
    return <Summary syntax={syntax} />;
  }

  if (failed) {
    return (
      <p role="status" className="m-0 py-4 text-center text-sm text-muted-foreground">
        {i18n('errors.markdown.diagramRenderFailed')}
      </p>
    );
  }

  return (
    <div
      ref={containerRef}
      className="min-h-0 w-full min-w-0 max-w-full overflow-hidden"
      style={{ height: height === 'auto' ? '100%' : height }}
    />
  );
}
