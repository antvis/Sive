import type { Post } from './load-articles.ts';
import { localeHref, messages, type Locale } from '../../i18n.ts';

export function PostMeta({ post, locale }: { post: Post; locale: Locale }) {
  return (
    <div className="post-meta">
      <span>{post.category[locale]}</span>
      <span>{post.author[locale]}</span>
      <time dateTime={post.date}>{post.date.replaceAll('-', '.')}</time>
    </div>
  );
}

export function PostCard({ post, locale }: { post: Post; locale: Locale }) {
  return (
    <article className="post-card">
      <a className="post-link" href={localeHref(`/blog/${post.slug}/`, locale)}>
        <div className="post-cover">
          <img
            src={`/${post.cover}`}
            alt={post.coverAlt[locale]}
            width={post.coverWidth}
            height={post.coverHeight}
            loading="lazy"
          />
        </div>
        <div className="post-copy">
          <PostMeta post={post} locale={locale} />
          <h2>{post.title[locale]}</h2>
          <p>{post.description[locale]}</p>
          <span className="post-read">
            {messages[locale].read} <span aria-hidden="true">→</span>
          </span>
        </div>
      </a>
    </article>
  );
}
