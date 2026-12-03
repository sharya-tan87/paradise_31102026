import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { login, saveSession } from '../services/api';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

const inputClass = (hasError) =>
    `w-full bg-white border ${hasError ? 'border-status-danger' : 'border-brand-light'} rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-brand-light focus:border-brand transition-colors`;

const LoginPage = () => {
    const { t } = useTranslation();
    const [showPassword, setShowPassword] = useState(false);
    const [apiError, setApiError] = useState('');
    const location = useLocation();
    const session = useSession();

    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
        mode: 'onSubmit'
    });

    // ProtectedRoute passes the page the visitor originally asked for
    const requested = location.state?.from;
    const getDestination = (role) =>
        requested?.pathname ? `${requested.pathname}${requested.search || ''}${requested.hash || ''}` : getDashboardPath(role);

    // Logged-in visitors (including right after a successful sign-in) go straight to their destination
    if (session?.accessToken) {
        return <Navigate to={getDestination(session.role)} replace />;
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
        <div className="min-h-screen bg-white flex items-center justify-center p-4">
            <div className="w-full max-w-[400px] bg-white border border-brand-light rounded-xl shadow-soft p-6 md:p-8 font-prompt">

                <div className="text-center mb-8">
                    <h1 className="text-2xl md:text-3xl font-bold text-brand-dark mb-2">
                        {t('login.title')}
                    </h1>
                    <p className="text-brand font-medium">
                        {t('login.welcome')}
                    </p>
                </div>

                {location.state?.expired && !apiError && (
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

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
                    <div className="space-y-2">
                        <label htmlFor="username" className="block text-text-secondary font-medium">
                            {t('login.username')}
                        </label>
                        <input
                            id="username"
                            type="text"
                            autoComplete="username"
                            className={inputClass(errors.username)}
                            placeholder={t('login.usernamePlaceholder')}
                            aria-invalid={errors.username ? 'true' : 'false'}
                            aria-describedby={errors.username ? 'username-error' : undefined}
                            {...register('username', { required: t('login.usernameRequired') })}
                        />
                        {errors.username && (
                            <p id="username-error" role="alert" className="text-status-danger text-sm mt-1">{errors.username.message}</p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <label htmlFor="password" className="block text-text-secondary font-medium">
                            {t('login.password')}
                        </label>
                        <div className="relative">
                            <input
                                id="password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                className={`${inputClass(errors.password)} pr-12`}
                                placeholder={t('login.passwordPlaceholder')}
                                aria-invalid={errors.password ? 'true' : 'false'}
                                aria-describedby={errors.password ? 'password-error' : undefined}
                                {...register('password', { required: t('login.passwordRequired') })}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((visible) => !visible)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-brand hover:text-brand-dark transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded"
                                aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                                aria-pressed={showPassword}
                            >
                                {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                            </button>
                        </div>
                        {errors.password && (
                            <p id="password-error" role="alert" className="text-status-danger text-sm mt-1">{errors.password.message}</p>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full bg-brand text-white rounded-lg px-6 py-3 hover:bg-brand-dark transition-colors shadow-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                        {isSubmitting && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
                        {isSubmitting ? t('login.submitting') : t('login.submit')}
                    </button>
                </form>

                <p className="text-center mt-6 text-sm">
                    <Link to="/" className="text-brand hover:text-brand-dark transition-colors">{t('login.backHome')}</Link>
                </p>
            </div>
        </div>
    );
};

export default LoginPage;
