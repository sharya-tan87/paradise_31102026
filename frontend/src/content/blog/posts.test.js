// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildEnIndex, buildIndex, serializeIndex } from './buildIndex.mjs'

/**
 * Contract check for the article files in ./posts. Every rule below comes from the
 * shared blog content schema; a failure names the file, the block index and the rule
 * so it can be routed back to whoever wrote that file.
 */

const POSTS_DIR = fileURLToPath(new URL('./posts/', import.meta.url))
const POSTS_EN_DIR = fileURLToPath(new URL('./posts-en/', import.meta.url))
const PUBLIC_DIR = fileURLToPath(new URL('../../../public/', import.meta.url))

const EXPECTED = {
  scaling: { title: 'การขูดหินปูน', category: 'preventive' },
  'root-planing': { title: 'เกลารากฟัน', category: 'preventive' },
  'tooth-filling': { title: 'อุดฟัน', category: 'restorative' },
  'dental-crowns': { title: 'ทำครอบฟัน', category: 'restorative' },
  'post-and-core': { title: 'เดือยฟัน', category: 'restorative' },
  dentures: { title: 'ฟันปลอม', category: 'restorative' },
  'dental-implants': { title: 'รากฟันเทียม', category: 'restorative' },
  veneers: { title: 'วีเนียร์', category: 'cosmetic' },
  orthodontics: { title: 'จัดฟัน', category: 'orthodontics' },
  'tooth-extraction': { title: 'ถอนฟัน', category: 'surgery' },
  'wisdom-teeth': { title: 'ฟันคุด', category: 'surgery' },
  'pediatric-dentistry': { title: 'ทันตกรรมสำหรับเด็ก', category: 'pediatric' },
}
const SLUGS = Object.keys(EXPECTED)
const CATEGORIES = ['preventive', 'restorative', 'cosmetic', 'orthodontics', 'surgery', 'pediatric']
const BLOCK_TYPES = ['heading', 'paragraph', 'list', 'image', 'priceList', 'table']
const STATIC_HREFS = ['/booking', '/services', '/contact']
const PUBLISHED_AT = '2026-12-03'
const TOP_LEVEL_KEYS = ['slug', 'title', 'excerpt', 'metaDescription', 'category', 'publishedAt', 'coverImage', 'blocks']

const files = readdirSync(POSTS_DIR).filter((name) => name.endsWith('.json')).sort()

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim().length > 0
const hasThai = (value) => /[฀-๿]/.test(value)
const length = (value) => [...value].length

const unknownKeys = (object, allowed) => Object.keys(object).filter((key) => !allowed.includes(key))

