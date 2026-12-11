import React, { useEffect, useState } from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import {
    ShieldCheck,
    Sparkles,
    SlidersHorizontal,
    Box,
    FlaskConical,
    Heart,
    Scissors,
    Smile
} from 'lucide-react';
import MobileBookingBar from '../components/MobileBookingBar';
import PageHero from '../components/PageHero';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { getPublicServices } from '../services/api';
import useStartedStatic from '../utils/useStaticFirstRender';
import useRouteMeta from '../utils/useRouteMeta';
import { getServiceArticleSlug } from '../utils/serviceBlogLinks';
import { getPostMeta, normalizeLanguage } from '../content/blog';

const CATEGORY_ICONS = {
    general: ShieldCheck,
    cosmetic: Sparkles,
    orthodontics: SlidersHorizontal,
    surgical: Scissors,
    preventive: Heart,
    restorative: Box,
    pediatric: Smile
};

// Shown while the managed service list loads, and when it cannot be loaded or is empty
const FALLBACK_SERVICES = [
    { key: 'general', icon: ShieldCheck },
    { key: 'cosmetic', icon: Sparkles },
    { key: 'ortho', icon: SlidersHorizontal },
    { key: 'implants', icon: Box },
    { key: 'root_canal', icon: FlaskConical },
    { key: 'periodontics', icon: Heart },
    { key: 'oral_surgery', icon: Scissors },
    { key: 'pediatric', icon: Smile }
];

const toServiceList = (response) => {
    const list = Array.isArray(response) ? response : response?.services;
    return Array.isArray(list) ? list : [];
};

const ServicesPage = () => {
    const { t, i18n } = useTranslation();
    useRouteMeta('services', { pageName: t('header.services') });
    const [apiServices, setApiServices] = useState(null);
    // Prerendered HTML (and its hydration) shows the built-in list instead of a skeleton; the clinic's own
    // list replaces it when the API answers
    const startedStatic = useStartedStatic();
    const [loading, setLoading] = useState(!startedStatic);

    useEffect(() => {
        let cancelled = false;
        getPublicServices()
            .then((response) => {
                if (!cancelled) setApiServices(toServiceList(response));
            })
            .catch(() => {
                if (!cancelled) setApiServices(null);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const isThai = i18n.language === 'th';
    const services = apiServices?.length
        ? apiServices.map((service) => ({
            id: service.id,
            icon: CATEGORY_ICONS[service.category] || ShieldCheck,
            title: (isThai && service.nameTh) || service.name,
            description: (isThai && service.descriptionTh) || service.description,
            articleSlug: getServiceArticleSlug(service)
        }))
        : FALLBACK_SERVICES.map((service) => ({
            id: service.key,
            icon: service.icon,
            title: t(`services.${service.key}.title`),
            description: t(`services.${service.key}.desc`),
            articleSlug: getServiceArticleSlug({ key: service.key })
        }))
        // A link is only offered when the article really exists
        .map((service) => ({ ...service, articleSlug: getPostMeta(service.articleSlug, normalizeLanguage(i18n.language)) ? service.articleSlug : null }));

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col overflow-x-hidden pb-20 lg:pb-0">
            <Header />

            <main className="flex-grow -mt-[88px]">
                <PageHero
                    imageSrc={`${import.meta.env.BASE_URL}img/paradise-service.webp`}
                    title={<>
                        {t('services.hero.title_part1')} <br />
                        {t('services.hero.title_part2')}
                    </>}
                    description={t('services.hero.description')}
                    actions={<>
                        <Link to="/booking" data-booking-cta className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            {t('services.hero.cta_primary')}
                        </Link>
                        <a href="#list" className={`${BUTTON_SECONDARY} w-full sm:w-auto px-8 py-3 text-lg`}>
                            {t('services.hero.cta_secondary')}
                        </a>
                    </>}
                    trustItems={[t('services.hero.trust_1'), t('services.hero.trust_2'), t('services.hero.trust_3')]}
                />

                {/* Services Grid */}
                <section id="list" className="py-24 md:py-32 lg:py-40 bg-white">
                    <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
                        {loading ? (
                            <div role="status" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 lg:gap-12">
                                <span className="sr-only">{t('app.loading')}</span>
                                {[0, 1, 2].map((index) => (
                                    <div key={index} aria-hidden="true" className="h-72 rounded-xl border border-brand-light bg-brand-light/30 motion-safe:animate-pulse-slow" />
                                ))}
                            </div>
                        ) : (
                            <>
                            <h2 className="sr-only">{t('services.title')}</h2>
                            <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 lg:gap-12">
                                {services.map((service) => (
                                    <li key={service.id} className="relative bg-white rounded-xl border border-brand-light shadow-soft p-8 hover:border-brand transition-colors flex flex-col items-center focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2">
                                        <div className="flex justify-center mb-6">
                                            <div className="h-20 w-20 rounded-full bg-brand-light/50 flex items-center justify-center">
                                                <service.icon className="h-10 w-10 text-brand" aria-hidden="true" />
                                            </div>
                                        </div>
                                        <h3 className="text-xl font-medium text-brand-dark mb-4 text-center">
                                            {service.title}
                                        </h3>
                                        {service.description && (
                                            <p className="text-body leading-relaxed text-center">
                                                {service.description}
                                            </p>
                                        )}
                                        {service.articleSlug && (
                                            // Stretched link: the whole card is the click target, the visible text is "Learn more"
                                            <Link
                                                to={`/blog/${service.articleSlug}`}
                                                aria-label={`${t('services.learn_more')}: ${service.title}`}
                                                className="mt-6 inline-flex min-h-[44px] items-center gap-1 font-medium text-brand hover:text-brand-dark focus:outline-none after:absolute after:inset-0 after:content-['']"
                                            >
                                                {t('services.learn_more')}
                                                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                            </Link>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            </>
                        )}

                        <div className="text-center mt-16">
                            <Link
                                to="/booking"
                                data-booking-cta
                                className={`${BUTTON_PRIMARY} w-full sm:w-auto px-8 py-3 text-lg`}
                            >
                                {t('services.hero.cta_primary')}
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

export default ServicesPage;
