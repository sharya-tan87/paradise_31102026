import React from 'react';
import { User, Calendar, FileText, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Header from '../components/Header';
import Footer from '../components/Footer';
import useSession from '../utils/useSession';

const UPCOMING_FEATURES = [
    { key: 'appointments', icon: Calendar },
    { key: 'treatments', icon: FileText },
    { key: 'invoices', icon: Receipt }
];

const PatientDashboard = () => {
    const { t } = useTranslation();
    const user = useSession();

    if (!user) {
        return null;
    }

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow py-8 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto space-y-8">

                    <div>
                        <h1 className="text-3xl font-bold text-gradient-brand">
                            {t('patientDashboard.welcome', { name: user.firstName || user.username })}
                        </h1>
                        <p className="text-text-secondary mt-2">
                            {t('patientDashboard.subtitle')}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                        <section className="lg:col-span-1" aria-labelledby="profile-heading">
                            <div className="bg-white border border-brand-light rounded-xl shadow-soft p-6">
                                <div className="flex items-center gap-4 mb-6">
                                    <div className="bg-brand-light p-3 rounded-full">
                                        <User className="h-8 w-8 text-brand" aria-hidden="true" />
                                    </div>
                                    <div>
                                        <h2 id="profile-heading" className="text-xl font-bold text-gradient-brand">{t('patientDashboard.profile')}</h2>
                                        <p className="text-sm text-brand font-medium">
                                            {t(`roles.${user.role}`, user.role)}
                                        </p>
                                    </div>
                                </div>

                                <dl className="space-y-4">
                                    <div>
                                        <dt className="block text-sm font-semibold text-text-secondary mb-1">
                                            {t('patientDashboard.username')}
                                        </dt>
                                        <dd className="text-text-secondary px-3 py-2 rounded-lg border border-brand-light">
                                            {user.username}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="block text-sm font-semibold text-text-secondary mb-1">
                                            {t('patientDashboard.email')}
                                        </dt>
                                        <dd className="text-text-secondary px-3 py-2 rounded-lg border border-brand-light">
                                            {user.email || t('patientDashboard.noEmail')}
                                        </dd>
                                    </div>
                                </dl>
                            </div>
                        </section>

                        <section className="lg:col-span-2" aria-labelledby="actions-heading">
                            <div className="bg-white border border-brand-light rounded-xl shadow-soft p-6">
                                <h2 id="actions-heading" className="text-xl font-bold text-gradient-brand mb-6">{t('patientDashboard.quickActions')}</h2>

                                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {UPCOMING_FEATURES.map((feature) => (
                                        <li key={feature.key} className="border border-brand-light rounded-xl p-6 flex flex-col items-center justify-center text-center">
                                            <div className="bg-brand-light p-3 rounded-full mb-3">
                                                <feature.icon className="h-8 w-8 text-brand" aria-hidden="true" />
                                            </div>
                                            <h3 className="font-bold text-text-secondary text-lg mb-1">{t(`patientDashboard.features.${feature.key}`)}</h3>
                                            <span className="text-xs font-medium bg-brand-light text-brand-dark px-2 py-1 rounded-full">{t('patientDashboard.comingSoon')}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </section>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default PatientDashboard;
