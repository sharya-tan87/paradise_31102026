import React from 'react';
import { CheckCircle, Info, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { BUTTON_PRIMARY, CARD } from './ui/styles';
import useSiteContent, { localizedText } from '../utils/useSiteContent';
import { DEFAULT_PROMOTION_ICON, PROMOTION_ICONS, formatPromotionAmount } from './promotionDisplay';

/**
 * Home page sections whose content the clinic maintains itself (Dashboard > Website content):
 * the promotional packages ("Pricing") and the patient testimonials ("Reviews").
 *
 * - Content comes from the API. The only copy outside it is the build-time snapshot
 *   (content/siteSnapshot.js, see useSiteContent): it is in the prerendered HTML and the first client
 *   render, and stays on screen if the request fails. A successful answer replaces it.
 * - Without a snapshot the prerendered HTML has neither section: the first client render matches it, then the
 *   section shows a skeleton of its final size while the request is in flight.
 * - No published entries (live answer), or a failed request with no snapshot: the whole section is not rendered.
 * - Every value is rendered as a text node. Never pass these fields to dangerouslySetInnerHTML.
 */

const SECTION = 'py-20 md:py-28 lg:py-32 bg-white border-t border-brand-light';
const CONTAINER = 'max-w-7xl mx-auto px-6 sm:px-8 lg:px-12';
const HEADING = 'text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark mb-4';
const SKELETON_COUNT = 3;

// The featured card differs from CARD only by its border colour.
const CARD_FEATURED = 'bg-white border border-brand rounded-xl shadow-soft';

const linesOf = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

// Up to three cards share a row; fewer are centred instead of leaving empty columns.
const promotionGrid = (count) => {
    if (count === 1) return 'md:grid-cols-1 max-w-md mx-auto';
    if (count === 2) return 'md:grid-cols-2 max-w-4xl mx-auto';
    return 'md:grid-cols-3';
};

const SectionHeader = ({ headingId, title, subtitle, className = 'mb-12 md:mb-16' }) => (
    <div className={`text-center ${className}`}>
        <h2 id={headingId} className={HEADING}>{title}</h2>
        <p className="text-lg text-body max-w-2xl mx-auto">{subtitle}</p>
    </div>
);

const SkeletonCards = ({ gridClass, cardClass, label }) => (
    <>
        <p className="sr-only" role="status">{label}</p>
        <div className={gridClass} aria-hidden="true">
            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <div key={index} className={`${CARD} p-6 animate-pulse motion-reduce:animate-none ${cardClass}`}>
                    <div className="h-7 w-2/5 rounded-full bg-brand-light mb-5" />
                    <div className="h-6 w-3/4 rounded bg-brand-light mb-5" />
                    <div className="h-4 w-full rounded bg-brand-light/70 mb-3" />
                    <div className="h-4 w-5/6 rounded bg-brand-light/70" />
                </div>
            ))}
        </div>
    </>
);

/** @param {{ promotion: object, language: string }} props */
const PromotionCard = ({ promotion, language }) => {
    const { t } = useTranslation();
    const text = (field) => localizedText(promotion, field, language);
    const BadgeIcon = PROMOTION_ICONS[promotion.icon] || PROMOTION_ICONS[DEFAULT_PROMOTION_ICON];
    const titleId = `promotion-${promotion.id}-title`;

    const badge = text('badge');
    const items = linesOf(text('items'));
    const priceLabel = text('priceLabel');
    const amount = formatPromotionAmount(promotion.priceAmount);
    const highlight = text('highlight');
    const finePrint = text('finePrint');
    const hasPrice = Boolean(priceLabel || amount || highlight);

    // Six fixed rows (badge, title, items, price, fine print, button) so the cards of a row line up.
    return (
        <article
            aria-labelledby={titleId}
            className={`${promotion.featured ? CARD_FEATURED : CARD} p-6 flex flex-col md:grid md:grid-rows-subgrid md:row-span-6 md:[&:nth-child(n+4)]:mt-8`}
        >
            <div className="mb-4 min-h-[2rem]">
                {badge && (
                    <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white">
                        <BadgeIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                        <span className="break-words">{badge}</span>
                    </span>
                )}
            </div>

            <h3 id={titleId} className="mb-4 text-xl font-semibold text-brand-dark break-words">
                {text('title')}
            </h3>

            <ul className="mb-6 space-y-2">
                {items.map((item, index) => (
                    <li key={index} className="flex items-start gap-2 text-base text-body">
                        <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" aria-hidden="true" />
                        <span className="min-w-0 break-words">{item}</span>
                    </li>
                ))}
            </ul>

            <div className={hasPrice ? 'mb-4 border-t border-brand-light pt-4' : 'mb-4'}>
                {priceLabel && <p className="mb-1 text-sm font-medium text-brand">{priceLabel}</p>}
                {amount && <p className="text-3xl font-semibold tracking-tight text-brand-dark">{amount}</p>}
                {highlight && (
                    <p className={amount ? 'mt-1 text-base font-medium text-brand-dark break-words' : 'text-3xl font-semibold tracking-tight text-brand-dark break-words'}>
                        {highlight}
                    </p>
                )}
            </div>

            <div className="mb-6 min-h-[1.5rem]">
                {finePrint && (
                    <p className="flex items-start gap-2 text-sm font-medium text-brand">
                        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">{finePrint}</span>
                    </p>
                )}
            </div>

            <Link to="/booking" className={`${BUTTON_PRIMARY} w-full self-end`}>
                {t('common.bookNow')}
            </Link>
        </article>
    );
};

