import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import BlogCard from '../components/blog/BlogCard';
import { CATEGORIES, getAllPosts, normalizeLanguage } from '../content/blog';
import usePageMeta from '../utils/usePageMeta';
import businessConfig from '../config/business';
import { BUTTON_SECONDARY } from '../components/ui/styles';

const FILTER_BASE =
    'inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-medium transition-colors ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const FILTER_ACTIVE = `${FILTER_BASE} border-brand-dark bg-brand-dark text-white`;
const FILTER_IDLE = `${FILTER_BASE} border-brand-light bg-white text-brand-dark hover:bg-brand-light`;

const BlogIndexPage = () => {
    const { t, i18n } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    // Re-derived when the language toggle is clicked; untranslated articles come back in Thai
    const language = normalizeLanguage(i18n.language);
    const posts = useMemo(() => getAllPosts(language), [language]);

    const requested = searchParams.get('category');
    const activeCategory = CATEGORIES.includes(requested) ? requested : null;
    const visiblePosts = activeCategory ? posts.filter((post) => post.category === activeCategory) : posts;
    // Only offer categories that have at least one article
    const availableCategories = CATEGORIES.filter((category) => posts.some((post) => post.category === category));
    const showsUntranslated = visiblePosts.some((post) => post.language !== language);

    const selectCategory = (category) => {
        setSearchParams(category ? { category } : {}, { replace: true });
    };

    usePageMeta({
        title: `${t('blog.title')} | ${businessConfig.clinic.name}`,
        description: t('blog.metaDescription'),
        type: 'website'
    });

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow pb-20">
                <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8 md:pt-14">
                    <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-brand-dark mb-4">{t('blog.title')}</h1>
                    <p className="max-w-3xl text-lg leading-relaxed text-body">{t('blog.intro')}</p>
                    {showsUntranslated && (
                        <p className="mt-4 inline-flex max-w-3xl items-start gap-2 rounded-lg bg-brand-light/50 px-4 py-3 text-sm text-brand-dark">
                            <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" aria-hidden="true" />
                            {t('blog.thaiOnlyListNote')}
                        </p>
                    )}
                </section>

                <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-labelledby="blog-list-heading">
                    <h2 id="blog-list-heading" className="sr-only">{t('blog.listHeading')}</h2>

                    {availableCategories.length > 1 && (
                        <div role="group" aria-label={t('blog.filterLabel')} className="mb-8 flex flex-wrap gap-2">
                            <button
                                type="button"
                                aria-pressed={!activeCategory}
                                onClick={() => selectCategory(null)}
                                className={!activeCategory ? FILTER_ACTIVE : FILTER_IDLE}
                            >
                                {t('blog.all')}
                            </button>
                            {availableCategories.map((category) => (
                                <button
                                    key={category}
                                    type="button"
                                    aria-pressed={activeCategory === category}
                                    onClick={() => selectCategory(category)}
                                    className={activeCategory === category ? FILTER_ACTIVE : FILTER_IDLE}
                                >
                                    {t(`blog.categories.${category}`)}
                                </button>
                            ))}
                        </div>
                    )}

                    <p className="sr-only" role="status">
                        {t('blog.resultCount', { count: visiblePosts.length })}
                    </p>

                    {visiblePosts.length > 0 ? (
                        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                            {visiblePosts.map((post) => (
                                <li key={post.slug}>
                                    <BlogCard post={post} />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="rounded-xl border border-brand-light px-6 py-12 text-center">
                            <p className="mb-4 text-lg text-body">
                                {posts.length === 0 ? t('blog.noPosts') : t('blog.emptyCategory')}
                            </p>
                            {posts.length > 0 && (
                                <button type="button" onClick={() => selectCategory(null)} className={BUTTON_SECONDARY}>
                                    {t('blog.showAll')}
                                </button>
                            )}
                        </div>
                    )}
                </section>
            </main>

            <Footer />
        </div>
    );
};

export default BlogIndexPage;
