import React from 'react';
import { ChevronDown, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const LINK_CLASS =
    'block rounded-md py-1.5 pl-3 text-sm leading-snug text-body hover:text-brand-dark ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

const ItemList = ({ items, lang }) => (
    <ol lang={lang} className="space-y-0.5 border-l-2 border-brand-light">
        {items.map((item) => (
            <li key={item.id}>
                <a href={`#${item.id}`} className={LINK_CLASS}>
                    {item.text}
                </a>
            </li>
        ))}
    </ol>
);

/**
 * In-page contents built from the article's h2 headings. Render it twice: variant
 * "mobile" is a collapsible panel (hidden from lg up), variant "desktop" is the sticky
 * sidebar block (hidden below lg). `lang` is the language of the article content, which
 * can differ from the interface language when an article is not translated.
 */
const TableOfContents = ({ items, variant, lang }) => {
    const { t } = useTranslation();
    if (!items || items.length < 2) return null;

    if (variant === 'mobile') {
        return (
            <details className="group mb-8 rounded-xl border border-brand-light bg-white lg:hidden">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 font-medium text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-2">
                        <List className="h-5 w-5 text-brand" aria-hidden="true" />
                        {t('blog.toc')}
                    </span>
                    <ChevronDown
                        className="h-5 w-5 text-brand transition-transform group-open:rotate-180 motion-reduce:transition-none"
                        aria-hidden="true"
                    />
                </summary>
                <nav aria-label={t('blog.toc')} className="px-4 pb-4">
                    <ItemList items={items} lang={lang} />
                </nav>
            </details>
        );
    }

    return (
        <nav aria-label={t('blog.toc')} className="hidden lg:sticky lg:top-28 lg:block">
            <p className="mb-3 flex items-center gap-2 font-medium text-brand-dark">
                <List className="h-5 w-5 text-brand" aria-hidden="true" />
                {t('blog.toc')}
            </p>
            <ItemList items={items} lang={lang} />
        </nav>
    );
};

export default TableOfContents;
