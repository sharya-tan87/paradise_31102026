import React from 'react';
import { useTranslation } from 'react-i18next';
import Header from './Header';
import Footer from './Footer';
import businessConfig from '../config/business';
import usePageTitle from '../utils/usePageTitle';

/**
 * Renders a legal document stored in the locale files under `namespace`:
 * { title, intro, sections: [{ title, paragraphs?: string[], items?: string[] }] }
 */
const LegalDocument = ({ namespace }) => {
    const { t, i18n } = useTranslation();
    usePageTitle(t(`${namespace}.title`));
    const sections = t(`${namespace}.sections`, { returnObjects: true });
    const isThai = i18n.language === 'th';

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow py-12 px-4 sm:px-6 lg:px-8">
                <article className="max-w-3xl mx-auto">
                    <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-brand-dark mb-4">{t(`${namespace}.title`)}</h1>
                    <p className="text-body leading-relaxed mb-10">{t(`${namespace}.intro`)}</p>

                    {Array.isArray(sections) && sections.map((section, index) => (
                        <section key={section.title} className="mb-8" aria-labelledby={`${namespace}-section-${index}`}>
                            <h2 id={`${namespace}-section-${index}`} className="text-xl font-medium text-brand-dark mb-3">
                                {index + 1}. {section.title}
                            </h2>
                            {section.paragraphs?.map((paragraph) => (
                                <p key={paragraph} className="text-body leading-relaxed mb-3">{paragraph}</p>
                            ))}
                            {section.items && (
                                <ul className="list-disc pl-6 space-y-1 text-body leading-relaxed">
                                    {section.items.map((item) => (
                                        <li key={item}>{item}</li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    ))}

                    <section className="border border-brand-light rounded-xl p-6" aria-labelledby={`${namespace}-contact`}>
                        <h2 id={`${namespace}-contact`} className="text-xl font-medium text-brand-dark mb-3">{t('legal.contactTitle')}</h2>
                        <address className="not-italic text-body leading-relaxed">
                            <p className="font-medium">{isThai ? businessConfig.clinic.nameThai : businessConfig.clinic.name}</p>
                            <p>{isThai ? businessConfig.clinic.addressThai : businessConfig.clinic.address}</p>
                            <p>
                                {t('legal.phone')}: <a href={businessConfig.clinic.phoneHref} className="text-brand hover:text-brand-dark underline">{businessConfig.clinic.phone}</a>
                            </p>
                        </address>
                    </section>
                </article>
            </main>

            <Footer />
        </div>
    );
};

export default LegalDocument;
