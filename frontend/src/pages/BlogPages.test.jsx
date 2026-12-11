import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LanguageSync from '../components/LanguageSync'
import i18n from '../i18n'
import { localizePath } from '../seo/localePaths'
import BlogIndexPage from './BlogIndexPage'
import BlogPostPage from './BlogPostPage'

// Fixtures live here only; the real articles are not needed to test the pages. The real
// createBlogContent is used, so language selection and the Thai fallback are the shipped logic:
// "scaling" is translated, "veneers" and "dentures" are Thai only.
vi.mock('../content/blog', async (importOriginal) => {
  const actual = await importOriginal()
  const metas = [
    { slug: 'scaling', title: 'การขูดหินปูน', excerpt: 'สรุปเรื่องขูดหินปูน', metaDescription: 'ขูดหินปูน', category: 'preventive', publishedAt: '2026-12-03', coverImage: { src: 'img/blog/scaling/image1.jpg', alt: 'ภาพ' } },
    { slug: 'veneers', title: 'วีเนียร์', excerpt: 'สรุปเรื่องวีเนียร์', metaDescription: 'วีเนียร์', category: 'cosmetic', publishedAt: '2026-12-03', coverImage: null },
    { slug: 'dentures', title: 'ฟันปลอม', excerpt: 'สรุปเรื่องฟันปลอม', metaDescription: 'ฟันปลอม', category: 'restorative', publishedAt: '2026-12-03', coverImage: null },
  ]
  const bodies = {
    scaling: [
      { type: 'heading', level: 2, text: 'ขูดหินปูนคืออะไร' },
      { type: 'paragraph', content: ['เนื้อหา'] },
      { type: 'heading', level: 2, text: 'ขั้นตอน' },
      { type: 'heading', level: 2, text: 'คำถามที่พบบ่อย' },
      { type: 'heading', level: 3, text: 'ขูดหินปูนเจ็บไหม' },
      { type: 'paragraph', content: ['เจ็บเล็กน้อย'] },
    ],
    veneers: [],
    dentures: [{ type: 'paragraph', content: ['ฟันปลอม'] }],
  }
  const englishScaling = {
    slug: 'scaling',
    title: 'Dental Scaling',
    excerpt: 'Scaling summary',
    metaDescription: 'Scaling description',
    coverImage: { src: 'img/blog/scaling/image1.jpg', alt: 'Scaler' },
  }
  const englishBlocks = [
    { type: 'heading', level: 2, text: 'What is scaling?' },
    { type: 'paragraph', content: ['Content'] },
    { type: 'heading', level: 2, text: 'Steps' },
  ]
  const loader = (post) => async () => post
  return {
    ...actual,
    ...actual.createBlogContent({
      index: metas,
      enIndex: [englishScaling],
      loaders: Object.fromEntries(metas.map((meta) => [`./posts/${meta.slug}.json`, loader({ ...meta, blocks: bodies[meta.slug] })])),
      enLoaders: { './posts-en/scaling.json': loader({ ...metas[0], ...englishScaling, blocks: englishBlocks }) },
    }),
  }
})

// The page is opened at the URL of the current interface language, as a visitor would reach it
const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[localizePath(path, i18n.language)]}>
      <LanguageSync />
      <Routes>
        <Route path="/en?/blog" element={<BlogIndexPage />} />
        <Route path="/en?/blog/:slug" element={<BlogPostPage />} />
      </Routes>
    </MemoryRouter>
  )

const allJsonLd = () => [...document.head.querySelectorAll('script[type="application/ld+json"]')].map((script) => JSON.parse(script.textContent))
const articleJsonLd = () => allJsonLd().find((schema) => schema['@type'] === 'BlogPosting') ?? null
const robotsMeta = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

// Clicks the header's language toggle, a link to the page's URL in the other language (desktop and mobile render one each)
const clickLanguageToggle = (name) => fireEvent.click(screen.getAllByRole('link', { name })[0])

afterEach(async () => {
  await act(() => i18n.changeLanguage('th'))
})

