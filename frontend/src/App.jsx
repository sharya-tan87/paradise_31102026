import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import ServicesPage from './pages/ServicesPage';
import ContactPage from './pages/ContactPage';
import BookingPage from './pages/BookingPage';
import BookingSuccessPage from './pages/BookingSuccessPage';
import BookingStatusPage from './pages/BookingStatusPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsPage from './pages/TermsPage';
import NotFoundPage from './pages/NotFoundPage';
import ProtectedRoute from './components/ProtectedRoute';
import { AUTH_EXPIRED_EVENT } from './services/api';
import useSession from './utils/useSession';
import { getDashboardPath } from './utils/routes';

const BlogIndexPage = lazy(() => import('./pages/BlogIndexPage'));
const BlogPostPage = lazy(() => import('./pages/BlogPostPage'));
const StaffDashboard = lazy(() => import('./pages/StaffDashboard'));
const QueueDashboard = lazy(() => import('./pages/QueueDashboard'));
const PatientsPage = lazy(() => import('./pages/PatientsPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const PatientDashboard = lazy(() => import('./pages/PatientDashboard'));
const TreatmentChartingPage = lazy(() => import('./pages/TreatmentChartingPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const AnalyticsDashboard = lazy(() => import('./pages/AnalyticsDashboard'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const AdminToolsPage = lazy(() => import('./pages/AdminToolsPage'));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage'));
const ServiceManagementPage = lazy(() => import('./pages/ServiceManagementPage'));
const DentistAppointmentsPage = lazy(() => import('./pages/DentistAppointmentsPage'));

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

// Sends the user to the login page when the API layer reports that the session can no longer be refreshed
const SessionExpiryListener = () => {
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        const handleExpired = () => navigate('/login', { replace: true, state: { from: location, expired: true } });
        window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
        return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    }, [navigate, location]);

    return null;
};

const DashboardRedirect = () => {
    const user = useSession();
    return <Navigate to={getDashboardPath(user?.role)} replace />;
};

const guarded = (allowedRoles, element) => (
    <ProtectedRoute allowedRoles={allowedRoles}>{element}</ProtectedRoute>
);

function App() {
    return (
        <Router basename={import.meta.env.BASE_URL}>
            <SessionExpiryListener />
            <Suspense fallback={<RouteFallback />}>
                <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/services" element={<ServicesPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/blog" element={<BlogIndexPage />} />
                    <Route path="/blog/:slug" element={<BlogPostPage />} />
                    <Route path="/booking" element={<BookingPage />} />
                    <Route path="/booking/success" element={<BookingSuccessPage />} />
                    <Route path="/booking/status" element={<BookingStatusPage />} />
                    <Route path="/privacy" element={<PrivacyPolicyPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/unauthorized" element={<UnauthorizedPage />} />

                    <Route path="/dashboard" element={<DashboardRedirect />} />
                    <Route path="/dashboard/staff" element={guarded(CLINICAL_ROLES, <StaffDashboard />)} />
                    <Route path="/dashboard/admin" element={guarded(['admin'], <StaffDashboard />)} />
                    <Route path="/dashboard/manager" element={guarded(['manager'], <StaffDashboard />)} />
                    <Route path="/dashboard/dentist" element={guarded(['dentist'], <StaffDashboard />)} />
                    <Route path="/dashboard/patient" element={guarded(['patient'], <PatientDashboard />)} />

                    <Route path="/dashboard/appointments" element={guarded(CLINICAL_ROLES, <CalendarPage />)} />
                    <Route path="/dashboard/appointment-schedule" element={<Navigate to="/dashboard/appointments" replace />} />
                    <Route path="/dashboard/queue" element={guarded(CLINICAL_ROLES, <QueueDashboard />)} />
                    <Route path="/dashboard/patients" element={guarded(CLINICAL_ROLES, <PatientsPage />)} />
                    <Route path="/dashboard/treatments" element={guarded(CLINICAL_ROLES, <TreatmentChartingPage />)} />
                    <Route path="/dashboard/my-appointments" element={guarded(['dentist'], <DentistAppointmentsPage />)} />

                    <Route path="/dashboard/billing" element={guarded(FRONT_DESK_ROLES, <BillingPage />)} />
                    <Route path="/dashboard/expenses" element={guarded(FRONT_DESK_ROLES, <ExpensesPage />)} />
                    <Route path="/dashboard/admin/services" element={guarded(CLINICAL_ROLES, <ServiceManagementPage />)} />

                    <Route path="/dashboard/analytics" element={guarded(MANAGEMENT_ROLES, <AnalyticsDashboard />)} />
                    <Route path="/dashboard/reports" element={guarded(MANAGEMENT_ROLES, <ReportsPage />)} />
                    <Route path="/dashboard/admin/users" element={guarded(MANAGEMENT_ROLES, <AdminToolsPage />)} />
                    <Route path="/dashboard/audit-log" element={guarded(['admin'], <AuditLogPage />)} />

                    <Route path="*" element={<NotFoundPage />} />
                </Routes>
            </Suspense>
        </Router>
    );
}

export default App;
