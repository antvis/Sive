import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin } from 'vite';
import { Header } from './components/header.tsx';
import { Footer } from './components/footer.tsx';
import { getLocale, locales } from './i18n.ts';

export function siteLayout(): Plugin {
  const layouts = new Map(
    locales.map((locale) => [
      locale,
      {
        header: renderToStaticMarkup(<Header locale={locale} path="/" />),
        footer: renderToStaticMarkup(<Footer locale={locale} />),
      },
    ]),
  );

  return {
    name: 'sive-layout',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        const layout = layouts.get(getLocale(path))!;
        return html
          .replace('<!-- site-header -->', layout.header)
          .replace('<!-- site-footer -->', layout.footer);
      },
    },
  };
}
