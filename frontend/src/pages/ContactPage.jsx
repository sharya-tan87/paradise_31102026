import React from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { Phone, MapPin, Clock, Calendar, ExternalLink } from 'lucide-react';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import businessConfig from '../config/business';
import useRouteMeta from '../utils/useRouteMeta';
import MobileBookingBar from '../components/MobileBookingBar';
import PageHero from '../components/PageHero';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';

const ContactPage = () => {
    const { t } = useTranslation();
    useRouteMeta('contact', { pageName: t('header.contact') });

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col overflow-x-hidden pb-20 lg:pb-0">
            <Header />

            <main className="flex-grow -mt-[88px]">
                <PageHero
                    imageSrc={`${import.meta.env.BASE_URL}img/paradise-contact.webp`}
                    title={<>
                        {t('contact.hero.title_part1')} <br />
                        {t('contact.hero.title_part2')}
                    </>}
                    description={t('contact.hero.description')}
                    actions={<>
                        <Link to="/booking" data-booking-cta className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            {t('contact.cta_button')}
                        </Link>
                        <a href={businessConfig.clinic.phoneHref} className={`${BUTTON_SECONDARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            <Phone className="h-5 w-5" aria-hidden="true" />
                            {t('contact.call_now')}
                        </a>
                    </>}
                />

                {/* Contact Information Section - Redesigned based on User Input */}
                <section className="py-16 md:py-24 bg-white">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">

                            {/* Left Column: Info Cards */}
                            <div className="space-y-6">
                                {/* Address Card */}
                                <div className="bg-brand-light/50 rounded-xl p-8 flex flex-col md:flex-row gap-6 md:items-start">
                                    <div className="flex-shrink-0">
                                        <div className="w-16 h-16 rounded-full border-2 border-brand text-brand flex items-center justify-center bg-white">
                                            <MapPin className="w-8 h-8" aria-hidden="true" />
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <h2 className="text-lg sm:text-xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-2">
                                            {t('contact.address_title')}
                                        </h2>
                                        <p className="text-lg text-body leading-relaxed">
                                            {t('contact.address_line1')} <br />
                                            {t('contact.address_line2')} <br />
                                            {t('contact.address_line3')}
                                        </p>
                                        <a
                                            href={businessConfig.clinic.directionsUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg font-medium text-brand-dark underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                                        >
                                            {t('contact.open_in_maps')}
                                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                            <span className="sr-only">{t('contact.opens_new_tab')}</span>
                                        </a>
                                    </div>
                                </div>

                                {/* Phone Card - Horizontal Strip style */}
                                <div className="bg-brand-light/50 rounded-xl py-4 px-6 sm:px-8 flex items-center gap-4 sm:gap-6">
                                    <div className="w-12 h-12 rounded-full border-2 border-brand text-brand flex items-center justify-center bg-white flex-shrink-0">
                                        <Phone className="w-6 h-6" aria-hidden="true" />
                                    </div>
                                    {/* The number must never break across lines, so it shrinks on narrow phones instead */}
                                    <a href={businessConfig.clinic.phoneHref} className="whitespace-nowrap rounded-lg text-2xl sm:text-3xl font-semibold tracking-tight text-brand-dark hover:text-brand transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
                                        {businessConfig.clinic.phone}
                                    </a>
                                </div>

                                {/* Opening Hours Card */}
                                <div className="bg-brand-light/50 rounded-xl p-8">
                                    <div className="flex items-center gap-4 mb-6">
                                        <div className="w-16 h-16 rounded-full border-2 border-brand text-brand flex items-center justify-center bg-white">
                                            <Clock className="w-8 h-8" aria-hidden="true" />
                                        </div>
                                        <h2 className="text-lg sm:text-xl font-semibold leading-[1.4] text-brand-dark">{t('contact.hours')}</h2>
                                    </div>

                                    <div className="space-y-4 text-lg text-body pl-4 md:pl-20">
                                        <div className="flex flex-col md:flex-row md:items-center gap-2">
                                            <span className="font-medium text-body w-48">{t('contact.open_tue_sun')}:</span>
                                            <span>{businessConfig.businessHours.open} – {businessConfig.businessHours.close}</span>
                                        </div>
                                        <div className="flex flex-col md:flex-row md:items-center gap-2">
                                            <span className="font-medium text-body w-48">{t('contact.monday')}:</span>
                                            <span>{t('contact.closed')}</span>
                                        </div>
                                        <div className="flex flex-col md:flex-row md:items-center gap-2">
                                            <span className="font-medium text-body w-48">{t('contact.public_holidays')}:</span>
                                            <span>{t('contact.public_holidays_status')}</span>
                                        </div>

                                    </div>
                                </div>
                            </div>

                            {/* Right Column: Map */}
                            <div className="h-full min-h-[500px] w-full bg-brand-light/50 rounded-xl overflow-hidden shadow-soft border border-brand-light">
                                <iframe
                                    title={t('contact.map_title')}
                                    src="https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d8359.665061110696!2d101.64978!3d12.775648!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x310313b299d0be77%3A0x3eb94c87141aea34!2sParadise%20dental!5e1!3m2!1sen!2sth!4v1766663006679!5m2!1sen!2sth"
                                    className="w-full h-full min-h-[500px]"
                                    style={{ border: 0 }}
                                    allowFullScreen
                                    loading="lazy"
                                    referrerPolicy="no-referrer-when-downgrade"
                                ></iframe>
                            </div>

                        </div>
                    </div>
                </section>

                {/* CTA Section - Matching Homepage Button Style */}
                <section className="py-20 md:py-32 bg-gradient-to-br from-white via-brand-light to-white">
                    <div className="max-w-4xl mx-auto px-6 sm:px-8 lg:px-12 text-center">
                        <h2 className="text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark mb-6 ">
                            {t('contact.cta_title')}
                        </h2>
                        <p className="text-xl text-body mb-10 max-w-2xl mx-auto">
                            {t('contact.cta_subtitle')}
                        </p>

                        {/* Primary Button - Matching Homepage Style */}
                        <Link to="/booking" data-booking-cta className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            <span>{t('contact.cta_button')}</span>
                            <Calendar className="h-5 w-5" aria-hidden="true" />
                        </Link>
                    </div>
                </section>
            </main>

            <MobileBookingBar />
            <Footer />
        </div>
    );
};

export default ContactPage;
