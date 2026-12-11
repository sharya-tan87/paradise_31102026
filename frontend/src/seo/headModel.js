import { DEFAULT_OG_IMAGE_PATH, absoluteUrl } from './site.js';
import { LANGUAGES, localizePath, normalizeLanguage, stripLanguagePrefix } from './localePaths.js';

/**
 * Everything a page puts in <head>, as plain data. The browser (usePageMeta) applies it to the DOM and
 * the prerender writes it into the static HTML, so both always carry the same tags.
 */

export const OG_LOCALES = { th: 'th_TH', en: 'en_US' };
export const HREFLANG_DEFAULT = 'x-default';

/** Absolute URL of a language-neutral path in `language` ("/" -> https://site/ and https://site/en). */
export const pageUrl = (siteUrl, path, language) => {
    const localized = localizePath(stripLanguagePrefix(path), language);
    return localized === '/' ? `${siteUrl}/` : absoluteUrl(localized, siteUrl);
};

/**
 * hreflang alternates of a page: one per language plus x-default (Thai, the site's main language).
 * Every language version lists all of them, itself included.
 */
export const buildAlternates = (siteUrl, path) => [
    ...LANGUAGES.map((language) => ({ hreflang: language, href: pageUrl(siteUrl, path, language) })),
    { hreflang: HREFLANG_DEFAULT, href: pageUrl(siteUrl, path, 'th') }
];

/**
 * @param {object} input
 * @param {string} input.siteUrl
 * @param {string} input.siteName
 * @param {boolean} [input.noindexBuild] true for the GitHub Pages demo: always noindex, no canonical/hreflang
 * @param {string} input.language language the page is written in
 * @param {string} [input.title]
 * @param {string} [input.description]
 * @param {string} [input.image] absolute URL
 * @param {string} [input.type] og:type
 * @param {string | null} [input.path] language-neutral canonical path ("/blog/scaling"); none for states without a URL
 * @param {string} [input.robots]
 * @param {boolean} [input.alternates] false when the page has no translation (no hreflang)
 * @param {string} [input.publishedTime]
 * @param {string} [input.modifiedTime]
 * @param {object | object[]} [input.jsonLd]
 * @returns {{ title?: string, meta: { attr: 'name' | 'property', key: string, content: string }[],
 *             canonical?: string, alternates: { hreflang: string, href: string }[], jsonLd: object[], robots?: string }}
 */
export const buildHeadModel = ({
    siteUrl, siteName, noindexBuild = false, language: rawLanguage, title, description, image, type, path, robots,
    alternates = true, publishedTime, modifiedTime, jsonLd
}) => {
    const language = normalizeLanguage(rawLanguage);
    const effectiveRobots = noindexBuild && !robots?.includes('noindex') ? 'noindex' : robots;
    const indexable = !noindexBuild && !effectiveRobots?.includes('noindex');
    const resolvedImage = image || absoluteUrl(DEFAULT_OG_IMAGE_PATH, siteUrl);

    const meta = [
        { attr: 'property', key: 'og:site_name', content: siteName },
        { attr: 'property', key: 'og:locale', content: OG_LOCALES[language] },
        { attr: 'property', key: 'og:type', content: type || 'website' },
        { attr: 'property', key: 'og:image', content: resolvedImage },
        { attr: 'name', key: 'twitter:card', content: 'summary_large_image' },
        { attr: 'name', key: 'twitter:image', content: resolvedImage }
    ];
    const add = (attr, key, content) => meta.push({ attr, key, content });

    if (title) {
        add('property', 'og:title', title);
        add('name', 'twitter:title', title);
    }
    if (description) {
        add('name', 'description', description);
        add('property', 'og:description', description);
        add('name', 'twitter:description', description);
    }
    if (effectiveRobots) add('name', 'robots', effectiveRobots);

    let canonical;
    let alternateLinks = [];
    if (path) {
        const url = pageUrl(siteUrl, path, language);
        add('property', 'og:url', url);
        if (indexable) {
            canonical = url;
            if (alternates) {
                alternateLinks = buildAlternates(siteUrl, path);
                const other = LANGUAGES.find((candidate) => candidate !== language);
                add('property', 'og:locale:alternate', OG_LOCALES[other]);
            }
        }
    }
    if (publishedTime) add('property', 'article:published_time', publishedTime);
    if (modifiedTime) add('property', 'article:modified_time', modifiedTime);

    const schemas = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];
    return { title, meta, canonical, alternates: alternateLinks, jsonLd: schemas, robots: effectiveRobots };
};

