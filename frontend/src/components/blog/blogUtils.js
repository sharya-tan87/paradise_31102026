import imageSizes from '../../content/blog/imageSizes.json';

const INTERNAL_HREF = /^\/(blog\/[a-z0-9]+(-[a-z0-9]+)*|booking|services|contact)$/;

// Thai is written without spaces, so its reading time is estimated from characters;
// English is estimated from words.
const READING_CHARS_PER_MINUTE = 900;
const READING_WORDS_PER_MINUTE = 200;

/** True only for the internal paths articles may link to. */
export const isAllowedHref = (href) => typeof href === 'string' && INTERNAL_HREF.test(href);

/** Public URL of a content image (`src` is relative, e.g. img/blog/scaling/image1.jpg). */
export const blogImageUrl = (src) => `${import.meta.env.BASE_URL}${src}`;

/** Natural size of a content image as [width, height], or null when it is not in the manifest. */
export const getImageSize = (src) => imageSizes[src] ?? null;

export const getInlineText = (content) => {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content.map((part) => (typeof part === 'string' ? part : part?.text ?? '')).join('');
};

const getBlockText = (block) => {
    switch (block?.type) {
        case 'heading':
            return block.text ?? '';
        case 'paragraph':
            return getInlineText(block.content);
        case 'list':
            return (block.items ?? []).map(getInlineText).join(' ');
        case 'priceList':
            return (block.items ?? []).map((item) => `${item.label} ${item.price}`).join(' ');
        case 'table':
            return [...(block.headers ?? []), ...(block.rows ?? []).flat()].map(getInlineText).join(' ');
        default:
            return '';
    }
};

/** Estimated reading time in whole minutes (at least 1) of an article in `language` ('th' or 'en'). */
export const getReadingMinutes = (blocks, language = 'th') => {
    const texts = (blocks ?? []).map(getBlockText);
    if (language === 'en') {
        const words = texts.reduce((total, text) => total + (text.match(/\S+/g)?.length ?? 0), 0);
        return Math.max(1, Math.ceil(words / READING_WORDS_PER_MINUTE));
    }
    const characters = texts.reduce((total, text) => total + text.replace(/\s/g, '').length, 0);
    return Math.max(1, Math.ceil(characters / READING_CHARS_PER_MINUTE));
};

/** Index-based anchor id: safe for any script, stable for a given article. */
export const headingId = (blockIndex) => `section-${blockIndex}`;

export const getTocItems = (blocks) =>
    (blocks ?? []).flatMap((block, index) =>
        block?.type === 'heading' && block.level === 2 ? [{ id: headingId(index), text: block.text }] : []
    );
