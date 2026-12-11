import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useSearchParams } from 'react-router-dom';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { CheckCircle, KeyRound, Link2Off, Loader2, LogIn } from 'lucide-react';
import AuthCard from '../components/auth/AuthCard';
import { PasswordField } from '../components/auth/FormField';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY } from '../components/ui/styles';
import { clearSession, getStoredUser, resetPassword } from '../services/api';
import useRouteMeta from '../utils/useRouteMeta';
import { fitsPasswordMaxBytes, meetsPasswordPolicy } from '../utils/password';
import { applyServerFieldErrors } from '../utils/serverFieldErrors';

const FIELDS = ['password', 'confirmPassword'];

const LINK_CLASS =
    'inline-flex min-h-[44px] items-center rounded-md font-medium text-brand transition-colors hover:text-brand-dark ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/** Icon + message block for the terminal states (no token, invalid token, done). */
const StateMessage = ({ icon, tone = 'brand', children, action }) => {
    const Icon = icon;
    const iconClass = tone === 'success' ? 'bg-white border border-status-success/50 text-status-success' : 'bg-brand-light text-brand';
    return (
        <div className="space-y-5 text-center">
            <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${iconClass}`} aria-hidden="true">
                <Icon className="h-7 w-7" />
            </span>
            <div role="status" className="space-y-2 text-body">{children}</div>
            {action}
        </div>
    );
};

/** Sets a new password from the emailed link (`?token=...`). */
const ResetPasswordPage = () => {
    const { t } = useTranslation();
    useRouteMeta('resetPassword', { pageName: t('resetPassword.pageTitle') });
    const [searchParams] = useSearchParams();
    const token = (searchParams.get('token') || '').trim();
    const [outcome, setOutcome] = useState(null); // null | 'done' | 'invalid'
    const [submitError, setSubmitError] = useState(null);

    const schema = useMemo(() => yup.object({
        password: yup.string()
            .required(t('resetPassword.errors.passwordRequired'))
            .test('policy', t('resetPassword.errors.passwordPolicy'), (value) => !value || meetsPasswordPolicy(value))
            .test('max-bytes', t('resetPassword.errors.passwordTooLong'), fitsPasswordMaxBytes),
        confirmPassword: yup.string()
            .required(t('resetPassword.errors.confirmRequired'))
            .oneOf([yup.ref('password')], t('resetPassword.errors.passwordMismatch')),
    }), [t]);

    const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        mode: 'onTouched',
        defaultValues: { password: '', confirmPassword: '' },
    });

    const requestNewLink = (
        <Link to="/forgot-password" className={`${BUTTON_PRIMARY} w-full`}>
            {t('resetPassword.requestNew')}
        </Link>
    );

    if (!token) {
        return (
            <AuthCard title={t('resetPassword.missingTitle')}>
                <StateMessage icon={Link2Off} action={requestNewLink}>
                    <p>{t('resetPassword.missingBody')}</p>
                </StateMessage>
            </AuthCard>
        );
    }

    if (outcome === 'invalid') {
        return (
            <AuthCard title={t('resetPassword.invalidTitle')}>
                <StateMessage icon={Link2Off} action={requestNewLink}>
                    <p>{t('errors.codes.RESET_TOKEN_INVALID')}</p>
                </StateMessage>
            </AuthCard>
        );
    }

    if (outcome === 'done') {
        return (
            <AuthCard title={t('resetPassword.doneTitle')}>
                <StateMessage
                    icon={CheckCircle}
                    tone="success"
                    action={(
                        <Link to="/login" className={`${BUTTON_PRIMARY} w-full`}>
                            <LogIn className="h-5 w-5" aria-hidden="true" />
                            {t('resetPassword.signIn')}
                        </Link>
                    )}
                >
                    <p>{t('resetPassword.doneBody')}</p>
                </StateMessage>
            </AuthCard>
        );
    }

    const onSubmit = async ({ password }) => {
        setSubmitError(null);
        try {
            await resetPassword(token, password);
            // The server ends every session of the account; a session kept in this browser
            // would also send the "Sign in" link straight back to a dashboard.
            if (getStoredUser()) clearSession();
            setOutcome('done');
        } catch (error) {
            if (error.code === 'RESET_TOKEN_INVALID') {
                setOutcome('invalid');
                return;
            }
            // The API names the field `password`; a detail about the token means the link is broken
            if ((error.details || []).some((detail) => detail?.field === 'token')) {
                setOutcome('invalid');
                return;
            }
            const { matched, unmatched } = applyServerFieldErrors(error, FIELDS, setError);
            if (!matched || unmatched.length > 0) setSubmitError({ message: error.message, details: unmatched });
        }
    };

    return (
        <AuthCard
            title={t('resetPassword.title')}
            subtitle={t('resetPassword.subtitle')}
            footer={<p><Link to="/login" className={LINK_CLASS}>{t('forgotPassword.backToLogin')}</Link></p>}
        >
            <ErrorNotice error={submitError} />

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                <PasswordField
                    id="reset-password"
                    label={t('resetPassword.password')}
                    required
                    hint={t('register.passwordHint')}
                    registration={register('password')}
                    error={errors.password}
                />
                <PasswordField
                    id="reset-confirmPassword"
                    label={t('resetPassword.confirmPassword')}
                    required
                    registration={register('confirmPassword')}
                    error={errors.confirmPassword}
                />
                <button type="submit" disabled={isSubmitting} className={`${BUTTON_PRIMARY} w-full py-3`}>
                    {isSubmitting
                        ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        : <KeyRound className="h-5 w-5" aria-hidden="true" />}
                    {isSubmitting ? t('resetPassword.submitting') : t('resetPassword.submit')}
                </button>
            </form>
        </AuthCard>
    );
};

export default ResetPasswordPage;
