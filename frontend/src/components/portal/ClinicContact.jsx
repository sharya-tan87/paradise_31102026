import React from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import businessConfig from '../../config/business';

const LINK =
    'inline-flex min-h-[44px] items-center gap-1.5 rounded-lg font-medium text-brand transition-colors ' +
    'hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/**
 * "Need to change or cancel? Call 088-… · Message us on LINE" style hint for the read-only parts of
 * the patient portal: changes are made by clinic staff, so the patient is pointed to them.
 *   message  lead-in text (e.g. t('patientDashboard.contact.changeOrCancel'))
 */
const ClinicContact = ({ message, className = '' }) => {
    const { t } = useTranslation();
    const { phone, phoneHref, lineUrl } = businessConfig.clinic;

    return (
        <div className={`text-sm text-body ${className}`}>
            <p>{message}</p>
            <p className="flex flex-wrap items-center gap-x-4">
                <a href={phoneHref} className={LINK}>
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    {t('patientDashboard.contact.call', { phone })}
                </a>
                {lineUrl && (
                    <a href={lineUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        {t('patientDashboard.contact.line')}
                        <span className="sr-only"> {t('patientDashboard.contact.opensInNewTab')}</span>
                    </a>
                )}
            </p>
        </div>
    );
};

export default ClinicContact;
