import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import businessConfig from '../config/business'
import useSession from '../utils/useSession'
import th from '../locales/th.json'
import en from '../locales/en.json'
import HomePage from './HomePage'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  logout: vi.fn(),
  getPublicDentists: vi.fn().mockResolvedValue([]),
}))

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
const bookingLinksIn = (el) => within(el).queryAllByRole('link').filter((a) => hrefOf(a) === '/booking')

// Sections have no accessible handle (no aria-labelledby / landmark name), so find them from their heading.
const sectionByHeading = (key) => {
  const heading = screen.getByRole('heading', { name: i18n.t(key) })
  const section = heading.closest('section')
  expect(section, `heading "${key}" must sit inside a <section>`).not.toBeNull()
  return section
}

// Walk up from a node to the largest ancestor (inside `root`) that still contains exactly one of `marker` hits.
const cardAround = (node, root, hitsIn) => {
  let card = node
  while (card.parentElement && card.parentElement !== root && hitsIn(card.parentElement).length === 1) {
    card = card.parentElement
  }
  return card
}

const flattenKeys = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flattenKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  )

describe('HomePage simplification', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue(null)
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
      const line = within(main).getByRole('link', { name: i18n.t('hero.cta_secondary') })

      expect(hrefOf(line)).toBe(LINE_URL)
      expect(line).toHaveAttribute('target', '_blank')
      expect(line.getAttribute('rel')).toMatch(/noopener/)
    })

    it('has a primary link to /booking and no hero link to /services as the secondary CTA', () => {
      renderHome()
      const hero = screen.getByRole('heading', { level: 1 }).closest('section')
      expect(hero).not.toBeNull()

      expect(bookingLinksIn(hero).length).toBeGreaterThanOrEqual(1)
      expect(within(hero).getByRole('link', { name: i18n.t('hero.cta_secondary') })).not.toHaveAttribute('href', '/services')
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

  describe.each(['th', 'en'])('pricing (%s)', (lng) => {
    it('has exactly three package cards, each with one /booking link and the same label', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = sectionByHeading('pricing.title')
      const links = bookingLinksIn(section)
      expect(links).toHaveLength(3)

      const cards = links.map((a) => cardAround(a, section, bookingLinksIn))
      expect(new Set(cards).size).toBe(3)
      cards.forEach((card) => expect(bookingLinksIn(card)).toHaveLength(1))

      links.forEach((a) => expect(a).toHaveTextContent(i18n.t('common.bookNow')))
      expect(new Set(links.map((a) => a.textContent.trim())).size).toBe(1)

      // Each card carries its own package title
      ;['health', 'orthodontics', 'whitening'].forEach((pkg, i) => {
        expect(cards[i]).toHaveTextContent(i18n.t(`pricing.${pkg}.title`))
      })
    })

    it('has no "Best Seller" text and no 3,xxx placeholder', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const text = document.body.textContent
      expect(text).not.toMatch(/best\s*seller/i)
      expect(text).not.toMatch(/\d,x{3}/i)
    })
  })

  describe('pricing locale keys', () => {
    it.each(Object.keys(LOCALES))('%s no longer defines pricing.*.bookingNote or pricing.orthodontics.subtitle', (lng) => {
      const keys = flattenKeys(LOCALES[lng].pricing)
      expect(keys.filter((k) => k.endsWith('.bookingNote'))).toEqual([])
      expect(get(LOCALES[lng], 'pricing.orthodontics.subtitle')).toBeUndefined()
    })

    it.each(Object.keys(LOCALES))('%s has no 3,xxx placeholder or Best Seller string anywhere in pricing', (lng) => {
      const blob = JSON.stringify(LOCALES[lng].pricing)
      expect(blob).not.toMatch(/\d,x{3}/i)
      expect(blob).not.toMatch(/best\s*seller/i)
    })
  })

  describe.each(['th', 'en'])('reviews (%s)', (lng) => {
    const nameKeys = [1, 2, 3, 4, 5].map((n) => `reviews.testimonials.review${n}.name`)

    it('shows exactly three review cards', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = sectionByHeading('reviews.title')
      const shown = nameKeys.map((k) => i18n.t(k)).filter((name) => within(section).queryAllByText(name).length > 0)
      expect(shown).toHaveLength(3)
    })

    it('has no before/after block', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = sectionByHeading('reviews.title')
      const text = section.textContent
      if (lng === 'th') {
        expect(text).not.toMatch(/ก่อน|หลัง/)
      } else {
        expect(text).not.toMatch(/\b(before|after)\b/i)
      }
      expect(within(section).queryAllByRole('img').filter((img) => /before|after|ก่อน|หลัง/i.test(img.getAttribute('alt') || ''))).toEqual([])
    })

    it('exposes a text alternative for each star rating', async () => {
      await i18n.changeLanguage(lng)
      renderHome()
      const section = sectionByHeading('reviews.title')
      const shown = nameKeys.map((k) => i18n.t(k)).filter((name) => within(section).queryAllByText(name).length > 0)
      expect(shown.length).toBeGreaterThan(0)

      shown.forEach((name) => {
        const nameNode = within(section).getByText(name)
        // A card = the ancestor that holds this reviewer but no other reviewer
        const othersIn = (el) => shown.filter((n) => within(el).queryAllByText(n).length > 0)
        let card = nameNode
        while (card.parentElement && card.parentElement !== section && othersIn(card.parentElement).length === 1) {
          card = card.parentElement
        }
        const alternatives = [
          ...card.querySelectorAll('[role="img"][aria-label]'),
          ...card.querySelectorAll('.sr-only'),
          ...card.querySelectorAll('svg > title'),
        ].map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim())
        expect(alternatives.some((s) => /5/.test(s)), `${name}: card needs a rating text alternative mentioning the score`).toBe(true)
      })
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
        .filter((a) => hrefOf(a) === '/booking')
        .map((a) => a.closest('[class*="bottom-0"]'))
        .find((el) => el && /(^|\s)(fixed|sticky)(\s|$)/.test(el.getAttribute('class')))
      ?? null

    it('is rendered for a guest with exactly one link, to /booking', () => {
      renderHome()
      const bar = findBar()
      expect(bar, 'a fixed/sticky element wrapping a /booking link').not.toBeNull()
      const links = within(bar).getAllByRole('link')
      expect(links).toHaveLength(1)
      expect(hrefOf(links[0])).toBe('/booking')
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