/** "Pricing": the clinic's published promotional packages. Renders nothing when there are none. */
export const PromotionsSection = () => {
    const { t, i18n } = useTranslation();
    const { status, promotions } = useSiteContent();
    const loading = status === 'loading';

    if (status === 'static' || (!loading && promotions.length === 0)) return null;

    return (
        <section aria-labelledby="pricing-heading" aria-busy={loading} className={SECTION}>
            <div className={CONTAINER}>
                <SectionHeader headingId="pricing-heading" title={t('pricing.title')} subtitle={t('pricing.subtitle')} />

                {loading ? (
                    <SkeletonCards
                        label={t('pricing.loading')}
                        gridClass="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-x-10"
                        cardClass="min-h-[22rem]"
                    />
                ) : (
                    <div className={`grid grid-cols-1 gap-8 md:gap-y-0 lg:gap-x-10 ${promotionGrid(promotions.length)}`}>
                        {promotions.map((promotion) => (
                            <PromotionCard key={promotion.id} promotion={promotion} language={i18n.language} />
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
};

/** @param {{ testimonial: object, language: string }} props */
const TestimonialCard = ({ testimonial, language }) => {
    const { t } = useTranslation();
    const text = (field) => localizedText(testimonial, field, language);
    const rating = Number.isInteger(testimonial.rating) && testimonial.rating >= 1 && testimonial.rating <= 5 ? testimonial.rating : null;
    const service = text('service');

    return (
        <figure className={`${CARD} p-6 flex flex-col`}>
            {rating && (
                <div className="mb-4 flex items-center gap-1" role="img" aria-label={t('reviews.ratingLabel', { rating })}>
                    {Array.from({ length: rating }, (_, index) => (
                        <Star key={index} className="h-5 w-5 fill-current text-brand" aria-hidden="true" />
                    ))}
                </div>
            )}
            <blockquote className="mb-4 flex-grow text-base leading-relaxed text-body">
                <p className="break-words">&ldquo;{text('quote')}&rdquo;</p>
            </blockquote>
            <figcaption className="border-t border-brand-light pt-4">
                <p className="font-medium text-brand-dark break-words">{text('authorName')}</p>
                {service && <p className="text-sm text-brand break-words">{service}</p>}
            </figcaption>
        </figure>
    );
};

/** "Reviews": the clinic's published testimonials. Renders nothing when there are none. */
export const ReviewsSection = () => {
    const { t, i18n } = useTranslation();
    const { status, testimonials } = useSiteContent();
    const loading = status === 'loading';
    const gridClass = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';

    if (status === 'static' || (!loading && testimonials.length === 0)) return null;

    return (
        <section aria-labelledby="reviews-heading" aria-busy={loading} className={SECTION}>
            <div className={CONTAINER}>
                <SectionHeader headingId="reviews-heading" title={t('reviews.title')} subtitle={t('reviews.subtitle')} className="mb-12" />

                {loading ? (
                    <SkeletonCards label={t('reviews.loading')} gridClass={gridClass} cardClass="min-h-[13rem]" />
                ) : (
                    <div className={gridClass}>
                        {testimonials.map((testimonial) => (
                            <TestimonialCard key={testimonial.id} testimonial={testimonial} language={i18n.language} />
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
};
