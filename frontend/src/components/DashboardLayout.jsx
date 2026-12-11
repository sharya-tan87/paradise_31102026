import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
    LayoutDashboard,
    List,
    Users,
    Calendar,
    CalendarDays,
    Stethoscope,
    ClipboardList,
    DollarSign,
    BarChart,
    FileText,
    Globe,
    Settings,
    Menu,
    X,
    Package,
    History,
    LogOut
} from 'lucide-react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import Header from './Header';
import { logout } from '../services/api';
import useSession from '../utils/useSession';
import useRouteMeta from '../utils/useRouteMeta';

const CLINICAL_ROLES = ['staff', 'dentist', 'manager', 'admin'];
const FRONT_DESK_ROLES = ['staff', 'manager', 'admin'];
const MANAGEMENT_ROLES = ['manager', 'admin'];

// Sections of the menu, in order; a section label is shown only when more than one section is visible
const NAV_GROUPS = [
    { id: 'clinic', labelKey: 'staffDashboard.navGroup.clinic' },
    { id: 'finance', labelKey: 'staffDashboard.navGroup.finance' },
    { id: 'management', labelKey: 'staffDashboard.navGroup.management' },
];

const getNavItems = (role) => [
    { id: 'dashboard', group: 'clinic', labelKey: 'staffDashboard.nav.dashboard', icon: LayoutDashboard, roles: CLINICAL_ROLES, path: `/dashboard/${role}`, exact: true },
    { id: 'myAppointments', group: 'clinic', labelKey: 'dentistAppointments.title', icon: CalendarDays, roles: ['dentist'], path: '/dashboard/my-appointments' },
    { id: 'appointmentSchedule', group: 'clinic', labelKey: 'staffDashboard.nav.appointmentSchedule', icon: Calendar, roles: CLINICAL_ROLES, path: '/dashboard/appointments' },
    { id: 'queue', group: 'clinic', labelKey: 'staffDashboard.nav.queue', icon: List, roles: FRONT_DESK_ROLES, path: '/dashboard/queue' },
    { id: 'patients', group: 'clinic', labelKey: 'staffDashboard.nav.patients', icon: Users, roles: CLINICAL_ROLES, path: '/dashboard/patients' },
    { id: 'treatments', group: 'clinic', labelKey: 'staffDashboard.nav.treatments', icon: Stethoscope, roles: CLINICAL_ROLES, path: '/dashboard/treatments' },
    { id: 'billing', group: 'finance', labelKey: 'staffDashboard.nav.billing', icon: DollarSign, roles: FRONT_DESK_ROLES, path: '/dashboard/billing' },
    { id: 'expenses', group: 'finance', labelKey: 'staffDashboard.nav.expenses', icon: Package, roles: FRONT_DESK_ROLES, path: '/dashboard/expenses' },
    { id: 'services', group: 'management', labelKey: 'staffDashboard.nav.services', icon: ClipboardList, roles: FRONT_DESK_ROLES, path: '/dashboard/admin/services' },
    { id: 'siteContent', group: 'management', labelKey: 'staffDashboard.nav.siteContent', icon: Globe, roles: MANAGEMENT_ROLES, path: '/dashboard/site-content' },
    { id: 'analytics', group: 'management', labelKey: 'executiveDashboard.title', icon: BarChart, roles: MANAGEMENT_ROLES, path: '/dashboard/analytics' },
    { id: 'reports', group: 'management', labelKey: 'staffDashboard.nav.reports', icon: FileText, roles: MANAGEMENT_ROLES, path: '/dashboard/reports' },
    { id: 'admin', group: 'management', labelKey: 'staffDashboard.nav.admin', icon: Settings, roles: MANAGEMENT_ROLES, path: '/dashboard/admin/users' },
    { id: 'auditLog', group: 'management', labelKey: 'staffDashboard.nav.auditLog', icon: History, roles: ['admin'], path: '/dashboard/audit-log' }
];

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

const linkClass = ({ isActive }) =>
    `flex items-center gap-3 min-h-[44px] px-4 py-2.5 rounded-lg border font-medium transition-colors ${FOCUS_RING} ${isActive
        ? 'bg-brand-light text-brand-dark border-brand-light'
        : 'border-transparent text-brand-dark hover:bg-brand-light/50'
    }`;

