import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { Loader2, MailCheck, Phone, Send } from 'lucide-react';
import AuthCard from '../components/auth/AuthCard';
import { TextField } from '../components/auth/FormField';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';
import { requestPasswordReset } from '../services/api';
import businessConfig from '../config/business';
import useRouteMeta from '../utils/useRouteMeta';
import { applyServerFieldErrors } from '../utils/serverFieldErrors';

const LINK_CLASS =
    'inline-flex min-h-[44px] items-center gap-2 rounded-md font-medium text-brand transition-colors hover:text-brand-dark ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/** Fallback for patients who have no email on file. */
const CallClinic = () => {
    const { t } = useTranslation();
    const { phone, phoneHref } = businessConfig.clinic;
    return (
        <p className="text-sm text-body">
            {t('forgotPassword.noEmail')}{' '}
            <a href={phoneHref} className={LINK_CLASS}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                {t('forgotPassword.call', { phone })}
            </a>
        </p>
    );
};

/** Asks for a reset link. The answer never reveals whether an account uses the email. */
const ForgotPasswordPage = () => {
    const { t } = useTranslation();
    useRouteMeta('forgotPassword', { pageName: t('forgotPassword.pageTitle') });
    const [sent, setSent] = useState(false);
    const [submitError, setSubmitError] = useState(null);

    const schema = useMemo(() => yup.object({
        email: yup.string().trim()
            .required(t('forgotPassword.errors.emailRequired'))
            .email(t('forgotPassword.errors.emailInvalid'))
            .max(100, t('forgotPassword.errors.emailInvalid')),
    }), [t]);

    const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        mode: 'onTouched',
        defaultValues: { email: '' },
    });

    const onSubmit = async ({ email }) => {
        setSubmitError(null);
        try {
            await requestPasswordReset(email.trim());
            setSent(true);
        } catch (error) {
            const { matched } = applyServerFieldErrors(error, ['email'], setError);
            if (!matched) setSubmitError(error);
        }
    };

    const startOver = () => {
        reset({ email: '' });
        setSent(false);
    };

    const backToLogin = (
        <p>
            <Link to="/login" className={LINK_CLASS}>{t('forgotPassword.backToLogin')}</Link>
        </p>
    );

    if (sent) {
        return (
            <AuthCard title={t('forgotPassword.sentTitle')} footer={backToLogin}>
                <div role="status" className="space-y-4 text-center">
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden="true">
                        <MailCheck className="h-7 w-7" />
                    </span>
                    <p className="text-body">{t('forgotPassword.sentBody')}</p>
                    <p className="text-sm text-body">{t('forgotPassword.sentHint')}</p>
                </div>
                <div className="mt-6 space-y-4 border-t border-brand-light pt-6 text-center">
                    <CallClinic />
                    <button type="button" onClick={startOver} className={`${BUTTON_SECONDARY} w-full`}>
                        {t('forgotPassword.tryAnother')}
                    </button>
                </div>
            </AuthCard>
        );
    }

    return (
        <AuthCard title={t('forgotPassword.title')} subtitle={t('forgotPassword.subtitle')} footer={backToLogin}>
            <ErrorNotice error={submitError} />

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
                <TextField
                    id="forgot-email"
                    type="email"
                    label={t('forgotPassword.email')}
                    autoComplete="email"
                    maxLength={100}
                    required
                    registration={register('email')}
                    error={errors.email}
                />
                <button type="submit" disabled={isSubmitting} className={`${BUTTON_PRIMARY} w-full py-3`}>
                    {isSubmitting
                        ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        : <Send className="h-5 w-5" aria-hidden="true" />}
                    {isSubmitting ? t('forgotPassword.submitting') : t('forgotPassword.submit')}
                </button>
            </form>

            <div className="mt-6 border-t border-brand-light pt-6 text-center">
                <CallClinic />
            </div>
        </AuthCard>
    );
};

export default ForgotPasswordPage;
