import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { Post } from './load-articles.ts';
import { renderPreview } from './render-pages.tsx';
import { getLocale, localeHref, locales } from '../../i18n.ts';

export function createBlogPlugin(root: string, origin: string, ordered: readonly Post[]): Plugin {
  const previews = new Map(locales.map((locale) => [locale, renderPreview(ordered, locale)]));

  return {
    name: 'sive-blog',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        return html.replace('<!-- blog-preview -->', previews.get(getLocale(path))!);
      },
    },
    configureServer(server) {
      const articlesDir = resolve(root, 'content/blog');
      const restart = (file: string) => {
        if (file.startsWith(`${articlesDir}/`) && file.endsWith('.md')) void server.restart();
      };
      server.watcher.on('add', restart).on('change', restart).on('unlink', restart);
      server.httpServer?.once('close', () => {
        server.watcher.off('add', restart).off('change', restart).off('unlink', restart);
      });
    },
    generateBundle() {
      const urls = locales.flatMap((locale) =>
        ['/', '/blog/', ...ordered.map((post) => `/blog/${post.slug}/`)].map((path) =>
          localeHref(path, locale),
        ),
      );
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${origin}${url}</loc></url>`).join('')}</urlset>`,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,
      });
    },
  };
}
