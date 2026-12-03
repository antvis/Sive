import hljs from 'highlight.js/lib/core';
import sql from 'highlight.js/lib/languages/sql';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

const highlighter = hljs.newInstance();
highlighter.registerLanguage('sql', sql);

type Props = Pick<
  ComponentProps<'textarea'>,
  'aria-label' | 'disabled' | 'maxLength' | 'onChange' | 'onKeyDown'
> & { value: string };

export function SqlEditor({ value, disabled, ...props }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const code = useRef<HTMLElement>(null);
  const html = useMemo(() => highlighter.highlight(value, { language: 'sql' }).value, [value]);

  const syncScroll = () => {
    if (!input.current || !code.current) return;
    code.current.style.transform = `translate(${-input.current.scrollLeft}px, ${-input.current.scrollTop}px)`;
  };

  useLayoutEffect(syncScroll, [value]);

  return (
    <div
      className={cn(
        'relative h-full min-h-0 bg-surface font-mono text-sm leading-6',
        disabled && 'opacity-50',
      )}
    >
      <pre
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 m-0 overflow-hidden font-[inherit]"
      >
        <code
          ref={code}
          className={cn(
            'block w-max min-w-full px-4 py-3 font-[inherit] whitespace-pre text-foreground [tab-size:4]',
            '[&_.hljs-keyword]:text-(--sql-keyword) [&_.hljs-type]:text-(--sql-keyword)',
            '[&_.hljs-built_in]:text-(--sql-function)',
            '[&_.hljs-string]:text-(--sql-string)',
            '[&_.hljs-number]:text-(--sql-literal) [&_.hljs-literal]:text-(--sql-literal)',
            '[&_.hljs-comment]:text-(--sql-comment)',
          )}
          dangerouslySetInnerHTML={{ __html: `${html}\n` }}
        />
      </pre>
      <textarea
        {...props}
        ref={input}
        value={value}
        disabled={disabled}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        wrap="off"
        onScroll={syncScroll}
        className="relative block h-full min-h-0 w-full resize-none border-0 bg-transparent px-4 py-3 font-[inherit] text-transparent caret-foreground outline-none [tab-size:4] selection:bg-accent/20 selection:text-transparent focus-visible:ring-1 focus-visible:ring-focus/50 focus-visible:ring-inset disabled:cursor-not-allowed"
      />
    </div>
  );
}
