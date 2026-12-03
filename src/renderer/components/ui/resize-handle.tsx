import type { ComponentProps } from 'react';
import { Separator } from 'react-resizable-panels';
import { cn } from '../../lib/utils';

export function ResizeHandle({
  className,
  orientation = 'horizontal',
  ...props
}: ComponentProps<typeof Separator> & { orientation?: 'horizontal' | 'vertical' }) {
  return (
    <Separator
      className={cn(
        'relative touch-none [-webkit-app-region:no-drag] after:pointer-events-none after:absolute after:rounded-full after:from-transparent after:via-focus/65 after:to-transparent after:opacity-0 after:transition-opacity data-[separator=hover]:after:opacity-100 data-[separator=active]:after:opacity-100 focus-visible:outline-none focus-visible:after:opacity-100 motion-reduce:after:transition-none',
        orientation === 'horizontal'
          ? 'w-(--workspace-gutter) after:inset-y-0 after:start-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-linear-to-b'
          : 'h-(--workspace-gutter) after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 after:bg-linear-to-r',
        className,
      )}
      {...props}
    />
  );
}
