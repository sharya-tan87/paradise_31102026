import React, { useCallback, useEffect, useState } from 'react';
import {
    User, Calendar, Clock, Activity, ClipboardList, ChevronRight, UserCog, Stethoscope,
    Users, Mail, GraduationCap, Award, Quote, Hash, Wallet, Edit3, Loader2, Shield, BarChart3, FileText, Package,
    CheckCircle, UserPlus, CalendarPlus, Inbox
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../components/DashboardLayout';
import DentistProfileModal from '../components/DentistProfileModal';
import StaffProfileModal from '../components/StaffProfileModal';
import CreateRequestModal from '../components/CreateRequestModal';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD } from '../components/ui/styles';
import { getDentistProfileByUserId, getDentistDashboardMetrics, getCalendarAppointments } from '../services/api';
import useSession from '../utils/useSession';
import { todayLocal } from '../utils/date';
import { assetUrl, formatCurrency, localeFor } from '../components/clinical/format';
import useBookableServices from '../utils/useBookableServices';

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WAITING_STATUSES = ['scheduled', 'confirmed'];
const MANAGEMENT_ROLES = ['manager', 'admin'];

// Jan 7 2024 is a Sunday, so day index d maps to Jan (7 + d)
const weekdayInitial = (day, language) =>
    new Date(2024, 0, 7 + day).toLocaleDateString(localeFor(language), { weekday: 'narrow' });

const Loading = ({ label }) => (
    <div className="flex justify-center py-6" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-brand" aria-hidden="true" />
        <span className="sr-only">{label}</span>
    </div>
);

const StatTile = ({ label, value, icon, action }) => (
    <div className={`${CARD} flex flex-col justify-between p-5`}>
        <div className="flex items-start justify-between gap-3">
            <div>
                <p className="text-sm font-medium text-body">{label}</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-brand-dark">{value}</p>
            </div>
            <span className="rounded-xl bg-brand-light p-2.5 text-brand" aria-hidden="true">{icon}</span>
        </div>
        {action && <div className="mt-4 border-t border-brand-light pt-3">{action}</div>}
    </div>
);

const TileLink = ({ onClick, children }) => (
    <button type="button" onClick={onClick} className="flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand transition-colors hover:text-brand-dark">
        {children} <ChevronRight size={16} aria-hidden="true" />
    </button>
);

const QuickAction = ({ onClick, icon, label }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex min-h-[44px] flex-col items-center gap-2 rounded-xl border border-brand-light bg-white p-4 text-center transition-colors hover:border-brand hover:bg-brand-light/30"
    >
        <span className="rounded-full bg-brand-light p-3 text-brand" aria-hidden="true">{icon}</span>
        <span className="text-sm font-medium text-brand-dark">{label}</span>
    </button>
);

const ProfileHeader = ({ imagePath, name, onEdit, editLabel, editIcon }) => {
    // A photo that cannot be fetched falls back to the placeholder instead of a broken-image icon.
    const [failedPath, setFailedPath] = useState(null);
    const showImage = Boolean(imagePath) && failedPath !== imagePath;
    return (
    <div className="relative">
        <div className="h-24 bg-brand-light" aria-hidden="true" />
        <div className="relative -mt-12 mb-4 flex items-end justify-between px-6">
            <div className="h-24 w-24 overflow-hidden rounded-xl border-4 border-white bg-white shadow-soft">
                {showImage ? (
                    <img src={assetUrl(imagePath)} alt={name} onError={() => setFailedPath(imagePath)} className="h-full w-full object-cover" />
                ) : (
                    <span className="flex h-full w-full items-center justify-center bg-brand-light text-brand" aria-hidden="true">
                        <User size={40} />
                    </span>
                )}
            </div>
            <button type="button" onClick={onEdit} className={`${BUTTON_SECONDARY} whitespace-nowrap`}>
                {editIcon}
                {editLabel}
            </button>
        </div>
    </div>
    );
};

