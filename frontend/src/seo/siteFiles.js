import { ROBOTS_DISALLOW, getSitemapRoutes, PAGE_SEO } from './routes.js';
import { HREFLANG_DEFAULT, pageUrl } from './headModel.js';
import { LANGUAGES } from './localePaths.js';

/**
 * Text of the crawler-facing files (robots.txt, sitemap.xml, llms.txt). Pure functions, used by the
 * Vite plugin at build time and by tests.
 */

const escapeXml = (value) =>
    String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');


/** Allow everything except the staff app and the API. Demo (noindex) builds list no sitemap. */
export const buildRobotsTxt = (siteUrl, { noindex = false } = {}) => {
    const lines = ['User-agent: *', 'Allow: /', ...ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`)];
    if (!noindex) lines.push('', `Sitemap: ${siteUrl}/sitemap.xml`);
    return `${lines.join('\n')}\n`;
};

/**
 * Every page is listed once per language (Thai at the root, English under /en), each entry with
 * xhtml:link alternates for all its language versions plus x-default (Thai).
 *
 * @param {string} siteUrl
 * @param {{ slug: string, publishedAt?: string }[]} posts
 * @param {{ englishSlugs?: string[] }} [options] articles that have an English translation (the rest are Thai only)
 */
export const buildSitemapXml = (siteUrl, posts, { englishSlugs = [] } = {}) => {
    const translated = new Set(englishSlugs);
    const entries = [
        ...getSitemapRoutes().map((route) => ({
            path: route.path,
            languages: LANGUAGES,
            changefreq: route.changefreq,
            priority: route.priority
        })),
        ...posts.map((post) => ({
            path: `/blog/${post.slug}`,
            languages: translated.has(post.slug) ? LANGUAGES : ['th'],
            lastmod: post.publishedAt,
            changefreq: 'monthly',
            priority: '0.7'
        }))
    ];
    const link = (hreflang, href) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(href)}"/>`;
    const body = entries
        .flatMap((entry) =>
            entry.languages.map((language) =>
                [
                    '  <url>',
                    `    <loc>${escapeXml(pageUrl(siteUrl, entry.path, language))}</loc>`,
                    ...(entry.lastmod ? [`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`] : []),
                    `    <changefreq>${entry.changefreq}</changefreq>`,
                    `    <priority>${entry.priority}</priority>`,
                    // A page without a translation lists no alternates
                    ...(entry.languages.length > 1
                        ? [
                              ...entry.languages.map((alternate) => link(alternate, pageUrl(siteUrl, entry.path, alternate))),
                              link(HREFLANG_DEFAULT, pageUrl(siteUrl, entry.path, 'th'))
                          ]
                        : []),
                    '  </url>'
                ].join('\n')
            )
        )
        .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
};

const oneLine = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

/**
 * llms.txt: a short factual summary for AI crawlers. Thai first (the site's primary language), then
 * a short English section pointing at the /en pages and the translated articles.
 *
 * @param {{ business: object, translate: (key: string) => string | undefined, posts: object[],
 *           translateEn?: (key: string) => string | undefined, postsEn?: object[] }} input
 *   `translate` reads the Thai locale and `posts` is postIndex.json; `translateEn` reads the English locale and
 *   `postsEn` lists the translated articles (title, excerpt, metaDescription). The English section is
 *   left out when `translateEn` is not given.
 */
export const buildLlmsTxt = (siteUrl, { business, translate, posts, translateEn, postsEn = [] }) => {
    const { clinic, businessHours } = business;
    const closed = businessHours.closedDays.length ? 'ปิดวันจันทร์' : '';
    const staticPages = Object.entries(PAGE_SEO)
        .filter(([id, route]) => route.sitemap && id !== 'home')
        .map(([id, route]) => {
            // privacy and terms define no custom title; their page name lives in the legal namespace
            const title = oneLine(translate(`pageMeta.${id}.title`) ?? translate(`${id}.title`)) || id;
            const description = oneLine(translate(`pageMeta.${id}.description`));
            return `- [${title}](${pageUrl(siteUrl, route.path, 'th')})${description ? `: ${description}` : ''}`;
        });
    const articles = posts.map(
        (post) => `- [${oneLine(post.title)}](${siteUrl}/blog/${post.slug}): ${oneLine(post.metaDescription || post.excerpt)}`
    );

    const englishSection = translateEn
        ? [
              '## English',
              `- This site is also available in English under ${siteUrl}/en (same pages, with /en before the path).`,
              `- ${clinic.name}: dental clinic in Klaeng District, Rayong, Thailand. Open Tuesday to Sunday ${businessHours.open}-${businessHours.close}, closed Monday.`,
              `- Address: ${clinic.address}`,
              `- Phone: ${clinic.phone}`,
              `- [${oneLine(translateEn('pageMeta.home.title'))}](${pageUrl(siteUrl, '/', 'en')}): ${oneLine(translateEn('pageMeta.home.description'))}`,
              ...Object.entries(PAGE_SEO)
                  .filter(([id, route]) => route.sitemap && id !== 'home')
                  .map(([id, route]) => {
                      const title = oneLine(translateEn(`pageMeta.${id}.title`) ?? translateEn(`${id}.title`)) || id;
                      const description = oneLine(translateEn(`pageMeta.${id}.description`));
                      return `- [${title}](${pageUrl(siteUrl, route.path, 'en')})${description ? `: ${description}` : ''}`;
                  }),
              ...postsEn.map(
                  (post) => `- [${oneLine(post.title)}](${pageUrl(siteUrl, `/blog/${post.slug}`, 'en')}): ${oneLine(post.metaDescription || post.excerpt)}`
              ),
              ''
          ]
        : [];

    return [
        `# ${clinic.name} (${clinic.nameThai})`,
        '',
        `> คลินิกทันตกรรมใน อ.แกลง จ.ระยอง ประเทศไทย เปิดอังคาร–อาทิตย์ ${businessHours.open}–${businessHours.close} ${closed}`.trim(),
        '',
        `- ที่อยู่: ${clinic.addressThai}`,
        `- โทรศัพท์: ${clinic.phone}`,
        `- เว็บไซต์: ${siteUrl}/`,
        `- แผนที่: ${clinic.mapUrl}`,
        '',
        '## หน้าสำคัญ',
        `- [${oneLine(translate('pageMeta.home.title'))}](${siteUrl}/): ${oneLine(translate('pageMeta.home.description'))}`,
        ...staticPages,
        '',
        '## บทความ',
        ...articles,
        '',
        ...englishSection
    ].join('\n');
};
