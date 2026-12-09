import { act, render } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import usePageTitle, { formatPageTitle } from './usePageTitle'

const AboutTitle = () => {
  const { t } = useTranslation()
  usePageTitle(t('header.about'))
  return null
}

describe('usePageTitle', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    document.title = 'Paradise Dental Clinic - Caring Smiles, Modern Excellence'
  })
  afterEach(() => {
    document.title = ''
  })

  it('formats "<page> | clinic name" and falls back to the clinic name alone', () => {
    expect(formatPageTitle('Services')).toBe('Services | Paradise Dental Clinic')
    expect(formatPageTitle('')).toBe('Paradise Dental Clinic')
  })

  it('sets the translated title, follows a language change and restores the previous title on unmount', async () => {
    const { unmount } = render(<AboutTitle />)
    expect(document.title).toBe('About Us | Paradise Dental Clinic')

    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(document.title).toBe('เกี่ยวกับเรา | Paradise Dental Clinic')

    unmount()
    expect(document.title).toBe('Paradise Dental Clinic - Caring Smiles, Modern Excellence')
  })
})