// Returns every rule violation of one article as a readable line
const validatePost = (fileName, raw) => {
  const errors = []
  const fail = (where, message) => errors.push(`${where}: ${message}`)
  const fileSlug = fileName.replace(/\.json$/, '')

  if (/http/i.test(raw)) fail('file', 'contains the substring "http" (no external URLs allowed anywhere)')

  let post
  try {
    post = JSON.parse(raw)
  } catch (error) {
    return [`file: not valid JSON (${error.message})`]
  }
  if (!isObject(post)) return ['file: top level must be an object']

  const linkedBlogSlugs = new Set()

  const checkImageFile = (where, src) => {
    const match = /^img\/blog\/([a-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(src)
    if (!match) return fail(where, `src "${src}" must look like img/blog/<slug>/<file> with no leading slash`)
    if (match[1] !== fileSlug) fail(where, `src "${src}" points into another article's folder`)
    if (!existsSync(`${PUBLIC_DIR}${src}`)) fail(where, `image file "${src}" does not exist under frontend/public`)
  }

  const checkInline = (where, part) => {
    if (typeof part === 'string') {
      if (part.length === 0) fail(where, 'empty string in inline content')
      return
    }
    if (!isObject(part)) return fail(where, 'inline element must be a string or { text, bold?, href? }')
    const extra = unknownKeys(part, ['text', 'bold', 'href'])
    if (extra.length) fail(where, `inline element has unknown keys: ${extra.join(', ')}`)
    if (!isText(part.text)) fail(where, 'inline element needs a non-empty "text" string')
    if ('bold' in part && part.bold !== true) fail(where, '"bold" may only be true when present')
    if ('href' in part) {
      const { href } = part
      const blogMatch = typeof href === 'string' ? /^\/blog\/([a-z0-9-]+)$/.exec(href) : null
      if (blogMatch) {
        if (!SLUGS.includes(blogMatch[1])) fail(where, `href "${href}" is not one of the 12 article slugs`)
        else if (blogMatch[1] === fileSlug) fail(where, `href "${href}" links the article to itself`)
        else if (linkedBlogSlugs.has(href)) fail(where, `href "${href}" is linked more than once in this article`)
        else linkedBlogSlugs.add(href)
      } else if (!STATIC_HREFS.includes(href)) {
        fail(where, `href "${href}" is not allowed (use /blog/<slug>, /booking, /services or /contact)`)
      }
    }
  }

  const checkInlineArray = (where, content, { allowEmpty = false } = {}) => {
    if (!Array.isArray(content)) return fail(where, 'inline content must be an array')
    if (!allowEmpty && content.length === 0) fail(where, 'inline content must not be empty')
    content.forEach((part, index) => checkInline(`${where}[${index}]`, part))
  }

  // Top-level fields
  const extraKeys = unknownKeys(post, TOP_LEVEL_KEYS)
  if (extraKeys.length) fail('file', `unknown top-level keys: ${extraKeys.join(', ')}`)
  for (const key of TOP_LEVEL_KEYS) if (!(key in post)) fail(key, 'missing required field')

  if (post.slug !== fileSlug) fail('slug', `"${post.slug}" must equal the file name "${fileSlug}"`)
  const expected = EXPECTED[fileSlug]
  if (!expected) fail('file', `"${fileSlug}" is not one of the 12 article slugs`)
  if (expected && post.title !== expected.title) fail('title', `must be "${expected.title}", got "${post.title}"`)
  if (!isText(post.title)) fail('title', 'must be a non-empty string')
  if (!CATEGORIES.includes(post.category)) fail('category', `"${post.category}" is not one of ${CATEGORIES.join(', ')}`)
  else if (expected && post.category !== expected.category) fail('category', `must be "${expected.category}", got "${post.category}"`)
  if (post.publishedAt !== PUBLISHED_AT) fail('publishedAt', `must be "${PUBLISHED_AT}", got "${post.publishedAt}"`)

  if (!isText(post.excerpt)) fail('excerpt', 'must be a non-empty string')
  else if (length(post.excerpt) < 120 || length(post.excerpt) > 200) fail('excerpt', `must be 120-200 characters, is ${length(post.excerpt)}`)
  if (!isText(post.metaDescription)) fail('metaDescription', 'must be a non-empty string')
  else if (length(post.metaDescription) > 160) fail('metaDescription', `must be at most 160 characters, is ${length(post.metaDescription)}`)

  if (!isObject(post.coverImage)) fail('coverImage', 'must be an object { src, alt }')
  else {
    const extra = unknownKeys(post.coverImage, ['src', 'alt'])
    if (extra.length) fail('coverImage', `unknown keys: ${extra.join(', ')}`)
    if (!isText(post.coverImage.src)) fail('coverImage.src', 'must be a non-empty string')
    else checkImageFile('coverImage.src', post.coverImage.src)
    if (!isText(post.coverImage.alt)) fail('coverImage.alt', 'must be a non-empty string')
    else if (!hasThai(post.coverImage.alt)) fail('coverImage.alt', 'must be Thai text describing the image')
  }

  // Blocks
  if (!Array.isArray(post.blocks)) {
    fail('blocks', 'must be an array')
    return errors
  }
  if (post.blocks.length === 0) fail('blocks', 'must not be empty')

  let seenH2 = false
  post.blocks.forEach((block, index) => {
    const where = `blocks[${index}]`
    if (!isObject(block)) return fail(where, 'must be an object')
    if (!BLOCK_TYPES.includes(block.type)) return fail(where, `type "${block.type}" is not one of ${BLOCK_TYPES.join(', ')}`)
    const extra = (allowed) => {
      const unknown = unknownKeys(block, allowed)
      if (unknown.length) fail(where, `${block.type} block has unknown keys: ${unknown.join(', ')}`)
    }

    switch (block.type) {
      case 'heading':
        extra(['type', 'level', 'text'])
        if (block.level !== 2 && block.level !== 3) fail(where, `heading level must be 2 or 3, got ${block.level}`)
        if (!isText(block.text)) fail(where, 'heading needs non-empty "text"')
        if (block.level === 2) seenH2 = true
        if (block.level === 3 && !seenH2) fail(where, 'h3 appears before the first h2 (levels must nest)')
        if (index === 0 && block.text === post.title) fail(where, 'first block repeats the article title (the page renders it as h1)')
        break
      case 'paragraph':
        extra(['type', 'content'])
        checkInlineArray(`${where}.content`, block.content)
        break
      case 'list':
        extra(['type', 'ordered', 'items'])
        if (typeof block.ordered !== 'boolean') fail(where, '"ordered" must be true or false')
        if (!Array.isArray(block.items) || block.items.length === 0) fail(where, '"items" must be a non-empty array')
        else block.items.forEach((item, itemIndex) => checkInlineArray(`${where}.items[${itemIndex}]`, item))
        break
      case 'image':
        extra(['type', 'src', 'alt', 'caption'])
        if (!isText(block.src)) fail(where, 'image needs a "src" string')
        else {
          checkImageFile(`${where}.src`, block.src)
          if (index === 0 && post.coverImage?.src === block.src) fail(where, 'the cover image must not also be the first block')
        }
        if (!isText(block.alt)) fail(where, 'image needs a non-empty "alt"')
        else if (!hasThai(block.alt)) fail(where, 'image "alt" must be Thai text describing the image')
        if ('caption' in block && !isText(block.caption)) fail(where, '"caption" must be a non-empty string when present')
        break
      case 'priceList':
        extra(['type', 'items'])
        if (!Array.isArray(block.items) || block.items.length === 0) fail(where, '"items" must be a non-empty array')
        else {
          block.items.forEach((item, itemIndex) => {
            const itemWhere = `${where}.items[${itemIndex}]`
            if (!isObject(item)) return fail(itemWhere, 'must be { label, price }')
            const unknown = unknownKeys(item, ['label', 'price'])
            if (unknown.length) fail(itemWhere, `unknown keys: ${unknown.join(', ')}`)
            if (!isText(item.label)) fail(itemWhere, 'needs a non-empty "label"')
            if (!isText(item.price)) fail(itemWhere, 'needs a non-empty "price"')
          })
        }
        break
      case 'table': {
        extra(['type', 'headers', 'rows'])
        const headersOk = Array.isArray(block.headers) && block.headers.length > 0 && block.headers.every(isText)
        if (!headersOk) fail(where, '"headers" must be a non-empty array of non-empty strings')
        if (!Array.isArray(block.rows) || block.rows.length === 0) fail(where, '"rows" must be a non-empty array')
        else {
          block.rows.forEach((row, rowIndex) => {
            if (!Array.isArray(row) || !row.every((cell) => typeof cell === 'string')) fail(`${where}.rows[${rowIndex}]`, 'must be an array of strings')
            else if (headersOk && row.length !== block.headers.length) fail(`${where}.rows[${rowIndex}]`, `has ${row.length} cells but there are ${block.headers.length} headers`)
          })
        }
        break
      }
      default:
    }
  })

  return errors
}

describe('blog posts content', () => {
  it('contains all 12 article files and no others', () => {
    const present = files.map((name) => name.replace(/\.json$/, ''))
    const missing = SLUGS.filter((slug) => !present.includes(slug))
    const unexpected = present.filter((slug) => !SLUGS.includes(slug))
    expect({ missing, unexpected }).toEqual({ missing: [], unexpected: [] })
  })

  it('has unique slugs across files', () => {
    const slugs = files.map((name) => JSON.parse(readFileSync(`${POSTS_DIR}${name}`, 'utf8')).slug)
    const duplicates = slugs.filter((slug, index) => slugs.indexOf(slug) !== index)
    expect(duplicates).toEqual([])
  })

  it('has an up-to-date postIndex.json (run: npm run blog:index)', () => {
    const onDisk = readFileSync(fileURLToPath(new URL('./postIndex.json', import.meta.url)), 'utf8')
    expect(onDisk === serializeIndex(buildIndex()), 'postIndex.json is stale: run `npm run blog:index` and commit it').toBe(true)
  })

  it('has an up-to-date postIndex.en.json (run: npm run blog:index)', () => {
    const onDisk = readFileSync(fileURLToPath(new URL('./postIndex.en.json', import.meta.url)), 'utf8')
    expect(onDisk === serializeIndex(buildEnIndex()), 'postIndex.en.json is stale: run `npm run blog:index` and commit it').toBe(true)
  })

  it.each(files)('%s follows the content schema', (fileName) => {
    const errors = validatePost(fileName, readFileSync(`${POSTS_DIR}${fileName}`, 'utf8'))
    expect(errors, `${fileName} has ${errors.length} problem(s):\n  ${errors.join('\n  ')}\n`).toEqual([])
  })
})

describe('validatePost (self-check of the contract test)', () => {
  const valid = () => ({
    slug: 'scaling',
    title: 'การขูดหินปูน',
    excerpt: 'ก'.repeat(130),
    metaDescription: 'คำอธิบายสั้น',
    category: 'preventive',
    publishedAt: PUBLISHED_AT,
    coverImage: { src: 'img/blog/scaling/image1.jpg', alt: 'ภาพประกอบ' },
    blocks: [
      { type: 'heading', level: 2, text: 'หัวข้อ' },
      { type: 'paragraph', content: ['ข้อความ ', { text: 'ตัวหนา', bold: true }, ' ', { text: 'ฟันคุด', href: '/blog/wisdom-teeth' }] },
      { type: 'image', src: 'img/blog/scaling/image2.jpg', alt: 'ภาพขูดหินปูน' },
    ],
  })
  const run = (mutate) => {
    const post = valid()
    mutate(post)
    return validatePost('scaling.json', JSON.stringify(post)).join('\n')
  }
  const imagesExist = existsSync(`${PUBLIC_DIR}img/blog/scaling/image2.jpg`)

  it.runIf(imagesExist)('accepts a valid article', () => {
    expect(validatePost('scaling.json', JSON.stringify(valid()))).toEqual([])
  })

  it('rejects external URLs, bad hrefs, bad nesting and unknown block types', () => {
    expect(run((p) => { p.blocks[1].content.push({ text: 'x', href: 'https://a.example' }) })).toContain('"http"')
    expect(run((p) => { p.blocks[1].content.push({ text: 'x', href: '/blog/nope' }) })).toContain('not one of the 12 article slugs')
    expect(run((p) => { p.blocks[1].content.push({ text: 'x', href: '/blog/scaling' }) })).toContain('links the article to itself')
    expect(run((p) => { p.blocks[0] = { type: 'heading', level: 3, text: 'ย่อย' } })).toContain('h3 appears before the first h2')
    expect(run((p) => { p.blocks.push({ type: 'video' }) })).toContain('type "video"')
    expect(run((p) => { p.slug = 'other' })).toContain('must equal the file name')
    expect(run((p) => { p.blocks[2].src = 'img/blog/scaling/missing.jpg' })).toContain('does not exist')
  })
})

/**
 * Contract check for the English translations in ./posts-en. A translation has exactly the
 * shape of its Thai article: same keys, same block structure, same images and links; only
 * the human-readable strings differ. Any subset of the articles may be translated.
 */
const enFiles = existsSync(POSTS_EN_DIR) ? readdirSync(POSTS_EN_DIR).filter((name) => name.endsWith('.json')).sort() : []

const hrefsOf = (content) => (Array.isArray(content) ? content.filter(isObject).map((part) => part.href ?? null) : [])

const validateTranslation = (fileName, raw, thai) => {
  const errors = []
  const fail = (where, message) => errors.push(`${where}: ${message}`)

  if (/http/i.test(raw)) fail('file', 'contains the substring "http" (no external URLs allowed anywhere)')
  let post
  try {
    post = JSON.parse(raw)
  } catch (error) {
    return [`file: not valid JSON (${error.message})`]
  }
  if (!isObject(post)) return ['file: top level must be an object']

  const extraKeys = unknownKeys(post, TOP_LEVEL_KEYS)
  if (extraKeys.length) fail('file', `unknown top-level keys: ${extraKeys.join(', ')}`)
  for (const key of TOP_LEVEL_KEYS) if (!(key in post)) fail(key, 'missing required field')

  for (const key of ['slug', 'category', 'publishedAt']) {
    if (post[key] !== thai[key]) fail(key, `must equal the Thai article ("${thai[key]}"), got "${post[key]}"`)
  }
  for (const key of ['title', 'excerpt', 'metaDescription']) {
    if (!isText(post[key])) fail(key, 'must be a non-empty string')
    else if (hasThai(post[key])) fail(key, 'still contains Thai text')
  }
  if (!isObject(post.coverImage)) fail('coverImage', 'must be an object { src, alt }')
  else {
    if (post.coverImage.src !== thai.coverImage?.src) fail('coverImage.src', `must equal the Thai article ("${thai.coverImage?.src}")`)
    if (!isText(post.coverImage.alt)) fail('coverImage.alt', 'must be a non-empty string')
  }

  if (!Array.isArray(post.blocks)) {
    fail('blocks', 'must be an array')
    return errors
  }
  if (post.blocks.length !== thai.blocks.length) fail('blocks', `has ${post.blocks.length} blocks, the Thai article has ${thai.blocks.length}`)

  post.blocks.forEach((block, index) => {
    const where = `blocks[${index}]`
    const original = thai.blocks[index]
    if (!original) return
    if (!isObject(block) || block.type !== original.type) return fail(where, `type must be "${original.type}" like the Thai article`)
    const sameKeys = Object.keys(block).sort().join(',') === Object.keys(original).sort().join(',')
    if (!sameKeys) fail(where, `keys must match the Thai block (${Object.keys(original).join(', ')})`)

    switch (block.type) {
      case 'heading':
        if (block.level !== original.level) fail(where, `heading level must be ${original.level}`)
        if (!isText(block.text)) fail(where, 'heading needs non-empty "text"')
        else if (hasThai(block.text)) fail(where, 'heading still contains Thai text')
        break
      case 'paragraph':
        if (!Array.isArray(block.content) || block.content.length === 0) fail(where, 'paragraph needs non-empty "content"')
        else if (JSON.stringify(hrefsOf(block.content)) !== JSON.stringify(hrefsOf(original.content))) fail(where, 'links must match the Thai paragraph')
        break
      case 'list':
        if (block.ordered !== original.ordered) fail(where, `"ordered" must be ${original.ordered}`)
        if (!Array.isArray(block.items) || block.items.length !== original.items.length) fail(where, `must have ${original.items.length} items`)
        else if (JSON.stringify(block.items.map(hrefsOf)) !== JSON.stringify(original.items.map(hrefsOf))) fail(where, 'links must match the Thai list')
        break
      case 'image':
        if (block.src !== original.src) fail(where, `src must be "${original.src}"`)
        if (!isText(block.alt)) fail(where, 'image needs a non-empty "alt"')
        if ('caption' in block && !isText(block.caption)) fail(where, '"caption" must be a non-empty string when present')
        break
      case 'priceList':
        if (!Array.isArray(block.items) || block.items.length !== original.items.length) fail(where, `must have ${original.items.length} items`)
        else if (!block.items.every((item) => isObject(item) && isText(item.label) && isText(item.price))) fail(where, 'every item needs a "label" and a "price"')
        break
      case 'table':
        if (!Array.isArray(block.headers) || block.headers.length !== original.headers.length || !block.headers.every(isText)) {
          fail(where, `must have ${original.headers.length} non-empty headers`)
        }
        if (!Array.isArray(block.rows) || block.rows.length !== original.rows.length) fail(where, `must have ${original.rows.length} rows`)
        else block.rows.forEach((row, rowIndex) => {
          if (!Array.isArray(row) || row.length !== original.rows[rowIndex].length || !row.every((cell) => typeof cell === 'string')) {
            fail(`${where}.rows[${rowIndex}]`, `must be ${original.rows[rowIndex].length} strings`)
          }
        })
        break
      default:
    }
  })

  return errors
}

describe('blog posts content (English translations)', () => {
  it('only translates articles that exist in Thai', () => {
    const unexpected = enFiles.filter((name) => !files.includes(name))
    expect(unexpected).toEqual([])
  })

  it.each(enFiles.filter((name) => files.includes(name)))('posts-en/%s matches the Thai article', (fileName) => {
    const thai = JSON.parse(readFileSync(`${POSTS_DIR}${fileName}`, 'utf8'))
    const errors = validateTranslation(fileName, readFileSync(`${POSTS_EN_DIR}${fileName}`, 'utf8'), thai)
    expect(errors, `posts-en/${fileName} has ${errors.length} problem(s):\n  ${errors.join('\n  ')}\n`).toEqual([])
  })
})
