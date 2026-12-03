import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import BlogIndexPage from './BlogIndexPage'
import BlogPostPage from './BlogPostPage'

// Fixtures live here only; the real articles are not needed to test the pages
vi.mock('../content/blog', () => {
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
    ],
    veneers: [],
  }
  return {
    CATEGORIES: ['preventive', 'restorative', 'cosmetic', 'orthodontics', 'surgery', 'pediatric'],
    getAllPosts: () => metas,
    getPostMeta: (slug) => metas.find((post) => post.slug === slug) ?? null,
    getPostBySlug: async (slug) => (slug in bodies ? { ...metas.find((post) => post.slug === slug), blocks: bodies[slug] } : null),
    getRelatedPosts: (slug, count) => metas.filter((post) => post.slug !== slug).slice(0, count),
  }
})

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/blog/:slug" element={<BlogPostPage />} />
      </Routes>
    </MemoryRouter>
  )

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

  it('tells English visitors that articles are Thai only', async () => {
    await i18n.changeLanguage('en')
    renderAt('/blog')

    expect(screen.getByText(/written in Thai/)).toBeInTheDocument()
    await i18n.changeLanguage('th')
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
    expect(screen.getByRole('link', { name: 'จองคิวนัดหมาย' })).toHaveAttribute('href', '/booking')
    expect(screen.getByRole('link', { name: 'วีเนียร์' })).toBeInTheDocument()
    expect(document.title).toContain('การขูดหินปูน')
  })

  it('does not crash on an article with zero blocks', async () => {
    renderAt('/blog/veneers')

    expect(await screen.findByText('บทความนี้ยังไม่มีเนื้อหา')).toBeInTheDocument()
  })

  it('renders the not-found page for an unknown slug', async () => {
    renderAt('/blog/does-not-exist')

    await waitFor(() => expect(screen.getByText('404')).toBeInTheDocument())
  })
})
