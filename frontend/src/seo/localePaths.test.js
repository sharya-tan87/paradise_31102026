import { describe, expect, it } from 'vitest'
import { hasEnglishPrefix, isPublicPath, languageFromPath, localizePath, stripBase, stripLanguagePrefix } from './localePaths'

describe('localizePath', () => {
  it('keeps Thai at the root and puts English under /en', () => {
    expect(localizePath('/about', 'th')).toBe('/about')
    expect(localizePath('/about', 'en')).toBe('/en/about')
    expect(localizePath('/', 'en')).toBe('/en')
    expect(localizePath('/', 'th')).toBe('/')
    expect(localizePath('/blog/scaling', 'en')).toBe('/en/blog/scaling')
    expect(localizePath('/booking/status', 'en')).toBe('/en/booking/status')
  })

  it('treats en-GB like English and unknown tags like Thai', () => {
    expect(localizePath('/about', 'en-GB')).toBe('/en/about')
    expect(localizePath('/about', 'fr')).toBe('/about')
  })

  it('converts between languages without doubling the prefix', () => {
    expect(localizePath('/en/about', 'en')).toBe('/en/about')
    expect(localizePath('/en/about', 'th')).toBe('/about')
    expect(localizePath('/en', 'th')).toBe('/')
  })

  it('keeps the query string and hash', () => {
    expect(localizePath('/blog?category=surgery', 'en')).toBe('/en/blog?category=surgery')
    expect(localizePath('/booking/status?ref=REQ-1#top', 'en')).toBe('/en/booking/status?ref=REQ-1#top')
    expect(localizePath('/en/blog?category=surgery', 'th')).toBe('/blog?category=surgery')
  })

  it('leaves app routes, external links and anchors alone', () => {
    ;['/dashboard/staff', '/login', '/register', '/forgot-password', '/reset-password?token=x', '/unauthorized', '/something-unknown'].forEach((path) => {
      expect(localizePath(path, 'en'), path).toBe(path)
    })
    expect(localizePath('https://line.me/x', 'en')).toBe('https://line.me/x')
    expect(localizePath('//cdn.example/x', 'en')).toBe('//cdn.example/x')
    expect(localizePath('#list', 'en')).toBe('#list')
    expect(localizePath('tel:+66886651546', 'en')).toBe('tel:+66886651546')
  })
})

describe('languageFromPath', () => {
  it('reads the language a public URL asks for', () => {
    expect(languageFromPath('/')).toBe('th')
    expect(languageFromPath('/about')).toBe('th')
    expect(languageFromPath('/blog/scaling')).toBe('th')
    expect(languageFromPath('/en')).toBe('en')
    expect(languageFromPath('/en/')).toBe('en')
    expect(languageFromPath('/en/blog/scaling')).toBe('en')
  })

  it('does not decide for app routes and unknown paths (the stored preference applies)', () => {
    ;['/login', '/dashboard/admin', '/unauthorized', '/nope', '/endless'].forEach((path) => expect(languageFromPath(path), path).toBeNull())
  })

  it('treats /en/<anything> as English (it renders the English not-found page) but not /english', () => {
    expect(languageFromPath('/en/whatever')).toBe('en')
    expect(hasEnglishPrefix('/english')).toBe(false)
    expect(hasEnglishPrefix('/en')).toBe(true)
  })
})

describe('path helpers', () => {
  it('strips the language prefix', () => {
    expect(stripLanguagePrefix('/en/about?x=1')).toBe('/about?x=1')
    expect(stripLanguagePrefix('/en')).toBe('/')
    expect(stripLanguagePrefix('/about')).toBe('/about')
    expect(stripLanguagePrefix('/english')).toBe('/english')
  })

  it('knows which paths are public pages', () => {
    expect(isPublicPath('/privacy')).toBe(true)
    expect(isPublicPath('/en/blog/scaling')).toBe(true)
    expect(isPublicPath('/blog/a/b')).toBe(false)
    expect(isPublicPath('/dashboard')).toBe(false)
  })

  it('removes the deployment base', () => {
    expect(stripBase('/paradise_31102026/en/about', '/paradise_31102026/')).toBe('/en/about')
    expect(stripBase('/paradise_31102026', '/paradise_31102026/')).toBe('/')
    expect(stripBase('/paradise_31102026/', '/paradise_31102026/')).toBe('/')
    expect(stripBase('/about', '/')).toBe('/about')
  })
})
