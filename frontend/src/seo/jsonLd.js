/**
 * schema.org JSON-LD builders. Plain functions over plain data so they run in the browser,
 * in tests and in Node build scripts. Clinic facts come from the business config argument;
 * nothing here hardcodes a name, address or phone number.
 *
 * Deliberately not emitted: sameAs (social URLs unconfirmed), priceRange, reviews, ratings.
 */

const CONTEXT = 'https://schema.org';
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const dentistId = (siteUrl) => `${siteUrl}/#dentist`;
export const websiteId = (siteUrl) => `${siteUrl}/#website`;

const joinUrl = (siteUrl, path) => `${siteUrl}${path.startsWith('/') ? path : `/${path}`}`;

/** Site-wide business entity. */
export const buildDentistSchema = (business, siteUrl, { imagePath = '/img/og-default.png', logoPath = '/img/paradise-logo.png' } = {}) => {
    const { clinic, businessHours } = business;
    const openDays = DAY_NAMES.filter((_, day) => !businessHours.closedDays.includes(day));
    // Monday-first reads naturally; Sunday goes last
    const orderedDays = [...openDays.filter((d) => d !== 'Sunday'), ...openDays.filter((d) => d === 'Sunday')];

    return {
        '@context': CONTEXT,
        '@type': 'Dentist',
        '@id': dentistId(siteUrl),
        name: clinic.name,
        alternateName: clinic.nameThai,
        url: `${siteUrl}/`,
        image: joinUrl(siteUrl, imagePath),
        logo: joinUrl(siteUrl, logoPath),
        telephone: clinic.phoneInternational,
        address: {
            '@type': 'PostalAddress',
            streetAddress: clinic.addressParts.streetAddress,
            addressLocality: clinic.addressParts.locality,
            addressRegion: clinic.addressParts.region,
            postalCode: clinic.addressParts.postalCode,
            addressCountry: clinic.addressParts.country
        },
        geo: {
            '@type': 'GeoCoordinates',
            latitude: clinic.geo.latitude,
            longitude: clinic.geo.longitude
        },
        hasMap: clinic.mapUrl,
        openingHoursSpecification: [
            {
                '@type': 'OpeningHoursSpecification',
                dayOfWeek: orderedDays,
                opens: businessHours.open,
                closes: businessHours.close
            }
        ]
    };
};

export const buildWebSiteSchema = (business, siteUrl) => ({
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': websiteId(siteUrl),
    url: `${siteUrl}/`,
    name: business.clinic.name,
    alternateName: business.clinic.nameThai,
    inLanguage: ['th', 'en'],
    publisher: { '@id': dentistId(siteUrl) }
});

/** Site-wide graph for the static HTML shell. */
export const buildSiteSchemas = (business, siteUrl) => [buildDentistSchema(business, siteUrl), buildWebSiteSchema(business, siteUrl)];

/**
 * @param {{ title: string, description?: string, publishedAt: string, modifiedAt?: string, language: string,
 *           path: string, imageUrl?: string }} post
 */
export const buildBlogPostingSchema = (business, siteUrl, post) => {
    const url = joinUrl(siteUrl, post.path);
    const organization = { '@type': 'Organization', name: business.clinic.name, url: `${siteUrl}/` };
    return {
        '@context': CONTEXT,
        '@type': 'BlogPosting',
        headline: post.title,
        ...(post.description ? { description: post.description } : {}),
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        datePublished: post.publishedAt,
        dateModified: post.modifiedAt || post.publishedAt,
        inLanguage: post.language,
        ...(post.imageUrl ? { image: [post.imageUrl] } : {}),
        author: organization,
        publisher: {
            ...organization,
            logo: { '@type': 'ImageObject', url: joinUrl(siteUrl, '/img/paradise-logo.png') }
        }
    };
};

/** @param {{ name: string, path: string }[]} items in order, root first */
export const buildBreadcrumbSchema = (siteUrl, items) => ({
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: joinUrl(siteUrl, item.path)
    }))
});

// --- FAQ -----------------------------------------------------------------

const FAQ_HEADING = /คำถาม|faq|frequently asked|questions/i;

const inlineText = (content) => {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content.map((part) => (typeof part === 'string' ? part : part?.text ?? '')).join('');
};

const answerText = (block) => {
    if (block.type === 'paragraph') return inlineText(block.content);
    if (block.type === 'list') return (block.items ?? []).map(inlineText).join(' ');
    return '';
};

/**
 * Question/answer pairs of an article's FAQ section: the H2 whose text names the FAQ, then each
 * H3 (question) with the paragraphs and lists that follow it up to the next heading (answer).
 * Returns [] when the article has no such section, so no FAQPage is emitted for it.
 */
export const extractFaqPairs = (blocks) => {
    const list = Array.isArray(blocks) ? blocks : [];
    const start = list.findIndex((b) => b?.type === 'heading' && b.level === 2 && FAQ_HEADING.test(b.text ?? ''));
    if (start === -1) return [];

    const pairs = [];
    let current = null;
    for (const block of list.slice(start + 1)) {
        if (block?.type === 'heading') {
            if (block.level <= 2) break;
            if (block.level === 3) {
                current = { question: (block.text ?? '').trim(), parts: [] };
                pairs.push(current);
                continue;
            }
        }
        if (current && block) {
            const text = answerText(block).trim();
            if (text) current.parts.push(text);
        }
    }
    return pairs
        .map(({ question, parts }) => ({ question, answer: parts.join(' ') }))
        .filter((pair) => pair.question && pair.answer);
};

export const buildFaqSchema = (blocks) => {
    const pairs = extractFaqPairs(blocks);
    if (!pairs.length) return null;
    return {
        '@context': CONTEXT,
        '@type': 'FAQPage',
        mainEntity: pairs.map(({ question, answer }) => ({
            '@type': 'Question',
            name: question,
            acceptedAnswer: { '@type': 'Answer', text: answer }
        }))
    };
};
