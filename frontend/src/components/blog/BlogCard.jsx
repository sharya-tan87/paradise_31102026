import React from 'react';
import { LocalizedLink as Link } from '../../utils/localizedRouting';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { normalizeLanguage } from '../../content/blog';
import { blogImageUrl } from './blogUtils';

/**
 * Article card. The title link is stretched over the whole card (::after), so the
 * entire card is clickable while keyboard users get a single tab stop per article.
 * `post.language` is the language of its title and excerpt; when it differs from the
 * interface language (an untranslated article) the card says so.
 */
const BlogCard = ({ post }) => {
    const { t, i18n } = useTranslation();
    const contentLanguage = post.language ?? 'th';
    const untranslated = contentLanguage !== normalizeLanguage(i18n.language);

    return (
        <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-brand-light bg-white shadow-soft transition-colors focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2 hover:border-brand motion-reduce:transition-none">
            {/* The image is taken out of flow so a tall cover cannot stretch the 16:9 box */}
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-brand-light/40">
                {post.coverImage?.src && (
                    <img
                        src={blogImageUrl(post.coverImage.src)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover"
                    />
                )}
            </div>
            <div className="flex flex-1 flex-col p-5">
                <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-brand">
                    {t(`blog.categories.${post.category}`, post.category)}
                    {untranslated && (
                        <span className="rounded-full border border-brand-light px-2 py-0.5 text-xs text-brand-dark">
                            {t('blog.thaiOnlyBadge')}
                        </span>
                    )}
                </p>
                <h3 lang={contentLanguage} className="mb-2 text-xl font-medium leading-snug text-brand-dark">
                    <Link
                        to={`/blog/${post.slug}`}
                        className="after:absolute after:inset-0 after:content-[''] focus:outline-none"
                    >
                        {post.title}
                    </Link>
                </h3>
                <p lang={contentLanguage} className="mb-4 flex-1 leading-relaxed text-body">{post.excerpt}</p>
                <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-2 font-medium text-brand group-hover:text-brand-dark"
                >
                    {t('blog.readMore')}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
                </span>
            </div>
        </article>
    );
};

export default BlogCard;
