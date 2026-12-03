import React from 'react';
import { AlertCircle, RotateCw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_SECONDARY, ICON_BUTTON } from './styles';

/**
 * Page-level error message (role="alert"). Renders nothing when `error` is empty.
 *   error      string | { message, details } | null
 *   title      optional heading shown above the error message (e.g. "Could not load appointments")
 *   onRetry    optional; shows a Retry button
 *   onDismiss  optional; shows a close button
 */
const ErrorNotice = ({ error, title, onRetry, onDismiss }) => {
    const { t } = useTranslation();
    if (!error) return null;
    const message = typeof error === 'string' ? error : error.message;
    const details = Array.isArray(error?.details) ? error.details : [];

    return (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-status-danger/40 bg-white p-4 text-status-danger">
            <AlertCircle size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div className="flex-1">
                {title && <p className="font-semibold">{title}</p>}
                {message && <p className={title ? 'text-sm' : 'font-medium'}>{message}</p>}
                {details.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-sm">
                        {details.map((detail, index) => (
                            <li key={`${detail.field || 'detail'}-${index}`}>{detail.message}</li>
                        ))}
                    </ul>
                )}
                {onRetry && (
                    <button type="button" onClick={onRetry} className={`${BUTTON_SECONDARY} mt-3`}>
                        <RotateCw size={16} aria-hidden="true" />
                        {t('errorNotice.retry')}
                    </button>
                )}
            </div>
            {onDismiss && (
                <button type="button" onClick={onDismiss} className={`${ICON_BUTTON} -my-2 -mr-2`} aria-label={t('errorNotice.dismiss')}>
                    <X size={20} aria-hidden="true" />
                </button>
            )}
        </div>
    );
};

export default ErrorNotice;
