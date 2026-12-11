import React from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import MobileBookingBar from '../components/MobileBookingBar';
import TeamSection from '../components/TeamSection';
import { PromotionsSection, ReviewsSection } from '../components/HomeSiteContent';
import {
    ArrowRight,
    CheckCircle,
    Clock,
    Heart,
    MessageCircle,
    Shield,
    SlidersHorizontal,
    Sparkles,
} from 'lucide-react';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import businessConfig from '../config/business';
import { BUTTON_PRIMARY } from '../components/ui/styles';
import useRouteMeta from '../utils/useRouteMeta';
import { getServiceArticleSlug } from '../utils/serviceBlogLinks';
import { getPostMeta, normalizeLanguage } from '../content/blog';

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

const SERVICES = [
    { key: 'ortho', Icon: SlidersHorizontal },
    { key: 'cosmetic', Icon: Sparkles },
    { key: 'general', Icon: Shield },
    { key: 'care', Icon: Heart },
];

// Stretched link to the article about a treatment; only cards that name one treatment get it, and only if the article exists
const ServiceArticleLink = ({ serviceKey }) => {
    const { t, i18n } = useTranslation();
    const slug = getServiceArticleSlug({ key: serviceKey });
    if (!slug || !getPostMeta(slug, normalizeLanguage(i18n.language))) return null;
    return (
        <Link
            to={`/blog/${slug}`}
            aria-label={`${t('services.learn_more')}: ${t(`services.${serviceKey}.title`)}`}
            className="mt-4 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand hover:text-brand-dark focus:outline-none after:absolute after:inset-0 after:content-['']"
        >
            {t('services.learn_more')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
    );
};

const HomePage = () => {
    const { t } = useTranslation();
    useRouteMeta('home', { pageName: t('pageTitles.home') });

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col overflow-x-hidden pb-20 lg:pb-0">
            <Header />

            <main className="flex-grow -mt-[88px]">
                {/* Hero */}
                <section className="relative bg-white pt-28 pb-12 lg:min-h-screen lg:flex lg:items-center lg:pt-24 lg:pb-0">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-16 xl:px-20 w-full">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-20 items-center">
                            {/* Mascot: below the text on mobile, left column on desktop */}
                            <div className="relative flex justify-center lg:justify-start lg:h-[700px] items-center order-2 lg:order-1">
                                <img
                                    src={`${import.meta.env.BASE_URL}img/paradise-mascot.webp`}
                                    alt=""
                                    width="1000"
                                    height="1000"
                                    loading="eager"
                                    decoding="async"
                                    // React 18 only passes the lowercase attribute through to the DOM
                                    fetchpriority="high"
                                    className="w-full max-w-[220px] sm:max-w-[320px] lg:max-w-[490px] h-auto animate-float [animation-iteration-count:2] motion-reduce:animate-none"
                                />
                            </div>

                            <div className="text-center lg:text-left space-y-6 lg:space-y-8 animate-fade-in-up motion-reduce:animate-none order-1 lg:order-2">
                                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.35] text-brand-dark py-2">
                                    {t('hero.title_part1')} <br />
                                    {t('hero.title_part2')} <br />
                                    {t('hero.title_part3')}
                                </h1>

                                <p className="text-lg sm:text-xl text-body leading-relaxed max-w-2xl mx-auto lg:mx-0">
                                    {t('hero.description')}
                                </p>

                                <div className="flex flex-col sm:flex-row gap-3 sm:gap-5 justify-center lg:justify-start pt-2">
                                    <Link
                                        to="/booking"
                                        data-booking-cta
                                        className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}
                                    >
                                        {t('hero.cta_primary')}
                                    </Link>
                                    <a
                                        href={businessConfig.clinic.lineUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-8 py-3 rounded-lg border-2 border-brand bg-white text-lg font-medium text-brand transition-colors hover:bg-brand-light hover:text-brand-dark ${FOCUS_RING}`}
                                    >
                                        <MessageCircle className="h-5 w-5" aria-hidden="true" />
                                        {t('hero.cta_secondary')}
                                        <span className="sr-only"> {t('contact.opens_new_tab')}</span>
                                    </a>
                                </div>

                                <p className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2 gap-y-1 text-sm text-body">
                                    <Clock className="h-5 w-5 flex-shrink-0 text-brand" aria-hidden="true" />
                                    <span>{t('footer.hours_weekday')}</span>
                                    <span aria-hidden="true" className="text-brand">·</span>
                                    <span>{t('footer.hours_weekend')}</span>
                                </p>
                            </div>
                        </div>

                        {/* Trust indicators */}
                        <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3 pt-10 lg:pt-12 lg:pb-8 text-sm font-medium text-body w-full">
                            {['trust_1', 'trust_2', 'trust_3'].map((key) => (
                                <li key={key} className="flex items-center gap-2 p-2">
                                    <CheckCircle className="h-5 w-5 text-brand" aria-hidden="true" />
                                    <span>{t(`hero.${key}`)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* Services */}
                <section className="py-20 md:py-28 lg:py-32 bg-white border-t border-brand-light">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        <div className="text-center mb-12 md:mb-16">
                            <h2 className="text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark mb-4">
                                {t('services.title')}
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 max-w-5xl mx-auto">
                            {SERVICES.map((service) => (
                                <div
                                    key={service.key}
                                    className="relative bg-white rounded-xl border border-brand-light p-8 shadow-soft hover:border-brand transition-colors focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2"
                                >
                                    <div className="flex items-start gap-6">
                                        <div className="flex-shrink-0">
                                            <div className="h-16 w-16 rounded-xl bg-brand-light flex items-center justify-center">
                                                <service.Icon className="h-8 w-8 text-brand" aria-hidden="true" />
                                            </div>
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-xl font-semibold text-brand-dark mb-2">
                                                {t(`services.${service.key}.title`)}
                                            </h3>
                                            <p className="text-body leading-relaxed text-sm">
                                                {t(`services.${service.key}.desc`)}
                                            </p>
                                            <ServiceArticleLink serviceKey={service.key} />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="mt-12 md:mt-16 text-center">
                            <Link
                                to="/services"
                                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-lg font-medium text-brand transition-colors hover:text-brand-dark ${FOCUS_RING}`}
                            >
                                {t('services.view_all')}
                                <ArrowRight className="h-5 w-5" aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                </section>

                {/* Team - doctors from the API */}
                <TeamSection variant="home" />

                {/* Pricing packages and reviews: maintained by the clinic, loaded from the API */}
                <PromotionsSection />
                <ReviewsSection />
            </main>

            <MobileBookingBar />
            <Footer />
        </div>
    );
};

export default HomePage;