describe('BlogIndexPage', () => {
  it('lists every article and filters by category through the query string', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog')

    expect(screen.getByRole('heading', { level: 1, name: 'บทความ' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'ทั้งหมด' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'ทันตกรรมเพื่อความงาม' }))

    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'วีเนียร์' })).toHaveAttribute('href', '/blog/veneers')
    expect(screen.getByRole('button', { name: 'ทันตกรรมเพื่อความงาม' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the empty state for a category without articles and offers a way back', () => {
    renderAt('/blog?category=pediatric')

    expect(screen.queryAllByRole('article')).toHaveLength(0)
    expect(screen.getByText('ยังไม่มีบทความในหมวดหมู่นี้')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ดูบทความทั้งหมด' }))
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('shows no Thai-only notice or badge in Thai', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog')

    expect(screen.queryByText(i18n.t('blog.thaiOnlyListNote'))).not.toBeInTheDocument()
    expect(screen.queryByText(i18n.t('blog.thaiOnlyBadge'))).not.toBeInTheDocument()
  })

  it('shows English articles in English and marks the ones that are Thai only', async () => {
    await i18n.changeLanguage('en')
    renderAt('/blog')

    expect(screen.getByRole('heading', { level: 1, name: 'Articles' })).toBeInTheDocument()
    const translated = screen.getByRole('link', { name: 'Dental Scaling' })
    expect(translated.closest('h3')).toHaveAttribute('lang', 'en')
    expect(screen.getByText('Scaling summary')).toHaveAttribute('lang', 'en')
    expect(screen.getByRole('link', { name: 'วีเนียร์' }).closest('h3')).toHaveAttribute('lang', 'th')
    expect(screen.getAllByText('Thai only')).toHaveLength(2)
    expect(within(translated.closest('article')).queryByText('Thai only')).not.toBeInTheDocument()
    expect(screen.getByText(/have not been translated into English yet/)).toBeInTheDocument()
  })

  it('hides the Thai-only notice when every visible article is translated', async () => {
    await i18n.changeLanguage('en')
    renderAt('/blog?category=preventive')

    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Dental Scaling' })).toBeInTheDocument()
    expect(screen.queryByText(/have not been translated into English yet/)).not.toBeInTheDocument()
  })

  it('switches the list language when the header toggle is clicked', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog')
    expect(screen.getByRole('link', { name: 'การขูดหินปูน' })).toBeInTheDocument()

    clickLanguageToggle(i18n.t('header.switchToEnglish'))

    expect(await screen.findByRole('link', { name: 'Dental Scaling' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'การขูดหินปูน' })).not.toBeInTheDocument()

    clickLanguageToggle(i18n.t('header.switchToThai'))

    expect(await screen.findByRole('link', { name: 'การขูดหินปูน' })).toBeInTheDocument()
  })

  it('uses the localized title and description and canonicalises every category view to /blog', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog?category=preventive')

    expect(document.title).toBe(i18n.t('pageMeta.blog.title'))
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute('content', i18n.t('pageMeta.blog.description'))
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/blog')
    expect(robotsMeta()).toBeUndefined()
  })
})