const DentistDashboard = ({ user }) => {
    const { t, i18n } = useTranslation();
    const { labelFor: serviceLabel } = useBookableServices();
    const navigate = useNavigate();
    const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

    const [profile, setProfile] = useState(null);
    const [profileLoading, setProfileLoading] = useState(true);
    const [profileError, setProfileError] = useState(null);

    const [metrics, setMetrics] = useState(null);
    const [metricsLoading, setMetricsLoading] = useState(true);
    const [metricsError, setMetricsError] = useState(null);

    const loadProfile = useCallback(async () => {
        setProfileLoading(true);
        setProfileError(null);
        try {
            setProfile(await getDentistProfileByUserId(user.id));
        } catch (error) {
            setProfile(null);
            // No profile yet is a normal state for a new dentist, not a failure
            if (error?.status !== 404) setProfileError(error);
        } finally {
            setProfileLoading(false);
        }
    }, [user.id]);

    const loadMetrics = useCallback(async () => {
        setMetricsLoading(true);
        setMetricsError(null);
        try {
            setMetrics(await getDentistDashboardMetrics());
        } catch (error) {
            setMetricsError(error);
        } finally {
            setMetricsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadProfile();
    }, [loadProfile]);

    useEffect(() => {
        loadMetrics();
    }, [loadMetrics]);

    const nextPatient = metrics?.nextPatient;
    const workingHours = profile?.workingHours ? `${profile.workingHours.start} - ${profile.workingHours.end}` : null;
    const metricValue = (value) => (metricsLoading ? '…' : metricsError ? '-' : value ?? 0);
    const bio = i18n.language === 'th' && profile?.bioTh ? profile.bioTh : profile?.bio;

    return (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="space-y-8 lg:col-span-2">
                <h1 className="text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">{t('staffDashboard.welcome', { name: user.username })}</h1>
                <ErrorNotice error={metricsError} title={t('dentistDashboard.metricsFailed')} onRetry={loadMetrics} />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <StatTile
                        label={t('dentistDashboard.todaysAppointments')}
                        value={metricValue(metrics?.todayAppointments)}
                        icon={<Calendar className="h-5 w-5" />}
                        action={<TileLink onClick={() => navigate('/dashboard/my-appointments')}>{t('dentistAppointments.title')}</TileLink>}
                    />
                    <StatTile
                        label={t('dentistDashboard.waitingQueue')}
                        value={metricValue(metrics?.waitingQueue)}
                        icon={<Users className="h-5 w-5" />}
                        action={<TileLink onClick={() => navigate('/dashboard/treatments')}>{t('clinicalFlow.dashboard.openTodaysQueue')}</TileLink>}
                    />
                    <StatTile
                        label={t('dentistDashboard.workSchedule')}
                        value={<span className="text-lg">{workingHours || t('dentistDashboard.noSchedule')}</span>}
                        icon={<Clock className="h-5 w-5" />}
                        action={<TileLink onClick={() => setIsProfileModalOpen(true)}>{t('dentistDashboard.editSchedule')}</TileLink>}
                    />
                </div>

                <section className="rounded-xl bg-brand-dark p-6 text-white shadow-soft" aria-labelledby="next-patient-heading">
                    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <h2 id="next-patient-heading" className="mb-1 text-sm font-medium uppercase tracking-wide">
                                {t('dentistDashboard.nextPatient')}
                            </h2>
                            <p className="flex flex-wrap items-center gap-2 text-2xl font-medium tracking-tight">
                                {metricsLoading ? '…' : nextPatient ? (
                                    <>
                                        {nextPatient.name}
                                        <span className="rounded-lg bg-white/20 px-2 py-1 text-xs font-normal">{nextPatient.id}</span>
                                    </>
                                ) : t('dentistDashboard.noAppointments')}
                            </p>
                        </div>
                        {nextPatient && (
                            <span className="flex items-center gap-2 rounded-lg bg-white/20 px-3 py-1.5">
                                <Clock size={14} aria-hidden="true" />
                                <span className="font-medium">{nextPatient.time}</span>
                            </span>
                        )}
                    </div>
                    {nextPatient?.treatment && (
                        <p className="mb-6 inline-block rounded-lg border border-white/20 bg-white/10 px-4 py-2">
                            <span className="block text-xs">{t('dentistDashboard.service')}</span>
                            <span className="font-medium">{serviceLabel(nextPatient.treatment)}</span>
                        </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                        <button
                            type="button"
                            onClick={() => navigate('/dashboard/treatments', nextPatient ? { state: { patientHN: nextPatient.id } } : undefined)}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-6 font-semibold text-brand-dark transition-colors hover:bg-brand-light"
                        >
                            <Activity size={18} aria-hidden="true" />
                            {t('dentistDashboard.startTreatment')}
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/dashboard/my-appointments')}
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-white/40 px-6 font-medium text-white transition-colors hover:bg-white/10"
                        >
                            {t('dentistAppointments.title')}
                        </button>
                    </div>
                </section>

                <section aria-labelledby="dentist-quick-actions">
                    <h2 id="dentist-quick-actions" className="mb-4 text-lg font-semibold leading-[1.4] text-brand-dark">{t('dentistDashboard.quickActions')}</h2>
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                        <QuickAction onClick={() => navigate('/dashboard/treatments')} icon={<ClipboardList size={20} />} label={t('staffDashboard.nav.treatments')} />
                        <QuickAction onClick={() => navigate('/dashboard/my-appointments')} icon={<Calendar size={20} />} label={t('dentistAppointments.title')} />
                        <QuickAction onClick={() => navigate('/dashboard/patients')} icon={<Users size={20} />} label={t('staffDashboard.nav.patients')} />
                        <QuickAction onClick={() => setIsProfileModalOpen(true)} icon={<UserCog size={20} />} label={t('staffDashboard.myProfile')} />
                    </div>
                </section>
            </div>

            <aside className="lg:col-span-1">
                <div className={`${CARD} sticky top-8 overflow-hidden`}>
                    <ProfileHeader
                        imagePath={profile?.imagePath}
                        name={user.username}
                        onEdit={() => setIsProfileModalOpen(true)}
                        editLabel={t('dentistDashboard.editProfile')}
                        editIcon={<UserCog size={16} aria-hidden="true" />}
                    />
                    <div className="space-y-6 px-6 pb-6">
                        <div>
                            <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{user.username}</h2>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span className="rounded-lg bg-brand-dark px-2.5 py-1 text-xs font-medium uppercase tracking-wide text-white">
                                    {t('staffDashboard.role.dentist')}
                                </span>
                                {profile?.licenseNumber && (
                                    <span className="flex items-center gap-1 rounded-lg border border-brand-light px-2 py-1 text-xs font-medium text-body">
                                        <Hash size={12} className="text-brand" aria-hidden="true" />
                                        {profile.licenseNumber}
                                    </span>
                                )}
                            </div>
                        </div>

                        <ErrorNotice error={profileError} title={t('dentistDashboard.profileFailed')} onRetry={loadProfile} />
                        {profileLoading ? <Loading label={t('dentistDashboard.loading')} /> : (
                            <>
                                <div className="relative rounded-xl border border-brand-light p-4">
                                    <Quote size={24} className="absolute -left-2 -top-3 rounded-full border border-brand-light bg-white p-0.5 text-brand" aria-hidden="true" />
                                    <p className="text-sm italic leading-relaxed text-body">{bio || t('staffDashboard.noBio')}</p>
                                </div>

                                <div>
                                    <h3 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-brand">
                                        <Award size={14} aria-hidden="true" />
                                        {t('dentistProfile.section.specializations')}
                                    </h3>
                                    <div className="flex flex-wrap gap-2">
                                        {profile?.specializations?.length > 0 ? profile.specializations.map((spec) => (
                                            <span key={spec} className="rounded-lg bg-brand-light px-3 py-1.5 text-xs font-medium text-brand-dark">
                                                {t(`about.team.specializations.${spec}`, { defaultValue: spec.replace(/_/g, ' ') })}
                                            </span>
                                        )) : <span className="px-2 text-xs italic text-body">{t('dentistDashboard.noSpecializations')}</span>}
                                    </div>
                                </div>

                                {profile?.services?.length > 0 && (
                                    <div>
                                        <h3 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-brand">
                                            <Stethoscope size={14} aria-hidden="true" />
                                            {t('dentistProfile.section.services')}
                                        </h3>
                                        <div className="flex flex-wrap gap-2">
                                            {profile.services.map((service) => (
                                                <span key={service.id} className="rounded-lg border border-brand-light px-2 py-1 text-xs font-medium text-brand-dark">
                                                    {i18n.language === 'th' && service.nameTh ? service.nameTh : service.name}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {profile?.education?.length > 0 && (
                                    <div>
                                        <h3 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-brand">
                                            <GraduationCap size={14} aria-hidden="true" />
                                            {t('dentistProfile.section.education')}
                                        </h3>
                                        <ul className="space-y-3 pl-1">
                                            {profile.education.map((education, index) => (
                                                <li key={`${education.degree}-${index}`} className="border-l-2 border-brand-light pl-4 text-sm">
                                                    <p className="text-xs font-medium text-brand-dark">{education.degree}</p>
                                                    <p className="mt-0.5 text-xs text-body">{[education.institution, education.year].filter(Boolean).join(' • ')}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                <div>
                                    <h3 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-brand">
                                        <Clock size={14} aria-hidden="true" />
                                        {t('dentistProfile.section.schedule')}
                                    </h3>
                                    <div className="rounded-xl border border-brand-light p-3">
                                        <div className="mb-3 flex items-center justify-between gap-2">
                                            <span className="text-xs font-medium text-body">{t('dentistProfile.form.availableDays')}</span>
                                            <ul className="flex gap-1">
                                                {WEEK_ORDER.map((day) => {
                                                    const isActive = profile?.availableDays?.includes(day);
                                                    return (
                                                        <li
                                                            key={day}
                                                            className={`flex h-6 w-6 items-center justify-center rounded-lg text-[10px] font-medium ${isActive ? 'bg-brand text-white' : 'border border-brand-light text-body'}`}
                                                        >
                                                            <span aria-hidden="true">{weekdayInitial(day, i18n.language)}</span>
                                                            <span className="sr-only">
                                                                {new Date(2024, 0, 7 + day).toLocaleDateString(localeFor(i18n.language), { weekday: 'long' })}:
                                                                {' '}{isActive ? t('dentistDashboard.available') : t('dentistDashboard.unavailable')}
                                                            </span>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                        <div className="flex items-center justify-between border-t border-brand-light pt-2 text-xs">
                                            <span className="font-medium text-body">{t('dentistDashboard.dutyHours')}</span>
                                            <span className="flex items-center gap-1.5 font-medium text-brand-dark">
                                                <Clock size={10} className="text-brand" aria-hidden="true" />
                                                {workingHours || t('dentistDashboard.noSchedule')}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {profile?.consultationFee != null && (
                                    <div className="flex items-center justify-between rounded-xl border border-brand-light p-3">
                                        <span className="flex items-center gap-2 text-xs font-medium text-brand-dark">
                                            <span className="rounded-lg bg-brand-light p-1.5 text-brand" aria-hidden="true"><Wallet size={14} /></span>
                                            {t('dentistProfile.form.consultationFee')}
                                        </span>
                                        <span className="font-medium text-brand">{formatCurrency(profile.consultationFee, i18n.language)}</span>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </aside>

            <DentistProfileModal
                isOpen={isProfileModalOpen}
                onClose={() => setIsProfileModalOpen(false)}
                onSaved={loadProfile}
                userId={user.id}
                userName={user.username}
            />
        </div>
    );
};

const NOTICE_MS = 5000;

const FrontDeskDashboard = ({ user }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
    const [isWalkInOpen, setIsWalkInOpen] = useState(false);
    const [notice, setNotice] = useState('');

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(''), NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);
    const [stats, setStats] = useState(null);
    const [statsLoading, setStatsLoading] = useState(true);
    const [statsError, setStatsError] = useState(null);

    const loadStats = useCallback(async () => {
        setStatsLoading(true);
        setStatsError(null);
        try {
            const today = todayLocal();
            const response = await getCalendarAppointments({ start: today, end: today });
            const appointments = (response?.data || []).filter((appointment) => appointment.status !== 'cancelled');
            setStats({
                todayAppointments: appointments.length,
                waiting: appointments.filter((appointment) => WAITING_STATUSES.includes(appointment.status)).length,
                inProgress: appointments.filter((appointment) => appointment.status === 'in-progress').length,
                completed: appointments.filter((appointment) => appointment.status === 'completed').length,
                patientsToday: new Set(appointments.map((appointment) => appointment.patientHN || appointment.patient?.hn)).size,
            });
        } catch (error) {
            setStatsError(error);
        } finally {
            setStatsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadStats();
    }, [loadStats]);

    const statValue = (key) => (statsLoading ? '…' : statsError ? '-' : stats?.[key] ?? 0);
    const roleLabel = t(`staffDashboard.role.${user.role}`, user.role);

    return (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="space-y-8 lg:col-span-2">
                <div>
                    <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">
                        {t('staffDashboard.welcome', { name: user.username })}
                        <span className="rounded-full bg-brand-dark px-3 py-1 text-sm font-medium text-white">{roleLabel}</span>
                    </h1>
                    <p className="mt-2 text-body">{t('staffDashboard.accessTools')}</p>
                </div>

                {/* Always rendered so screen readers announce the message when it appears */}
                <div role="status" aria-live="polite">
                    {notice && (
                        <p className="flex items-center gap-3 rounded-lg border border-status-success bg-white p-4 text-status-success">
                            <CheckCircle size={20} className="shrink-0" aria-hidden="true" />
                            {notice}
                        </p>
                    )}
                </div>

                <ErrorNotice error={statsError} title={t('staffDashboard.widgets.loadFailed')} onRetry={loadStats} />

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <StatTile
                        label={t('staffDashboard.widgets.todayAppointments')}
                        value={statValue('todayAppointments')}
                        icon={<Calendar className="h-6 w-6" />}
                        action={<TileLink onClick={() => navigate('/dashboard/appointments')}>{t('staffDashboard.widgets.viewAll')}</TileLink>}
                    />
                    <StatTile
                        label={t('staffDashboard.widgets.queueStatus')}
                        value={statValue('waiting')}
                        icon={<ClipboardList className="h-6 w-6" />}
                        action={<TileLink onClick={() => navigate('/dashboard/treatments')}>{t('clinicalFlow.dashboard.openTodaysQueue')}</TileLink>}
                    />
                    <StatTile
                        label={t('staffDashboard.widgets.patientsToday')}
                        value={statValue('patientsToday')}
                        icon={<Users className="h-6 w-6" />}
                        action={<TileLink onClick={() => navigate('/dashboard/patients')}>{t('staffDashboard.widgets.viewPatients')}</TileLink>}
                    />
                </div>

                <section className={`${CARD} p-6`} aria-labelledby="quick-actions-heading">
                    <h2 id="quick-actions-heading" className="mb-4 flex items-center gap-2 text-lg font-semibold leading-[1.4] text-brand-dark">
                        <Activity className="h-5 w-5 text-brand" aria-hidden="true" />
                        {t('staffDashboard.widgets.quickActions')}
                    </h2>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                        <QuickAction onClick={() => setIsWalkInOpen(true)} icon={<UserPlus className="h-5 w-5" />} label={t('clinicalFlow.dashboard.walkIn')} />
                        <QuickAction onClick={() => navigate('/dashboard/appointments', { state: { openCreate: true } })} icon={<CalendarPlus className="h-5 w-5" />} label={t('staffDashboard.widgets.newAppointment')} />
                        <QuickAction onClick={() => navigate('/dashboard/patients', { state: { openCreate: true } })} icon={<Users className="h-5 w-5" />} label={t('staffDashboard.widgets.registerPatient')} />
                        <QuickAction onClick={() => navigate('/dashboard/queue')} icon={<Inbox className="h-5 w-5" />} label={t('clinicalFlow.dashboard.bookingRequests')} />
                        <QuickAction onClick={() => navigate('/dashboard/billing')} icon={<Wallet className="h-5 w-5" />} label={t('staffDashboard.widgets.billing')} />
                    </div>
                </section>

                {MANAGEMENT_ROLES.includes(user.role) && (
                    <section className={`${CARD} p-6`} aria-labelledby="management-tools-heading">
                        <h2 id="management-tools-heading" className="mb-4 flex items-center gap-2 text-lg font-semibold leading-[1.4] text-brand-dark">
                            <Shield className="h-5 w-5 text-brand" aria-hidden="true" />
                            {t('staffDashboard.widgets.managementTools')}
                        </h2>
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                            <QuickAction onClick={() => navigate('/dashboard/admin/users')} icon={<Shield className="h-5 w-5" />} label={t('staffDashboard.nav.admin')} />
                            <QuickAction onClick={() => navigate('/dashboard/analytics')} icon={<BarChart3 className="h-5 w-5" />} label={t('executiveDashboard.title')} />
                            <QuickAction onClick={() => navigate('/dashboard/reports')} icon={<FileText className="h-5 w-5" />} label={t('staffDashboard.nav.reports')} />
                            <QuickAction onClick={() => navigate('/dashboard/expenses')} icon={<Package className="h-5 w-5" />} label={t('staffDashboard.nav.expenses')} />
                        </div>
                    </section>
                )}

                <section className={`${CARD} p-6`} aria-labelledby="today-summary-heading">
                    <h2 id="today-summary-heading" className="mb-4 flex items-center gap-2 text-lg font-semibold leading-[1.4] text-brand-dark">
                        <Clock className="h-5 w-5 text-brand" aria-hidden="true" />
                        {t('staffDashboard.widgets.todaySummary')}
                    </h2>
                    <dl className="space-y-3">
                        {[
                            ['completed', 'staffDashboard.widgets.completedAppointments'],
                            ['inProgress', 'staffDashboard.widgets.inProgressAppointments'],
                            ['waiting', 'staffDashboard.widgets.pendingAppointments'],
                        ].map(([key, labelKey]) => (
                            <div key={key} className="flex items-center justify-between rounded-lg border border-brand-light p-3">
                                <dt className="text-body">{t(labelKey)}</dt>
                                <dd className="font-medium text-brand-dark">{statValue(key)}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            </div>

            <aside className="lg:col-span-1">
                <div className={`${CARD} sticky top-8 overflow-hidden`}>
                    <ProfileHeader
                        imagePath={user.imagePath}
                        name={user.username}
                        onEdit={() => setIsProfileModalOpen(true)}
                        editLabel={t('staffDashboard.editProfile')}
                        editIcon={<Edit3 size={16} aria-hidden="true" />}
                    />
                    <div className="space-y-6 px-6 pb-6">
                        <div>
                            <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{user.username}</h2>
                            <span className="mt-2 inline-block rounded-lg bg-brand-dark px-2.5 py-1 text-xs font-medium uppercase tracking-wide text-white">{roleLabel}</span>
                        </div>
                        <dl className="space-y-4">
                            {[
                                [<Hash key="icon" size={16} />, t('staffDashboard.staffId'), `${String(user.id).slice(0, 8)}…`],
                                [<User key="icon" size={16} />, t('staffDashboard.username'), user.username],
                                [<Mail key="icon" size={16} />, t('staffDashboard.email'), user.email || t('staffDashboard.noEmail')],
                            ].map(([icon, label, value]) => (
                                <div key={label} className="flex items-center gap-3 rounded-xl border border-brand-light p-3">
                                    <span className="rounded-lg bg-brand-light p-2 text-brand" aria-hidden="true">{icon}</span>
                                    <div>
                                        <dt className="text-xs font-medium text-body">{label}</dt>
                                        <dd className="text-sm font-medium text-brand-dark">{value}</dd>
                                    </div>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>
            </aside>

            <StaffProfileModal
                isOpen={isProfileModalOpen}
                onClose={() => setIsProfileModalOpen(false)}
                onSaved={() => setNotice(t('staffProfile.saved'))}
                user={user}
            />

            <CreateRequestModal
                isOpen={isWalkInOpen}
                onClose={() => setIsWalkInOpen(false)}
                onSuccess={(appointment, message) => {
                    setNotice(message);
                    loadStats();
                }}
            />
        </div>
    );
};

const StaffDashboard = () => {
    const { t } = useTranslation();
    const user = useSession();
    if (!user) return null;

    return (
        <DashboardLayout title={t('staffDashboard.nav.dashboard')}>
            {user.role === 'dentist' ? <DentistDashboard user={user} /> : <FrontDeskDashboard user={user} />}
        </DashboardLayout>
    );
};

export default StaffDashboard;
