import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A page load: i18n.js is evaluated afresh and reads the address and the stored choice.
const loadFresh = async (path) => {
  window.history.replaceState({}, '', `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`)
  vi.resetModules()
  // i18next itself is a singleton that survives resetModules: give each "page load" its own instance,
  // as a real reload would, so listeners of an earlier load are gone
  vi.doMock('i18next', async () => ({ default: (await vi.importActual('i18next')).default.createInstance() }))
  return import('./i18n')
}

describe('language after a reload', () => {
  beforeEach(() => localStorage.removeItem('language'))
  afterEach(() => {
    localStorage.removeItem('language')
    window.history.replaceState({}, '', '/')
    vi.doUnmock('i18next')
  })

  it('opens the patient portal in the stored choice and sets <html lang>', async () => {
    localStorage.setItem('language', 'en')
    const { default: i18n, enterDashboardArea } = await loadFresh('/dashboard/patient')

    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    enterDashboardArea('patient')
    expect(i18n.language).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
  })

  it('defaults to Thai when nothing is stored', async () => {
    const { default: i18n } = await loadFresh('/dashboard/patient')
    expect(i18n.language).toBe('th')
    expect(document.documentElement.lang).toBe('th')
  })

  it('keeps a choice made in the portal for the next load', async () => {
    const first = await loadFresh('/dashboard/patient')
    first.registerLocale('en', 'public', {})
    first.registerLocale('en', 'dashboard', {})
    first.enterDashboardArea('patient')
    await first.switchLanguage('en', ['public', 'dashboard'])
    expect(localStorage.getItem('language')).toBe('en')

    const second = await loadFresh('/dashboard/patient')
    expect(second.default.language).toBe('en')
  })

  it('shows staff Thai on a reload of /dashboard without overwriting an English stored choice', async () => {
    localStorage.setItem('language', 'en')
    const { default: i18n, enterDashboardArea, registerLocale, getPublicLanguage, leaveThaiOnlyArea } = await loadFresh('/dashboard/staff')
    registerLocale('th', 'public', {})
    registerLocale('th', 'dashboard', {})

    enterDashboardArea('staff')
    expect(i18n.language).toBe('th')
    expect(document.documentElement.lang).toBe('th')
    expect(localStorage.getItem('language')).toBe('en')
    expect(getPublicLanguage()).toBe('en')

    leaveThaiOnlyArea()
    expect(i18n.language).toBe('en')
  })
})
