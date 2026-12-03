import React from 'react';
import { useTranslation } from 'react-i18next';
import InlineContent from './InlineContent';
import { blogImageUrl, getImageSize, headingId } from './blogUtils';

const warnedTypes = new Set();

const warnUnknownBlock = (type) => {
    if (!import.meta.env.DEV || warnedTypes.has(type)) return;
    warnedTypes.add(type);
    console.warn(`[blog] Unknown block type "${String(type)}" was not rendered.`);
};

const Heading = ({ block, index }) => {
    const id = headingId(index);
    if (block.level === 3) {
        return (
            <h3 id={id} className="scroll-mt-28 mt-8 mb-3 text-xl font-semibold leading-snug text-brand-dark">
                {block.text}
            </h3>
        );
    }
    return (
        <h2 id={id} className="scroll-mt-28 mt-12 mb-4 text-2xl font-semibold leading-snug text-brand-dark">
            {block.text}
        </h2>
    );
};

// Natural width/height are set as attributes (no layout shift) while max-w-full + h-auto
// keep the image from ever being displayed wider than its own pixels or its column.
const ArticleImage = ({ block }) => {
    const size = getImageSize(block.src);
    return (
        <figure className="my-8 flex flex-col items-center">
            <img
                src={blogImageUrl(block.src)}
                alt={block.alt}
                width={size?.[0]}
                height={size?.[1]}
                loading="lazy"
                decoding="async"
                className="h-auto max-w-full rounded-xl border border-brand-light"
            />
            {block.caption && (
                <figcaption className="mt-3 max-w-prose text-center text-sm leading-relaxed text-body">
                    {block.caption}
                </figcaption>
            )}
        </figure>
    );
};

const List = ({ block }) => {
    const Tag = block.ordered ? 'ol' : 'ul';
    const marker = block.ordered ? 'list-decimal' : 'list-disc';
    return (
        <Tag className={`my-5 space-y-2 pl-6 ${marker} marker:text-brand`}>
            {(block.items ?? []).map((item, index) => (
                <li key={index} className="pl-1">
                    <InlineContent content={item} />
                </li>
            ))}
        </Tag>
    );
};

const PriceList = ({ block }) => (
    <dl className="my-6 overflow-hidden rounded-xl border border-brand-light bg-white">
        {(block.items ?? []).map((item, index) => (
            <div
                key={index}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-brand-light px-4 py-3 last:border-b-0 sm:px-5"
            >
                <dt className="min-w-0 flex-1 basis-48 text-body">{item.label}</dt>
                <dd className="font-semibold text-brand-dark sm:text-right">{item.price}</dd>
            </div>
        ))}
    </dl>
);

const DataTable = ({ block }) => {
    const { t } = useTranslation();
    return (
        <div
            role="region"
            aria-label={t('blog.tableRegion')}
            tabIndex={0}
            className="my-6 overflow-x-auto rounded-xl border border-brand-light focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
            <table className="w-full min-w-[32rem] border-collapse text-left text-base">
                <thead className="bg-brand-light/60 text-brand-dark">
                    <tr>
                        {(block.headers ?? []).map((header, index) => (
                            <th key={index} scope="col" className="px-4 py-3 font-semibold">
                                <InlineContent content={header} />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {(block.rows ?? []).map((row, rowIndex) => (
                        <tr key={rowIndex} className="border-t border-brand-light align-top">
                            {row.map((cell, cellIndex) => (
                                <td key={cellIndex} className="px-4 py-3">
                                    <InlineContent content={cell} />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

/** Renders an article's blocks. Unknown block types render nothing (and warn once in development). */
const BlockRenderer = ({ blocks }) => {
    if (!Array.isArray(blocks)) return null;

    return blocks.map((block, index) => {
        switch (block?.type) {
            case 'heading':
                return <Heading key={index} block={block} index={index} />;
            case 'paragraph':
                return (
                    <p key={index} className="my-5">
                        <InlineContent content={block.content} />
                    </p>
                );
            case 'list':
                return <List key={index} block={block} />;
            case 'image':
                return <ArticleImage key={index} block={block} />;
            case 'priceList':
                return <PriceList key={index} block={block} />;
            case 'table':
                return <DataTable key={index} block={block} />;
            default:
                warnUnknownBlock(block?.type);
                return null;
        }
    });
};

export default BlockRenderer;
