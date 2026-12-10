import { renderToStaticMarkup } from 'react-dom/server';
import type { Article, Post } from './load-articles.ts';
import { BlogLayout } from './blog-layout.tsx';
import { PostCard, PostMeta } from './post-card.tsx';
import { localeHref, messages, type Locale } from '../../i18n.ts';

function ArticlePage({ post, related, locale }: { post: Article; related: readonly Post[]; locale: Locale }) {
  const t = messages[locale];
  return (
    <main id="main" className="article-page">
      <header className="article-header">
        <PostMeta post={post} locale={locale} />
        <h1>{post.title[locale]}</h1>
        <p>{post.description[locale]}</p>
      </header>
      <div className="article-layout">
        {/* Only HTML produced by the Markdown parser with html:false is inserted here. */}
        <article className="article-prose" dangerouslySetInnerHTML={{ __html: post.content }} />
        <aside className="article-toc">
          <nav aria-label={t.contents}>
            <h2>{t.contents}</h2>
            {post.headings.map(({ id, text }) => (
              <a key={id} href={`#${id}`}>
                {text}
              </a>
            ))}
          </nav>
        </aside>
      </div>
      <section className="related-posts" aria-labelledby="related-title">
        <h2 id="related-title">{t.related}</h2>
        <div>
          {related.map((other) => (
            <a key={other.slug} href={localeHref(`/blog/${other.slug}/`, locale)}>
              <span>{other.category[locale]}</span>
              <h3>{other.title[locale]}</h3>
              <span aria-hidden="true">→</span>
            </a>
          ))}
        </div>
      </section>
      <a className="back-link" href={localeHref('/blog/', locale)}>
        ← {t.back}
      </a>
    </main>
  );
}

function BlogIndex({ posts, locale }: { posts: readonly Post[]; locale: Locale }) {
  const t = messages[locale];
  return (
    <main id="main" className="blog-index">
      <header className="blog-intro">
        <h1>{t.blog}</h1>
        <p>{t.blogDescription}</p>
      </header>
      <section className="post-list" aria-label={t.latest}>
        {posts.map((post) => (
          <PostCard key={post.slug} post={post} locale={locale} />
        ))}
      </section>
    </main>
  );
}

function HomeBlog({ posts, locale }: { posts: readonly Post[]; locale: Locale }) {
  const t = messages[locale];
  return (
    <section className="home-blog" aria-labelledby="blog-title">
      <div className="home-blog-heading">
        <h2 id="blog-title">{t.homeBlogTitle}</h2>
        <p>{t.homeBlogDescription}</p>
        <a href={localeHref('/blog/', locale)}>{t.browse} →</a>
      </div>
      <div className="home-posts">
        {posts.slice(0, 2).map((post) => (
          <PostCard key={post.slug} post={post} locale={locale} />
        ))}
      </div>
    </section>
  );
}

export function renderPages(ordered: Article[], origin: string, locale: Locale) {
  const t = messages[locale];
  const output = new Map<string, string>();
  for (const post of ordered) {
    output.set(
      `${localeHref(`/blog/${post.slug}/`, locale).slice(1)}index.html`,
      '<!doctype html>\n' +
        renderToStaticMarkup(
          <BlogLayout
            origin={origin}
            locale={locale}
            title={`${post.title[locale]} · Sive ${t.blog}`}
            description={post.description[locale]}
            path={`/blog/${post.slug}/`}
            post={post}
          >
            <ArticlePage
              post={post}
              locale={locale}
              related={ordered.filter((other) => other.slug !== post.slug).slice(0, 2)}
            />
          </BlogLayout>,
        ),
    );
  }
  output.set(
    `${localeHref('/blog/', locale).slice(1)}index.html`,
    '<!doctype html>\n' +
      renderToStaticMarkup(
        <BlogLayout
          origin={origin}
          locale={locale}
          title={`${t.blog} · Sive`}
          description={t.blogDescription}
          path="/blog/"
        >
          <BlogIndex posts={ordered} locale={locale} />
        </BlogLayout>,
      ),
  );
  return output;
}

export function renderPreview(ordered: readonly Post[], locale: Locale) {
  return renderToStaticMarkup(<HomeBlog posts={ordered} locale={locale} />);
}
