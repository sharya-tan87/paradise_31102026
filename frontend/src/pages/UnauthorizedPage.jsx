import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { clearSession } from '../services/api';
import useSession from '../utils/useSession';

const UnauthorizedPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const session = useSession();

    const switchUser = () => {
        clearSession();
        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-white flex items-center justify-center p-4 font-prompt">
            <div className="max-w-md w-full text-center">
                <ShieldAlert className="w-20 h-20 text-status-danger mx-auto mb-6" aria-hidden="true" />

                <h1 className="text-3xl font-bold text-brand-dark mb-4">
                    {t('unauthorized.title')}
                </h1>

                <p className="text-body mb-2">
                    {t('unauthorized.message')}
                </p>
                {session?.role && (
                    <p className="text-body text-sm mb-8">
                        {t('unauthorized.currentRole')}: <span className="font-semibold">{t(`roles.${session.role}`, session.role)}</span>
                    </p>
                )}

                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="bg-white border border-brand text-brand px-6 py-2 rounded-lg hover:bg-brand-light transition-colors font-semibold"
                    >
                        {t('unauthorized.goBack')}
                    </button>
                    <button
                        type="button"
                        onClick={switchUser}
                        className="bg-brand text-white px-6 py-2 rounded-lg hover:bg-brand-dark transition-colors font-semibold"
                    >
                        {t('unauthorized.switchUser')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default UnauthorizedPage;
