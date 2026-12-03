import React from 'react';
import { Calendar, Clock, Mail, Phone, FileText, User, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import StatusBadge from './StatusBadge';
import { BUTTON_SECONDARY } from './ui/styles';
import { formatDate, formatDateTime, personName, toTime24h } from './clinical/format';
import { serviceLabelKey } from './clinical/appointments';

const ICON_CLASS = 'mt-0.5 h-5 w-5 shrink-0 text-brand';

const Detail = ({ icon, label, children }) => (
    <div className="flex items-start gap-3">
        {icon}
        <div>
            <dt className="text-xs text-body">{label}</dt>
            <dd className="text-sm font-medium text-brand-dark">{children}</dd>
        </div>
    </div>
);

/** Read-only details of an appointment request from the queue. */
const ViewDetailsModal = ({ isOpen, onClose, request }) => {
    const { t, i18n } = useTranslation();
    if (!request) return null;

    const serviceKey = serviceLabelKey(request.serviceType);
    const dentist = request.appointment?.dentist;

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            title={t('viewDetails.title', { id: request.requestId })}
            footer={<button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('viewDetails.close')}</button>}
        >
            <div className="space-y-6">
                <div className="flex items-center justify-between rounded-lg border border-brand-light p-4">
                    <span className="text-sm font-medium text-body">{t('viewDetails.currentStatus')}</span>
                    <StatusBadge status={request.status} />
                </div>

                <section>
                    <h3 className="mb-4 border-b border-brand-light pb-2 text-sm font-semibold uppercase tracking-wider text-brand-dark">
                        {t('viewDetails.patientInfo')}
                    </h3>
                    <dl className="grid grid-cols-1 gap-4">
                        <Detail icon={<User className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.patientName')}>{request.name}</Detail>
                        <Detail icon={<Phone className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.phone')}>{request.phone || '-'}</Detail>
                        <Detail icon={<Mail className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.email')}>{request.email || '-'}</Detail>
                    </dl>
                </section>

                <section>
                    <h3 className="mb-4 border-b border-brand-light pb-2 text-sm font-semibold uppercase tracking-wider text-brand-dark">
                        {t('viewDetails.preferences')}
                    </h3>
                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Detail icon={<Calendar className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.preferredDate')}>
                            {formatDate(request.preferredDate, i18n.language, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
                        </Detail>
                        <Detail icon={<Clock className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.preferredTime')}>
                            {toTime24h(request.preferredTime) || request.preferredTime || '-'}
                        </Detail>
                        <Detail icon={<FileText className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.serviceType')}>
                            {serviceKey ? t(serviceKey) : request.serviceType}
                        </Detail>
                        {dentist && (
                            <Detail icon={<Stethoscope className={ICON_CLASS} aria-hidden="true" />} label={t('viewDetails.dentist')}>
                                {personName(dentist)}
                            </Detail>
                        )}
                    </dl>
                </section>

                {request.notes && (
                    <section>
                        <h3 className="mb-4 border-b border-brand-light pb-2 text-sm font-semibold uppercase tracking-wider text-brand-dark">
                            {t('viewDetails.notes')}
                        </h3>
                        <p className="whitespace-pre-line rounded-lg border border-brand-light bg-brand-light/30 p-4 text-sm text-body">{request.notes}</p>
                    </section>
                )}

                <dl className="flex flex-col justify-between gap-1 border-t border-brand-light pt-4 text-xs text-body sm:flex-row">
                    <div className="flex gap-1"><dt>{t('viewDetails.created')}:</dt><dd>{formatDateTime(request.created_at || request.createdAt, i18n.language)}</dd></div>
                    <div className="flex gap-1"><dt>{t('viewDetails.updated')}:</dt><dd>{formatDateTime(request.updated_at || request.updatedAt, i18n.language)}</dd></div>
                </dl>
            </div>
        </Modal>
    );
};

export default ViewDetailsModal;
