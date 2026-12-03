/**
 * Blog content loader.
 *
 * Every article lives in its own JSON file under ./posts. The list page and the
 * related-article cards only need metadata, so the bodies must stay out of the
 * main bundle and out of any shared chunk. A first attempt used Vite's named JSON
 * exports (`import.meta.glob(..., { eager: true, import: 'title' })`), but Rollup
 * cannot split one JSON module, so the whole file - body included - landed in a
 * shared chunk. The split is therefore:
 *
 * - metadata (everything except `blocks`) comes from ./postIndex.json, derived from
 *   the post files by `node src/content/blog/buildIndex.mjs`. It is tiny, synchronous,
 *   and posts.test.js fails whenever it is out of date;
 * - bodies come from a lazy glob (dynamic imports only), so each article becomes its
 *   own chunk that is fetched by getPostBySlug() when the article is opened.
 *
 * Index entries without a matching post file are ignored, so the pages work with any
 * subset of the twelve articles.
 */

import postIndex from './postIndex.json';

const bodyLoaders = import.meta.glob('./posts/*.json', { import: 'default' });

export const CATEGORIES = ['preventive', 'restorative', 'cosmetic', 'orthodontics', 'surgery', 'pediatric'];

const slugFromPath = (path) => path.replace(/^.*\//, '').replace(/\.json$/, '');

const LOADER_BY_SLUG = new Map(Object.entries(bodyLoaders).map(([path, load]) => [slugFromPath(path), load]));

const byNewestThenTitle = (a, b) =>
    b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title, 'th');

const POSTS = postIndex.filter((post) => LOADER_BY_SLUG.has(post.slug)).sort(byNewestThenTitle);

/** Metadata of every article (no body), newest first, then by title. */
export const getAllPosts = () => POSTS;

/** Metadata of one article, or null when the slug is unknown. Synchronous. */
export const getPostMeta = (slug) => POSTS.find((post) => post.slug === slug) ?? null;

/**
 * Full article including its blocks. Resolves to null for an unknown slug.
 * Rejects if the article chunk cannot be fetched, so the caller can offer a retry.
 */
export const getPostBySlug = async (slug) => {
    const load = LOADER_BY_SLUG.get(slug);
    if (!load) return null;
    const post = await load();
    return { ...post, slug, blocks: Array.isArray(post.blocks) ? post.blocks : [] };
};

/** Up to `count` other articles, same category first, then the rest in list order. */
export const getRelatedPosts = (slug, count = 3) => {
    const current = getPostMeta(slug);
    const others = POSTS.filter((post) => post.slug !== slug);
    const sameCategory = current ? others.filter((post) => post.category === current.category) : [];
    const rest = others.filter((post) => !sameCategory.includes(post));
    return [...sameCategory, ...rest].slice(0, count);
};
