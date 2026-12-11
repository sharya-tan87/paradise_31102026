import React from 'react';
import { CheckCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_SECONDARY, ICON_BUTTON } from './ui/styles';

/**
 * Success notice in a live region that is always mounted, so screen readers announce the
 * message when it appears (a region mounted together with its text is often missed).
 *
 * `notice` is null, a string, or { message, actions: [{ label, onClick, ariaLabel? }] };
 * manage it with utils/useNotice.
 */
const LiveNotice = ({ notice, onDismiss, className = '' }) => {
    const { t } = useTranslation();
    const message = typeof notice === 'string' ? notice : notice?.message;
    const actions = (typeof notice === 'object' && notice?.actions) || [];

    return (
        <div role="status" aria-live="polite" className={className}>
            {message && (
                <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-status-success bg-white p-4 text-status-success">
                    <CheckCircle size={20} className="shrink-0" aria-hidden="true" />
                    <p className="min-w-0 flex-1 font-medium">{message}</p>
                    {actions.map((action) => (
                        <button
                            key={action.label}
                            type="button"
                            onClick={action.onClick}
                            className={BUTTON_SECONDARY}
                            aria-label={action.ariaLabel}
                        >
                            {action.label}
                        </button>
                    ))}
                    {onDismiss && (
                        <button type="button" onClick={onDismiss} className={ICON_BUTTON} aria-label={t('errorNotice.dismiss')}>
                            <X size={20} aria-hidden="true" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default LiveNotice;
