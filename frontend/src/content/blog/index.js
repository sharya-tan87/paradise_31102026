/**
 * Blog content loader (Thai and English).
 *
 * Every article lives in its own JSON file: Thai under ./posts (the master list and the
 * fallback) and, once translated, English under ./posts-en with exactly the same shape.
 * The list page and the related-article cards only need metadata, so the bodies must
 * stay out of the main bundle and out of any shared chunk. A first attempt used Vite's
 * named JSON exports (`import.meta.glob(..., { eager: true, import: 'title' })`), but
 * Rollup cannot split one JSON module, so the whole file - body included - landed in a
 * shared chunk. The split is therefore:
 *
 * - metadata (everything except `blocks`) comes from ./postIndex.json and the translated
 *   fields from ./postIndex.en.json, both derived from the post files by
 *   `node src/content/blog/buildIndex.mjs`. They are tiny, synchronous, and posts.test.js
 *   fails whenever they are out of date;
 * - bodies come from lazy globs (dynamic imports only), so each article in each language
 *   becomes its own chunk that is fetched by getPostBySlug() when the article is opened.
 *
 * Index entries without a matching post file are ignored, so the pages work with any
 * subset of the twelve articles. An article is shown in English only when both its
 * English index entry and its English body exist; otherwise the Thai version is returned
 * with `language: 'th'` so the page can say so.
 */

import postIndex from './postIndex.json';
import postIndexEn from './postIndex.en.json';

export const CATEGORIES = ['preventive', 'restorative', 'cosmetic', 'orthodontics', 'surgery', 'pediatric'];

/** 'en' for any English locale (en, en-GB, ...), otherwise 'th' (the default and fallback). */
export const normalizeLanguage = (language) =>
    typeof language === 'string' && language.toLowerCase().startsWith('en') ? 'en' : 'th';

const slugFromPath = (path) => path.replace(/^.*\//, '').replace(/\.json$/, '');

const loadersBySlug = (loaders) =>
    new Map(Object.entries(loaders).map(([path, load]) => [slugFromPath(path), load]));

const byNewestThenTitle = (language) => (a, b) =>
    b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title, language);

/**
 * Builds the loader API over an index and body loaders. Exported for tests; the app uses
 * the instance below, wired to the real files.
 *
 * @param {{ index: object[], enIndex?: object[], loaders: Record<string, () => Promise<object>>,
 *           enLoaders?: Record<string, () => Promise<object>> }} sources Loader keys are file paths ending in `{slug}.json`.
 */
export const createBlogContent = ({ index, enIndex = [], loaders, enLoaders = {} }) => {
    const thaiLoaders = loadersBySlug(loaders);
    const englishLoaders = loadersBySlug(enLoaders);
    const loaded = new Map();
    const englishMeta = new Map(enIndex.filter((entry) => englishLoaders.has(entry.slug)).map((entry) => [entry.slug, entry]));

    const thai = index.filter((post) => thaiLoaders.has(post.slug)).map((post) => ({ ...post, language: 'th' }));
    // Only the translated fields are taken over; category, date and image files stay shared
    const english = thai.map((post) => {
        const translation = englishMeta.get(post.slug);
        if (!translation) return post;
        return {
            ...post,
            title: translation.title,
            // The Thai seoTitle must not leak into the English page
            seoTitle: translation.seoTitle,
            excerpt: translation.excerpt,
            metaDescription: translation.metaDescription,
            coverImage: translation.coverImage ?? post.coverImage,
            language: 'en'
        };
    });

    const lists = {
        th: [...thai].sort(byNewestThenTitle('th')),
        en: english.sort(byNewestThenTitle('en'))
    };

    /** Metadata of every article (no body) for `language`, newest first, then by title. */
    const getAllPosts = (language = 'th') => lists[normalizeLanguage(language)];

    /** Metadata of one article, or null when the slug is unknown. Synchronous. */
    const getPostMeta = (slug, language = 'th') => getAllPosts(language).find((post) => post.slug === slug) ?? null;

    /**
     * Full article including its blocks, in `language` when translated, otherwise in Thai
     * (`language` on the result says which). Resolves to null for an unknown slug.
     * Rejects if the article chunk cannot be fetched, so the caller can offer a retry.
     */
    const getPostBySlug = async (slug, language = 'th') => {
        const meta = getPostMeta(slug, language);
        if (!meta) return null;
        const load = (meta.language === 'en' ? englishLoaders : thaiLoaders).get(slug);
        const post = await load();
        const result = { ...post, slug, language: meta.language, blocks: Array.isArray(post.blocks) ? post.blocks : [] };
        loaded.set(`${meta.language}:${slug}`, result);
        return result;
    };

    /**
     * The article body if getPostBySlug() has already fetched it, else null. Synchronous: the prerender
     * and the first client render of a prerendered article need the body in hand to produce matching markup.
     * `language` is the language the article is shown in (see `meta.language` of getPostMeta).
     */
    const getLoadedPost = (slug, language = 'th') => loaded.get(`${normalizeLanguage(language)}:${slug}`) ?? null;

    /** Up to `count` other articles, same category first, then the rest in list order. */
    const getRelatedPosts = (slug, count = 3, language = 'th') => {
        const posts = getAllPosts(language);
        const current = posts.find((post) => post.slug === slug);
        const others = posts.filter((post) => post.slug !== slug);
        const sameCategory = current ? others.filter((post) => post.category === current.category) : [];
        const rest = others.filter((post) => !sameCategory.includes(post));
        return [...sameCategory, ...rest].slice(0, count);
    };

    return { getAllPosts, getPostMeta, getPostBySlug, getLoadedPost, getRelatedPosts };
};

const blogContent = createBlogContent({
    index: postIndex,
    enIndex: postIndexEn,
    loaders: import.meta.glob('./posts/*.json', { import: 'default' }),
    enLoaders: import.meta.glob('./posts-en/*.json', { import: 'default' })
});

export const { getAllPosts, getPostMeta, getPostBySlug, getLoadedPost, getRelatedPosts } = blogContent;
