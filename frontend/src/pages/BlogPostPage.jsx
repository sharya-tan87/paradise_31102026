import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Calendar, ChevronRight, Clock } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import MobileBookingBar from '../components/MobileBookingBar';
import NotFoundPage from './NotFoundPage';
import BlockRenderer from '../components/blog/BlockRenderer';
import BlogCard from '../components/blog/BlogCard';
import TableOfContents from '../components/blog/TableOfContents';
import { blogImageUrl, getImageSize, getReadingMinutes, getTocItems } from '../components/blog/blogUtils';
import { getLoadedPost, getPostBySlug, getPostMeta, getRelatedPosts, normalizeLanguage } from '../content/blog';
import usePageMeta from '../utils/usePageMeta';
import businessConfig from '../config/business';
import { SITE_URL } from '../seo/site';
import { buildPostSeo } from '../seo/blogSeo';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';

const FOCUS_RING = 'rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';
const CRUMB_LINK = `hover:text-brand ${FOCUS_RING}`;

const formatPublishedDate =(isoDate, language) =>
    new Intl.DateTimeFormat(language === 'th' ? 'th-TH-u-ca-buddhist' : 'en-GB', {
        dateStyle: 'long',
        timeZone: 'UTC'
    }).format(new Date(`${isoDate}T00:00:00Z`));

const BodySkeleton = () => (
    <div className="space-y-4" aria-hidden="true">
        {[100, 94, 98, 70].map((width) => (
            <div key={width} className="h-4 animate-pulse rounded bg-brand-light/60 motion-reduce:animate-none" style={{ width: `${width}%` }} />
        ))}
    </div>
);

/**
 * Everything that depends on the article body. Remounted per slug and content language
 * (see BlogPostPage), so its state never leaks between articles or translations.
 * `meta.language` is the language the article is actually shown in: the interface
 * language when a translation exists, otherwise Thai.
 */
