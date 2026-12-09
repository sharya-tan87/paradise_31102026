import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/**
 * Centered single-card layout shared by the sign-in family of pages
 * (create account, forgot password, reset password), matching LoginPage.
 *   title     page heading (h1)
 *   subtitle  optional line under the heading
 *   wide      optional: a wider card for longer forms
 *   footer    optional extra links shown above "Back to home"
 */
const AuthCard = ({ title, subtitle, wide = false, footer = null, children }) => {
    const { t } = useTranslation();

    return (
        <div className="min-h-screen bg-white flex items-center justify-center p-4 font-prompt">
            <main className={`w-full ${wide ? 'max-w-[520px]' : 'max-w-[400px]'} bg-white border border-brand-light rounded-xl shadow-soft p-6 md:p-8`}>
                <div className="text-center mb-8">
                    <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-brand-dark mb-2">{title}</h1>
                    {subtitle && <p className="text-brand font-medium">{subtitle}</p>}
                </div>

                {children}

                <div className="mt-6 space-y-2 text-center text-sm">
                    {footer}
                    <p>
                        <Link
                            to="/"
                            className="inline-flex min-h-[44px] items-center rounded-md text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                            {t('login.backHome')}
                        </Link>
                    </p>
                </div>
            </main>
        </div>
    );
};

export default AuthCard;
