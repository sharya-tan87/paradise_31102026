import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/Header';
import Footer from '../components/Footer';
import usePageTitle from '../utils/usePageTitle';

const NotFoundPage = () => {
    const { t } = useTranslation();
    usePageTitle(t('notFound.title'));

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow flex items-center justify-center px-4 py-16">
                <div className="max-w-md text-center">
                    <p className="text-7xl font-semibold tracking-tight text-brand mb-4" aria-hidden="true">404</p>
                    <h1 className="text-3xl font-semibold tracking-tight text-brand-dark mb-4">{t('notFound.title')}</h1>
                    <p className="text-body mb-8">{t('notFound.message')}</p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <Link
                            to="/"
                            className="bg-brand text-white px-6 py-3 rounded-lg font-semibold hover:bg-brand-dark transition-colors"
                        >
                            {t('notFound.home')}
                        </Link>
                        <Link
                            to="/booking"
                            className="bg-white border border-brand text-brand px-6 py-3 rounded-lg font-medium hover:bg-brand-light transition-colors"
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
