import i18n from '../i18n';
import { buildPageSeo } from '../seo/routes';
import { formatPageTitle } from './usePageTitle';
import usePageMeta from './usePageMeta';

const translate = (key) => (i18n.exists(key) ? i18n.t(key) : undefined);

/**
 * Head metadata for a route registered in seo/routes.js (PAGE_SEO).
 * Title and description come from `pageMeta.<id>` in the locale files; when a route defines no
 * custom title, `pageName` is used in the "<page> | Paradise Dental Clinic" form.
 * Call it from a component that already uses useTranslation so a language change re-renders it.
 *
 * @param {string} id key of PAGE_SEO
 * @param {{ pageName?: string, jsonLd?: object | object[] }} [options]
 */
const useRouteMeta = (id, { pageName, jsonLd } = {}) => {
    const seo = buildPageSeo(id, translate, { fallbackTitle: pageName ? formatPageTitle(pageName) : undefined });
    usePageMeta({ ...seo, jsonLd });
};

export default useRouteMeta;
