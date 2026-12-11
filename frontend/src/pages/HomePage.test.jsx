import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import businessConfig from '../config/business'
import useSession from '../utils/useSession'
import th from '../locales/th.json'
import en from '../locales/en.json'
import * as api from '../services/api'
import { resetSiteContentCache } from '../utils/useSiteContent'
import HomePage from './HomePage'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  logout: vi.fn(),
  getPublicDentists: vi.fn().mockResolvedValue([]),
  getPublicSiteContent: vi.fn(),
}))

// What GET /site-content/public returns: published entries only, display fields only
const SITE_CONTENT = {
  promotions: [
    {
      id: 'p1', icon: 'shield', featured: false, badgeTh: 'Health Package', badgeEn: 'Health Package',
      titleTh: 'สายเคลียร์ช่องปาก (General)', titleEn: 'General Oral Health Care',
      itemsTh: 'ขูดหินปูน + ขัดฟัน + ตรวจสุขภาพ', itemsEn: 'Scaling + Polishing + Check-up',
      priceLabelTh: 'ราคาพิเศษ', priceLabelEn: 'Special Price', priceAmount: 2990,
      highlightTh: null, highlightEn: null, finePrintTh: null, finePrintEn: null,
    },
    {
      id: 'p2', icon: 'star', featured: true, badgeTh: 'New Smile Package', badgeEn: 'New Smile Package',
      titleTh: 'สายจัดฟัน (Orthodontics)', titleEn: 'Orthodontics (Braces)',
      itemsTh: 'ติดเครื่องมือครั้งแรก\nแถมฟรี! X-Ray + พิมพ์ปาก + ถ่ายรูป', itemsEn: 'Initial Braces Installation\nFree! X-Ray + Impression + Photos',
      priceLabelTh: 'เริ่มต้น', priceLabelEn: 'Starting from', priceAmount: 15990,
      highlightTh: null, highlightEn: null, finePrintTh: 'รับ 10 เคส/เดือน เท่านั้น', finePrintEn: 'Only 10 cases per month',
    },
    {
      // Thai only: the English page must fall back to these
      id: 'p3', icon: 'sparkles', featured: false, badgeTh: 'Bright Package', badgeEn: null,
      titleTh: 'สายขาวใส (Whitening)', titleEn: null, itemsTh: 'ฟอกสีฟัน (Cool Light/Zoom)', itemsEn: null,
      priceLabelTh: 'พิเศษ', priceLabelEn: null, priceAmount: null,
      highlightTh: 'ส่วนลดพิเศษ 20%', highlightEn: null, finePrintTh: 'ฟันขาวขึ้นทันทีหลังทำ', finePrintEn: '',
    },
  ],
  testimonials: [
    {
      id: 't1', authorNameTh: 'คุณสมหญิง', authorNameEn: 'Somying K.', serviceTh: 'จัดฟันแบบใส', serviceEn: 'Clear Aligners',
      quoteTh: 'หมอมือเบามาก ไม่เจ็บเลย', quoteEn: 'Very gentle dentist, no pain at all.', rating: 5,
    },
    {
      id: 't2', authorNameTh: 'คุณวิทยา', authorNameEn: 'Wittaya S.', serviceTh: 'รากฟันเทียม', serviceEn: 'Dental Implants',
      quoteTh: 'คลินิกสวยมาก ทันสมัย', quoteEn: 'Beautiful modern clinic.', rating: 4,
    },
    {
      id: 't3', authorNameTh: 'คุณนภัสสร', authorNameEn: null, serviceTh: null, serviceEn: null,
      quoteTh: 'บริการดีเยี่ยม', quoteEn: null, rating: null,
    },
  ],
}

const LOCALES = { th, en }
const LINE_URL = businessConfig.clinic.lineUrl

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <HomePage />
    </MemoryRouter>,
  )

const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj)
const hrefOf = (a) => a.getAttribute('href')
// Internal links follow the page language: /booking in Thai, /en/booking in English
const isBookingHref = (href) => href === '/booking' || href === '/en/booking'
const bookingLinksIn = (el) => within(el).queryAllByRole('link').filter((a) => isBookingHref(hrefOf(a)))
// The LINE link opens a new tab and says so to screen readers: its name is the label followed by "(opens in a new tab)"
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const lineLinkName = () =>
  new RegExp(`^${escapeRegExp(i18n.t('hero.cta_secondary'))}\\s*${escapeRegExp(i18n.t('contact.opens_new_tab'))}$`)

