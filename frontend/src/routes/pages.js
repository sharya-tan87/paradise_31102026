import { lazy } from 'react';
import { dashboardLanguage, enterDashboardArea, loadLocale } from '../i18n';
import { getStoredUser } from '../services/api';
import HomePage from '../pages/HomePage';
import AboutPage from '../pages/AboutPage';
import ServicesPage from '../pages/ServicesPage';
import ContactPage from '../pages/ContactPage';
import NotFoundPage from '../pages/NotFoundPage';

/**
 * Page components for the browser build. The four main marketing pages and the 404 page are in the
 * entry chunk (no spinner when moving between them); everything else is split out.
 *
 * `loaders` holds the import() of each lazy page, so main.jsx can fetch the current route's chunk
 * before hydrating. routes/pages.ssr.js has the same exports with every page imported statically,
 * which the prerender needs (renderToString cannot wait for a lazy component).
 */
export const loaders = {
    BlogIndexPage: () => import('../pages/BlogIndexPage'),
    BlogPostPage: () => import('../pages/BlogPostPage'),
    BookingPage: () => import('../pages/BookingPage'),
    BookingSuccessPage: () => import('../pages/BookingSuccessPage'),
    BookingStatusPage: () => import('../pages/BookingStatusPage'),
    LoginPage: () => import('../pages/LoginPage'),
    RegisterPage: () => import('../pages/RegisterPage'),
    ForgotPasswordPage: () => import('../pages/ForgotPasswordPage'),
    ResetPasswordPage: () => import('../pages/ResetPasswordPage'),
    UnauthorizedPage: () => import('../pages/UnauthorizedPage'),
    PrivacyPolicyPage: () => import('../pages/PrivacyPolicyPage'),
    TermsPage: () => import('../pages/TermsPage'),
};

/**
 * Dashboard screens use the dashboard part of the locale files: Thai only for staff, the patient's own
 * language in the patient portal. Loading that part (and, for staff, switching to Thai) is part of
 * loading the page, so it renders in the right language on its first frame. A lazy page is loaded once
 * per visit to the site, so Header (every later entry) and PatientDashboard (strings of a language
 * chosen later) repeat this where needed.
 */
const dashboardLoader = (load) => async () => {
    const role = getStoredUser()?.role;
    const [module] = await Promise.all([load(), loadLocale(dashboardLanguage(role), ['public', 'dashboard'])]);
    enterDashboardArea(role);
    return module;
};

const dashboardLoaders = {
    StaffDashboard: () => import('../pages/StaffDashboard'),
    QueueDashboard: () => import('../pages/QueueDashboard'),
    PatientsPage: () => import('../pages/PatientsPage'),
    CalendarPage: () => import('../pages/CalendarPage'),
    PatientDashboard: () => import('../pages/PatientDashboard'),
    TreatmentChartingPage: () => import('../pages/TreatmentChartingPage'),
    BillingPage: () => import('../pages/BillingPage'),
    AnalyticsDashboard: () => import('../pages/AnalyticsDashboard'),
    ReportsPage: () => import('../pages/ReportsPage'),
    ExpensesPage: () => import('../pages/ExpensesPage'),
    AdminToolsPage: () => import('../pages/AdminToolsPage'),
    AuditLogPage: () => import('../pages/AuditLogPage'),
    ServiceManagementPage: () => import('../pages/ServiceManagementPage'),
    SiteContentPage: () => import('../pages/SiteContentPage'),
    DentistAppointmentsPage: () => import('../pages/DentistAppointmentsPage'),
};

const lazyPages = Object.fromEntries(Object.entries(loaders).map(([name, load]) => [name, lazy(load)]));
const lazyDashboardPages = Object.fromEntries(
    Object.entries(dashboardLoaders).map(([name, load]) => [name, lazy(dashboardLoader(load))])
);

export const pages = { HomePage, AboutPage, ServicesPage, ContactPage, NotFoundPage, ...lazyPages, ...lazyDashboardPages };
