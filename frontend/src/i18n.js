import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import th from './locales/th.json';

const LANGUAGE_KEY = 'language';
const SUPPORTED_LANGUAGES = ['th', 'en'];
const DEFAULT_LANGUAGE = 'th';

const readSavedLanguage = () => {
    try {
        const saved = localStorage.getItem(LANGUAGE_KEY);
        return SUPPORTED_LANGUAGES.includes(saved) ? saved : DEFAULT_LANGUAGE;
    } catch {
        return DEFAULT_LANGUAGE;
    }
};

i18n
    .use(initReactI18next)
    .init({
        resources: {
            en: { translation: en },
            th: { translation: th }
        },
        lng: readSavedLanguage(),
        fallbackLng: 'en',
        interpolation: {
            escapeValue: false
        }
    });

document.documentElement.lang = i18n.language;

i18n.on('languageChanged', (language) => {
    document.documentElement.lang = language;
    try {
        localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
        // Storage can be unavailable (private mode); the choice then lasts for this session only
    }
});

export default i18n;
