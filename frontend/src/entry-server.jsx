import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import i18n from './i18n';
import { registerFullLocales } from './i18n.full';
import AppRoutes from './routes/AppRoutes';
import { getAllPosts, getPostBySlug, getPostMeta } from './content/blog';
import { PAGE_SEO } from './seo/routes';
import { LANGUAGES, localizePath } from './seo/localePaths';
import { takeHeadModel } from './seo/serverHead';

/**
 * Server entry of the prerender (built by scripts/prerender.mjs with `vite build --ssr`; never shipped to
 * browsers). It renders the same route table as the app with StaticRouter, in one language at a time,
 * and returns the HTML together with the head metadata the page would set in the browser.
 */

registerFullLocales();

const BASE_URL = import.meta.env.BASE_URL;

/** Language-neutral paths of every indexable page plus every article. */
const neutralPaths = () => [
    ...Object.values(PAGE_SEO).filter((route) => route.sitemap).map((route) => route.path),
    ...getAllPosts('th').map((post) => `/blog/${post.slug}`)
];

/**
 * Every page that gets its own HTML file: { language, path (language-neutral), url (as visitors see it) }.
 * An article is listed in English only when it has an English translation.
 */
export const listRoutes = () =>
    LANGUAGES.flatMap((language) =>
        neutralPaths()
            .filter((path) => {
                const slug = /^\/blog\/([^/]+)$/.exec(path)?.[1];
                return !slug || language === 'th' || getPostMeta(slug, 'en')?.language === 'en';
            })
            .map((path) => ({ language, path, url: localizePath(path, language) }))
    );

/**
 * @param {{ language: 'th' | 'en', url: string }} route url without the deployment base ("/en/blog/scaling")
 * @returns {Promise<{ html: string, head: object | null, language: string }>}
 */
export const renderRoute = async ({ language, url }) => {
    await i18n.changeLanguage(language);

    // An article's body is fetched asynchronously in the browser; the server renders it from the start
    const slug = /\/blog\/([^/?#]+)$/.exec(url)?.[1];
    if (slug) await getPostBySlug(slug, language);

    takeHeadModel();
    const base = BASE_URL.replace(/\/+$/, '');
    // react-hook-form's useForm uses useLayoutEffect, which React 18 warns about in renderToString on every
    // run of the booking page; there is nothing for it to do on the server. Every other message is kept.
    const consoleError = console.error;
    console.error = (...args) => {
        if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) consoleError(...args);
    };
    let html;
    try {
        html = renderToString(
            <StaticRouter basename={BASE_URL} location={`${base}${url}`}>
                <AppRoutes />
            </StaticRouter>
        );
    } finally {
        console.error = consoleError;
    }
    return { html, head: takeHeadModel(), language };
};
