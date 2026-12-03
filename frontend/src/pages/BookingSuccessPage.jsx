import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Home } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import businessConfig from '../config/business';

const BookingSuccessPage = () => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();

    const { requestId, name, date, time, service } = location.state || {};

    // Opened directly (reload or bookmark): there is no request to confirm
    if (!requestId) {
        return <Navigate to="/booking" replace />;
    }

    const formatDate = (dateString) => {
        const [year, month, day] = dateString.split('-').map(Number);
        return new Date(year, month - 1, day).toLocaleDateString(i18n.language === 'th' ? 'th-TH' : 'en-GB', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    };

    const serviceLabel = businessConfig.booking.serviceTypes.find((item) => item.value === service);

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow container mx-auto px-4 py-12 flex items-center justify-center">
                <div className="max-w-2xl w-full text-center">
                    {/* Success Animation Container */}
                    <div className="mb-8 motion-safe:animate-bounce-slow">
                        <div className="inline-flex items-center justify-center w-24 h-24 bg-brand/10 rounded-full">
                            <CheckCircle className="h-16 w-16 text-brand" aria-hidden="true" />
                        </div>
                    </div>

                    {/* Confirmation Heading */}
                    <h1 className="text-gradient-brand font-bold text-3xl md:text-4xl mb-4">
                        {t('booking.successPage.title')}
                    </h1>

                    {/* Confirmation Message */}
                    <p className="text-text-secondary text-lg mb-8">
                        {t('booking.successPage.subTitle')}
                    </p>

                    {/* Reference ID */}
                    <div className="bg-brand-light/20 border-2 border-brand rounded-xl p-6 mb-8 inline-block w-full max-w-md shadow-lg">
                        <p className="text-text-secondary font-semibold text-lg">
                            {t('booking.successPage.reference')}
                        </p>
                        <p className="text-brand font-bold text-2xl mt-2">
                            {requestId}
                        </p>
                    </div>

                    {/* Appointment Summary - Only show if we have data */}
                    {(name || date || time || service) && (
                        <div className="bg-white border border-brand-light rounded-xl p-6 mb-8 text-left shadow-lg max-w-md mx-auto">
                            <h2 className="text-gradient-brand font-semibold text-xl mb-4 pb-2 border-b border-brand-light">
                                {t('booking.successPage.summaryTitle')}
                            </h2>
                            <div className="space-y-4">
                                {name && (
                                    <div className="flex justify-between items-center">
                                        <span className="text-text-secondary">{t('booking.successPage.name')}:</span>
                                        <span className="font-semibold text-text-secondary">{name}</span>
                                    </div>
                                )}
                                {date && (
                                    <div className="flex justify-between items-center">
                                        <span className="text-text-secondary">{t('booking.successPage.date')}:</span>
                                        <span className="font-semibold text-text-secondary">{formatDate(date)}</span>
                                    </div>
                                )}
                                {time && (
                                    <div className="flex justify-between items-center">
                                        <span className="text-text-secondary">{t('booking.successPage.time')}:</span>
                                        <span className="font-semibold text-text-secondary">{time}</span>
                                    </div>
                                )}
                                {service && (
                                    <div className="flex justify-between items-center">
                                        <span className="text-text-secondary">{t('booking.successPage.service')}:</span>
                                        <span className="font-semibold text-text-secondary">{serviceLabel ? t(serviceLabel.labelKey) : service}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Next Steps */}
                    <div className="bg-brand-light/30 border border-brand-light rounded-xl p-6 mb-8 max-w-md mx-auto">
                        <h3 className="text-gradient-brand font-semibold text-lg mb-2">
                            {t('booking.successPage.nextStepsTitle')}
                        </h3>
                        <p className="text-text-secondary">
                            {t('booking.successPage.nextStepsMessage')}
                        </p>
                    </div>

                    {/* Back to home */}
                    <div>
                        <button
                            onClick={() => navigate('/')}
                            className="inline-flex items-center gap-2 bg-brand text-white font-semibold py-3 px-8 rounded-lg hover:bg-brand-dark transition-colors duration-300 shadow-lg shadow-brand/20"
                        >
                            <Home className="w-5 h-5" aria-hidden="true" />
                            {t('booking.successPage.returnHome')}
                        </button>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default BookingSuccessPage;
