import React from 'react';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import Header from '../components/Header';
import Footer from '../components/Footer';
import useRouteMeta from '../utils/useRouteMeta';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';

const NotFoundPage = () => {
    const { t } = useTranslation();
    useRouteMeta('notFound', { pageName: t('notFound.title') });

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow flex items-center justify-center px-4 py-16">
                <div className="max-w-md text-center">
                    <p className="text-7xl font-semibold tracking-tight text-brand mb-4" aria-hidden="true">404</p>
                    <h1 className="text-3xl md:text-4xl font-bold leading-[1.35] text-brand-dark mb-4">{t('notFound.title')}</h1>
                    <p className="text-body mb-8">{t('notFound.message')}</p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <Link
                            to="/"
                            className={`${BUTTON_PRIMARY} px-6 py-3`}
                        >
                            {t('notFound.home')}
                        </Link>
                        <Link
                            to="/booking"
                            className={`${BUTTON_SECONDARY} px-6 py-3`}
                        >
                            {t('notFound.booking')}
                        </Link>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default NotFoundPage;
