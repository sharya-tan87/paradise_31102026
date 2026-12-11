import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import { resetClinicSettingsCache, useToothNumbering } from '../utils/useClinicSettings'
import ClinicSettingsPanel from './ClinicSettingsPanel'

vi.mock('../services/api', () => ({
  getClinicSettings: vi.fn(),
  updateClinicSettings: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 'm1' })),
}))

const s = (key, options) => i18n.t(`serviceManagement.settings.${key}`, options)
const name = (system) => i18n.t(`toothNumbering.name.${system}`)
// By attribute, not role: the cards are hidden from the accessibility tree while the dialog is open
const card = (system) => waitFor(() => {
  const element = document.querySelector(`li[data-system="${system}"]`)
  expect(element).not.toBeNull()
  return element
})
const useButton = (system) => screen.getByRole('button', { name: s('useNamed', { system: name(system) }) })

// Another screen open at the same time, to prove a change reaches it
const OtherScreen = () => <p data-testid="other">{useToothNumbering().formatTeeth([19])}</p>

beforeEach(async () => {
  await i18n.changeLanguage('en')
  resetClinicSettingsCache()
  api.getClinicSettings.mockResolvedValue({ toothNumbering: 'universal' })
})
afterEach(() => vi.clearAllMocks())

describe('ClinicSettingsPanel for a manager', () => {
  it('explains the setting, marks the system in use and previews both', async () => {
    render(<ClinicSettingsPanel canEdit />)

    const universal = await card('universal')
    const fdi = await card('fdi')
    expect(screen.getByText(s('intro'))).toBeInTheDocument()
    expect(screen.getByText((text) => text.includes(s('scope')))).toBeInTheDocument()
    expect(universal).toHaveAttribute('aria-current', 'true')
    expect(within(universal).getByText(s('current'))).toBeInTheDocument()
    expect(fdi).not.toHaveAttribute('aria-current')
    // the same two teeth in each system
    expect(within(universal).getByText('Tooth 19 (Universal)')).toBeInTheDocument()
    expect(within(universal).getByText('Tooth 8 (Universal)')).toBeInTheDocument()
    expect(within(fdi).getByText('Tooth 36 (FDI)')).toBeInTheDocument()
    expect(within(fdi).getByText('Tooth 11 (FDI)')).toBeInTheDocument()
    // only the other system can be chosen
    expect(within(universal).queryByRole('button')).not.toBeInTheDocument()
  })

  it('asks for confirmation, saves, and switches every open screen', async () => {
    api.updateClinicSettings.mockResolvedValue({ toothNumbering: 'fdi' })
    render(<><ClinicSettingsPanel canEdit /><OtherScreen /></>)
    await card('fdi')
    expect(screen.getByTestId('other')).toHaveTextContent('19 (Universal)')

    fireEvent.click(useButton('fdi'))
    const dialog = await screen.findByRole('dialog')
    expect(api.updateClinicSettings).not.toHaveBeenCalled()
    expect(within(dialog).getByText(s('confirm.body', { from: name('universal'), to: name('fdi') }))).toBeInTheDocument()
    expect(within(dialog).getByText(/19 \(Universal\).*36 \(FDI\)/)).toBeInTheDocument()
    expect(within(dialog).getByText(s('confirm.records'))).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: s('confirm.action', { system: 'FDI' }) }))

    await waitFor(() => expect(api.updateClinicSettings).toHaveBeenCalledWith({ toothNumbering: 'fdi' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(s('success', { system: name('fdi') })))
    expect(await card('fdi')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByTestId('other')).toHaveTextContent('36 (FDI)')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('changes nothing when the confirmation is cancelled', async () => {
    render(<ClinicSettingsPanel canEdit />)
    await card('fdi')

    fireEvent.click(useButton('fdi'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('common.cancel') }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.updateClinicSettings).not.toHaveBeenCalled()
    expect(await card('universal')).toHaveAttribute('aria-current', 'true')
  })

  it('keeps the confirmation open with the error when saving fails', async () => {
    api.updateClinicSettings.mockRejectedValue({ message: 'Access denied' })
    render(<ClinicSettingsPanel canEdit />)
    await card('fdi')

    fireEvent.click(useButton('fdi'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: s('confirm.action', { system: 'FDI' }) }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Access denied')
    expect(await card('universal')).toHaveAttribute('aria-current', 'true')
  })

  it('offers a retry instead of a guess when the setting cannot be loaded', async () => {
    api.getClinicSettings.mockRejectedValue(new Error('offline'))
    render(<ClinicSettingsPanel canEdit />)

    expect(await screen.findByRole('alert')).toHaveTextContent(s('loadFailed'))
    expect(document.querySelector('li[data-system]')).toBeNull()
  })

  it('is in Thai on the Thai dashboard', async () => {
    await i18n.changeLanguage('th')
    render(<ClinicSettingsPanel canEdit />)
    expect(within(await card('fdi')).getByText('ซี่ 36 (FDI)')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ระบบเลขซี่ฟัน' })).toBeInTheDocument()
  })
})

describe('ClinicSettingsPanel for staff and dentists', () => {
  it('shows the system in use but no way to change it', async () => {
    api.getClinicSettings.mockResolvedValue({ toothNumbering: 'fdi' })
    render(<ClinicSettingsPanel canEdit={false} />)

    expect(await card('fdi')).toHaveAttribute('aria-current', 'true')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText(s('readOnly'))).toBeInTheDocument()
  })
})
