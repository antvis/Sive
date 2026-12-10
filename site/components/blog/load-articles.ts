import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import MarkdownIt from 'markdown-it';
import { posts } from '../../content/posts.ts';
import type { Locale } from '../../i18n.ts';

const markdown = new MarkdownIt({ html: false, linkify: true });

export type Post = (typeof posts)[number];

export type Article = Post & {
  content: string;

  headings: { id: string; text: string }[];
};

export function loadArticles(root: string, locale: Locale): Article[] {
  const ordered = [...posts].sort((a, b) => b.date.localeCompare(a.date));
  const slugs = new Set<string>();

  return ordered.map((post) => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || slugs.has(post.slug)) {
      throw new Error(`Invalid or duplicate blog slug: ${post.slug}`);
    }
    slugs.add(post.slug);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(post.date) ||
      Number.isNaN(Date.parse(post.date)) ||
      new Date(post.date).toISOString().slice(0, 10) !== post.date
    ) {
      throw new Error(`Invalid blog date: ${post.slug}`);
    }
    const source = readFileSync(resolve(root, 'content/blog', locale, `${post.slug}.md`), 'utf8');
    if (!source.trim()) throw new Error(`Empty blog article: ${post.slug}`);
    const tokens = markdown.parse(source, {});
    const headings: Article['headings'] = [];
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.type === 'heading_open' && token.tag === 'h2') {
        const id = `section-${headings.length + 1}`;
        token.attrSet('id', id);
        headings.push({ id, text: tokens[index + 1].content });
      }
      for (const child of token.children ?? []) {
        if (child.type === 'image') {
          child.attrSet('loading', 'lazy');
        }
      }
    }
    return {
      ...post,
      content: markdown.renderer.render(tokens, markdown.options, {}),
      headings,
    };
  });
}
