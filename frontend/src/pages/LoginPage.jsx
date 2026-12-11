import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation } from 'react-router-dom';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Loader2 } from 'lucide-react';
import AuthCard from '../components/auth/AuthCard';
import { PasswordField, TextField } from '../components/auth/FormField';
import { BUTTON_PRIMARY } from '../components/ui/styles';
import { clearSessionExpired, login, saveSession, wasSessionExpired } from '../services/api';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';
import useRouteMeta from '../utils/useRouteMeta';

const TEXT_LINK =
    'inline-flex min-h-[44px] items-center rounded-md font-medium text-brand transition-colors hover:text-brand-dark ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

const LoginPage = () => {
    const { t } = useTranslation();
    useRouteMeta('login', { pageName: t('header.login') });
    const [apiError, setApiError] = useState('');
    const location = useLocation();
    const session = useSession();
    // Read on arrival; the stored flag is dropped when this page is left so it shows only once
    const [sessionExpired] = useState(() => Boolean(location.state?.expired) || wasSessionExpired());
    useEffect(() => clearSessionExpired, []);

    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
        mode: 'onSubmit'
    });

    // ProtectedRoute passes the page the visitor originally asked for
    const requested = location.state?.from;
    const requestedPath = requested?.pathname
        ? `${requested.pathname}${requested.search || ''}${requested.hash || ''}`
        : null;

    // Logged-in visitors (including right after a successful sign-in) go straight to their destination.
    // The requested page may have belonged to a previous user with another role; the flag lets
    // ProtectedRoute fall back to this user's own dashboard instead of "access denied".
    if (session?.accessToken) {
        return requestedPath
            ? <Navigate to={requestedPath} state={{ restoredAfterLogin: true }} replace />
            : <Navigate to={getDashboardPath(session.role)} replace />;
    }

    const onSubmit = async (data) => {
        setApiError('');
        try {
            const response = await login(data.username.trim(), data.password);
            saveSession(response);
        } catch (error) {
            setApiError(error.status === 401 ? t('login.invalidCredentials') : error.message);
        }
    };

    return (
        <AuthCard
            title={t('login.title')}
            subtitle={t('login.welcome')}
            footer={(
                <p className="text-body">
                    {t('login.noAccount')}{' '}
                    <Link to="/register" className={TEXT_LINK}>{t('login.createAccount')}</Link>
                </p>
            )}
        >
            {sessionExpired && !apiError && (
                <div role="status" className="bg-white border border-status-warning rounded-lg p-4 mb-6 text-body text-sm">
                    {t('login.sessionExpired')}
                </div>
            )}

            {apiError && (
                <div role="alert" className="bg-white border border-status-danger rounded-lg p-4 mb-6 text-status-danger text-sm flex items-start gap-2">
                    <AlertCircle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                    <span>{apiError}</span>
                </div>
            )}

            <form onSubmit={handleSubmit(onSubmit, () => setApiError(''))} className="space-y-5" noValidate>
                <TextField
                    id="username"
                    label={t('login.username')}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={t('login.usernamePlaceholder')}
                    registration={register('username', { required: t('login.usernameRequired') })}
                    error={errors.username}
                />

                <div>
                    <PasswordField
                        id="password"
                        label={t('login.password')}
                        autoComplete="current-password"
                        placeholder={t('login.passwordPlaceholder')}
                        registration={register('password', { required: t('login.passwordRequired') })}
                        error={errors.password}
                    />
                    <p className="text-right text-sm">
                        <Link to="/forgot-password" className={TEXT_LINK}>
                            {t('login.forgotPassword')}
                        </Link>
                    </p>
                </div>

                <button type="submit" disabled={isSubmitting} className={`${BUTTON_PRIMARY} w-full py-3`}>
                    {isSubmitting && <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    {isSubmitting ? t('login.submitting') : t('login.submit')}
                </button>
            </form>
        </AuthCard>
    );
};

export default LoginPage;
