import process from 'node:process'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import businessConfig from '../config/business'
import { getPublicServices } from '../services/api'
import useSession from '../utils/useSession'
import ContactPage from './ContactPage'
import HomePage from './HomePage'
import LoginPage from './LoginPage'
import NotFoundPage from './NotFoundPage'
import ServicesPage from './ServicesPage'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicDentists: vi.fn().mockResolvedValue([]),
  getPublicServices: vi.fn(),
}))

const renderAt = (path, element) => render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>)
const head = (selector) => document.head.querySelector(selector)
// Headings of the page body; the shared footer has its own
const levels = (container) => [...container.querySelector('main').querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1]))

beforeEach(async () => {
  useSession.mockReturnValue(null)
  await i18n.changeLanguage('th')
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('public page head metadata', () => {
  it('gives the home page its own title, description and canonical', () => {
    renderAt('/', <HomePage />)

    expect(document.title).toBe('คลินิกทันตกรรม แกลง ระยอง เปิดวันอาทิตย์ | พาราไดซ์ เด็นทัล')
    expect(head('meta[name="description"]').getAttribute('content')).toContain('รับสิทธิประกันสังคม')
    expect(head('link[rel="canonical"]')).toHaveAttribute('href', 'https://paradisedental.com/')
    expect(head('meta[name="robots"]')).toBeNull()
  })

  it('uses the English wording when the language is English', async () => {
    await i18n.changeLanguage('en')
    renderAt('/contact', <ContactPage />)

    expect(document.title).toBe(i18n.t('pageMeta.contact.title'))
    expect(document.title).toMatch(/Klaeng/)
    expect(head('meta[property="og:locale"]')).toHaveAttribute('content', 'en_US')
  })

  it.each([
    ['not found', <NotFoundPage />, 'noindex, follow'],
    ['login', <LoginPage />, 'noindex, nofollow'],
  ])('marks the %s page noindex and gives it no canonical', (_name, element, robots) => {
    renderAt('/x', element)

    expect(head('meta[name="robots"]')).toHaveAttribute('content', robots)
    expect(head('link[rel="canonical"]')).toBeNull()
  })
})

describe('ContactPage', () => {
  it('has H1 then H2 sections (no H3), an international tel link and a directions link from the business config', () => {
    const { container } = renderAt('/contact', <ContactPage />)

    expect(levels(container)).toEqual([1, 2, 2, 2])
    const directions = screen.getByRole('link', { name: /Google Maps/ })
    expect(directions).toHaveAttribute('href', businessConfig.clinic.directionsUrl)
    expect(directions).toHaveAttribute('target', '_blank')
    expect(directions).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(container.querySelector('a[href="tel:+66886651546"]')).not.toBeNull()
  })

  it('declares the size of the hero art and serves WebP', () => {
    const { container } = renderAt('/contact', <ContactPage />)
    const art = container.querySelector('img[src$="paradise-contact.webp"]')

    expect(art).toHaveAttribute('width', '1000')
    expect(art).toHaveAttribute('height', '1000')
  })
})

describe('ServicesPage', () => {
  const services = [
    { id: '1', name: 'Teeth Cleaning', nameTh: 'ขูดหินปูน', category: 'preventive', description: 'd1', descriptionTh: 'คำอธิบาย 1' },
    { id: '2', name: 'Root Canal Treatment', nameTh: 'รักษารากฟัน', category: 'surgical', description: 'd2', descriptionTh: 'คำอธิบาย 2' },
    { id: '3', name: 'Dental Implant', nameTh: 'รากฟันเทียม', category: 'surgical', description: 'd3', descriptionTh: 'คำอธิบาย 3' },
  ]

  it('links only the services that have an article, with an accessible name and a visible "Learn more"', async () => {
    getPublicServices.mockResolvedValue(services)
    const { container } = renderAt('/services', <ServicesPage />)

    const scaling = await screen.findByRole('link', { name: 'อ่านเพิ่มเติม: ขูดหินปูน' })
    expect(scaling).toHaveAttribute('href', '/blog/scaling')
    expect(scaling).toHaveTextContent('อ่านเพิ่มเติม')
    expect(screen.getByRole('link', { name: 'อ่านเพิ่มเติม: รากฟันเทียม' })).toHaveAttribute('href', '/blog/dental-implants')
    expect(screen.queryByRole('link', { name: /รักษารากฟัน/ })).toBeNull()
    expect(container.querySelectorAll('a[href^="/blog/"]')).toHaveLength(2)
  })

  it('has H1, an H2 for the list and H3 per card; hero art is WebP with intrinsic size', async () => {
    getPublicServices.mockResolvedValue(services)
    const { container } = renderAt('/services', <ServicesPage />)
    await screen.findByRole('heading', { level: 3, name: 'ขูดหินปูน' })

    expect(levels(container)).toEqual([1, 2, 3, 3, 3])
    const art = container.querySelector('img[src$="paradise-service.webp"]')
    expect(art).toHaveAttribute('width', '1000')
    expect(art).toHaveAttribute('height', '1000')
  })

  it('links the fallback cards that name one treatment when the API fails', async () => {
    getPublicServices.mockRejectedValue(new Error('offline'))
    renderAt('/services', <ServicesPage />)

    expect(await screen.findByRole('link', { name: /อ่านเพิ่มเติม: จัดฟัน/ })).toHaveAttribute('href', '/blog/orthodontics')
    expect(screen.getByRole('link', { name: /อ่านเพิ่มเติม: รากฟันเทียม/ })).toHaveAttribute('href', '/blog/dental-implants')
    expect(screen.queryByRole('link', { name: /อ่านเพิ่มเติม: ทันตกรรมทั่วไป/ })).toBeNull()
  })
})

describe('HomePage', () => {
  it('prioritises the hero image and links the orthodontics card to its article', () => {
    const { container } = renderAt('/', <HomePage />)

    const hero = container.querySelector('img[src$="paradise-mascot.webp"]')
    expect(hero).toHaveAttribute('fetchpriority', 'high')
    expect(hero).toHaveAttribute('loading', 'eager')
    expect(hero).toHaveAttribute('width', '1000')
    expect(hero).toHaveAttribute('height', '1000')

    const card = screen.getByRole('link', { name: /อ่านเพิ่มเติม: จัดฟัน/ })
    expect(card).toHaveAttribute('href', '/blog/orthodontics')
    expect(within(card.closest('div.relative')).getByRole('heading', { level: 3 })).toBeInTheDocument()
    // The other home cards name several treatments, so they stay plain
    expect(container.querySelectorAll('a[href^="/blog/"]')).toHaveLength(1)
  })

  it('declares the logo size in the header and footer', () => {
    const { container } = renderAt('/', <HomePage />)
    const logos = [...container.querySelectorAll('img[src$="paradise-logo.png"]')]

    expect(logos.length).toBeGreaterThanOrEqual(2)
    for (const logo of logos) {
      expect(logo).toHaveAttribute('width', '500')
      expect(logo).toHaveAttribute('height', '167')
    }
  })
})

describe('GitHub Pages 404 fallback', () => {
  it('is Thai, noindex and documents the hardcoded prefix', async () => {
    const { readFileSync } = await import('node:fs')
    const html = readFileSync(`${process.cwd()}/public/404.html`, 'utf8')

    expect(html).toContain('<html lang="th">')
    expect(html).toContain('name="robots" content="noindex"')
    expect(html).toContain('pathSegmentsToKeep = 1')
  })
})
