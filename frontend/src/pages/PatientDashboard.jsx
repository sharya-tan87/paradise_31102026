import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { CalendarClock, CalendarDays, CalendarPlus, FileText, Info, Phone, Receipt, RotateCw, User, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Header from '../components/Header';
import Footer from '../components/Footer';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD } from '../components/ui/styles';
import { formatCurrency, formatDate } from '../components/clinical/format';
import AppointmentsPanel from '../components/portal/AppointmentsPanel';
import TreatmentsPanel from '../components/portal/TreatmentsPanel';
import InvoicesPanel from '../components/portal/InvoicesPanel';
import ChangePasswordAction from '../components/portal/ChangePasswordAction';
import { SectionLoading } from '../components/portal/PortalStates';
import usePortalResource from '../components/portal/usePortalResource';
import { fullName, sortAppointments, timeRange } from '../components/portal/portalFormat';
import {
    getPortalAppointments,
    getPortalInvoices,
    getPortalMe,
    getPortalTreatments,
    getStoredUser,
    updateStoredUser,
} from '../services/api';
import businessConfig from '../config/business';
import useSession from '../utils/useSession';
import usePageTitle from '../utils/usePageTitle';
import useBookableServices from '../utils/useBookableServices';
import { toAmount } from '../utils/money';

const TABS = [
    { key: 'appointments', icon: CalendarDays },
    { key: 'treatments', icon: FileText },
    { key: 'invoices', icon: Receipt },
];
const APPOINTMENTS_TAB = 0;
const INVOICES_TAB = 2;

const SESSION_NAME_FIELDS = ['firstName', 'lastName', 'email'];

const tabClass = ({ selected }) =>
    `flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${selected
        ? 'border-brand text-brand-dark'
        : 'border-transparent text-body hover:text-brand-dark'}`;

const SummaryCard = ({ id, icon, title, children }) => {
    const Icon = icon;
    return (
        <section aria-labelledby={id} className={`${CARD} p-6`}>
            <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden="true">
                    <Icon className="h-6 w-6" />
                </span>
                <h2 id={id} className="text-lg font-medium text-brand-dark">{title}</h2>
            </div>
            <div className="mt-4">{children}</div>
        </section>
    );
};

const SummaryUnavailable = ({ onRetry }) => {
    const { t } = useTranslation();
    return (
        <div>
            <p className="text-body">{t('patientDashboard.summary.unavailable')}</p>
            <button type="button" onClick={onRetry} className={`${BUTTON_SECONDARY} mt-3`}>
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                {t('errorNotice.retry')}
            </button>
        </div>
    );
};

const BalanceSummary = ({ resource, onViewInvoices }) => {
    const { t, i18n } = useTranslation();
    const { data, loading, error, reload } = resource;

    let content;
    if (loading) content = <SectionLoading />;
    else if (error) content = <SummaryUnavailable onRetry={reload} />;
    else if (data?.linked === false) content = <p className="text-body">{t('patientDashboard.summary.notLinked')}</p>;
    else {
        const balance = data?.outstandingBalance ?? (data?.invoices || []).reduce((sum, invoice) => sum + toAmount(invoice.balance), 0);
        const amount = toAmount(balance);
        content = (
            <>
                <p className="text-3xl font-semibold tracking-tight text-brand-dark">{formatCurrency(amount, i18n.language)}</p>
                {amount > 0 ? (
                    <button type="button" onClick={onViewInvoices} className={`${BUTTON_SECONDARY} mt-4`}>
                        {t('patientDashboard.summary.viewInvoices')}
                    </button>
                ) : (
                    <p className="mt-1 text-sm text-body">{t('patientDashboard.summary.balanceNone')}</p>
                )}
            </>
        );
    }

    return (
        <SummaryCard id="portal-balance-heading" icon={Wallet} title={t('patientDashboard.summary.balanceTitle')}>
            {content}
        </SummaryCard>
    );
};

