import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from '../ui/styles';

const describedBy = (...ids) => ids.filter(Boolean).join(' ') || undefined;

/**
 * Labelled text input wired to React Hook Form.
 *   registration  result of register(name)
 *   error         the field's RHF error (shown under the input with role="alert")
 *   hint          optional help text, linked with aria-describedby
 */
export const TextField = ({ id, label, registration, error, hint, type = 'text', required = false, ...inputProps }) => {
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;
    return (
        <div>
            <label htmlFor={id} className={LABEL}>
                {label}
                {required && <span className="text-status-danger" aria-hidden="true"> *</span>}
            </label>
            <input
                id={id}
                type={type}
                {...inputProps}
                {...registration}
                className={`${INPUT} ${error ? INPUT_INVALID : ''}`}
                aria-required={required ? 'true' : undefined}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={describedBy(error && errorId, hint && hintId)}
            />
            {hint && <p id={hintId} className="mt-1 text-sm text-body">{hint}</p>}
            {error && <p id={errorId} role="alert" className={FIELD_ERROR}>{error.message}</p>}
        </div>
    );
};

/** Password input with a show/hide toggle; same props as TextField. */
export const PasswordField = ({ id, label, registration, error, hint, required = false, autoComplete = 'new-password', ...inputProps }) => {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;

    return (
        <div>
            <label htmlFor={id} className={LABEL}>
                {label}
                {required && <span className="text-status-danger" aria-hidden="true"> *</span>}
            </label>
            <div className="relative">
                <input
                    id={id}
                    type={visible ? 'text' : 'password'}
                    autoComplete={autoComplete}
                    {...inputProps}
                    {...registration}
                    className={`${INPUT} pr-12 ${error ? INPUT_INVALID : ''}`}
                    aria-required={required ? 'true' : undefined}
                    aria-invalid={error ? 'true' : 'false'}
                    aria-describedby={describedBy(error && errorId, hint && hintId)}
                />
                <button
                    type="button"
                    onClick={() => setVisible((current) => !current)}
                    className="absolute right-0 top-0 flex h-full min-w-[44px] items-center justify-center rounded-r-lg text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    aria-label={t(visible ? 'login.hidePassword' : 'login.showPassword', { field: label })}
                    aria-pressed={visible}
                >
                    {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>
            </div>
            {hint && <p id={hintId} className="mt-1 text-sm text-body">{hint}</p>}
            {error && <p id={errorId} role="alert" className={FIELD_ERROR}>{error.message}</p>}
        </div>
    );
};
