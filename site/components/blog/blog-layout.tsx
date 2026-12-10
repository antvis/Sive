import type { ReactNode } from 'react';
import type { Post } from './load-articles.ts';
import { Header } from '../header.tsx';
import { Footer } from '../footer.tsx';
import { localeHref, messages, type Locale } from '../../i18n.ts';

type BlogLayoutProps = {
  origin: string;

  title: string;

  description: string;

  path: string;

  locale: Locale;

  post?: Post;

  children: ReactNode;
};

export function BlogLayout({ origin, title, description, path, locale, post, children }: BlogLayoutProps) {
  const canonical = `${origin}${localeHref(path, locale)}`;
  const language = locale === 'zh' ? 'zh-CN' : 'en';
  const structuredData = post
    ? {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title[locale],
        description: post.description[locale],
        inLanguage: language,
        datePublished: `${post.date}T00:00:00+08:00`,
        author: { '@type': 'Organization', name: post.author[locale], url: origin },
        mainEntityOfPage: canonical,
      }
    : null;

  return (
    <html lang={language}>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:type" content={post ? 'article' : 'website'} />
        <meta property="og:url" content={canonical} />
        <meta property="og:locale" content={locale === 'zh' ? 'zh_CN' : 'en_US'} />
        <link rel="canonical" href={canonical} />
        <link rel="alternate" hrefLang="en" href={`${origin}${localeHref(path, 'en')}`} />
        <link rel="alternate" hrefLang="zh-CN" href={`${origin}${localeHref(path, 'zh')}`} />
        <link rel="alternate" hrefLang="x-default" href={`${origin}${localeHref(path, 'en')}`} />
        <link rel="icon" href="/assets/sive.svg" type="image/svg+xml" />
        <link rel="stylesheet" href="/style.css" />
        <link rel="stylesheet" href="/blog.css" />
        {structuredData && (
          <script
            type="application/ld+json"
            // Escape '<' so article metadata cannot close the script element.
            dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replaceAll('<', '\\u003c') }}
          />
        )}
      </head>
      <body>
        <a className="skip-link" href="#main">
          {messages[locale].skip}
        </a>
        <Header locale={locale} path={path} />
        {children}
        <Footer locale={locale} />
      </body>
    </html>
  );
}