const NextAppointmentSummary = ({ resource, serviceLabel, onViewAppointments }) => {
    const { t, i18n } = useTranslation();
    const { data, loading, error, reload } = resource;
    const language = i18n.language;

    let content;
    if (loading) content = <SectionLoading />;
    else if (error) content = <SummaryUnavailable onRetry={reload} />;
    else {
        const next = sortAppointments(data?.upcoming)[0];
        const pending = (data?.requests || [])[0];
        const viewButton = (
            <button type="button" onClick={onViewAppointments} className={`${BUTTON_SECONDARY} mt-4`}>
                {t('patientDashboard.summary.viewAppointments')}
            </button>
        );
        if (next) {
            content = (
                <>
                    <p className="text-xl font-semibold text-brand-dark">
                        {formatDate(next.appointmentDate, language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    <p className="mt-1 text-body">
                        {timeRange(next.startTime, next.endTime)} • {serviceLabel(next.serviceType)}
                    </p>
                    {next.dentistName && (
                        <p className="mt-1 text-sm text-body">{t('patientDashboard.appointments.dentist', { name: next.dentistName })}</p>
                    )}
                    {viewButton}
                </>
            );
        } else if (pending) {
            content = (
                <>
                    <p className="text-body">
                        {t('patientDashboard.summary.pendingRequest', { date: formatDate(pending.preferredDate, language) })}
                    </p>
                    {viewButton}
                </>
            );
        } else {
            content = <p className="text-body">{t('patientDashboard.summary.nextNone')}</p>;
        }
    }

    return (
        <SummaryCard id="portal-next-heading" icon={CalendarClock} title={t('patientDashboard.summary.nextTitle')}>
            {content}
        </SummaryCard>
    );
};

const LinkNotice = () => {
    const { t } = useTranslation();
    const { phone, phoneHref } = businessConfig.clinic;
    return (
        <section aria-labelledby="portal-link-heading" className="flex gap-4 rounded-xl border border-brand-light bg-brand-light/40 p-5">
            <Info className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
            <div>
                <h2 id="portal-link-heading" className="font-medium text-brand-dark">{t('patientDashboard.linkNotice.title')}</h2>
                <p className="mt-1 text-body">{t('patientDashboard.linkNotice.body')}</p>
                <a
                    href={phoneHref}
                    className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg font-medium text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    {t('patientDashboard.linkNotice.call', { phone })}
                </a>
            </div>
        </section>
    );
};

const ProfileRow = ({ label, children }) => (
    <div className="py-3">
        <dt className="text-sm text-body">{label}</dt>
        <dd className="mt-0.5 break-words font-medium text-brand-dark">{children}</dd>
    </div>
);

const ProfileCard = ({ session, resource }) => {
    const { t, i18n } = useTranslation();
    const { data, loading, error, reload } = resource;
    const user = data?.user || session;
    const patient = data?.patient || null;

    return (
        <aside aria-labelledby="portal-profile-heading" className={`${CARD} h-fit p-6`}>
            <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden="true">
                    <User className="h-6 w-6" />
                </span>
                <div>
                    <h2 id="portal-profile-heading" className="text-lg font-medium text-brand-dark">{t('patientDashboard.profile')}</h2>
                    <p className="text-sm font-medium text-brand">{t(`roles.${session.role}`, session.role)}</p>
                </div>
            </div>

            {error && (
                <div className="mt-4">
                    <ErrorNotice error={error} title={t('patientDashboard.profileLoadFailed')} onRetry={reload} />
                </div>
            )}
            {loading ? (
                <SectionLoading />
            ) : (
                <dl className="mt-4 divide-y divide-brand-light">
                    <ProfileRow label={t('patientDashboard.name')}>
                        {fullName(patient) || fullName(user) || t('patientDashboard.notProvided')}
                    </ProfileRow>
                    <ProfileRow label={t('patientDashboard.username')}>{user.username || session.username}</ProfileRow>
                    <ProfileRow label={t('patientDashboard.email')}>{user.email || t('patientDashboard.noEmail')}</ProfileRow>
                    {patient && (
                        <>
                            <ProfileRow label={t('patientDashboard.hn')}>{patient.hn}</ProfileRow>
                            <ProfileRow label={t('patientDashboard.phone')}>{patient.phone || t('patientDashboard.notProvided')}</ProfileRow>
                            <ProfileRow label={t('patientDashboard.dateOfBirth')}>
                                {formatDate(patient.dateOfBirth, i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })}
                            </ProfileRow>
                        </>
                    )}
                </dl>
            )}
            <ChangePasswordAction userId={session.id} />
        </aside>
    );
};

/**
 * Patient portal: the signed-in patient's own appointments, treatment history and invoices.
 * Each section loads (and can be retried) on its own, so one failing endpoint never blanks the page.
 */
const PatientDashboard = () => {
    const { t } = useTranslation();
    const session = useSession();
    usePageTitle(t('patientDashboard.pageTitle'));

    const me = usePortalResource(getPortalMe);
    const appointments = usePortalResource(getPortalAppointments);
    const treatments = usePortalResource(getPortalTreatments);
    const invoices = usePortalResource(getPortalInvoices);
    const { labelFor } = useBookableServices();

    const [tabIndex, setTabIndex] = useState(APPOINTMENTS_TAB);
    const recordsRef = useRef(null);

    // Sessions saved before the login response carried names only know the username:
    // refresh the stored names so the header and this page greet the patient by name.
    const accountUser = me.data?.user;
    useEffect(() => {
        if (!accountUser) return;
        const stored = getStoredUser();
        if (!stored) return;
        const changes = {};
        SESSION_NAME_FIELDS.forEach((field) => {
            if (accountUser[field] !== undefined && accountUser[field] !== stored[field]) changes[field] = accountUser[field];
        });
        if (Object.keys(changes).length > 0) updateStoredUser(changes);
    }, [accountUser]);

    if (!session) return null;

    const openTab = (index) => {
        setTabIndex(index);
        recordsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    };

    const displayName = fullName(accountUser) || fullName(session) || fullName(me.data?.patient) || session.username;

    // Not linked: known from the profile, or from any section while the profile is unavailable
    const linked = me.data
        ? Boolean(me.data.patient)
        : [appointments, treatments, invoices].find((resource) => typeof resource.data?.linked === 'boolean')?.data.linked;

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow px-4 py-8 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-6xl space-y-8">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <h1 className="text-3xl font-semibold tracking-tight text-brand-dark">
                                {t('patientDashboard.welcome', { name: displayName })}
                            </h1>
                            <p className="mt-2 text-body">{t('patientDashboard.subtitle')}</p>
                        </div>
                        <Link to="/booking" className={`${BUTTON_PRIMARY} w-full sm:w-auto`}>
                            <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                            {t('patientDashboard.bookAppointment')}
                        </Link>
                    </div>

                    {linked === false && <LinkNotice />}

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <NextAppointmentSummary
                            resource={appointments}
                            serviceLabel={labelFor}
                            onViewAppointments={() => openTab(APPOINTMENTS_TAB)}
                        />
                        <BalanceSummary resource={invoices} onViewInvoices={() => openTab(INVOICES_TAB)} />
                    </div>

                    <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
                        <section ref={recordsRef} aria-labelledby="portal-records-heading" className="scroll-mt-24 lg:col-span-2">
                            <h2 id="portal-records-heading" className="sr-only">{t('patientDashboard.tabs.label')}</h2>
                            <TabGroup selectedIndex={tabIndex} onChange={setTabIndex}>
                                <TabList aria-label={t('patientDashboard.tabs.label')} className="flex overflow-x-auto border-b border-brand-light">
                                    {TABS.map(({ key, icon }) => {
                                        const Icon = icon;
                                        return (
                                            <Tab key={key} className={tabClass}>
                                                <Icon className="h-5 w-5 text-brand" aria-hidden="true" />
                                                {t(`patientDashboard.tabs.${key}`)}
                                            </Tab>
                                        );
                                    })}
                                </TabList>
                                <TabPanels className="pt-6">
                                    <TabPanel className="focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-xl">
                                        <AppointmentsPanel resource={appointments} serviceLabel={labelFor} />
                                    </TabPanel>
                                    <TabPanel className="focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-xl">
                                        <TreatmentsPanel resource={treatments} />
                                    </TabPanel>
                                    <TabPanel className="focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-xl">
                                        <InvoicesPanel resource={invoices} />
                                    </TabPanel>
                                </TabPanels>
                            </TabGroup>
                        </section>

                        <ProfileCard session={session} resource={me} />
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default PatientDashboard;
