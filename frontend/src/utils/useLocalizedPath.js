import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getPublicLanguage } from '../i18n';
import { localizePath } from '../seo/localePaths';

/**
 * Internal links that stay in the visitor's language: a public page ("/about") becomes
 * "/en/about" while the interface is English. App routes (/dashboard, /login), external links
 * and anything else pass through unchanged. See seo/localePaths.js for the rules.
 */

export const localizeTo = (to, language) => {
    if (typeof to === 'string') return localizePath(to, language);
    if (to && typeof to === 'object' && typeof to.pathname === 'string') {
        return { ...to, pathname: localizePath(to.pathname, language) };
    }
    return to;
};

/** `(path) => localised path` for the current language (re-renders on a language change). */
export const useLocalizedPath = () => {
    // Subscribes this component to language changes; the language itself comes from getPublicLanguage
    // so a link rendered inside the Thai-only dashboard still points at the visitor's own language.
    useTranslation();
    const language = getPublicLanguage();
    return useCallback((to) => localizeTo(to, language), [language]);
};

/** `navigate(to, options)` that localises string and { pathname } targets; numbers (history steps) pass through. */
export const useLocalizedNavigate = () => {
    const navigate = useNavigate();
    const localize = useLocalizedPath();
    return useCallback(
        (to, options) => (typeof to === 'number' ? navigate(to) : navigate(localize(to), options)),
        [navigate, localize]
    );
};
