import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import business from '../config/business.js';
import { buildSiteSchemas } from './jsonLd.js';
import { createJsonTranslator } from './routes.js';
import { buildLlmsTxt, buildRobotsTxt, buildSitemapXml } from './siteFiles.js';
import { isNoindexBuild, normalizeSiteUrl } from './site.js';

const readJson = (relative) => JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8'));

// JSON inside <script> must not be able to close the tag
const safeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * Vite plugin (Node only):
 * - fills %SITE_URL% in index.html and adds the site-wide JSON-LD (Dentist + WebSite);
 * - adds <meta name="robots" content="noindex"> when VITE_NOINDEX=true (GitHub Pages demo);
 * - emits robots.txt, sitemap.xml and llms.txt into the build output.
 * postIndex.json is derived by the prebuild step (`npm run blog:index`), which runs first.
 */
export default function seoPlugin(env = {}) {
    const siteUrl = normalizeSiteUrl(env.VITE_SITE_URL);
    const noindex = isNoindexBuild(env.VITE_NOINDEX);

    return {
        name: 'paradise-seo',
        // The server bundle of the prerender is not a site: no index.html or crawler files for it
        apply: (_config, { isSsrBuild }) => !isSsrBuild,

        transformIndexHtml: {
            order: 'pre',
            handler(html) {
                const tags = buildSiteSchemas(business, siteUrl).map((schema) => ({
                    tag: 'script',
                    attrs: { type: 'application/ld+json' },
                    children: safeJson(schema),
                    injectTo: 'head'
                }));
                if (noindex) tags.unshift({ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head-prepend' });
                return { html: html.replaceAll('%SITE_URL%', siteUrl), tags };
            }
        },

        generateBundle() {
            const posts = readJson('../content/blog/postIndex.json');
            const translate = createJsonTranslator(readJson('../locales/th.json'));
            const translateEn = createJsonTranslator(readJson('../locales/en.json'));
            // An article is English only when both its index entry and its body file exist (see content/blog)
            const englishBodies = new Set(readdirSync(fileURLToPath(new URL('../content/blog/posts-en/', import.meta.url))).map((file) => file.replace(/\.json$/, '')));
            const postsEn = readJson('../content/blog/postIndex.en.json').filter((post) => englishBodies.has(post.slug) && posts.some((p) => p.slug === post.slug));
            const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });

            emit('robots.txt', buildRobotsTxt(siteUrl, { noindex }));
            // A demo build must not advertise its URLs to crawlers
            if (!noindex) {
                emit('sitemap.xml', buildSitemapXml(siteUrl, posts, { englishSlugs: postsEn.map((post) => post.slug) }));
                emit('llms.txt', buildLlmsTxt(siteUrl, { business, translate, posts, translateEn, postsEn }));
            }
        }
    };
}
