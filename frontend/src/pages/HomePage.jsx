import React from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import MobileBookingBar from '../components/MobileBookingBar';
import TeamSection from '../components/TeamSection';
import {
    ArrowRight,
    CheckCircle,
    Clock,
    Heart,
    Info,
    MessageCircle,
    Shield,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Star,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import businessConfig from '../config/business';
import { BUTTON_PRIMARY, CARD } from '../components/ui/styles';
import usePageTitle from '../utils/usePageTitle';

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

const SERVICES = [
    { key: 'ortho', Icon: SlidersHorizontal },
    { key: 'cosmetic', Icon: Sparkles },
    { key: 'general', Icon: Shield },
    { key: 'care', Icon: Heart },
];

/**
 * One template for every package. Only text that exists in the locales is shown:
 * `priceKey` is the value in the price slot (whitening has no price, so its discount goes there),
 * `perkKey` is the single extra line (health has none).
 */
const PACKAGES = [
    {
        id: 'health',
        BadgeIcon: ShieldCheck,
        includedKeys: ['pricing.health.items'],
        priceLabelKey: 'pricing.health.price',
        priceKey: 'pricing.health.priceAmount',
        isAmount: true,
        perkKey: null,
    },
    {
        id: 'orthodontics',
        featured: true,
        BadgeIcon: Star,
        includedKeys: ['pricing.orthodontics.items', 'pricing.orthodontics.includes'],
        priceLabelKey: 'pricing.orthodontics.price',
        priceKey: 'pricing.orthodontics.priceAmount',
        isAmount: true,
        perkKey: 'pricing.orthodontics.limit',
    },
    {
        id: 'whitening',
        BadgeIcon: Sparkles,
        includedKeys: ['pricing.whitening.items'],
        priceLabelKey: 'pricing.whitening.price',
        priceKey: 'pricing.whitening.discount',
        isAmount: false,
        perkKey: 'pricing.whitening.details',
    },
];

const REVIEWS = ['review1', 'review2', 'review3'];

// The featured card differs from CARD only by its border colour.
const CARD_FEATURED = 'bg-white border border-brand rounded-xl shadow-soft';

/** @param {{ pkg: (typeof PACKAGES)[number] }} props */
const PricingCard = ({ pkg }) => {
    const { t } = useTranslation();
    const { id, featured, BadgeIcon, includedKeys, priceLabelKey, priceKey, isAmount, perkKey } = pkg;
    const titleId = `pricing-${id}-title`;

    return (
        <article
            aria-labelledby={titleId}
            className={`${featured ? CARD_FEATURED : CARD} p-6 flex flex-col md:grid md:grid-rows-subgrid md:row-span-6`}
        >
            <div className="mb-4">
                <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white">
                    <BadgeIcon className="h-4 w-4" aria-hidden="true" />
                    {t(`pricing.${id}.badge`)}
                </span>
            </div>

            <h3 id={titleId} className="mb-4 text-xl font-semibold text-brand-dark">
                {t(`pricing.${id}.title`)}
            </h3>

            <ul className="mb-6 space-y-2">
                {includedKeys.map((key) => (
                    <li key={key} className="flex items-start gap-2 text-base text-body">
                        <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" aria-hidden="true" />
                        <span>{t(key)}</span>
                    </li>
                ))}
            </ul>

            <div className="mb-4 border-t border-brand-light pt-4">
                <p className="mb-1 text-sm font-medium text-brand">{t(priceLabelKey)}</p>
                <p className="text-3xl font-semibold tracking-tight text-brand-dark">
                    {isAmount ? `฿${t(priceKey)}` : t(priceKey)}
                </p>
            </div>

            <div className="mb-6 min-h-[1.5rem]">
                {perkKey && (
                    <p className="flex items-start gap-2 text-sm font-medium text-brand">
                        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                        <span>{t(perkKey)}</span>
                    </p>
                )}
            </div>

            <Link to="/booking" className={`${BUTTON_PRIMARY} w-full self-end`}>
                {t('common.bookNow')}
            </Link>
        </article>
    );
};


/** @param {{ reviewKey: string }} props One of REVIEWS. */
const ReviewCard = ({ reviewKey }) => {
    const { t } = useTranslation();
    const base = `reviews.testimonials.${reviewKey}`;
    const rating = Number(t(`${base}.rating`));

    return (
        <figure className={`${CARD} p-6 flex flex-col`}>
            <div className="mb-4 flex items-center gap-1" role="img" aria-label={t('reviews.ratingLabel', { rating })}>
                {Array.from({ length: rating }, (_, i) => (
                    <Star key={i} className="h-5 w-5 fill-current text-brand" aria-hidden="true" />
                ))}
            </div>
            <blockquote className="mb-4 flex-grow text-base leading-relaxed text-body">
                <p>&ldquo;{t(`${base}.text`)}&rdquo;</p>
            </blockquote>
            <figcaption className="border-t border-brand-light pt-4">
                <p className="font-medium text-brand-dark">{t(`${base}.name`)}</p>
                <p className="text-sm text-brand">{t(`${base}.service`)}</p>
            </figcaption>
        </figure>
    );
};


const HomePage = () => {
    const { t } = useTranslation();
    usePageTitle(t('pageTitles.home'));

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
                                    src={`${import.meta.env.BASE_URL}img/paradise-mascot.svg`}
                                    alt=""
                                    className="w-full max-w-[220px] sm:max-w-[320px] lg:max-w-[490px] h-auto animate-float motion-reduce:animate-none"
                                />
                            </div>

                            <div className="text-center lg:text-left space-y-6 lg:space-y-8 animate-fade-in-up motion-reduce:animate-none order-1 lg:order-2">
                                <h1 className="text-4xl sm:text-5xl lg:text-7xl font-bold tracking-tight leading-[1.4] text-brand-dark py-2">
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
                            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-brand-dark mb-4">
                                {t('services.title')}
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 max-w-5xl mx-auto">
                            {SERVICES.map((service) => (
                                <div
                                    key={service.key}
                                    className="bg-white rounded-xl border border-brand-light p-8 shadow-sm hover:shadow-lg transition-shadow duration-300"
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

                {/* Pricing */}
                <section className="py-20 md:py-28 lg:py-32 bg-white border-t border-brand-light">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        <div className="text-center mb-12 md:mb-16">
                            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-brand-dark mb-4">
                                {t('pricing.title')}
                            </h2>
                            <p className="text-lg text-body max-w-2xl mx-auto">
                                {t('pricing.subtitle')}
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-y-0 lg:gap-x-10">
                            {PACKAGES.map((pkg) => (
                                <PricingCard key={pkg.id} pkg={pkg} />
                            ))}
                        </div>
                    </div>
                </section>

                {/* Reviews */}
                <section className="py-20 md:py-28 lg:py-32 bg-white border-t border-brand-light">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        <div className="text-center mb-12">
                            <h2 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-brand-dark mb-4">
                                {t('reviews.title')}
                            </h2>
                            <p className="text-lg text-body max-w-2xl mx-auto">
                                {t('reviews.subtitle')}
                            </p>
                        </div>

                        <h3 className="text-2xl font-semibold text-brand-dark text-center mb-8 md:mb-12">
                            {t('reviews.testimonials.title')}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {REVIEWS.map((key) => (
                                <ReviewCard key={key} reviewKey={key} />
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            <MobileBookingBar />
            <Footer />
        </div>
    );
};

export default HomePage;
