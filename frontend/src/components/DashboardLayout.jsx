import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
    LayoutDashboard,
    List,
    Users,
    Calendar,
    CalendarDays,
    Stethoscope,
    DollarSign,
    BarChart,
    FileText,
    Settings,
    Menu,
    X,
    Package,
    History
} from 'lucide-react';
import { Dialog, DialogPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import Header from './Header';
import Footer from './Footer';
import useSession from '../utils/useSession';
import usePageTitle from '../utils/usePageTitle';

const CLINICAL_ROLES = ['staff', 'dentist', 'manager', 'admin'];
const FRONT_DESK_ROLES = ['staff', 'manager', 'admin'];
const MANAGEMENT_ROLES = ['manager', 'admin'];

const getNavItems = (role) => [
    { id: 'dashboard', labelKey: 'staffDashboard.nav.dashboard', icon: LayoutDashboard, roles: CLINICAL_ROLES, path: `/dashboard/${role}`, exact: true },
    { id: 'myAppointments', labelKey: 'dentistAppointments.title', icon: CalendarDays, roles: ['dentist'], path: '/dashboard/my-appointments' },
    { id: 'appointmentSchedule', labelKey: 'staffDashboard.nav.appointmentSchedule', icon: Calendar, roles: CLINICAL_ROLES, path: '/dashboard/appointments' },
    { id: 'queue', labelKey: 'staffDashboard.nav.queue', icon: List, roles: FRONT_DESK_ROLES, path: '/dashboard/queue' },
    { id: 'patients', labelKey: 'staffDashboard.nav.patients', icon: Users, roles: CLINICAL_ROLES, path: '/dashboard/patients' },
    { id: 'treatments', labelKey: 'staffDashboard.nav.treatments', icon: Stethoscope, roles: CLINICAL_ROLES, path: '/dashboard/treatments' },
    { id: 'billing', labelKey: 'staffDashboard.nav.billing', icon: DollarSign, roles: FRONT_DESK_ROLES, path: '/dashboard/billing' },
    { id: 'services', labelKey: 'staffDashboard.nav.services', icon: Stethoscope, roles: FRONT_DESK_ROLES, path: '/dashboard/admin/services' },
    { id: 'expenses', labelKey: 'staffDashboard.nav.expenses', icon: Package, roles: FRONT_DESK_ROLES, path: '/dashboard/expenses' },
    { id: 'analytics', labelKey: 'executiveDashboard.title', icon: BarChart, roles: MANAGEMENT_ROLES, path: '/dashboard/analytics' },
    { id: 'reports', labelKey: 'staffDashboard.nav.reports', icon: FileText, roles: MANAGEMENT_ROLES, path: '/dashboard/reports' },
    { id: 'admin', labelKey: 'staffDashboard.nav.admin', icon: Settings, roles: MANAGEMENT_ROLES, path: '/dashboard/admin/users' },
    { id: 'auditLog', labelKey: 'staffDashboard.nav.auditLog', icon: History, roles: ['admin'], path: '/dashboard/audit-log' }
];

const linkClass = ({ isActive }) =>
    `flex items-center gap-3 px-4 py-3 rounded-lg border font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${isActive
        ? 'bg-brand-light text-brand-dark border-brand-light'
        : 'border-transparent text-brand-dark hover:bg-brand-light/50'
    }`;

const DashboardLayout = ({ children, title }) => {
    const { t } = useTranslation();
    const user = useSession();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    usePageTitle(title || t('staffDashboard.nav.dashboard'));

    if (!user) return null;

    const visibleNavItems = getNavItems(user.role).filter((item) => item.roles.includes(user.role));

    const renderNav = (onNavigate) => (
        <nav aria-label={t('staffDashboard.menu')} className="space-y-2">
            {visibleNavItems.map((item) => (
                <NavLink key={item.id} to={item.path} end={item.exact} onClick={onNavigate} className={linkClass}>
                    <item.icon className="h-5 w-5 text-brand flex-shrink-0" aria-hidden="true" />
                    <span>{t(item.labelKey)}</span>
                </NavLink>
            ))}
        </nav>
    );

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <div className="flex flex-grow relative">
                <aside className="hidden md:block w-64 bg-white border-r border-brand-light flex-shrink-0">
                    <div className="p-6 sticky top-0">
                        <h2 className="text-brand-dark font-medium text-lg mb-6 uppercase tracking-wide text-center">{t('staffDashboard.menu')}</h2>
                        {renderNav()}
                    </div>
                </aside>

                <Dialog open={isMobileMenuOpen} onClose={setIsMobileMenuOpen} className="relative z-40 md:hidden">
                    <div className="fixed inset-0 bg-brand-dark/40" aria-hidden="true" />
                    <DialogPanel className="fixed inset-y-0 left-0 w-64 bg-white shadow-xl p-6 overflow-y-auto">
                        <div className="flex justify-between items-center mb-8">
                            <h2 className="text-brand-dark font-medium text-lg uppercase tracking-wide">{t('staffDashboard.menu')}</h2>
                            <button
                                type="button"
                                onClick={() => setIsMobileMenuOpen(false)}
                                aria-label={t('dashboardLayout.closeMenu')}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-brand-dark hover:bg-brand-light/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                                <X className="h-6 w-6" aria-hidden="true" />
                            </button>
                        </div>
                        {renderNav(() => setIsMobileMenuOpen(false))}
                    </DialogPanel>
                </Dialog>

                <main className="flex-grow p-4 sm:p-6 lg:p-8 bg-white max-w-7xl mx-auto w-full md:w-[calc(100%-16rem)]">
                    <div className="md:hidden mb-4 flex items-center justify-between">
                        {/* Every page renders its own <h1>; this bar only offers the menu. */}
                        <span className="text-sm font-medium uppercase tracking-wide text-brand">{t('staffDashboard.menu')}</span>
                        <button
                            type="button"
                            onClick={() => setIsMobileMenuOpen(true)}
                            aria-label={t('dashboardLayout.openMenu')}
                            aria-expanded={isMobileMenuOpen}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-brand-dark hover:bg-brand-light/50 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                            <Menu className="h-6 w-6" aria-hidden="true" />
                        </button>
                    </div>

                    {children}
                </main>
            </div>
            <Footer />
        </div>
    );
};

export default DashboardLayout;
