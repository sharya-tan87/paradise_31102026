import businessConfig from '../config/business';
import usePageMeta from './usePageMeta';

export const formatPageTitle = (page) =>
    page ? `${page} | ${businessConfig.clinic.name}` : businessConfig.clinic.name;

/**
 * Sets document.title to "<page> | Paradise Dental Clinic" while the page is mounted.
 * Pass the already translated page name (e.g. `t('pageTitles.about')`): the component
 * re-renders on a language change, so the title follows the active language.
 * `options` are passed to usePageMeta (for example `{ robots }`).
 */
const usePageTitle = (page, options = {}) => {
    usePageMeta({ ...options, title: formatPageTitle(page) });
};

export default usePageTitle;
