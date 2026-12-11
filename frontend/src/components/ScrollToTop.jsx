import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { stripLanguagePrefix } from '../seo/localePaths';

// How long to wait for a hash target to appear. The target page can be a lazy
// route still behind the Suspense fallback when the location changes.
const HASH_TARGET_WAIT_MS = 5000;

const findHashTarget = (hash) => {
    let id = hash.slice(1);
    try {
        id = decodeURIComponent(id);
    } catch {
        // Malformed escape: look the raw id up instead.
    }
    return id ? document.getElementById(id) : null;
};

/**
 * Scrolls `hash`'s element into view (honouring its scroll-margin), waiting for it to be
 * rendered if needed. Returns a cleanup that stops waiting.
 */
const scrollToHashTarget = (hash) => {
    const tryScroll = () => {
        const target = findHashTarget(hash);
        if (!target) return false;
        target.scrollIntoView();
        return true;
    };
    if (tryScroll()) return () => {};

    let timer;
    const stop = () => {
        observer.disconnect();
        clearTimeout(timer);
    };
    const observer = new MutationObserver(() => {
        if (tryScroll()) stop();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    timer = setTimeout(stop, HASH_TARGET_WAIT_MS);
    return stop;
};

// How long to wait for the new page's <h1> before settling for its <main> landmark.
const HEADING_WAIT_MS = 2000;

/**
 * Element that receives focus after navigating to a new page: the main heading, so screen
 * readers announce the page by name, else the main landmark (only once waiting is over, so
 * a Suspense fallback's <main> is not picked).
 */
const findPageStart = (allowLandmark) =>
    document.querySelector('main h1') || (allowLandmark ? document.querySelector('main') : null);

const focusPageStart = (target) => {
    const active = document.activeElement;
    const page = target.closest('main') || target;
    // The page already placed focus itself (e.g. an autofocused field): leave it there
    if (active && active !== document.body && page.contains(active)) return;
    if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
        // Focus is only moved for assistive technology; no ring flashes for mouse users
        target.classList.add('focus:outline-none');
    }
    target.focus({ preventScroll: true });
};

/** Moves focus to the new page's start once it is rendered. Returns a cleanup that stops waiting. */
const focusNewPage = () => {
    const now = findPageStart(false);
    if (now) {
        focusPageStart(now);
        return () => {};
    }

    let timer;
    const stop = () => {
        observer.disconnect();
        clearTimeout(timer);
    };
    const observer = new MutationObserver(() => {
        const target = findPageStart(false);
        if (target) {
            stop();
            focusPageStart(target);
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    timer = setTimeout(() => {
        stop();
        const target = findPageStart(true);
        if (target) focusPageStart(target);
    }, HEADING_WAIT_MS);
    return stop;
};

/**
 * Resets the window scroll on route changes, as a multi-page site would:
 * - new pathname (link click or redirect): scroll to the top and move focus to the page's
 *   main heading (or main landmark) so screen readers announce the new page;
 * - URL with a #hash: scroll to that element instead (also on first load);
 * - query-string-only changes (filters): leave the scroll alone;
 * - language-only changes (/about <-> /en/about, the language toggle): the same page in the
 *   other language, so the reader keeps their place and focus stays on the toggle;
 * - browser back/forward (POP): leave it to the browser's own scroll restoration.
 */
const ScrollToTop = () => {
    const { pathname, hash } = useLocation();
    const navigationType = useNavigationType();
    const previous = useRef({ pathname, hash });
    const initialHash = useRef(hash);

    // First load of a URL with a hash: the browser tried to jump before React rendered
    // the target, so do it once the element exists. Later changes are handled below.
    useEffect(() => {
        if (initialHash.current) return scrollToHashTarget(initialHash.current);
        return undefined;
    }, []);

    // Layout effect so the jump happens before the new page is painted.
    useLayoutEffect(() => {
        // Compared without the /en prefix: switching language is not a new page
        const pathnameChanged = stripLanguagePrefix(previous.current.pathname) !== stripLanguagePrefix(pathname);
        const hashChanged = previous.current.hash !== hash;
        previous.current = { pathname, hash };

        if (!pathnameChanged && !hashChanged) return undefined;
        if (navigationType === 'POP') return undefined;

        if (hash) {
            if (pathnameChanged) window.scrollTo(0, 0);
            return scrollToHashTarget(hash);
        }
        if (pathnameChanged) {
            window.scrollTo(0, 0);
            return focusNewPage();
        }
        return undefined;
    }, [pathname, hash, navigationType]);

    return null;
};

export default ScrollToTop;
