import React, { Suspense } from 'react';
import { Navigate, useRoutes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { pages } from 'app-pages';
import ProtectedRoute from '../components/ProtectedRoute';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

// Role lists mirror the backend role policy (exact match, no hierarchy)
const CLINICAL_ROLES = ['staff', 'dentist', 'manager', 'admin'];
const FRONT_DESK_ROLES = ['staff', 'manager', 'admin'];
const MANAGEMENT_ROLES = ['manager', 'admin'];

const RouteFallback = () => {
    const { t } = useTranslation();
    return (
        <div role="status" className="min-h-screen bg-white flex items-center justify-center gap-3 font-prompt text-brand">
            <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span>{t('app.loading')}</span>
        </div>
    );
};

const DashboardRedirect = () => {
    const user = useSession();
    return <Navigate to={getDashboardPath(user?.role)} replace />;
};

const guarded = (allowedRoles, element) => (
    <ProtectedRoute allowedRoles={allowedRoles}>{element}</ProtectedRoute>
);

/**
 * Public pages exist in two languages: `/en?/about` matches both `/about` (Thai) and `/en/about`
 * (English). The language itself comes from the URL (see LanguageSync and i18n.js).
 * App routes (login, dashboard, ...) have a single URL and follow the stored language preference.
 */
const buildRoutes = () => {
    const {
        HomePage, AboutPage, ServicesPage, ContactPage, NotFoundPage, BlogIndexPage, BlogPostPage,
        BookingPage, BookingSuccessPage, BookingStatusPage, PrivacyPolicyPage, TermsPage,
        LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, UnauthorizedPage,
        StaffDashboard, QueueDashboard, PatientsPage, CalendarPage, PatientDashboard,
        TreatmentChartingPage, BillingPage, AnalyticsDashboard, ReportsPage, ExpensesPage,
        AdminToolsPage, AuditLogPage, ServiceManagementPage, DentistAppointmentsPage, SiteContentPage,
    } = pages;

    return [
        { path: '/en?', element: <HomePage /> },
        { path: '/en?/about', element: <AboutPage /> },
        { path: '/en?/services', element: <ServicesPage /> },
        { path: '/en?/contact', element: <ContactPage /> },
        { path: '/en?/blog', element: <BlogIndexPage /> },
        { path: '/en?/blog/:slug', element: <BlogPostPage /> },
        { path: '/en?/booking', element: <BookingPage /> },
        { path: '/en?/booking/success', element: <BookingSuccessPage /> },
        { path: '/en?/booking/status', element: <BookingStatusPage /> },
        { path: '/en?/privacy', element: <PrivacyPolicyPage /> },
        { path: '/en?/terms', element: <TermsPage /> },

        { path: '/login', element: <LoginPage /> },
        { path: '/register', element: <RegisterPage /> },
        { path: '/forgot-password', element: <ForgotPasswordPage /> },
        { path: '/reset-password', element: <ResetPasswordPage /> },
        { path: '/unauthorized', element: <UnauthorizedPage /> },

        { path: '/dashboard', element: <DashboardRedirect /> },
        { path: '/dashboard/staff', element: guarded(CLINICAL_ROLES, <StaffDashboard />) },
        { path: '/dashboard/admin', element: guarded(['admin'], <StaffDashboard />) },
        { path: '/dashboard/manager', element: guarded(['manager'], <StaffDashboard />) },
        { path: '/dashboard/dentist', element: guarded(['dentist'], <StaffDashboard />) },
        { path: '/dashboard/patient', element: guarded(['patient'], <PatientDashboard />) },

        { path: '/dashboard/appointments', element: guarded(CLINICAL_ROLES, <CalendarPage />) },
        { path: '/dashboard/appointment-schedule', element: <Navigate to="/dashboard/appointments" replace /> },
        { path: '/dashboard/queue', element: guarded(CLINICAL_ROLES, <QueueDashboard />) },
        { path: '/dashboard/patients', element: guarded(CLINICAL_ROLES, <PatientsPage />) },
        { path: '/dashboard/treatments', element: guarded(CLINICAL_ROLES, <TreatmentChartingPage />) },
        { path: '/dashboard/my-appointments', element: guarded(['dentist'], <DentistAppointmentsPage />) },

        { path: '/dashboard/billing', element: guarded(FRONT_DESK_ROLES, <BillingPage />) },
        { path: '/dashboard/expenses', element: guarded(FRONT_DESK_ROLES, <ExpensesPage />) },
        { path: '/dashboard/admin/services', element: guarded(CLINICAL_ROLES, <ServiceManagementPage />) },

        { path: '/dashboard/analytics', element: guarded(MANAGEMENT_ROLES, <AnalyticsDashboard />) },
        { path: '/dashboard/reports', element: guarded(MANAGEMENT_ROLES, <ReportsPage />) },
        { path: '/dashboard/admin/users', element: guarded(MANAGEMENT_ROLES, <AdminToolsPage />) },
        { path: '/dashboard/site-content', element: guarded(MANAGEMENT_ROLES, <SiteContentPage />) },
        { path: '/dashboard/audit-log', element: guarded(['admin'], <AuditLogPage />) },

        // Anything else, including an unknown /en/... path, is the (noindex) not-found page
        { path: '*', element: <NotFoundPage /> },
    ];
};

let routes;

/** The route table and its Suspense boundary: shared by the browser app and the prerender. */
const AppRoutes = () => {
    routes ??= buildRoutes();
    const element = useRoutes(routes);
    return <Suspense fallback={<RouteFallback />}>{element}</Suspense>;
};

export default AppRoutes;
