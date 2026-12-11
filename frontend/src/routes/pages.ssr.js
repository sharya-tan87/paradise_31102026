import HomePage from '../pages/HomePage';
import AboutPage from '../pages/AboutPage';
import ServicesPage from '../pages/ServicesPage';
import ContactPage from '../pages/ContactPage';
import NotFoundPage from '../pages/NotFoundPage';
import BlogIndexPage from '../pages/BlogIndexPage';
import BlogPostPage from '../pages/BlogPostPage';
import BookingPage from '../pages/BookingPage';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import TermsPage from '../pages/TermsPage';

/**
 * Same shape as routes/pages.js for the prerender (the SSR build aliases this file over pages.js).
 * Only pages that get a static HTML file are real; the app-only screens (login, booking
 * confirmation, dashboard) are never rendered on the server, so they are empty stand-ins and their
 * code stays out of the server bundle.
 */
const AppOnly = () => null;

export const loaders = {};

export const pages = {
    HomePage,
    AboutPage,
    ServicesPage,
    ContactPage,
    NotFoundPage,
    BlogIndexPage,
    BlogPostPage,
    BookingPage,
    PrivacyPolicyPage,
    TermsPage,
    BookingSuccessPage: AppOnly,
    BookingStatusPage: AppOnly,
    LoginPage: AppOnly,
    RegisterPage: AppOnly,
    ForgotPasswordPage: AppOnly,
    ResetPasswordPage: AppOnly,
    UnauthorizedPage: AppOnly,
    StaffDashboard: AppOnly,
    QueueDashboard: AppOnly,
    PatientsPage: AppOnly,
    CalendarPage: AppOnly,
    PatientDashboard: AppOnly,
    TreatmentChartingPage: AppOnly,
    BillingPage: AppOnly,
    AnalyticsDashboard: AppOnly,
    ReportsPage: AppOnly,
    ExpensesPage: AppOnly,
    AdminToolsPage: AppOnly,
    AuditLogPage: AppOnly,
    ServiceManagementPage: AppOnly,
    SiteContentPage: AppOnly,
    DentistAppointmentsPage: AppOnly,
};
