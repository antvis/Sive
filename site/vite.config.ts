import { fileURLToPath } from 'node:url';
import { defineConfig, type ViteDevServer } from 'vite';
import { blog } from './blog.config.ts';
import { siteLayout } from './layout.config.tsx';

const { pages, plugin } = blog();

function serveChinesePage({ middlewares }: Pick<ViteDevServer, 'middlewares'>) {
  middlewares.use((request, _response, next) => {
    request.url = request.url?.replace(/^\/zh(?=\?|$)/, '/zh/');
    next();
  });
}

export default defineConfig({
  appType: 'mpa',
  base: './',
  plugins: [
    siteLayout(),
    plugin,
    {
      name: 'site-google-analytics',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'script',
          children: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
          injectTo: 'head',
        },
        {
          tag: 'script',
          attrs: { async: true, src: 'https://www.googletagmanager.com/gtm.js?id=GTM-NNN8MN4X' },
          injectTo: 'head',
        },
      ],
    },
    {
      name: 'chinese-page',
      configureServer: serveChinesePage,
      configurePreviewServer: serveChinesePage,
    },
  ],
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  css: {
    transformer: 'lightningcss',
    lightningcss: {
      targets: {
        chrome: 111 << 16,
        edge: 111 << 16,
        firefox: 114 << 16,
        safari: (16 << 16) | (4 << 8),
        ios_saf: (16 << 16) | (4 << 8),
      },
    },
  },
  build: {
    rolldownOptions: {
      input: [
        fileURLToPath(new URL('./index.html', import.meta.url)),
        fileURLToPath(new URL('./zh/index.html', import.meta.url)),
        ...pages.map((page) => fileURLToPath(new URL(page, import.meta.url))),
      ],
    },
    target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    cssMinify: 'lightningcss',
  },
});
