import React, { useEffect } from 'react';
import { Globe } from 'lucide-react';
import { LocalizedLink as Link } from '../../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { switchLanguage, leaveThaiOnlyArea } from '../../i18n';

// Each language is named in its own script, as in the site header
const LANGUAGE_NAMES = { th: 'ไทย', en: 'English' };

/**
 * The sign-in pages have no site header, so they carry its language toggle themselves.
 * They are app routes without an /en URL: like the header on such routes, this is a button that
 * switches (and remembers) the interface language in place.
 */
const LanguageToggle = () => {
    const { t, i18n } = useTranslation();
    // Arriving from a staff screen (e.g. an expired session) must not leave the Thai-only lock on here
    useEffect(() => {
        leaveThaiOnlyArea();
    }, []);
    const targetLanguage = i18n.language === 'en' ? 'th' : 'en';
    return (
        <button
            type="button"
            onClick={() => switchLanguage(targetLanguage)}
            aria-label={targetLanguage === 'th' ? t('header.switchToThai') : t('header.switchToEnglish')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-brand-dark hover:bg-brand-light/50 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
            <Globe className="h-5 w-5 text-brand" aria-hidden="true" />
            <span lang={targetLanguage}>{LANGUAGE_NAMES[targetLanguage]}</span>
        </button>
    );
};

/**
 * Centered single-card layout shared by the sign-in family of pages
 * (create account, forgot password, reset password), matching LoginPage.
 *   title     page heading (h1)
 *   subtitle  optional line under the heading
 *   wide      optional: a wider card for longer forms
 *   footer    optional extra links shown above "Back to home"
 * A language toggle sits above the card, aligned with its right edge.
 */
const AuthCard = ({ title, subtitle, wide = false, footer = null, children }) => {
    const { t } = useTranslation();
    const width = wide ? 'max-w-[520px]' : 'max-w-[400px]';

    return (
        <div className="min-h-screen bg-white flex flex-col items-center justify-center p-4 font-prompt">
            <div className={`w-full ${width} mb-2 flex justify-end`}>
                <LanguageToggle />
            </div>
            <main className={`w-full ${width} bg-white border border-brand-light rounded-xl shadow-soft p-6 md:p-8`}>
                <div className="text-center mb-8">
                    <h1 className="text-2xl md:text-3xl font-semibold leading-[1.4] text-brand-dark mb-2">{title}</h1>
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
