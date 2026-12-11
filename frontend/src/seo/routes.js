/**
 * Per-route SEO data, kept in one place so the browser hook and Node build scripts
 * (sitemap, llms.txt, later prerendering) read the same facts.
 *
 * Titles and descriptions live in the locale files under `pageMeta.<id>` (title, description);
 * this module holds everything that is not language-specific: canonical path, robots, sitemap.
 * Node scripts can read the locale JSON and pass a lookup to `buildPageSeo`.
 */

export const ROBOTS_NOINDEX_NOFOLLOW = 'noindex, nofollow';
export const ROBOTS_NOINDEX_FOLLOW = 'noindex, follow';

/**
 * id -> { path, sitemap?, changefreq?, priority?, robots? }
 * `path` is the canonical path (no query string); null for states that have no URL of their own.
 * Pages without `robots` are indexable.
 */
export const PAGE_SEO = {
    home: { path: '/', sitemap: true, changefreq: 'weekly', priority: '1.0' },
    about: { path: '/about', sitemap: true, changefreq: 'monthly', priority: '0.6' },
    services: { path: '/services', sitemap: true, changefreq: 'monthly', priority: '0.9' },
    contact: { path: '/contact', sitemap: true, changefreq: 'monthly', priority: '0.8' },
    blog: { path: '/blog', sitemap: true, changefreq: 'weekly', priority: '0.8' },
    booking: { path: '/booking', sitemap: true, changefreq: 'monthly', priority: '0.8' },
    privacy: { path: '/privacy', sitemap: true, changefreq: 'yearly', priority: '0.3' },
    terms: { path: '/terms', sitemap: true, changefreq: 'yearly', priority: '0.3' },

    // Not for search results: account screens, transactional confirmations, errors, the staff app
    login: { path: '/login', robots: ROBOTS_NOINDEX_NOFOLLOW },
    register: { path: '/register', robots: ROBOTS_NOINDEX_NOFOLLOW },
    forgotPassword: { path: '/forgot-password', robots: ROBOTS_NOINDEX_NOFOLLOW },
    resetPassword: { path: '/reset-password', robots: ROBOTS_NOINDEX_NOFOLLOW },
    unauthorized: { path: '/unauthorized', robots: ROBOTS_NOINDEX_NOFOLLOW },
    bookingSuccess: { path: '/booking/success', robots: ROBOTS_NOINDEX_NOFOLLOW },
    bookingStatus: { path: '/booking/status', robots: ROBOTS_NOINDEX_NOFOLLOW },
    notFound: { path: null, robots: ROBOTS_NOINDEX_FOLLOW },
    dashboard: { path: null, robots: ROBOTS_NOINDEX_NOFOLLOW }
};

/** Paths that robots.txt keeps crawlers out of. */
export const ROBOTS_DISALLOW = ['/dashboard', '/api/'];

/** Indexable static routes in sitemap order. */
export const getSitemapRoutes = () =>
    Object.entries(PAGE_SEO)
        .filter(([, route]) => route.sitemap)
        .map(([id, route]) => ({ id, ...route }));

/**
 * Title, description, robots and canonical path for a route.
 *
 * @param {string} id key of PAGE_SEO
 * @param {(key: string) => string | undefined} translate returns undefined for a missing key
 * @param {{ fallbackTitle?: string }} [options] used when `pageMeta.<id>.title` is not defined
 */
export const buildPageSeo = (id, translate, { fallbackTitle } = {}) => {
    const route = PAGE_SEO[id];
    if (!route) throw new Error(`Unknown SEO route "${id}"`);
    return {
        title: translate(`pageMeta.${id}.title`) ?? fallbackTitle,
        description: translate(`pageMeta.${id}.description`),
        robots: route.robots,
        path: route.path
    };
};

/** Looks up a dotted key in a locale object loaded from JSON (for Node scripts). */
export const createJsonTranslator = (messages) => (key) => {
    const value = key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), messages);
    return typeof value === 'string' ? value : undefined;
};
