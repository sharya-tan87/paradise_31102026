import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { User } from 'lucide-react';
import { getPublicDentists } from '../services/api';
import { assetUrl, personName } from './clinical/format';
import { useIsStaticSnapshot } from '../utils/useStaticFirstRender';
import { getSiteSnapshot } from '../content/siteSnapshot';

// Doctors shown in the public "Meet our team" section. The API already limits
// the list to doctors (dentists, plus managers/owners who are doctors) and
// sorts it; this component only renders what it gets back.
//
// Build-time snapshot (content/siteSnapshot.js): when the build could read the doctors, they are in the
// prerendered HTML and in the first client render, and stay on screen if the live request fails. A live
// answer replaces them (an empty live list hides the section). With no snapshot, the section is absent from
// the prerendered HTML, shows a skeleton while loading and is hidden when the request fails or is empty.

const SKELETON_COUNT = 4;
const MAX_SPECIALIZATIONS = 2;
const THAI_LEADING_VOWELS = /^[เแโใไ]/;

// Wrapping row of fixed-width cards: one column on phones, two from `sm`,
// four from `lg`. Short rows (1-3 doctors) stay centred instead of hugging the left.
const CARD_WIDTH = 'w-full max-w-sm sm:max-w-none sm:w-[calc((100%-2rem)/2)] lg:w-[calc((100%-7.5rem)/4)]';

const VARIANTS = {
    home: {
        section: 'py-24 md:py-32 lg:py-40 bg-white border-t border-brand-light relative overflow-hidden',
        header: 'text-center mb-16',
        heading: 'mb-4',
        subtitle: 'text-lg text-body max-w-2xl mx-auto',
        card: 'group bg-white rounded-xl border border-brand-light p-6 shadow-soft hover:border-brand transition-colors',
        role: 'text-brand font-medium text-sm mb-3',
    },
    about: {
        section: 'py-24 md:py-32 lg:py-40 bg-white',
        header: 'text-center mb-20',
        heading: 'mb-6',
        subtitle: 'text-lg text-body',
        card: 'bg-white rounded-xl border border-brand-light shadow-soft p-6 text-center hover:border-brand transition-colors',
        role: 'text-brand font-medium mb-4 text-sm uppercase tracking-wide',
    },
};

const toDentistList = (response) => {
    const list = Array.isArray(response) ? response : response?.data;
    return Array.isArray(list) ? list : [];
};

/**
 * Public doctor list. `dentists` starts as the build-time snapshot (null = loading when there is none),
 * then becomes the live list; [] when the live list is empty, or on error with no snapshot.
 */
