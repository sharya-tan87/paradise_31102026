import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Navigate } from 'react-router-dom';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { Info, Loader2, UserPlus } from 'lucide-react';
import AuthCard from '../components/auth/AuthCard';
import { PasswordField, TextField } from '../components/auth/FormField';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY } from '../components/ui/styles';
import { registerAccount, saveSession } from '../services/api';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';
import useRouteMeta from '../utils/useRouteMeta';
import { USERNAME_PATTERN, fitsPasswordMaxBytes, meetsPasswordPolicy } from '../utils/password';
import { applyServerFieldErrors } from '../utils/serverFieldErrors';

const FIELDS = ['firstName', 'lastName', 'username', 'email', 'password', 'confirmPassword'];
const CODE_FIELDS = { USERNAME_TAKEN: 'username', EMAIL_TAKEN: 'email' };
const NAME_MAX = 100;
const EMAIL_MAX = 100;

const buildSchema = (t) => yup.object({
    firstName: yup.string().trim()
        .required(t('register.errors.firstNameRequired'))
        .max(NAME_MAX, t('register.errors.nameMax', { max: NAME_MAX })),
    lastName: yup.string().trim()
        .required(t('register.errors.lastNameRequired'))
        .max(NAME_MAX, t('register.errors.nameMax', { max: NAME_MAX })),
    username: yup.string().trim()
        .required(t('register.errors.usernameRequired'))
        .matches(USERNAME_PATTERN, t('register.errors.usernameInvalid')),
    email: yup.string().trim()
        .required(t('register.errors.emailRequired'))
        .email(t('register.errors.emailInvalid'))
        .max(EMAIL_MAX, t('register.errors.emailInvalid')),
    password: yup.string()
        .required(t('register.errors.passwordRequired'))
        .test('policy', t('register.errors.passwordPolicy'), (value) => !value || meetsPasswordPolicy(value))
        .test('max-bytes', t('register.errors.passwordTooLong'), fitsPasswordMaxBytes),
    confirmPassword: yup.string()
        .required(t('register.errors.confirmRequired'))
        .oneOf([yup.ref('password')], t('register.errors.passwordMismatch')),
});

/** Public sign-up for patients; a successful sign-up signs the patient in like the login page does. */
const RegisterPage = () => {
    const { t } = useTranslation();
    useRouteMeta('register', { pageName: t('register.pageTitle') });
    const session = useSession();
    const [submitError, setSubmitError] = useState(null);
    const schema = useMemo(() => buildSchema(t), [t]);

    const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        mode: 'onTouched',
        defaultValues: { firstName: '', lastName: '', username: '', email: '', password: '', confirmPassword: '' },
    });

    // Already signed in (including right after a successful sign-up): go to the dashboard
    if (session?.accessToken) {
        return <Navigate to={getDashboardPath(session.role)} replace />;
    }

    const onSubmit = async (data) => {
        setSubmitError(null);
        try {
            const response = await registerAccount({
                username: data.username.trim(),
                email: data.email.trim(),
                password: data.password,
                firstName: data.firstName.trim(),
                lastName: data.lastName.trim(),
            });
            saveSession(response);
        } catch (error) {
            const { matched, unmatched } = applyServerFieldErrors(error, FIELDS, setError, CODE_FIELDS);
            if (!matched || unmatched.length > 0) {
                setSubmitError({ message: error.message, details: unmatched });
            }
        }
    };

    return (
        <AuthCard
            wide
            title={t('register.title')}
            subtitle={t('register.subtitle')}
            footer={(
                <p className="text-body">
                    {t('register.haveAccount')}{' '}
                    <Link to="/login" className="inline-flex min-h-[44px] items-center rounded-md font-medium text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                        {t('register.signIn')}
                    </Link>
                </p>
            )}
        >
            <div className="mb-6 flex gap-3 rounded-lg border border-brand-light bg-brand-light/40 p-4 text-sm text-body">
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <p>{t('register.linkNote')}</p>
            </div>

            <ErrorNotice error={submitError} title={t('register.errors.submitTitle')} />

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <TextField
                        id="register-firstName"
                        label={t('register.firstName')}
                        autoComplete="given-name"
                        maxLength={NAME_MAX}
                        required
                        registration={register('firstName')}
                        error={errors.firstName}
                    />
                    <TextField
                        id="register-lastName"
                        label={t('register.lastName')}
                        autoComplete="family-name"
                        maxLength={NAME_MAX}
                        required
                        registration={register('lastName')}
                        error={errors.lastName}
                    />
                </div>
                <TextField
                    id="register-username"
                    label={t('register.username')}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={50}
                    required
                    hint={t('register.usernameHint')}
                    registration={register('username')}
                    error={errors.username}
                />
                <TextField
                    id="register-email"
                    type="email"
                    label={t('register.email')}
                    autoComplete="email"
                    maxLength={EMAIL_MAX}
                    required
                    hint={t('register.emailHint')}
                    registration={register('email')}
                    error={errors.email}
                />
                <PasswordField
                    id="register-password"
                    label={t('register.password')}
                    required
                    hint={t('register.passwordHint')}
                    registration={register('password')}
                    error={errors.password}
                />
                <PasswordField
                    id="register-confirmPassword"
                    label={t('register.confirmPassword')}
                    required
                    registration={register('confirmPassword')}
                    error={errors.confirmPassword}
                />

                <button type="submit" disabled={isSubmitting} className={`${BUTTON_PRIMARY} w-full py-3`}>
                    {isSubmitting
                        ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        : <UserPlus className="h-5 w-5" aria-hidden="true" />}
                    {isSubmitting ? t('register.submitting') : t('register.submit')}
                </button>
            </form>
        </AuthCard>
    );
};

export default RegisterPage;
