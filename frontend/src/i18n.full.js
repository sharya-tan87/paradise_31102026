import { registerLocale } from './i18n';
import { splitLocale } from './locales/namespaces';
import en from './locales/en.json';
import th from './locales/th.json';

/**
 * Registers both languages in full (public and dashboard parts) without any fetching.
 * For the prerender (Node, no network) and for tests. The browser bundle never imports this file,
 * which is what keeps the second language and the dashboard strings out of the entry chunk.
 */
export const registerFullLocales = () => {
    Object.entries({ th, en }).forEach(([language, messages]) => {
        const parts = splitLocale(messages);
        registerLocale(language, 'public', parts.public);
        registerLocale(language, 'dashboard', parts.dashboard);
    });
};