describe('BlogPostPage', () => {
  it('renders the article with breadcrumb, table of contents, booking call to action and related articles', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog/scaling')

    expect(screen.getByRole('heading', { level: 1, name: 'การขูดหินปูน' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'ขูดหินปูนคืออะไร' })).toBeInTheDocument()
    const breadcrumb = screen.getByRole('navigation', { name: 'เส้นทางนำทาง' })
    expect(within(breadcrumb).getByRole('link', { name: 'บทความ' })).toHaveAttribute('href', '/blog')
    expect(screen.getByText('3 ธันวาคม 2569')).toBeInTheDocument()
    expect(screen.getAllByRole('navigation', { name: 'สารบัญ' }).length).toBeGreaterThan(0)
    // The header's booking link uses the same label ("one booking term per language"), so look inside the article CTA
    expect(screen.getByRole('link', { name: 'วีเนียร์' })).toBeInTheDocument()
    expect(document.title).toBe('การขูดหินปูน แกลง ระยอง | พาราไดซ์ เด็นทัล คลินิก')
    // Next steps for the reader: booking and the services overview
    const cta = screen.getByRole('link', { name: 'ดูบริการทั้งหมด' }).closest('aside')
    expect(within(cta).getByRole('link', { name: i18n.t('blog.ctaButton') })).toHaveAttribute('href', '/booking')
    expect(within(cta).getByRole('link', { name: 'ดูบริการทั้งหมด' })).toHaveAttribute('href', '/services')
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/blog/scaling')
  })

  it('emits BlogPosting, BreadcrumbList and a FAQPage built from the visible FAQ once the body has loaded', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog/scaling')
    await screen.findByRole('heading', { level: 3, name: 'ขูดหินปูนเจ็บไหม' })

    await waitFor(() => expect(allJsonLd().map((schema) => schema['@type'])).toEqual(['BlogPosting', 'BreadcrumbList', 'FAQPage']))
    const [post, crumbs, faq] = allJsonLd()
    expect(post).toMatchObject({ url: 'https://paradisedental.com/blog/scaling', dateModified: '2026-12-03', author: { '@type': 'Organization' } })
    expect(crumbs.itemListElement.map((item) => item.name)).toEqual(['หน้าแรก', 'บทความ', 'การขูดหินปูน'])
    expect(faq.mainEntity).toEqual([
      { '@type': 'Question', name: 'ขูดหินปูนเจ็บไหม', acceptedAnswer: { '@type': 'Answer', text: 'เจ็บเล็กน้อย' } },
    ])
  })

  it('emits no FAQPage for an article without FAQ pairs', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog/dentures')
    await screen.findByText('ฟันปลอม', { selector: 'p' })

    expect(allJsonLd().map((schema) => schema['@type'])).toEqual(['BlogPosting', 'BreadcrumbList'])
  })

  it('does not crash on an article with zero blocks', async () => {
    renderAt('/blog/veneers')

    expect(await screen.findByText('บทความนี้ยังไม่มีเนื้อหา')).toBeInTheDocument()
  })

  it('renders the not-found page for an unknown slug', async () => {
    renderAt('/blog/does-not-exist')

    await waitFor(() => expect(screen.getByText('404')).toBeInTheDocument())
    expect(robotsMeta()).toBe('noindex, follow')
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(allJsonLd()).toEqual([])
  })

  it('renders a translated article in English with matching language metadata', async () => {
    await i18n.changeLanguage('en')
    renderAt('/blog/scaling')

    expect(screen.getByRole('heading', { level: 1, name: 'Dental Scaling' })).toHaveAttribute('lang', 'en')
    const heading = await screen.findByRole('heading', { level: 2, name: 'What is scaling?' })
    expect(heading.closest('[lang]')).toHaveAttribute('lang', 'en')
    expect(screen.getByText('3 December 2026')).toBeInTheDocument()
    expect(screen.getByText('1 min read')).toBeInTheDocument()
    expect(screen.queryByText(i18n.t('blog.thaiOnlyNote'))).not.toBeInTheDocument()
    expect(document.title).toBe('Dental Scaling in Klaeng, Rayong | Paradise Dental Clinic')
    expect(articleJsonLd()).toMatchObject({ headline: 'Dental Scaling', inLanguage: 'en' })
  })

  it('falls back to the Thai article in English mode and says so', async () => {
    await i18n.changeLanguage('en')
    renderAt('/blog/dentures')

    expect(screen.getByRole('heading', { level: 1, name: 'ฟันปลอม' })).toHaveAttribute('lang', 'th')
    expect(screen.getByText('This article is only available in Thai for now.')).toBeInTheDocument()
    expect(await screen.findByText('ฟันปลอม', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('ฟันปลอม', { selector: 'p' }).closest('[lang]')).toHaveAttribute('lang', 'th')
    expect(articleJsonLd()).toMatchObject({ headline: 'ฟันปลอม', inLanguage: 'th' })
    // Related cards follow the interface language: the translated article shows in English
    expect(screen.getByRole('link', { name: 'Dental Scaling' })).toBeInTheDocument()
  })

  it('re-fetches the article body in the new language when the toggle is clicked', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog/scaling')
    expect(await screen.findByRole('heading', { level: 2, name: 'ขูดหินปูนคืออะไร' })).toBeInTheDocument()
    expect(articleJsonLd()).toMatchObject({ inLanguage: 'th' })

    clickLanguageToggle(i18n.t('header.switchToEnglish'))

    expect(await screen.findByRole('heading', { level: 2, name: 'What is scaling?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Dental Scaling' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'ขูดหินปูนคืออะไร' })).not.toBeInTheDocument()
    await waitFor(() => expect(articleJsonLd()).toMatchObject({ inLanguage: 'en' }))

    clickLanguageToggle(i18n.t('header.switchToThai'))

    expect(await screen.findByRole('heading', { level: 2, name: 'ขูดหินปูนคืออะไร' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'การขูดหินปูน' })).toBeInTheDocument()
  })

  it('keeps the Thai body of an untranslated article when switching to English', async () => {
    await i18n.changeLanguage('th')
    renderAt('/blog/dentures')
    expect(await screen.findByText('ฟันปลอม', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByText('This article is only available in Thai for now.')).not.toBeInTheDocument()

    clickLanguageToggle(i18n.t('header.switchToEnglish'))

    expect(await screen.findByText('This article is only available in Thai for now.')).toBeInTheDocument()
    expect(screen.getByText('ฟันปลอม', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'ฟันปลอม' })).toBeInTheDocument()
  })
})
