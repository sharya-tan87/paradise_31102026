/**
 * Derives the article metadata indexes (no blocks) from the post files. An article may set an optional
 * `seoTitle` (the full <title> of the page; otherwise it is generated from `title` by seo/blogSeo.js):
 * - postIndex.json    from ./posts/*.json    (Thai, every article; the master list)
 * - postIndex.en.json from ./posts-en/*.json (English translations; only the translated
 *   fields, because category, publishedAt and image files are shared with the Thai article)
 *
 * `npm run dev` and `npm run build` run this automatically (predev / prebuild). To refresh the
 * committed files by hand after adding, translating or editing an article:
 *   npm run blog:index
 *
 * posts.test.js fails when either index is out of date, so a stale index cannot ship.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const POSTS_DIR = fileURLToPath(new URL('./posts/', import.meta.url))
const POSTS_EN_DIR = fileURLToPath(new URL('./posts-en/', import.meta.url))
const INDEX_FILE = fileURLToPath(new URL('./postIndex.json', import.meta.url))
const EN_INDEX_FILE = fileURLToPath(new URL('./postIndex.en.json', import.meta.url))

// The English folder may not exist yet (no translations), which simply means an empty index
const readPosts = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => ({ slug: name.replace(/\.json$/, ''), post: JSON.parse(readFileSync(`${dir}${name}`, 'utf8')) }))
    : []

export const buildIndex = (postsDir = POSTS_DIR) =>
  readPosts(postsDir).map(({ slug, post: { title, seoTitle, excerpt, metaDescription, category, publishedAt, coverImage } }) => ({
    slug,
    title,
    seoTitle,
    excerpt,
    metaDescription,
    category,
    publishedAt,
    coverImage,
  }))

export const buildEnIndex = (postsDir = POSTS_EN_DIR) =>
  readPosts(postsDir).map(({ slug, post: { title, seoTitle, excerpt, metaDescription, coverImage } }) => ({
    slug,
    title,
    seoTitle,
    excerpt,
    metaDescription,
    coverImage,
  }))

export const serializeIndex = (index) => `${JSON.stringify(index, null, 2)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = buildIndex()
  const enIndex = buildEnIndex()
  writeFileSync(INDEX_FILE, serializeIndex(index))
  writeFileSync(EN_INDEX_FILE, serializeIndex(enIndex))
  console.log(`postIndex.json: ${index.length} article(s); postIndex.en.json: ${enIndex.length} translation(s)`)
}