const usePublicDentists = () => {
    const [dentists, setDentists] = useState(() => {
        const snapshot = getSiteSnapshot().dentists;
        return snapshot.length > 0 ? snapshot : null;
    });

    useEffect(() => {
        let cancelled = false;
        getPublicDentists()
            .then((response) => {
                if (!cancelled) setDentists(toDentistList(response));
            })
            .catch(() => {
                // Keep showing the snapshot; with none, there is nothing to show
                if (!cancelled) setDentists((current) => current ?? []);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    return dentists;
};

// First letter of a name; a Thai leading vowel (เ แ โ ใ ไ) is kept with the consonant after it.
const initialOf = (name) => {
    const chars = Array.from((name || '').trim());
    if (chars.length === 0) return '';
    return (THAI_LEADING_VOWELS.test(chars[0]) ? chars.slice(0, 2).join('') : chars[0]).toUpperCase();
};

const humanize = (value) => value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

const DentistPhoto = ({ dentist, name, variant }) => {
    const [failed, setFailed] = useState(false);
    const src = failed ? null : assetUrl(dentist.imagePath);

    if (variant === 'about') {
        return (
            <div className="w-32 h-32 rounded-full bg-brand-light flex items-center justify-center mx-auto mb-6 text-2xl font-medium text-brand-dark border-4 border-white shadow-soft overflow-hidden">
                {src ? (
                    <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
                ) : (
                    <span aria-hidden="true">{initialOf(dentist.firstName) + initialOf(dentist.lastName)}</span>
                )}
            </div>
        );
    }

    return (
        <div className="aspect-square rounded-lg bg-brand-light/50 mb-6 overflow-hidden">
            {src ? (
                <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
            ) : (
                <div className="w-full h-full flex items-center justify-center" aria-hidden="true">
                    <User className="h-20 w-20 text-brand" strokeWidth={2} />
                </div>
            )}
        </div>
    );
};

const DentistCard = ({ dentist, variant }) => {
    const { t, i18n } = useTranslation();
    const styles = VARIANTS[variant];
    const isThai = i18n.language === 'th';

    const name = personName(dentist);
    const roleLabel = t(`about.team.roles.${dentist.role}`, { defaultValue: t('about.team.roles.dentist') });
    const specializations = (Array.isArray(dentist.specializations) ? dentist.specializations : [])
        .slice(0, MAX_SPECIALIZATIONS)
        .map((value) => t(`about.team.specializations.${value}`, { defaultValue: humanize(value) }));
    const bio = isThai ? dentist.bioTh || dentist.bio : dentist.bio;

    return (
        <li className={`${CARD_WIDTH} ${styles.card}`}>
            <DentistPhoto dentist={dentist} name={name} variant={variant} />
            <h3 className={`text-xl font-medium text-brand-dark ${variant === 'about' ? 'mb-1' : 'mb-2'}`}>
                {name}
            </h3>
            <p className={styles.role}>
                {[roleLabel, ...specializations].join(' · ')}
            </p>
            {bio && (
                <p className="text-body text-sm leading-relaxed">
                    {bio}
                </p>
            )}
        </li>
    );
};

const SkeletonCard = ({ variant }) => (
    <li className={`${CARD_WIDTH} ${VARIANTS[variant].card} animate-pulse motion-reduce:animate-none`}>
        {variant === 'about' ? (
            <div className="w-32 h-32 rounded-full bg-brand-light mx-auto mb-6" />
        ) : (
            <div className="aspect-square rounded-lg bg-brand-light/50 mb-6" />
        )}
        <div className={`h-6 w-3/4 rounded bg-brand-light mb-3 ${variant === 'about' ? 'mx-auto' : ''}`} />
        <div className={`h-4 w-1/2 rounded bg-brand-light/70 mb-4 ${variant === 'about' ? 'mx-auto' : ''}`} />
        <div className="h-3 w-full rounded bg-brand-light/50 mb-2" />
        <div className={`h-3 w-5/6 rounded bg-brand-light/50 ${variant === 'about' ? 'mx-auto' : ''}`} />
    </li>
);

/**
 * "Meet our team" section listing the clinic's doctors from the API.
 * Renders nothing when the request fails or returns no doctors.
 *
 * @param {{ variant?: 'home' | 'about', id?: string }} props
 *   variant: `home` = square photo cards, `about` = round avatar cards.
 */
const TeamSection = ({ variant = 'home', id }) => {
    const { t } = useTranslation();
    const dentists = usePublicDentists();
    // Without a snapshot the prerendered HTML has no team section (not a skeleton that never resolves); the first
    // client render (hydration) matches it and the section appears right after, with its loading skeleton.
    // With a snapshot `dentists` is already filled, so the static render and the hydrating render show the doctors.
    const showStatic = useIsStaticSnapshot() && dentists === null;
    const styles = VARIANTS[variant] || VARIANTS.home;
    const cardVariant = VARIANTS[variant] ? variant : 'home';
    const loading = dentists === null;
    const headingId = `${id || 'team'}-${cardVariant}-heading`;

    if (showStatic || (!loading && dentists.length === 0)) return null;

    return (
        <section id={id} className={styles.section} aria-labelledby={headingId} aria-busy={loading}>
            <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 relative z-10">
                <div className={styles.header}>
                    <h2 id={headingId} className={`text-2xl md:text-3xl lg:text-[2rem] font-semibold leading-[1.4] text-brand-dark ${styles.heading}`}>
                        {t('about.team.title')}
                    </h2>
                    <p className={styles.subtitle}>
                        {t('about.team.subtitle')}
                    </p>
                </div>

                {loading ? (
                    <>
                        <p className="sr-only" role="status">{t('about.team.loading')}</p>
                        <ul className="flex flex-wrap justify-center gap-8 lg:gap-10" aria-hidden="true">
                            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                                <SkeletonCard key={index} variant={cardVariant} />
                            ))}
                        </ul>
                    </>
                ) : (
                    <ul className="flex flex-wrap justify-center gap-8 lg:gap-10">
                        {dentists.map((dentist) => (
                            <DentistCard key={dentist.id} dentist={dentist} variant={cardVariant} />
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
};

export default TeamSection;
