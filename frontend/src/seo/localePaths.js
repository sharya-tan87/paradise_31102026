/**
 * Language <-> URL rules. Thai is the root of the site (`/about`), English lives under `/en`
 * (`/en/about`). Plain ESM with no browser or Vite imports so the sitemap, the prerender
 * and the React helpers all share one definition.
 *
 * Only PUBLIC pages have an English URL. App routes (/dashboard, /login, /register, ...) are not
 * prefixed: they follow the language the visitor last chose (stored in localStorage).
 */

export const EN_PREFIX = '/en';
export const LANGUAGES = ['th', 'en'];
export const DEFAULT_LANGUAGE = 'th';

// Public pages (language-neutral path). Anything else is an app route or unknown.
const PUBLIC_EXACT = new Set([
    '/',
    '/about',
    '/services',
    '/contact',
    '/blog',
    '/booking',
    '/booking/success',
    '/booking/status',
    '/privacy',
    '/terms'
]);

/** "/blog/scaling" style article paths. */
const BLOG_POST = /^\/blog\/[^/]+$/;

/** Splits "/a/b?x=1#h" into the path and the rest ("?x=1#h"). */
const splitSuffix = (value) => {
    const index = value.search(/[?#]/);
    return index === -1 ? [value, ''] : [value.slice(0, index), value.slice(index)];
};

const trimTrailingSlash = (path) => (path.length > 1 ? path.replace(/\/+$/, '') || '/' : path);

/** 'en' or 'th' for any i18n language tag (en-GB -> en). */
export const normalizeLanguage = (language) =>
    typeof language === 'string' && language.toLowerCase().startsWith('en') ? 'en' : 'th';

/** True when the path (any language) starts with the English prefix as a whole segment. */
export const hasEnglishPrefix = (pathname) => pathname === EN_PREFIX || pathname.startsWith(`${EN_PREFIX}/`);

/** "/en/about" -> "/about", "/en" -> "/". Other paths are returned unchanged. */
export const stripLanguagePrefix = (value) => {
    const [path, suffix] = splitSuffix(value);
    if (!hasEnglishPrefix(path)) return value;
    return `${path.slice(EN_PREFIX.length) || '/'}${suffix}`;
};

/** True for a language-neutral path that has a Thai and an English URL. */
export const isPublicPath = (value) => {
    const path = trimTrailingSlash(splitSuffix(stripLanguagePrefix(value))[0]);
    return PUBLIC_EXACT.has(path) || BLOG_POST.test(path);
};

/**
 * URL of a language-neutral public path in `language`. Paths that are not public pages
 * (dashboard, login, external links, in-page anchors) come back unchanged.
 * Query string and hash are kept.
 */
export const localizePath = (value, language) => {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return value;
    const neutral = stripLanguagePrefix(value);
    if (!isPublicPath(neutral)) return value;
    if (normalizeLanguage(language) !== 'en') return neutral;
    const [path, suffix] = splitSuffix(neutral);
    return `${path === '/' ? EN_PREFIX : `${EN_PREFIX}${path}`}${suffix}`;
};

/**
 * Language the URL asks for, or null when the URL does not decide it (app routes, unknown paths):
 * `/en` and `/en/...` -> 'en'; a Thai public page -> 'th'.
 *
 * @param {string} pathname pathname without the deployment base ("/about", "/en/blog/scaling")
 */
export const languageFromPath = (pathname) => {
    if (hasEnglishPrefix(pathname)) return 'en';
    return isPublicPath(pathname) ? 'th' : null;
};

/** Removes the deployment base ("/paradise_31102026/") from a full pathname. */
export const stripBase = (pathname, base = '/') => {
    const prefix = base.replace(/\/+$/, '');
    if (!prefix) return pathname || '/';
    if (pathname === prefix) return '/';
    return pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
};