// A clinic-managed section (pricing, reviews) once its content has arrived from the API
const contentSection = async (key) => {
  const heading = await screen.findByRole('heading', { name: i18n.t(key) })
  const section = heading.closest('section')
  await waitFor(() => expect(section).toHaveAttribute('aria-busy', 'false'))
  return section
}

const flattenKeys = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flattenKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  )

describe('HomePage simplification', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue(null)
    resetSiteContentCache()
    api.getPublicSiteContent.mockResolvedValue(SITE_CONTENT)
  })

  afterEach(async () => {
    vi.clearAllMocks()
    await i18n.changeLanguage('th')
  })

  describe('hero', () => {
    // First test in the file: generous timeout, first render pays the module/i18n warm-up under full-suite load.
    it('secondary CTA is the LINE link, opening in a new tab', { timeout: 15000 }, () => {
      renderHome()
      const main = screen.getByRole('main')
      const line = within(main).getByRole('link', { name: lineLinkName() })

      expect(hrefOf(line)).toBe(LINE_URL)
      expect(line).toHaveAttribute('target', '_blank')
      expect(line.getAttribute('rel')).toMatch(/noopener/)
    })

    it('has a primary link to /booking and no hero link to /services as the secondary CTA', () => {
      renderHome()
      const hero = screen.getByRole('heading', { level: 1 }).closest('section')
      expect(hero).not.toBeNull()

      expect(bookingLinksIn(hero).length).toBeGreaterThanOrEqual(1)
      expect(within(hero).getByRole('link', { name: lineLinkName() })).not.toHaveAttribute('href', '/services')
    })

    it('shows the primary booking label', () => {
      renderHome()
      const hero = screen.getByRole('heading', { level: 1 }).closest('section')
      const primary = bookingLinksIn(hero)[0]
      expect(primary).toHaveTextContent(i18n.t('hero.cta_primary'))
    })
  })

  describe.each(['th', 'en'])('opening hours (%s)', (lng) => {
    it('shows an opening-hours line in the page body (not only the footer)', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const main = screen.getByRole('main')
      // Existing locale strings: footer.hours_weekday = "Tue-Sun: 10:00-20:00"
      expect(main).toHaveTextContent(i18n.t('footer.hours_weekday'))
    })
  })

  describe.each(['th', 'en'])('pricing packages from the API (%s)', (lng) => {
    it('shows one card per published promotion, in API order, each with one /booking link', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = await contentSection('pricing.title')
      const links = bookingLinksIn(section)
      expect(links).toHaveLength(3)
      links.forEach((a) => expect(a).toHaveTextContent(i18n.t('common.bookNow')))

      const cards = within(section).getAllByRole('article')
      expect(cards).toHaveLength(3)
      cards.forEach((card) => expect(bookingLinksIn(card)).toHaveLength(1))
      const titles = lng === 'th'
        ? ['สายเคลียร์ช่องปาก (General)', 'สายจัดฟัน (Orthodontics)', 'สายขาวใส (Whitening)']
        // The third promotion has no English text: the English page falls back to the Thai text
        : ['General Oral Health Care', 'Orthodontics (Braces)', 'สายขาวใส (Whitening)']
      expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent)).toEqual(titles)
    })

    it('shows badge, included items (one per line), price, highlight and fine print', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const [health, ortho, whitening] = within(await contentSection('pricing.title')).getAllByRole('article')
      const pick = (thai, english) => (lng === 'th' ? thai : english)

      expect(health).toHaveTextContent('Health Package')
      expect(health).toHaveTextContent(pick('ราคาพิเศษ', 'Special Price'))
      expect(health).toHaveTextContent('฿2,990')

      expect(within(ortho).getAllByRole('listitem').map((li) => li.textContent)).toEqual(
        pick(['ติดเครื่องมือครั้งแรก', 'แถมฟรี! X-Ray + พิมพ์ปาก + ถ่ายรูป'], ['Initial Braces Installation', 'Free! X-Ray + Impression + Photos']),
      )
      expect(ortho).toHaveTextContent('฿15,990')
      expect(ortho).toHaveTextContent(pick('รับ 10 เคส/เดือน เท่านั้น', 'Only 10 cases per month'))

      // No amount: the highlight takes the price slot, and nothing invents a ฿ figure
      expect(whitening).toHaveTextContent('ส่วนลดพิเศษ 20%')
      expect(whitening).toHaveTextContent('ฟันขาวขึ้นทันทีหลังทำ')
      expect(whitening.textContent).not.toContain('฿')
    })
  })

  describe('clinic-managed sections: empty, failed and loading states', () => {
    const headings = () => ({
      pricing: screen.queryByRole('heading', { name: i18n.t('pricing.title') }),
      reviews: screen.queryByRole('heading', { name: i18n.t('reviews.title') }),
    })
    // The request has settled once the skeleton (the only aria-busy sections of ours) is gone
    const settled = () => waitFor(() => {
      expect(api.getPublicSiteContent).toHaveBeenCalled()
      expect(document.querySelector('section[aria-labelledby$="-heading"][aria-busy="true"]')).toBeNull()
    })

    it('does not render the Pricing section when no promotion is published', async () => {
      api.getPublicSiteContent.mockResolvedValue({ ...SITE_CONTENT, promotions: [] })
      renderHome()
      await contentSection('reviews.title')
      expect(headings().pricing).toBeNull()
      expect(screen.queryByText('Health Package')).toBeNull()
    })

    it('does not render the Reviews section when no testimonial is published', async () => {
      api.getPublicSiteContent.mockResolvedValue({ ...SITE_CONTENT, testimonials: [] })
      renderHome()
      await contentSection('pricing.title')
      expect(headings().reviews).toBeNull()
    })

    it.each([
      ['the request fails', () => api.getPublicSiteContent.mockRejectedValue(new Error('Network Error'))],
      ['the response is not the expected shape', () => api.getPublicSiteContent.mockResolvedValue('<html>502</html>')],
      ['both lists are empty', () => api.getPublicSiteContent.mockResolvedValue({ promotions: [], testimonials: [] })],
    ])('hides both sections quietly when %s', async (_, arrange) => {
      arrange()
      renderHome()
      await settled()
      expect(headings()).toEqual({ pricing: null, reviews: null })
      expect(screen.queryByRole('alert')).toBeNull()
      // Nothing comes back from bundled copy
      expect(document.body.textContent).not.toMatch(/2,990|15,990|Health Package|คุณสมหญิง|Somying/)
    })

    it('reserves the space with a skeleton while loading, without any content', async () => {
      api.getPublicSiteContent.mockReturnValue(new Promise(() => {}))
      renderHome()
      const { pricing, reviews } = headings()
      ;[pricing, reviews].forEach((heading) => {
        const section = heading.closest('section')
        expect(section).toHaveAttribute('aria-busy', 'true')
        expect(section.querySelectorAll('.animate-pulse')).toHaveLength(3)
        expect(within(section).queryAllByRole('link')).toEqual([])
      })
    })

    it('asks the API once for both sections', async () => {
      renderHome()
      await contentSection('reviews.title')
      expect(api.getPublicSiteContent).toHaveBeenCalledTimes(1)
    })

    it('renders markup typed by staff as plain text, never as HTML', async () => {
      api.getPublicSiteContent.mockResolvedValue({
        promotions: [{ ...SITE_CONTENT.promotions[0], titleTh: '<img src=x onerror=alert(1)>', itemsTh: '<b>bold</b>' }],
        testimonials: [{ ...SITE_CONTENT.testimonials[0], quoteTh: '<script>alert(1)</script>' }],
      })
      renderHome()
      const pricing = await contentSection('pricing.title')
      const reviews = await contentSection('reviews.title')
      expect(pricing).toHaveTextContent('<img src=x onerror=alert(1)>')
      expect(pricing).toHaveTextContent('<b>bold</b>')
      expect(pricing.querySelector('img, b')).toBeNull()
      expect(reviews).toHaveTextContent('<script>alert(1)</script>')
      expect(reviews.querySelector('script')).toBeNull()
    })
  })

  describe('moved locale keys', () => {
    it.each(Object.keys(LOCALES))('%s keeps the section headings but no package or testimonial copy', (lng) => {
      const locale = LOCALES[lng]
      expect(Object.keys(locale.pricing).sort()).toEqual(['loading', 'subtitle', 'title'])
      ;['health', 'orthodontics', 'whitening'].forEach((pkg) => expect(get(locale, `pricing.${pkg}`)).toBeUndefined())
      expect(flattenKeys(locale.reviews).filter((key) => /review\d+/.test(key))).toEqual([])
      expect(typeof locale.reviews.title).toBe('string')
      expect(typeof locale.reviews.ratingLabel).toBe('string')
    })

    it.each(Object.keys(LOCALES))('%s has no price figure, discount or reviewer name left in the home-page copy', (lng) => {
      const blob = JSON.stringify([LOCALES[lng].pricing, LOCALES[lng].reviews])
      expect(blob).not.toMatch(/\d,\d{3}|\d,x{3}|20%|best\s*seller|Somying|คุณสมหญิง/i)
    })
  })

  describe.each(['th', 'en'])('reviews from the API (%s)', (lng) => {
    it('shows one card per published testimonial in the page language', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = await contentSection('reviews.title')
      const cards = within(section).getAllByRole('figure')
      expect(cards).toHaveLength(3)
      const pick = (thai, english) => (lng === 'th' ? thai : english)
      expect(cards[0]).toHaveTextContent(pick('คุณสมหญิง', 'Somying K.'))
      expect(cards[0]).toHaveTextContent(pick('จัดฟันแบบใส', 'Clear Aligners'))
      expect(cards[0]).toHaveTextContent(pick('หมอมือเบามาก ไม่เจ็บเลย', 'Very gentle dentist, no pain at all.'))
      // No English text: Thai fallback
      expect(cards[2]).toHaveTextContent('คุณนภัสสร')
    })

    it('exposes a text alternative for each star rating and shows no stars without a rating', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const cards = within(await contentSection('reviews.title')).getAllByRole('figure')

      expect(within(cards[0]).getByRole('img')).toHaveAccessibleName(i18n.t('reviews.ratingLabel', { rating: 5 }))
      expect(within(cards[1]).getByRole('img')).toHaveAccessibleName(i18n.t('reviews.ratingLabel', { rating: 4 }))
      expect(cards[1].querySelectorAll('svg')).toHaveLength(4)
      expect(within(cards[2]).queryByRole('img')).toBeNull()
      expect(cards[2].querySelectorAll('svg')).toHaveLength(0)
    })

    it('has no before/after block', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = await contentSection('reviews.title')
      expect(within(section).queryAllByRole('img').filter((img) => /before|after|ก่อน|หลัง/i.test(img.getAttribute('alt') || ''))).toEqual([])
    })
  })

  describe.each(['th', 'en'])('visual rules (%s)', (lng) => {
    it('renders no colour emoji', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      // (c) (r) (tm) match Extended_Pictographic but are text symbols, not colour emoji.
      const found = [...document.body.textContent.matchAll(/\p{Extended_Pictographic}/gu)]
        .map((m) => m[0])
        .filter((ch) => !'©®™'.includes(ch))
      expect(found).toEqual([])
    })

    it('uses no gradient classes or inline gradient styles', async () => {
      await i18n.changeLanguage(lng)
      const { container } = renderHome()
      const all = [...container.querySelectorAll('*')]
      const withClass = all.filter((el) => /(^|\s)bg-gradient-/.test(el.getAttribute('class') || ''))
      const withStyle = all.filter((el) => /gradient/i.test(el.getAttribute('style') || ''))
      expect(withClass.map((el) => el.getAttribute('class'))).toEqual([])
      expect(withStyle.map((el) => el.getAttribute('style'))).toEqual([])
    })
  })

  describe('sticky mobile booking bar', () => {
    // The bar has no landmark/role/name, so it is found as a bottom-anchored fixed/sticky ancestor of a /booking link
    // (the header is also fixed, but top-anchored).
    const findBar = () =>
      screen
        .getAllByRole('link')
        .filter((a) => isBookingHref(hrefOf(a)))
        .map((a) => a.closest('[class*="bottom-0"]'))
        .find((el) => el && /(^|\s)(fixed|sticky)(\s|$)/.test(el.getAttribute('class')))
      ?? null

    it('is rendered for a guest with a /booking link and a call link', () => {
      renderHome()
      const bar = findBar()
      expect(bar, 'a fixed/sticky element wrapping a /booking link').not.toBeNull()
      const links = within(bar).getAllByRole('link')
      expect(links.map(hrefOf)).toEqual([expect.stringMatching(/^(\/en)?\/booking$/), businessConfig.clinic.phoneHref])
    })

    it('has no link to the LINE URL', () => {
      renderHome()
      const bar = findBar()
      expect(bar).not.toBeNull()
      expect(within(bar).queryAllByRole('link').filter((a) => (hrefOf(a) || '').includes('line.me') || hrefOf(a) === LINE_URL)).toEqual([])
    })
  })
})

describe('locale parity', () => {
  it('th.json and en.json have identical key sets', () => {
    // No existing test covers this (searched src for locale imports in *.test.*).
    // English has i18next plural forms (_one/_other) that Thai, with a single plural category, does not; compare base keys.
    const base = (obj) => [...new Set(flattenKeys(obj).map((k) => k.replace(/_(zero|one|two|few|many|other)$/, '')))].sort()
    expect(base(en)).toEqual(base(th))
  })
})
