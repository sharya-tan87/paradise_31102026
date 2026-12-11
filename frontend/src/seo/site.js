/**
 * Single source of truth for the production origin and the build flags the SEO code depends on.
 *
 * Plain JS with no Vite-only imports, so Node scripts (sitemap, prerender) can import it too.
 * Change the production domain by setting VITE_SITE_URL at build time, or edit DEFAULT_SITE_URL.
 */

// UNCONFIRMED: taken from apache-paradise.conf (ServerName). Replace once the clinic confirms its domain.
export const DEFAULT_SITE_URL = 'https://paradisedental.com'

/**
 * Validates a site URL and strips trailing slashes. Blank falls back to the default;
 * a malformed value throws so a typo in the build environment cannot ship silently.
 * A path prefix is allowed (GitHub Pages: https://owner.github.io/repo).
 */
export const normalizeSiteUrl = (value) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) return DEFAULT_SITE_URL;
    if (!/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(trimmed)) {
        throw new Error(`VITE_SITE_URL must be an absolute http(s) URL without query or hash (got "${value}")`);
    }
    return trimmed.replace(/\/+$/, '');
};

// Vite inlines import.meta.env in the browser bundle; plain Node has neither, so fall back to process.env
const readEnv = (name) => import.meta.env?.[name] ?? globalThis.process?.env?.[name];

export const SITE_URL = normalizeSiteUrl(readEnv('VITE_SITE_URL'));

/** True for builds that must stay out of search results (the GitHub Pages demo). */
export const isNoindexBuild = (value = readEnv('VITE_NOINDEX')) => String(value).toLowerCase() === 'true';

export const NOINDEX_BUILD = isNoindexBuild();

/** Absolute URL for a site-relative path ("/about", "img/og-default.png"). */
export const absoluteUrl = (path = '/', siteUrl = SITE_URL) => `${siteUrl}${path.startsWith('/') ? path : `/${path}`}`;

export const DEFAULT_OG_IMAGE_PATH = '/img/og-default.png';
export const OG_IMAGE_SIZE = { width: 1200, height: 630 };
