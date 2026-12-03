/**
 * Derives postIndex.json (metadata of every article, no blocks) from ./posts/*.json.
 *
 * `npm run dev` and `npm run build` run this automatically (predev / prebuild). To refresh the
 * committed file by hand after adding or editing an article:
 *   npm run blog:index
 *
 * posts.test.js fails when postIndex.json is out of date, so a stale index cannot ship.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const POSTS_DIR = fileURLToPath(new URL('./posts/', import.meta.url))
const INDEX_FILE = fileURLToPath(new URL('./postIndex.json', import.meta.url))

export const buildIndex = (postsDir = POSTS_DIR) =>
  readdirSync(postsDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const { title, excerpt, metaDescription, category, publishedAt, coverImage } = JSON.parse(
        readFileSync(`${postsDir}${name}`, 'utf8')
      )
      return { slug: name.replace(/\.json$/, ''), title, excerpt, metaDescription, category, publishedAt, coverImage }
    })

export const serializeIndex = (index) => `${JSON.stringify(index, null, 2)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = buildIndex()
  writeFileSync(INDEX_FILE, serializeIndex(index))
  console.log(`postIndex.json: ${index.length} article(s)`)
}
