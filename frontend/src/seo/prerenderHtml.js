/**
 * String-level helpers of the prerender (scripts/prerender.mjs): merge a page's rendered markup and
 * head metadata into the built index.html. Plain ESM, no DOM, so they run in Node and in tests.
 */

/** Attribute on head tags the prerender adds to the template; the app removes them when it takes over (usePageMeta). */
export const PRERENDER_TAG_ATTRIBUTE = 'data-prerender';

/** Attribute on #root holding the pathname the markup was rendered for ("*" = the not-found page). */
export const PRERENDER_ROOT_ATTRIBUTE = 'data-prerendered';

const ROOT_PLACEHOLDER = '<div id="root"></div>';

export const escapeAttribute = (value) =>
    String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// JSON inside <script> must not be able to close the tag
const safeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * Runs right after #root, before the first paint. When the HTML in #root belongs to another URL (the SPA
 * shell serving /login, an old server rule falling back to index.html, a GitHub Pages deep link) it
 * empties it, so a visitor never sees the wrong page flash before the app renders.
 */
export const MISMATCH_SCRIPT = `<script>(function(){var r=document.getElementById('root'),p=r&&r.getAttribute('${PRERENDER_ROOT_ATTRIBUTE}');if(!p||p==='*')return;var n=function(s){return s.replace(/\\/+$/,'')};if(n(location.pathname)!==n(p)){r.textContent='';r.removeAttribute('${PRERENDER_ROOT_ATTRIBUTE}');document.head.querySelectorAll('[${PRERENDER_TAG_ATTRIBUTE}]').forEach(function(e){e.remove()})}})()</script>`;

const metaTag = (attr, key, content, marker = '') => `<meta ${attr}="${key}" content="${escapeAttribute(content)}"${marker} />`;

/**
 * Applies head metadata (see seo/headModel.js) to the template's <head>. Tags the template already has
 * (title, description, og:*, twitter:*) are replaced in place; the rest (canonical, hreflang, og:url, robots,
 * article times, JSON-LD) are appended and marked with data-prerender.
 */
export const applyHeadModel = (html, model) => {
    const marker = ` ${PRERENDER_TAG_ATTRIBUTE}`;
    let result = html;
    const extras = [];

    if (model.title) result = result.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(model.title)}</title>`);

    for (const { attr, key, content } of model.meta) {
        const existing = new RegExp(`<meta\\s+${attr}="${escapeRegExp(key)}"[^>]*>`);
        if (existing.test(result)) result = result.replace(existing, () => metaTag(attr, key, content));
        else extras.push(metaTag(attr, key, content, marker));
    }
    if (model.canonical) extras.push(`<link rel="canonical" href="${escapeAttribute(model.canonical)}"${marker} />`);
    for (const { hreflang, href } of model.alternates) {
        extras.push(`<link rel="alternate" hreflang="${hreflang}" href="${escapeAttribute(href)}"${marker} />`);
    }
    for (const schema of model.jsonLd) extras.push(`<script type="application/ld+json"${marker}>${safeJson(schema)}</script>`);

    return result.replace('</head>', () => `    ${extras.join('\n    ')}\n  </head>`);
};

/**
 * @param {string} template the built dist/index.html (empty #root)
 * @param {{ appHtml: string, language: string, head: object | null, rootPath: string, preloads?: string[] }} page
 *   `rootPath`: pathname the markup was rendered for, with the deployment base ("/about", "*" for not-found)
 */
export const buildPrerenderedHtml = (template, { appHtml, language, head, rootPath, preloads = [] }) => {
    if (!template.includes(ROOT_PLACEHOLDER)) {
        throw new Error('prerender: the template has no empty <div id="root"></div> (already prerendered?)');
    }
    let html = template.replace(/<html lang="[^"]*"/, `<html lang="${language}"`);
    if (head) html = applyHeadModel(html, head);
    if (preloads.length) {
        const links = preloads.map((href) => `<link rel="modulepreload" crossorigin href="${escapeAttribute(href)}">`);
        html = html.replace('</head>', () => `    ${links.join('\n    ')}\n  </head>`);
    }
    return html.replace(
        ROOT_PLACEHOLDER,
        () => `<div id="root" ${PRERENDER_ROOT_ATTRIBUTE}="${escapeAttribute(rootPath)}">${appHtml}</div>\n    ${MISMATCH_SCRIPT}`
    );
};

/**
 * File for a URL, laid out so Apache serves it without a redirect (`/about` -> about.html; a directory
 * named about/ would make Apache 301 to /about/): "/" -> index.html, "/en" -> en.html, "/en/blog/x" -> en/blog/x.html.
 */
export const fileForUrl = (url) => (url === '/' ? 'index.html' : `${url.replace(/^\/+|\/+$/g, '')}.html`);