const ArticleView = ({ slug, meta }) => {
    const { t, i18n } = useTranslation();
    const language = normalizeLanguage(i18n.language);
    const contentLanguage = meta.language ?? 'th';
    const untranslated = contentLanguage !== language;
    const [attempt, setAttempt] = useState(0);
    const key = `${slug}:${contentLanguage}:${attempt}`;
    // A body that is already loaded (the prerendered HTML contains it) is used from the very first render
    const [result, setResult] = useState(() => {
        const cached = getLoadedPost(slug, contentLanguage);
        return cached ? { key, post: cached, failed: false } : { key: null, post: null, failed: false };
    });

    useEffect(() => {
        let cancelled = false;
        getPostBySlug(slug, contentLanguage)
            .then((post) => !cancelled && setResult((previous) => (previous.key === key ? previous : { key, post, failed: false })))
            .catch(() => !cancelled && setResult({ key, post: null, failed: true }));
        return () => {
            cancelled = true;
        };
    }, [slug, contentLanguage, key]);

    const loading = result.key !== key;
    const blocks = useMemo(() => result.post?.blocks ?? [], [result.post]);
    const tocItems = useMemo(() => getTocItems(blocks), [blocks]);
    const related = useMemo(() => getRelatedPosts(slug, 3, language), [slug, language]);
    const readingMinutes = getReadingMinutes(blocks, contentLanguage);
    const showToc = tocItems.length >= 2;
    const cover = meta.coverImage;
    const coverSize = cover ? getImageSize(cover.src) : null;

    // Head metadata, BlogPosting + BreadcrumbList (+ FAQPage once the body has loaded) come from seo/blogSeo.js
    usePageMeta(
        buildPostSeo(businessConfig, SITE_URL, { ...meta, slug }, {
            blocks,
            homeLabel: t('blog.home'),
            blogLabel: t('blog.title'),
            hasEnglish: getPostMeta(slug, 'en')?.language === 'en'
        })
    );

    return (
        <article className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 md:pt-10">
            <nav aria-label={t('blog.breadcrumb')} className="mb-6">
                <ol className="flex flex-wrap items-center gap-1 text-sm text-body">
                    <li>
                        <Link to="/" className={CRUMB_LINK}>{t('blog.home')}</Link>
                    </li>
                    <li aria-hidden="true"><ChevronRight className="h-4 w-4" /></li>
                    <li>
                        <Link to="/blog" className={CRUMB_LINK}>{t('blog.title')}</Link>
                    </li>
                    <li aria-hidden="true"><ChevronRight className="h-4 w-4" /></li>
                    <li aria-current="page" lang={contentLanguage} className="font-medium text-brand-dark">{meta.title}</li>
                </ol>
            </nav>

            <div className="mx-auto max-w-[70ch] lg:max-w-none lg:grid lg:grid-cols-[minmax(0,70ch)_16rem] lg:justify-center lg:gap-14">
                <div className="min-w-0">
                    <header className="mb-8">
                        <Link
                            to={`/blog?category=${meta.category}`}
                            className={`mb-3 inline-block text-sm font-medium text-brand hover:text-brand-dark ${FOCUS_RING}`}
                        >
                            {t(`blog.categories.${meta.category}`, meta.category)}
                        </Link>
                        <h1 lang={contentLanguage} className="mb-4 text-3xl font-bold leading-[1.35] text-brand-dark md:text-4xl">{meta.title}</h1>
                        <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-body">
                            <span className="inline-flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-brand" aria-hidden="true" />
                                <time dateTime={meta.publishedAt}>{formatPublishedDate(meta.publishedAt, i18n.language)}</time>
                            </span>
                            {!loading && blocks.length > 0 && (
                                <span className="inline-flex items-center gap-1.5">
                                    <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
                                    {t('blog.readingTime', { count: readingMinutes })}
                                </span>
                            )}
                        </p>
                        {untranslated && (
                            <p className="mt-4 rounded-lg bg-brand-light/50 px-4 py-3 text-sm text-brand-dark">
                                {t('blog.thaiOnlyNote')}
                            </p>
                        )}
                    </header>

                    {cover?.src && (
                        <figure lang={contentLanguage} className="mb-8 flex justify-center">
                            <img
                                src={blogImageUrl(cover.src)}
                                alt={cover.alt}
                                width={coverSize?.[0]}
                                height={coverSize?.[1]}
                                decoding="async"
                                // React 18 only passes the lowercase attribute through to the DOM
                                fetchpriority="high"
                                className="h-auto max-w-full rounded-xl border border-brand-light"
                            />
                        </figure>
                    )}

                    {showToc && <TableOfContents items={tocItems} variant="mobile" lang={contentLanguage} />}

                    <div className="text-base leading-[1.75] text-body">
                        {loading && (
                            <div role="status">
                                <span className="sr-only">{t('blog.loading')}</span>
                                <BodySkeleton />
                            </div>
                        )}
                        {!loading && result.failed && (
                            <div role="alert" className="rounded-xl border border-brand-light p-6 text-center">
                                <p className="mb-4">{t('blog.loadError')}</p>
                                <button type="button" onClick={() => setAttempt((n) => n + 1)} className={BUTTON_SECONDARY}>
                                    {t('blog.retry')}
                                </button>
                            </div>
                        )}
                        {!loading && !result.failed && blocks.length === 0 && (
                            <p className="rounded-xl border border-brand-light p-6 text-center">{t('blog.emptyArticle')}</p>
                        )}
                        {!loading && !result.failed && (
                            <div lang={contentLanguage}>
                                <BlockRenderer blocks={blocks} />
                            </div>
                        )}
                    </div>

                    <aside className="mt-12 rounded-xl border border-brand-light bg-brand-light/30 p-6 text-center md:p-8">
                        <h2 className="mb-2 text-lg font-semibold leading-[1.4] text-brand-dark">{t('blog.ctaTitle')}</h2>
                        <p className="mb-5 text-body">{t('blog.ctaText')}</p>
                        <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                            <Link to="/booking" data-booking-cta className={BUTTON_PRIMARY}>
                                <Calendar className="h-5 w-5" aria-hidden="true" />
                                {t('blog.ctaButton')}
                            </Link>
                            <Link to="/services" className={BUTTON_SECONDARY}>
                                {t('services.view_all')}
                            </Link>
                        </div>
                    </aside>
                </div>

                {showToc && (
                    <aside className="hidden lg:block" aria-label={t('blog.toc')}>
                        <TableOfContents items={tocItems} variant="desktop" lang={contentLanguage} />
                    </aside>
                )}
            </div>

            {related.length > 0 && (
                <section aria-labelledby="related-heading" className="mt-16 border-t border-brand-light pt-10">
                    <h2 id="related-heading" className="mb-6 text-2xl font-semibold leading-[1.4] text-brand-dark">{t('blog.related')}</h2>
                    <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                        {related.map((post) => (
                            <li key={post.slug}>
                                <BlogCard post={post} />
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <div className="mt-12">
                <Link to="/blog" className={`inline-flex min-h-[44px] items-center gap-2 font-medium text-brand hover:text-brand-dark ${FOCUS_RING}`}>
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    {t('blog.back')}
                </Link>
            </div>
        </article>
    );
};

const BlogPostPage = () => {
    const { slug } = useParams();
    // useTranslation re-renders this page when the language toggle is clicked
    const { i18n } = useTranslation();
    const meta = getPostMeta(slug, normalizeLanguage(i18n.language));

    if (!meta) return <NotFoundPage />;

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col pb-20 lg:pb-0">
            <Header />
            <main className="flex-grow pb-16 md:pb-20">
                {/* A new content language means a different body file: remount and fetch it */}
                <ArticleView key={`${slug}:${meta.language}`} slug={slug} meta={meta} />
            </main>
            <MobileBookingBar />
            <Footer />
        </div>
    );
};

export default BlogPostPage;
