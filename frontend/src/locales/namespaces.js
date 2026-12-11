/**
 * Locale files stay one JSON per language (th.json / en.json), but the app loads them in two
 * parts so a public visitor does not download the staff and patient app's strings:
 *
 * - public: everything not listed below (the default, so a new key can never go missing on a public page);
 * - dashboard: the top-level keys below, used only by the lazy /dashboard screens.
 *
 * Both parts are merged into the one i18next "translation" namespace, so `t('billingPage.x')` is unchanged.
 * namespaces.test.js fails if a key listed here is referenced from code the public pages import.
 */
export const DASHBOARD_KEYS = [
    'appointmentForm',
    'welcome',
    'staffProfile',
    'adminTools',
    'calendarPage',
    'patientsPage',
    'treatmentCharting',
    'billingPage',
    'expenseInventory',
    'executiveDashboard',
    'reportsPage',
    'createRequest',
    'updateStatus',
    'viewDetails',
    'modal',
    'clinicalFlow',
    'serviceManagement',
    'websiteContent',
    'dentistProfile',
    'dentistDashboard',
    'auditLog',
    'changePassword'
];

/** Splits a locale object into { public, dashboard } by top-level key. */
export const splitLocale = (messages, dashboardKeys = DASHBOARD_KEYS) => {
    const dashboard = new Set(dashboardKeys);
    const result = { public: {}, dashboard: {} };
    for (const [key, value] of Object.entries(messages)) {
        result[dashboard.has(key) ? 'dashboard' : 'public'][key] = value;
    }
    return result;
};
