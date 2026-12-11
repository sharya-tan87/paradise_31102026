import { useEffect, useState } from 'react';
import { getPublicSiteContent } from '../services/api';
import { useIsStaticSnapshot } from './useStaticFirstRender';
import { getSiteSnapshot } from '../content/siteSnapshot';

/**
 * The home page's clinic-maintained content (GET /site-content/public): the published promotional
 * packages and patient testimonials. Managers edit it in Dashboard > Website content.
 *
 * Fallback: the only copy outside the API is the build-time snapshot (content/siteSnapshot.js). It is
 * what the prerendered HTML and the first client render show, and what stays on screen if the live
 * request fails. A successful live answer replaces it and is authoritative: what the clinic removed or
 * unpublished disappears (an empty live list hides the section) instead of coming back from the snapshot.
 * Without a snapshot (the API was unreachable at build time) there is no fallback: a failed or empty
 * request hides the section.
 *
 * `status`:
 *   'static'   prerender and the hydrating first render with no snapshot: nothing to show yet (see useStaticFirstRender)
 *   'loading'  request in flight, no snapshot: sections show a skeleton that reserves their space
 *   'ready'    `promotions` / `testimonials` hold what to show (either may be empty); includes the snapshot
 *   'failed'   request failed and there is no snapshot: both lists are empty
 */

const CACHE_MS = 60 * 1000; // matches the endpoint's Cache-Control max-age
let cache = null; // { at: number, promise: Promise<{ promotions, testimonials } | null> }

const hasText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value, isUsable) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && isUsable(item)) : []);

const toContent = (response) => ({
    promotions: listOf(response?.promotions, (item) => hasText(item.titleTh)),
    testimonials: listOf(response?.testimonials, (item) => hasText(item.authorNameTh) && hasText(item.quoteTh)),
});

/** One request shared by both sections (refreshed after CACHE_MS); a failure is not cached. */
const loadSiteContent = () => {
    if (!cache || Date.now() - cache.at > CACHE_MS) {
        const promise = Promise.resolve().then(() => getPublicSiteContent()).then(toContent).catch(() => {
            if (cache?.promise === promise) cache = null;
            return null;
        });
        cache = { at: Date.now(), promise };
    }
    return cache.promise;
};

/** For tests, and for the management screen after a change. */
export const resetSiteContentCache = () => {
    cache = null;
};

/**
 * Text of a bilingual field in the page language: Thai pages show the Thai text; other languages
 * show the English text and fall back to Thai when the clinic has not translated it.
 */
export const localizedText = (item, field, language) => {
    const thai = hasText(item?.[`${field}Th`]) ? item[`${field}Th`].trim() : '';
    if (String(language || '').toLowerCase().startsWith('th')) return thai;
    return hasText(item?.[`${field}En`]) ? item[`${field}En`].trim() : thai;
};

const EMPTY = Object.freeze([]);

// The build-time snapshot as content, or null when it holds neither packages nor reviews (built once per page load)
let snapshotContent;
let snapshotSource;
const fromSnapshot = () => {
    const snapshot = getSiteSnapshot();
    if (snapshotSource !== snapshot) {
        snapshotSource = snapshot;
        const content = toContent(snapshot);
        snapshotContent = content.promotions.length > 0 || content.testimonials.length > 0 ? content : null;
    }
    return snapshotContent;
};

const useSiteContent = () => {
    const isStatic = useIsStaticSnapshot();
    const snapshot = fromSnapshot();
    const [content, setContent] = useState(snapshot ?? undefined); // undefined = loading, null = failed

    useEffect(() => {
        let cancelled = false;
        loadSiteContent().then((value) => {
            // A failed request keeps the snapshot on screen; a successful one (even empty) replaces it
            if (!cancelled && !(value === null && snapshot)) setContent(value);
        });
        return () => {
            cancelled = true;
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot is fixed for the page's lifetime
    }, []);

    let status = 'ready';
    if (isStatic && content === undefined) status = 'static';
    else if (content === undefined) status = 'loading';
    else if (content === null) status = 'failed';

    return {
        status,
        promotions: content?.promotions || EMPTY,
        testimonials: content?.testimonials || EMPTY,
    };
};

export default useSiteContent;
