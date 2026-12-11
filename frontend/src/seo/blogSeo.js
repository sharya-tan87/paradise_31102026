import { absoluteUrl } from './site.js';
import { localizePath } from './localePaths.js';
import { buildBlogPostingSchema, buildBreadcrumbSchema, buildFaqSchema } from './jsonLd.js';

/**
 * Document title of an article. A post may set its own `seoTitle`; otherwise the bare topic title
 * gets the local-search suffix. `language` is the language the article is written in.
 */
export const buildPostTitle = (post, language) => {
    if (post.seoTitle) return post.seoTitle;
    return language === 'en'
        ? `${post.title} in Klaeng, Rayong | Paradise Dental Clinic`
        : `${post.title} แกลง ระยอง | พาราไดซ์ เด็นทัล คลินิก`;
};

/**
 * Everything the article page puts in <head>.
 *
 * @param {object} business business config
 * @param {string} siteUrl
 * @param {{ slug: string, title: string, seoTitle?: string, excerpt?: string, metaDescription?: string,
 *           publishedAt: string, modifiedAt?: string, language?: string, coverImage?: { src: string } }} meta
 * @param {{ blocks?: object[], homeLabel: string, blogLabel: string, hasEnglish?: boolean }} extra
 *   `hasEnglish`: an English translation of the article exists (so the Thai page lists it as an hreflang alternate).
 *   Without a translation the English URL shows the Thai article; its canonical then points at the Thai URL.
 * @returns head metadata for usePageMeta; `path` is language-neutral, `language` is the article's own language
 */
export const buildPostSeo = (business, siteUrl, meta, { blocks, homeLabel, blogLabel, hasEnglish = false }) => {
    const language = meta.language ?? 'th';
    const path = `/blog/${meta.slug}`;
    // URLs inside the structured data are those of the language the article is written in
    const languagePath = (neutral) => localizePath(neutral, language);
    const description = meta.metaDescription || meta.excerpt;
    const imageUrl = meta.coverImage?.src ? absoluteUrl(meta.coverImage.src, siteUrl) : undefined;

    const jsonLd = [
        buildBlogPostingSchema(business, siteUrl, {
            title: meta.title,
            description,
            publishedAt: meta.publishedAt,
            modifiedAt: meta.modifiedAt,
            language,
            path: languagePath(path),
            imageUrl
        }),
        buildBreadcrumbSchema(siteUrl, [
            { name: homeLabel, path: languagePath('/') },
            { name: blogLabel, path: languagePath('/blog') },
            { name: meta.title, path: languagePath(path) }
        ]),
        buildFaqSchema(blocks)
    ].filter(Boolean);

    return {
        title: buildPostTitle(meta, language),
        description,
        image: imageUrl,
        path,
        language,
        alternates: hasEnglish,
        type: 'article',
        publishedTime: meta.publishedAt,
        modifiedTime: meta.modifiedAt,
        jsonLd
    };
};
