import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { applyUrlLanguage } from '../i18n';
import { languageFromPath } from '../seo/localePaths';

/**
 * On public pages the URL decides the language (/en/... English, a Thai public URL Thai), also after a
 * language-toggle click or the back button. The initial language is already set from the URL in
 * i18n.js, so this only does work when the path's language changes. A layout effect, so the page is
 * switched before it is painted. App routes (login, dashboard) are left to the stored preference.
 * Must sit inside the router. Renders nothing.
 */
const LanguageSync = () => {
    const { pathname } = useLocation();
    const urlLanguage = languageFromPath(pathname);

    useLayoutEffect(() => {
        if (urlLanguage) applyUrlLanguage(urlLanguage);
    }, [urlLanguage, pathname]);

    return null;
};

export default LanguageSync;
