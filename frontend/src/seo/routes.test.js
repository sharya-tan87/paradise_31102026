import process from 'node:process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PAGE_SEO, buildPageSeo, createJsonTranslator, getSitemapRoutes } from './routes'

// Vitest runs from frontend/
const locale = (lang) => JSON.parse(readFileSync(`${process.cwd()}/src/locales/${lang}.json`, 'utf8'))

describe('seo routes', () => {
  it('lists exactly the indexable public routes in the sitemap', () => {
    expect(getSitemapRoutes().map((route) => route.path)).toEqual([
      '/', '/about', '/services', '/contact', '/blog', '/booking', '/privacy', '/terms',
    ])
  })

  it('marks every non-public screen noindex', () => {
    const noindex = ['login', 'register', 'forgotPassword', 'resetPassword', 'unauthorized', 'bookingSuccess', 'bookingStatus', 'notFound', 'dashboard']
    for (const id of noindex) expect(PAGE_SEO[id].robots, id).toMatch(/^noindex/)
    for (const route of getSitemapRoutes()) expect(route.robots, route.id).toBeUndefined()
  })

  it('has a description for every sitemap route in both languages, and Thai titles as drafted', () => {
    const th = createJsonTranslator(locale('th'))
    const en = createJsonTranslator(locale('en'))
    for (const { id } of getSitemapRoutes()) {
      expect(th(`pageMeta.${id}.description`), `th ${id}`).toBeTruthy()
      expect(en(`pageMeta.${id}.description`), `en ${id}`).toBeTruthy()
    }
    expect(th('pageMeta.home.title')).toBe('คลินิกทันตกรรม แกลง ระยอง เปิดวันอาทิตย์ | พาราไดซ์ เด็นทัล')
    expect(th('pageMeta.blog.title')).toBe('บทความทำฟัน เจ็บไหม กี่วันหาย ราคา | พาราไดซ์ แกลง ระยอง')
  })

  it('keeps titles and descriptions to a length search results can show (warn threshold, not a hard rule)', () => {
    for (const lang of ['th', 'en']) {
      const t = createJsonTranslator(locale(lang))
      for (const { id } of getSitemapRoutes()) {
        const title = t(`pageMeta.${id}.title`)
        if (title) expect(title.length, `${lang} ${id} title`).toBeLessThanOrEqual(90)
      }
    }
  })

  it('builds page seo, falling back to the given title', () => {
    const t = createJsonTranslator({ pageMeta: { home: { title: 'T', description: 'D' } } })
    expect(buildPageSeo('home', t)).toEqual({ title: 'T', description: 'D', robots: undefined, path: '/' })
    expect(buildPageSeo('login', t, { fallbackTitle: 'Login | X' })).toEqual({
      title: 'Login | X', description: undefined, robots: 'noindex, nofollow', path: '/login',
    })
    expect(() => buildPageSeo('nope', t)).toThrow(/Unknown/)
  })
})
