import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import MobileBookingBar, { BOOKING_CTA_ATTRIBUTE } from './MobileBookingBar'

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

  it('shows the booking link and a one-tap call link to guests', () => {
    renderBar()

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '/booking')
    expect(links[0]).toHaveTextContent(i18n.t('header.bookAppointment'))
    const call = screen.getByRole('link', { name: /088-665-1546/ })
    expect(call).toHaveAttribute('href', 'tel:+66886651546')
    expect(call.className).toMatch(/h-12 w-12/)
  })

  it('shows the booking link to patients', () => {
    useSession.mockReturnValue(PATIENT)
    renderBar()

    expect(screen.getByRole('link', { name: i18n.t('header.bookAppointment') })).toHaveAttribute('href', '/booking')
  })

  it('renders nothing for staff roles', () => {
    useSession.mockReturnValue(STAFF)
    const { container } = renderBar()

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })

  it('has no LINE link and nothing but the booking and call actions', () => {
    renderBar()

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/booking', 'tel:+66886651546'])
    expect(hrefs.some((h) => /line\.me|lin\.ee/i.test(h))).toBe(false)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  describe('while the page shows its own booking button', () => {
    // Minimal IntersectionObserver: the test decides what is on screen
    let observers
    class FakeIntersectionObserver {
      constructor(callback) {
        this.callback = callback
        this.targets = []
        observers.push(this)
      }
      observe(target) { this.targets.push(target) }
      disconnect() { this.targets = [] }
      emit(isIntersecting) {
        act(() => this.callback(this.targets.map((target) => ({ target, isIntersecting }))))
      }
    }

    const renderWithHeroCta = () =>
      render(
        <MemoryRouter initialEntries={['/']}>
          <main><a href="/booking" {...{ [BOOKING_CTA_ATTRIBUTE]: '' }}>hero cta</a></main>
          <MobileBookingBar />
        </MemoryRouter>,
      )

    beforeEach(() => {
      observers = []
      vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('hides the bar while the hero button is on screen and shows it once it scrolls away', () => {
      renderWithHeroCta()
      const bar = screen.getByTestId('mobile-booking-bar')
      expect(observers).toHaveLength(1)
      expect(observers[0].targets).toContain(screen.getByText('hero cta'))

      observers[0].emit(true)
      expect(bar).toHaveClass('invisible', 'translate-y-full')

      observers[0].emit(false)
      expect(bar).toHaveClass('visible', 'translate-y-0')
      expect(bar).not.toHaveClass('invisible')
    })

    it('starts hidden, so the server render and the first client render agree and nothing flashes', () => {
      // Before the observer reports, the bar is in its hidden state
      renderWithHeroCta()
      expect(screen.getByTestId('mobile-booking-bar')).toHaveClass('invisible')
    })

    it('shows the bar on pages without a marked booking button once measured', () => {
      renderBar()
      const bar = screen.getByTestId('mobile-booking-bar')
      expect(bar).toHaveClass('invisible')
      // Only the bar itself is observed; its first report says no booking button is on screen
      expect(observers[0].targets).toEqual([bar])
      observers[0].emit(true)
      expect(bar).toHaveClass('visible')
    })
  })

  it('is shown when the browser has no IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    render(
      <MemoryRouter initialEntries={['/']}>
        <a href="/booking" {...{ [BOOKING_CTA_ATTRIBUTE]: '' }}>hero cta</a>
        <MobileBookingBar />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('mobile-booking-bar')).toHaveClass('visible')
    vi.unstubAllGlobals()
  })
})
