import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import businessConfig from '../config/business';
import { NOINDEX_BUILD, SITE_URL } from '../seo/site';
import { buildHeadModel } from '../seo/headModel';
import { recordHeadModel } from '../seo/serverHead';

// The prerender (scripts/prerender.mjs) marks the head tags it adds on top of the template with this attribute.
// They are removed the first time the app sets its own, so nothing is duplicated once JavaScript runs.
const PRERENDERED_ATTRIBUTE = 'data-prerender'; // keep in sync with scripts/prerender.mjs
let prerenderedTagsPurged = false;

const purgePrerenderedTags = () => {
    if (prerenderedTagsPurged) return;
    prerenderedTagsPurged = true;
    document.head.querySelectorAll(`[${PRERENDERED_ATTRIBUTE}]`).forEach((element) => element.remove());
};

// Sets a <meta> tag and returns a function that puts the page back as it was
const setMeta = (attribute, key, content) => {
    let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
    const created = !element;
    if (created) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
    }
    const previous = element.getAttribute('content');
    element.setAttribute('content', content);

    return () => {
        if (created) element.remove();
        else if (previous === null) element.removeAttribute('content');
        else element.setAttribute('content', previous);
    };
};

// Same for <link rel="canonical">
const setCanonical = (href) => {
    let element = document.head.querySelector('link[rel="canonical"]');
    const created = !element;
    if (created) {
        element = document.createElement('link');
        element.setAttribute('rel', 'canonical');
        document.head.appendChild(element);
    }
    const previous = element.getAttribute('href');
    element.setAttribute('href', href);

    return () => {
        if (created) element.remove();
        else if (previous === null) element.removeAttribute('href');
        else element.setAttribute('href', previous);
    };
};

// <link rel="alternate" hreflang="..."> (one per language plus x-default)
const setAlternate = (hreflang, href) => {
    let element = document.head.querySelector(`link[rel="alternate"][hreflang="${hreflang}"]`);
    const created = !element;
    if (created) {
        element = document.createElement('link');
        element.setAttribute('rel', 'alternate');
        element.setAttribute('hreflang', hreflang);
        document.head.appendChild(element);
    }
    const previous = element.getAttribute('href');
    element.setAttribute('href', href);

    return () => {
        if (created) element.remove();
        else element.setAttribute('href', previous ?? '');
    };
};

/**
 * Per-page <title>, description, canonical, robots, Open Graph / Twitter tags and JSON-LD.
 * Everything is restored (and created tags removed) when the page unmounts or the values change,
 * so nothing leaks from one route to the next.
 *
 * `title` is used as the full document title; use `formatPageTitle` (usePageTitle) for the
 * "<page> | Paradise Dental Clinic" form.
 *
 * Canonical and og:url come from `path` (a site-relative path such as "/blog"; never pass the
 * query string, so /blog?category=x canonicalises to /blog). Pages without a `path` get neither.
 * On a noindex build (GitHub Pages demo) the page is always noindex and has no canonical.
 *
 * @param {{ title?: string, description?: string, image?: string, type?: string, path?: string | null,
 *           robots?: string, publishedTime?: string, modifiedTime?: string, jsonLd?: object | object[],
 *           language?: string, alternates?: boolean }} meta `image` must be an absolute URL.
 *   `language` is the language the page content is in (default: the UI language); `alternates: false`
 *   leaves out the hreflang links for a page that exists in one language only.
 */
const usePageMeta = ({ title, description, image, type, path, robots, alternates, language: languageOverride, publishedTime, modifiedTime, jsonLd }) => {
    // useTranslation re-renders on a language change, so og:locale and the canonical URL follow the toggle
    const { i18n } = useTranslation();
    const language = languageOverride ?? i18n.language;

    // The object identity changes every render, the serialised form does not
    const model = buildHeadModel({
        siteUrl: SITE_URL, siteName: businessConfig.clinic.name, noindexBuild: NOINDEX_BUILD,
        language, title, description, image, type, path, robots, alternates, publishedTime, modifiedTime, jsonLd
    });
    // Prerender (server render): effects do not run, so hand the model to the build script
    if (import.meta.env.SSR) recordHeadModel(model);
    const modelText = JSON.stringify(model);

    useEffect(() => {
        purgePrerenderedTags();
        const applied = JSON.parse(modelText);
        const restore = [];
        const previousTitle = document.title;

        if (applied.title) {
            document.title = applied.title;
            restore.push(() => {
                document.title = previousTitle;
            });
        }
        applied.meta.forEach(({ attr, key, content }) => restore.push(setMeta(attr, key, content)));
        if (applied.canonical) restore.push(setCanonical(applied.canonical));
        applied.alternates.forEach(({ hreflang, href }) => restore.push(setAlternate(hreflang, href)));

        applied.jsonLd.forEach((schema) => {
            const script = document.createElement('script');
            script.type = 'application/ld+json';
            // "<" is escaped so article text can never close the script element
            script.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
            document.head.appendChild(script);
            restore.push(() => script.remove());
        });

        return () => restore.reverse().forEach((undo) => undo());
    }, [modelText]);
};

export default usePageMeta;
