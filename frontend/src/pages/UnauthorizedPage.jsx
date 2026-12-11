import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { clearSession } from '../services/api';
import useSession from '../utils/useSession';
import useRouteMeta from '../utils/useRouteMeta';

const UnauthorizedPage = () => {
    const { t } = useTranslation();
    useRouteMeta('unauthorized', { pageName: t('unauthorized.title') });
    const navigate = useNavigate();
    const session = useSession();

    const switchUser = () => {
        clearSession();
        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />
            <main className="flex-grow flex items-center justify-center px-4 py-16">
                <div className="max-w-md w-full text-center">
                    <ShieldAlert className="w-20 h-20 text-status-danger mx-auto mb-6" aria-hidden="true" />

                    <h1 className="text-3xl md:text-4xl font-bold leading-[1.35] text-brand-dark mb-4">
                        {t('unauthorized.title')}
                    </h1>

                    <p className={`text-body ${session?.role ? 'mb-2' : 'mb-8'}`}>
                        {t('unauthorized.message')}
                    </p>
                    {session?.role && (
                        <p className="text-body text-sm mb-8">
                            {t('unauthorized.currentRole')}: <span className="font-medium">{t(`roles.${session.role}`, session.role)}</span>
                        </p>
                    )}

                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="bg-white border border-brand text-brand-dark min-h-[44px] px-6 py-2 rounded-lg hover:bg-brand-light transition-colors font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                        >
                            {t('unauthorized.goBack')}
                        </button>
                        <button
                            type="button"
                            onClick={switchUser}
                            className="bg-brand text-white min-h-[44px] px-6 py-2 rounded-lg hover:bg-brand-dark transition-colors font-semibold"
                        >
                            {t('unauthorized.switchUser')}
                        </button>
                    </div>
                </div>
            </main>
            <Footer />
        </div>
    );
};

export default UnauthorizedPage;
