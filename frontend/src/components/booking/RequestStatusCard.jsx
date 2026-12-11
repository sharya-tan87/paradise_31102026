import React from 'react';
import { LocalizedLink as Link } from '../../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, CalendarPlus, Phone } from 'lucide-react';
import StatusBadge from '../StatusBadge';
import { BUTTON_SECONDARY, CARD } from '../ui/styles';
import { formatDate, formatDateTime, toTime24h } from '../clinical/format';
import { timeRange } from '../portal/portalFormat';
import businessConfig from '../../config/business';

const KNOWN_STATUSES = ['pending', 'contacted', 'confirmed', 'cancelled', 'completed'];
const LONG_DATE = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

const Row = ({ label, children }) => (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <dt className="text-sm text-body">{label}</dt>
        <dd className="font-medium text-brand-dark sm:text-right">{children}</dd>
    </div>
);

/**
 * Public result of a booking-request status lookup.
 *   request       { requestId, status, preferredDate, preferredTime, serviceType, createdAt, appointment }
 *   serviceLabel  (value) => translated service name
 */
const RequestStatusCard = ({ request, serviceLabel }) => {
    const { t, i18n } = useTranslation();
    const language = i18n.language;
    const status = String(request.status || '').toLowerCase();
    const appointment = request.appointment || null;
    const { phone, phoneHref } = businessConfig.clinic;

    return (
        <section aria-labelledby="request-status-heading" aria-live="polite" className={`${CARD} p-6 md:p-8`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 id="request-status-heading" className="text-lg font-semibold leading-[1.4] text-brand-dark">
                        {t('bookingStatus.result.title')}
                    </h2>
                    <p className="mt-1 text-sm text-body">
                        {t('bookingStatus.result.reference')}{' '}
                        <span className="font-semibold text-brand">{request.requestId}</span>
                    </p>
                </div>
                {/* Patient wording: a pending request reads "Awaiting confirmation", as in the portal */}
                <StatusBadge status={status} type="request" size="md" audience="patient" />
            </div>

            <p className="mt-4 text-body">
                {KNOWN_STATUSES.includes(status) ? t(`bookingStatus.explain.${status}`) : t('bookingStatus.explain.unknown')}
            </p>

            {appointment && (
                <div className="mt-6 flex gap-4 rounded-xl border border-brand-light bg-brand-light/40 p-5">
                    <CalendarCheck className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-medium text-brand-dark">{t('bookingStatus.result.appointmentTitle')}</h3>
                            {appointment.status && <StatusBadge status={appointment.status} type="appointment" size="md" audience="patient" />}
                        </div>
                        <p className="mt-2 text-lg font-semibold text-brand-dark">
                            {formatDate(appointment.appointmentDate, language, LONG_DATE)}
                        </p>
                        <p className="text-body">{timeRange(appointment.startTime, appointment.endTime)}</p>
                    </div>
                </div>
            )}

            <h3 className="mt-6 text-sm font-medium text-brand">{t('bookingStatus.result.requestedTitle')}</h3>
            <dl className="mt-1 divide-y divide-brand-light">
                <Row label={t('bookingStatus.result.date')}>{formatDate(request.preferredDate, language, LONG_DATE)}</Row>
                <Row label={t('bookingStatus.result.time')}>{toTime24h(request.preferredTime) || request.preferredTime || '-'}</Row>
                <Row label={t('bookingStatus.result.service')}>{request.serviceType ? serviceLabel(request.serviceType) : '-'}</Row>
                {request.createdAt && <Row label={t('bookingStatus.result.sentOn')}>{formatDateTime(request.createdAt, language)}</Row>}
            </dl>

            <div className="mt-6 flex flex-col gap-3 border-t border-brand-light pt-6 sm:flex-row sm:items-center sm:justify-between">
                <a
                    href={phoneHref}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg font-medium text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    {t('bookingStatus.result.questions', { phone })}
                </a>
                {(status === 'cancelled' || status === 'completed') && (
                    <Link to="/booking" className={BUTTON_SECONDARY}>
                        <CalendarPlus className="h-5 w-5 text-brand" aria-hidden="true" />
                        {t('bookingStatus.result.bookAgain')}
                    </Link>
                )}
            </div>
        </section>
    );
};

export default RequestStatusCard;
