import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import MobileBookingBar from './MobileBookingBar'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))

const STAFF = { accessToken: 'tok', username: 'dr.somchai', role: 'admin' }
const PATIENT = { accessToken: 'tok', username: 'patient.anan', role: 'patient' }

const renderBar = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <MobileBookingBar />
    </MemoryRouter>,
  )

describe('MobileBookingBar', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue(null)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows a single booking link to guests', () => {
    renderBar()

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/booking')
    expect(links[0]).toHaveTextContent(i18n.t('header.bookAppointment'))
  })

  it('shows the booking link to patients', () => {
    useSession.mockReturnValue(PATIENT)
    renderBar()

    expect(screen.getByRole('link')).toHaveAttribute('href', '/booking')
  })

  it('renders nothing for staff roles', () => {
    useSession.mockReturnValue(STAFF)
    const { container } = renderBar()

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })

  it('has no LINE link and nothing but the booking action', () => {
    renderBar()

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/booking'])
    expect(hrefs.some((h) => /line\.me|lin\.ee/i.test(h))).toBe(false)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
