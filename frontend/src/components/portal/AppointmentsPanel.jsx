import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarClock, CalendarPlus, Clock, History, Hourglass, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StatusBadge from '../StatusBadge';
import ErrorNotice from '../ui/ErrorNotice';
import { BUTTON_PRIMARY } from '../ui/styles';
import { formatDate, toTime24h } from '../clinical/format';
import { SectionLoading, EmptyState } from './PortalStates';
import { sortAppointments, timeRange } from './portalFormat';

const LONG_DATE = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };

const ListHeading = ({ id, icon, children, hint }) => {
    const Icon = icon;
    return (
        <div className="mb-3">
            <h3 id={id} className="flex items-center gap-2 text-lg font-medium text-brand-dark">
                <Icon className="h-5 w-5 text-brand" aria-hidden="true" />
                {children}
            </h3>
            {hint && <p className="mt-1 text-sm text-body">{hint}</p>}
        </div>
    );
};

const Row = ({ date, time, status, type, service, detail }) => {
    const { i18n } = useTranslation();
    return (
        <li className="rounded-xl border border-brand-light bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="font-medium text-brand-dark">{formatDate(date, i18n.language, LONG_DATE)}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm text-body">
                        <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
                        {time}
                    </p>
                </div>
                <StatusBadge status={status} type={type} />
            </div>
            <p className="mt-3 text-body">{service}</p>
            {detail && <p className="mt-1 text-sm text-body">{detail}</p>}
        </li>
    );
};

/**
 * Pending booking requests, upcoming and past appointments of the signed-in patient.
 * `resource` is usePortalResource(getPortalAppointments); `serviceLabel` maps a stored serviceType to text.
 */
const AppointmentsPanel = ({ resource, serviceLabel }) => {
    const { t, i18n } = useTranslation();
    const { data, loading, error, reload } = resource;

    if (loading) return <SectionLoading />;
    if (error) {
        return <ErrorNotice error={error} title={t('patientDashboard.appointments.loadFailed')} onRetry={reload} />;
    }

    const requests = data?.requests || [];
    const upcoming = sortAppointments(data?.upcoming);
    const past = sortAppointments(data?.past, true);

    if (requests.length + upcoming.length + past.length === 0) {
        return (
            <EmptyState
                icon={CalendarPlus}
                action={<Link to="/booking" className={BUTTON_PRIMARY}>{t('patientDashboard.bookAppointment')}</Link>}
            >
                {t('patientDashboard.appointments.empty')}
            </EmptyState>
        );
    }

    const dentistLine = (name) => (name ? (
        <span className="inline-flex items-center gap-1.5">
            <Stethoscope className="h-4 w-4 text-brand" aria-hidden="true" />
            {t('patientDashboard.appointments.dentist', { name })}
        </span>
    ) : null);

    return (
        <div className="space-y-8">
            {requests.length > 0 && (
                <section aria-labelledby="portal-requests-heading">
                    <ListHeading id="portal-requests-heading" icon={Hourglass} hint={t('patientDashboard.appointments.requestsHint')}>
                        {t('patientDashboard.appointments.requests')}
                    </ListHeading>
                    <ul className="space-y-3">
                        {requests.map((request) => (
                            <Row
                                key={request.requestId}
                                date={request.preferredDate}
                                time={toTime24h(request.preferredTime) || '-'}
                                status={request.status}
                                type="request"
                                service={serviceLabel(request.serviceType)}
                                detail={request.createdAt
                                    ? t('patientDashboard.appointments.requestedOn', { date: formatDate(request.createdAt, i18n.language) })
                                    : null}
                            />
                        ))}
                    </ul>
                </section>
            )}

            <section aria-labelledby="portal-upcoming-heading">
                <ListHeading id="portal-upcoming-heading" icon={CalendarClock}>{t('patientDashboard.appointments.upcoming')}</ListHeading>
                {upcoming.length > 0 ? (
                    <ul className="space-y-3">
                        {upcoming.map((appointment) => (
                            <Row
                                key={appointment.id}
                                date={appointment.appointmentDate}
                                time={timeRange(appointment.startTime, appointment.endTime)}
                                status={appointment.status}
                                type="appointment"
                                service={serviceLabel(appointment.serviceType)}
                                detail={dentistLine(appointment.dentistName)}
                            />
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={CalendarCheck}>{t('patientDashboard.appointments.noUpcoming')}</EmptyState>
                )}
            </section>

            <section aria-labelledby="portal-past-heading">
                <ListHeading id="portal-past-heading" icon={History}>{t('patientDashboard.appointments.past')}</ListHeading>
                {past.length > 0 ? (
                    <ul className="space-y-3">
                        {past.map((appointment) => (
                            <Row
                                key={appointment.id}
                                date={appointment.appointmentDate}
                                time={timeRange(appointment.startTime, appointment.endTime)}
                                status={appointment.status}
                                type="appointment"
                                service={serviceLabel(appointment.serviceType)}
                                detail={dentistLine(appointment.dentistName)}
                            />
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={History}>{t('patientDashboard.appointments.noPast')}</EmptyState>
                )}
            </section>
        </div>
    );
};

export default AppointmentsPanel;
