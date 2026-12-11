import React from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import TeamSection from '../components/TeamSection';
import MobileBookingBar from '../components/MobileBookingBar';
import PageHero from '../components/PageHero';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';
import {
    ShieldCheck,
    FlaskConical,
    Heart,
    Calendar
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import useRouteMeta from '../utils/useRouteMeta';

const AboutPage = () => {
    const { t } = useTranslation();
    useRouteMeta('about', { pageName: t('header.about') });

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col overflow-x-hidden pb-20 lg:pb-0">
            <Header />

            <main className="flex-grow -mt-[88px]">
                <PageHero
                    imageSrc={`${import.meta.env.BASE_URL}img/paradise-aboutus.webp`}
                    title={<>
                        {t('about.hero.title_part1')} <br />
                        {t('about.hero.title_part2')} <br />
                        {t('about.hero.title_part3')}
                    </>}
                    description={t('about.hero.description')}
                    actions={<>
                        <a href="#standard" className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            {t('about.hero.cta_primary')}
                        </a>
                        <a href="#team" className={`${BUTTON_SECONDARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            {t('about.hero.cta_secondary')}
                        </a>
                    </>}
                    trustItems={[t('about.hero.trust_1'), t('about.hero.trust_2'), t('about.hero.trust_3')]}
                />

                {/* Vision Section */}
                <section className="py-24 md:py-32 lg:py-40 bg-gradient-to-b from-white to-brand-light/30 relative overflow-hidden">
                    {/* Decorative Background */}
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(206,224,243,0.15)_0%,transparent_70%)]"></div>

                    <div className="max-w-6xl mx-auto px-6 sm:px-8 lg:px-12 relative z-10">
                        {/* Section Header */}
                        <div className="text-center mb-16">
                            <h2 className="text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark mb-6">
                                {t('about.vision.label')}
                            </h2>
                            <div className="w-20 h-1.5 bg-brand mx-auto rounded-full mb-8"></div>
                        </div>

                        {/* Vision Content */}
                        <div className="space-y-12">
                            {/* Main Vision Statement */}
                            <div className="text-center">
                                <h3 className="text-2xl md:text-3xl font-medium tracking-tight text-brand-dark mb-6 leading-tight">
                                    {t('about.vision.title')}
                                </h3>
                                <p className="text-xl md:text-2xl text-brand mb-8 font-medium leading-relaxed">
                                    {t('about.vision.subtitle')}
                                </p>
                            </div>

                            {/* Vision Description */}
                            <div className="bg-white rounded-xl border border-brand-light shadow-soft p-8 md:p-12">
                                <div className="prose prose-lg max-w-none text-center">
                                    <p className="text-lg text-body leading-relaxed mb-6">
                                        {t('about.vision.description')}
                                    </p>
                                </div>
                            </div>

                            {/* Vision Pillars - Interior Design Focus */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
                                {/* Pillar 1 */}
                                <div className="text-center">
                                    <div className="bg-brand-light rounded-xl p-6 mb-4 hover:bg-brand/10 transition-colors">
                                        <p className="text-base text-body leading-relaxed">
                                            {t('about.vision.pillar1')}
                                        </p>
                                    </div>
                                </div>

                                {/* Pillar 2 */}
                                <div className="text-center">
                                    <div className="bg-brand-light rounded-xl p-6 mb-4 hover:bg-brand/10 transition-colors">
                                        <p className="text-base text-body leading-relaxed">
                                            {t('about.vision.pillar2')}
                                        </p>
                                    </div>
                                </div>

                                {/* Pillar 3 */}
                                <div className="text-center">
                                    <div className="bg-brand-light rounded-xl p-6 mb-4 hover:bg-brand/10 transition-colors">
                                        <p className="text-base text-body leading-relaxed">
                                            {t('about.vision.pillar3')}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Team Section - doctors from the API */}
                <TeamSection variant="about" id="team" />

                {/* Our Standard Section */}
                <section id="standard" className="py-24 md:py-32 lg:py-40 bg-gradient-to-b from-white to-brand-light/20">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        {/* Section Header */}
                        <div className="text-center mb-16">
                            <h2 className="text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark mb-4">
                                {t('about.standards.title')}
                            </h2>
                            <p className="text-lg text-body max-w-2xl mx-auto">
                                {t('about.standards.subtitle')}
                            </p>
                        </div>

                        {/* Standards Cards - 3 Column Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10 mb-16">
                            {/* Standard 1: Sterilization */}
                            <div className="bg-white rounded-xl border border-brand-light shadow-soft p-8">
                                <div className="flex justify-center mb-6">
                                    <div className="h-20 w-20 rounded-full bg-brand-light/50 flex items-center justify-center">
                                        <ShieldCheck className="h-10 w-10 text-brand" aria-hidden="true" />
                                    </div>
                                </div>
                                <h3 className="text-xl font-medium text-brand-dark mb-4 text-center">
                                    {t('about.standards.sterilization.title')}
                                </h3>
                                <p className="text-body text-center leading-relaxed">
                                    {t('about.standards.sterilization.desc')}
                                </p>
                            </div>

                            {/* Standard 2: Technology */}
                            <div className="bg-white rounded-xl border border-brand-light shadow-soft p-8">
                                <div className="flex justify-center mb-6">
                                    <div className="h-20 w-20 rounded-full bg-brand-light/50 flex items-center justify-center">
                                        <FlaskConical className="h-10 w-10 text-brand" aria-hidden="true" />
                                    </div>
                                </div>
                                <h3 className="text-xl font-medium text-brand-dark mb-4 text-center">
                                    {t('about.standards.technology.title')}
                                </h3>
                                <p className="text-body text-center leading-relaxed">
                                    {t('about.standards.technology.desc')}
                                </p>
                            </div>

                            {/* Standard 3: Service */}
                            <div className="bg-white rounded-xl border border-brand-light shadow-soft p-8">
                                <div className="flex justify-center mb-6">
                                    <div className="h-20 w-20 rounded-full bg-brand-light/50 flex items-center justify-center">
                                        <Heart className="h-10 w-10 text-brand" aria-hidden="true" />
                                    </div>
                                </div>
                                <h3 className="text-xl font-medium text-brand-dark mb-4 text-center">
                                    {t('about.standards.service.title')}
                                </h3>
                                <p className="text-body text-center leading-relaxed">
                                    {t('about.standards.service.desc')}
                                </p>
                            </div>
                        </div>

                        {/* CTA Section */}
                        <div className="bg-gradient-to-r from-brand to-brand-dark rounded-xl p-10 md:p-12 text-center shadow-soft">
                            <h3 className="text-2xl md:text-3xl font-medium tracking-tight leading-tight text-white mb-4">
                                {t('about.standards.cta.title')}
                            </h3>
                            <p className="text-white text-lg mb-8 max-w-2xl mx-auto">
                                {t('about.standards.cta.subtitle')}
                            </p>
                            <Link
                                to="/booking"
                                data-booking-cta
                                className="inline-flex items-center justify-center gap-3 min-h-[44px] bg-white text-brand-dark px-8 py-3 rounded-lg font-semibold text-lg hover:bg-brand-light transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-dark"
                            >
                                <Calendar className="h-6 w-6" aria-hidden="true" />
                                <span>{t('about.standards.cta.button')}</span>
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <MobileBookingBar />
            <Footer />
        </div>
    );
};

export default AboutPage;
