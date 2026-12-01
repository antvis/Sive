import { GPTVis } from '@antv/gpt-vis';
import type { SnippetSpec } from '@shared/schema';
import sizeSensor from 'size-sensor';
import { useContext, useEffect, useRef } from 'react';
import { ChartThemeContext, createChartTheme, ThemeContext } from '../theme';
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
  const containerRef = useRef<HTMLDivElement>(null);
  const theme = useContext(ThemeContext);
  const templateTheme = useContext(ChartThemeContext);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof spec === 'string') return;
    const chartTheme = createChartTheme(theme, templateTheme);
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
      chart = new GPTVis({ container, width: nextWidth, height: nextHeight, theme: chartTheme });
      chart.render(preserveSpec ? spec : { ...spec, theme: chartTheme });
    };

    render();
    const unbind = sizeSensor.bind(container, render);
    return () => {
      unbind();
      chart?.destroy();
    };
  }, [spec, height, preserveSpec, theme, templateTheme]);

  if (typeof spec === 'string') {
    const syntax = preserveSpec ? spec : spec.replace(/^theme\s+(light|dark)\s*$/gim, '');
    return <Summary syntax={syntax} />;
  }

  return (
    <div
      ref={containerRef}
      className="min-h-0 w-full min-w-0 max-w-full overflow-hidden"
      style={{ height: height === 'auto' ? '100%' : height }}
    />
  );
}
