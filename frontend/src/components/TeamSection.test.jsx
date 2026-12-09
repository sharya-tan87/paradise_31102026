import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { getPublicDentists } from '../services/api'
import TeamSection from './TeamSection'

vi.mock('../services/api', () => ({
  API_ORIGIN: 'http://api.test',
  getPublicDentists: vi.fn(),
}))

const DENTISTS = [
  {
    id: 'd1',
    firstName: 'Somchai',
    lastName: 'Prasert',
    role: 'manager',
    specializations: ['implantology', 'cosmetic_dentistry', 'orthodontics'],
    bio: 'Implant specialist with 15 years of experience.',
    bioTh: 'ผู้เชี่ยวชาญรากฟันเทียม ประสบการณ์ 15 ปี',
    imagePath: '/uploads/profiles/d1.webp',
  },
  {
    id: 'd2',
    firstName: 'Emily',
    lastName: 'Chen',
    role: 'dentist',
    specializations: [],
    bio: 'Gentle general dentistry.',
    bioTh: null,
    imagePath: null,
  },
]

const heading = () => i18n.t('about.team.title')

describe('TeamSection', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders the doctors returned by the API', async () => {
    getPublicDentists.mockResolvedValue(DENTISTS)

    render(<TeamSection variant="home" />)

    expect(await screen.findByRole('heading', { level: 3, name: 'Somchai Prasert' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Emily Chen' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)

    // Role label + at most two specializations
    expect(screen.getByText('Dentist, Clinic Manager · Implantology · Cosmetic Dentistry')).toBeInTheDocument()
    expect(screen.getByText('Dentist')).toBeInTheDocument()
    expect(screen.getByText('Implant specialist with 15 years of experience.')).toBeInTheDocument()

    // Uploaded photo is served from the API origin; no photo falls back to the placeholder
    expect(screen.getByRole('img', { name: 'Somchai Prasert' })).toHaveAttribute('src', 'http://api.test/uploads/profiles/d1.webp')
    expect(screen.queryByRole('img', { name: 'Emily Chen' })).not.toBeInTheDocument()
  })

  it('shows initials in the about variant when there is no photo', async () => {
    getPublicDentists.mockResolvedValue([DENTISTS[1]])

    render(<TeamSection variant="about" id="team" />)

    expect(await screen.findByText('EC')).toBeInTheDocument()
    expect(document.getElementById('team')).not.toBeNull()
  })

  it('shows a loading state until the API answers', async () => {
    let resolve
    getPublicDentists.mockReturnValue(new Promise((done) => { resolve = done }))

    render(<TeamSection />)

    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('about.team.loading'))
    expect(screen.getByRole('region', { name: heading() })).toHaveAttribute('aria-busy', 'true')

    resolve(DENTISTS)
    expect(await screen.findByText('Somchai Prasert')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('hides the whole section when the API returns no doctors', async () => {
    getPublicDentists.mockResolvedValue([])

    const { container } = render(<TeamSection />)

    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(screen.queryByText(heading())).not.toBeInTheDocument()
  })

  it('hides the whole section when the request fails', async () => {
    getPublicDentists.mockRejectedValue(new Error('Network Error'))

    const { container } = render(<TeamSection />)

    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('uses the Thai bio and labels in Thai, falling back to the English bio', async () => {
    await i18n.changeLanguage('th')
    getPublicDentists.mockResolvedValue(DENTISTS)

    render(<TeamSection />)

    expect(await screen.findByText('ผู้เชี่ยวชาญรากฟันเทียม ประสบการณ์ 15 ปี')).toBeInTheDocument()
    expect(screen.queryByText('Implant specialist with 15 years of experience.')).not.toBeInTheDocument()
    expect(screen.getByText('ทันตแพทย์ผู้จัดการคลินิก · รากฟันเทียม · ทันตกรรมเพื่อความงาม')).toBeInTheDocument()
    // No bioTh -> English bio is shown rather than nothing
    expect(screen.getByText('Gentle general dentistry.')).toBeInTheDocument()
  })
})
