import businessConfig from '../config/business';
import usePageMeta from './usePageMeta';

export const formatPageTitle = (page) =>
    page ? `${page} | ${businessConfig.clinic.name}` : businessConfig.clinic.name;

/**
 * Sets document.title to "<page> | Paradise Dental Clinic" while the page is mounted.
 * Pass the already translated page name (e.g. `t('pageTitles.about')`): the component
 * re-renders on a language change, so the title follows the active language.
 */
const usePageTitle = (page) => {
    usePageMeta({ title: formatPageTitle(page) });
};

export default usePageTitle;