const displayNameOf = (user) => [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.username;

/**
 * Staff app shell: compact header (account menu only), a sidebar from md up and a drawer below it.
 * Pages render their own <h1>; no marketing footer here.
 */
const DashboardLayout = ({ children, title }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const user = useSession();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    useRouteMeta('dashboard', { pageName: title || t('staffDashboard.nav.dashboard') });

    if (!user) return null;

    const visibleNavItems = getNavItems(user.role).filter((item) => item.roles.includes(user.role));
    const visibleGroups = NAV_GROUPS.map((group) => ({
        ...group,
        items: visibleNavItems.filter((item) => item.group === group.id),
    })).filter((group) => group.items.length > 0);
    const showGroupLabels = visibleGroups.length > 1;

    const handleLogout = async () => {
        setIsMobileMenuOpen(false);
        await logout();
        navigate('/', { replace: true });
    };

    // `idPrefix` keeps the section label ids unique: the sidebar and the drawer can both be in the DOM
    const renderNav = (idPrefix, onNavigate) => (
        <nav aria-label={t('staffDashboard.menu')} className="space-y-5">
            {visibleGroups.map((group) => {
                const labelId = `${idPrefix}-nav-${group.id}`;
                return (
                    <div key={group.id} role={showGroupLabels ? 'group' : undefined} aria-labelledby={showGroupLabels ? labelId : undefined}>
                        {showGroupLabels && (
                            <p id={labelId} className="px-4 mb-1.5 text-xs font-medium uppercase tracking-wide text-brand">
                                {t(group.labelKey)}
                            </p>
                        )}
                        <div className="space-y-1">
                            {group.items.map((item) => (
                                <NavLink key={item.id} to={item.path} end={item.exact} onClick={onNavigate} className={linkClass}>
                                    <item.icon className="h-5 w-5 text-brand flex-shrink-0" aria-hidden="true" />
                                    <span>{t(item.labelKey)}</span>
                                </NavLink>
                            ))}
                        </div>
                    </div>
                );
            })}
        </nav>
    );

    const renderAccount = () => (
        <div className="mt-6 border-t border-brand-light pt-4">
            <p className="px-4 text-sm font-medium text-brand-dark truncate">{displayNameOf(user)}</p>
            <p className="px-4 mb-2 text-xs text-text-secondary truncate">{t(`roles.${user.role}`, user.role)}</p>
            <button
                type="button"
                onClick={handleLogout}
                className={`flex w-full items-center gap-3 min-h-[44px] px-4 py-2.5 rounded-lg font-medium text-brand-dark hover:bg-brand-light/50 transition-colors ${FOCUS_RING}`}
            >
                <LogOut className="h-5 w-5 text-brand flex-shrink-0" aria-hidden="true" />
                <span>{t('header.logout')}</span>
            </button>
        </div>
    );

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header appShell />

            <div className="flex flex-grow relative">
                <aside className="hidden md:block w-64 bg-white border-r border-brand-light flex-shrink-0">
                    {/* top-16 = the app-shell header height, so the sidebar sticks just below it */}
                    <div className="sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto p-6">
                        {renderNav('sidebar')}
                        {renderAccount()}
                    </div>
                </aside>

                <Dialog open={isMobileMenuOpen} onClose={setIsMobileMenuOpen} className="relative z-50 md:hidden">
                    <DialogBackdrop className="fixed inset-0 bg-brand-dark/40" />
                    <DialogPanel className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-soft p-6 overflow-y-auto">
                        <div className="flex justify-between items-center mb-6">
                            <DialogTitle className="text-brand-dark font-semibold text-lg">{t('staffDashboard.menu')}</DialogTitle>
                            <button
                                type="button"
                                onClick={() => setIsMobileMenuOpen(false)}
                                aria-label={t('dashboardLayout.closeMenu')}
                                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-brand-dark hover:bg-brand-light/50 ${FOCUS_RING}`}
                            >
                                <X className="h-6 w-6" aria-hidden="true" />
                            </button>
                        </div>
                        {renderNav('drawer', () => setIsMobileMenuOpen(false))}
                        {renderAccount()}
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
                            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-brand-dark hover:bg-brand-light/50 rounded-lg ${FOCUS_RING}`}
                        >
                            <Menu className="h-6 w-6" aria-hidden="true" />
                        </button>
                    </div>

                    {children}
                </main>
            </div>
        </div>
    );
};

export default DashboardLayout;
