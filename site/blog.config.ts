import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { loadArticles } from './components/blog/load-articles.ts';
import { createBlogPlugin } from './components/blog/vite-plugin.ts';
import { renderPages } from './components/blog/render-pages.tsx';
import { localeHref, locales } from './i18n.ts';

const root = dirname(fileURLToPath(import.meta.url));
const origin = 'https://sive.antv.vision';

export function blog(): { pages: string[]; plugin: Plugin } {
  const articles = { en: loadArticles(root, 'en'), zh: loadArticles(root, 'zh') };
  const output = new Map(locales.flatMap((locale) => [...renderPages(articles[locale], origin, locale)]));

  // These HTML inputs are generated, ignored by Git, and rebuilt from Markdown on each start.
  for (const locale of locales) {
    rmSync(resolve(root, localeHref('/blog/', locale).slice(1)), { recursive: true, force: true });
  }
  for (const [file, html] of output) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true });
    writeFileSync(resolve(root, file), html);
  }

  return {
    pages: [...output.keys()],
    plugin: createBlogPlugin(root, origin, articles.en),
  };
}
