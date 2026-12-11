import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { languageFromPath, normalizeLanguage, stripBase } from './seo/localePaths';

const LANGUAGE_KEY = 'language';
const SUPPORTED_LANGUAGES = ['th', 'en'];
const DEFAULT_LANGUAGE = 'th';
const BASE_URL = import.meta.env?.BASE_URL ?? '/';

const hasDom = typeof window !== 'undefined' && typeof document !== 'undefined';

const readSavedLanguage = () => {
    try {
        const saved = localStorage.getItem(LANGUAGE_KEY);
        return SUPPORTED_LANGUAGES.includes(saved) ? saved : DEFAULT_LANGUAGE;
    } catch {
        return DEFAULT_LANGUAGE;
    }
};

const persistLanguage = (language) => {
    try {
        localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
        // Storage can be unavailable (private mode); the choice then lasts for this session only
    }
};

/**
 * Language of the page being opened. On public pages the URL decides (/en/... is English, a Thai
 * public URL is Thai), whatever is stored or the browser prefers: shared links and crawlers get
 * what the URL says. App routes (/dashboard, /login, ...) fall back to the stored choice.
 */
const detectInitialLanguage = () => {
    if (!hasDom) return DEFAULT_LANGUAGE;
    return languageFromPath(stripBase(window.location.pathname, BASE_URL)) ?? readSavedLanguage();
};

// --- Locale loading ----------------------------------------------------------
// Strings are loaded per language and per part (see locales/namespaces.js) and merged into the single
// "translation" namespace. The app loads only the active language's public part before first paint.

const loaders = {
    th: {
        public: () => import('virtual:locale/th/public'),
        dashboard: () => import('virtual:locale/th/dashboard')
    },
    en: {
        public: () => import('virtual:locale/en/public'),
        dashboard: () => import('virtual:locale/en/dashboard')
    }
};

const loadedParts = new Set();
const pendingParts = new Map();

/** Adds already-imported messages (tests and the prerender register both languages synchronously). */
export const registerLocale = (language, part, messages) => {
    i18n.addResourceBundle(language, 'translation', messages, true, true);
    loadedParts.add(`${language}/${part}`);
};

export const isLocaleLoaded = (language, parts = ['public']) =>
    parts.every((part) => loadedParts.has(`${normalizeLanguage(language)}/${part}`));

/** Loads (once) the given parts of a language. Resolves when they are registered. */
export const loadLocale = (language, parts = ['public']) => {
    const lang = normalizeLanguage(language);
    return Promise.all(
        parts.map((part) => {
            const key = `${lang}/${part}`;
            if (loadedParts.has(key)) return undefined;
            if (!pendingParts.has(key)) {
                pendingParts.set(
                    key,
                    loaders[lang][part]()
                        .then((module) => registerLocale(lang, part, module.default))
                        .catch((error) => {
                            pendingParts.delete(key);
                            throw error;
                        })
                );
            }
            return pendingParts.get(key);
        })
    );
};

const initialLanguage = detectInitialLanguage();

i18n
    .use(initReactI18next)
    .init({
        resources: {},
        lng: initialLanguage,
        fallbackLng: 'en',
        interpolation: {
            escapeValue: false
        }
    });

if (hasDom) {
    document.documentElement.lang = i18n.language;
    // A URL that names a language is the visitor's choice for the rest of the session and later visits
    if (languageFromPath(stripBase(window.location.pathname, BASE_URL))) persistLanguage(initialLanguage);
}

// The staff screens (/dashboard for staff, dentist, manager and admin) are Thai only. While inside
// them the visitor's own choice is remembered here and not persisted over, so it comes back on the
// public pages. The patient portal (/dashboard/patient) is not Thai only: a patient keeps, and can
// change, their own language there (see enterDashboardArea).
const STAFF_ROLES = ['staff', 'dentist', 'manager', 'admin'];
const DASHBOARD_PARTS = ['public', 'dashboard'];
let languageOutsideThaiOnlyArea = null;

i18n.on('languageChanged', (language) => {
    if (hasDom) document.documentElement.lang = language;
    if (languageOutsideThaiOnlyArea !== null) return;
    persistLanguage(language);
});

/** Language the public pages should be linked in: the visitor's own, even while inside the Thai-only area. */
export const getPublicLanguage = () => normalizeLanguage(languageOutsideThaiOnlyArea ?? i18n.language);

/**
 * Switches the UI language once its strings are loaded (no flash of translation keys).
 * Synchronous when they already are. `parts` are the locale parts the current screen needs:
 * the patient portal passes ['public', 'dashboard'].
 */
export const switchLanguage = (language, parts = ['public']) => {
    const lang = normalizeLanguage(language);
    if (isLocaleLoaded(lang, parts)) return i18n.changeLanguage(lang);
    return loadLocale(lang, parts).then(() => i18n.changeLanguage(lang));
};

/**
 * Switch to Thai for a Thai-only area without overwriting the visitor's saved choice.
 * Returns a promise only when the Thai strings still have to be fetched.
 */
export const enterThaiOnlyArea = () => {
    if (languageOutsideThaiOnlyArea === null) languageOutsideThaiOnlyArea = i18n.language;
    if (i18n.language === 'th') return undefined;
    if (isLocaleLoaded('th', DASHBOARD_PARTS)) {
        i18n.changeLanguage('th');
        return undefined;
    }
    return loadLocale('th', DASHBOARD_PARTS).then(() => i18n.changeLanguage('th'));
};

/** Leave a Thai-only area: restore the language the visitor had before it. No-op when not inside one. */
export const leaveThaiOnlyArea = () => {
    if (languageOutsideThaiOnlyArea === null) return;
    const language = languageOutsideThaiOnlyArea;
    languageOutsideThaiOnlyArea = null;
    if (i18n.language !== language) i18n.changeLanguage(language);
};

/** The language /dashboard is shown in for `role`: Thai for staff, the visitor's own choice otherwise. */
export const dashboardLanguage = (role) => (STAFF_ROLES.includes(role) ? 'th' : getPublicLanguage());

/**
 * Apply the language rule of /dashboard for the signed-in user's role.
 *   staff roles  Thai only (enterThaiOnlyArea): the saved choice is kept for the public pages.
 *   patient      their own choice, the same one the public pages use and persist. Thai that an
 *                earlier staff session in this tab forced is undone.
 *   no role      (signed out, or the session is not known yet) nothing changes, so nobody is
 *                switched to a language before it is known who they are.
 * Returns a promise only when Thai strings still have to be fetched.
 */
export const enterDashboardArea = (role) => {
    if (STAFF_ROLES.includes(role)) return enterThaiOnlyArea();
    if (role === 'patient') leaveThaiOnlyArea();
    return undefined;
};

/**
 * A public URL has decided the language: use it. It also replaces whatever language was remembered
 * for the Thai-only area, and is stored as the visitor's choice.
 */
export const applyUrlLanguage = (language) => {
    languageOutsideThaiOnlyArea = null;
    const apply = () => {
        if (i18n.language === language) {
            persistLanguage(language);
            return undefined;
        }
        return i18n.changeLanguage(language);
    };
    return isLocaleLoaded(language) ? apply() : loadLocale(language).then(apply);
};

export default i18n;
