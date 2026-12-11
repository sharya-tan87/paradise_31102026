import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PromotionsSection, ReviewsSection } from '../components/HomeSiteContent'
import TeamSection from '../components/TeamSection'
import i18n from '../i18n'
import { getPublicDentists, getPublicSiteContent } from '../services/api'
import { resetSiteContentCache } from '../utils/useSiteContent'
import { setSiteSnapshotForTests } from './siteSnapshot'

vi.mock('../services/api', () => ({
  API_ORIGIN: 'http://api.test',
  getPublicDentists: vi.fn(),
  getPublicSiteContent: vi.fn(),
}))

const dentist = (id, firstName) => ({ id, firstName, lastName: 'Snap', role: 'dentist', specializations: [], bio: `Bio ${firstName}`, bioTh: null, imagePath: null })
const promotion = (id, title) => ({ id, icon: 'star', featured: false, titleTh: title, titleEn: title, itemsTh: 'รายการ', itemsEn: 'Item', priceAmount: 2990 })
const review = (id, quote) => ({ id, authorNameTh: 'คุณ A', authorNameEn: 'A.', quoteTh: quote, quoteEn: quote, rating: 5 })

const SNAPSHOT = {
  dentists: [dentist('s1', 'Snapshot')],
  promotions: [promotion('p1', 'Snapshot package')],
  testimonials: [review('r1', 'Snapshot review')],
}

const Sections = () => (
  <MemoryRouter>
    <TeamSection variant="home" />
    <PromotionsSection />
    <ReviewsSection />
  </MemoryRouter>
)

const live = {
  dentists: [dentist('l1', 'Live')],
  content: { promotions: [promotion('p2', 'Live package')], testimonials: [review('r2', 'Live review')] },
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  resetSiteContentCache()
})

afterEach(() => {
  setSiteSnapshotForTests()
  vi.clearAllMocks()
})

describe('with a build-time snapshot', () => {
  beforeEach(() => setSiteSnapshotForTests(SNAPSHOT))

  it('shows the snapshot on the first render (no skeleton), then the live data once the API answers', async () => {
    getPublicDentists.mockResolvedValue(live.dentists)
    getPublicSiteContent.mockResolvedValue(live.content)
    const { container } = render(<Sections />)

    // Synchronously, before any request has resolved
    expect(screen.getByText('Snapshot Snap')).toBeInTheDocument()
    expect(screen.getByText('Snapshot package')).toBeInTheDocument()
    expect(screen.getByText(/Snapshot review/)).toBeInTheDocument()
    expect(container.querySelector('.animate-pulse')).toBeNull()

    expect(await screen.findByText('Live Snap')).toBeInTheDocument()
    expect(await screen.findByText('Live package')).toBeInTheDocument()
    expect(await screen.findByText(/Live review/)).toBeInTheDocument()
    expect(screen.queryByText('Snapshot Snap')).toBeNull()
    expect(screen.queryByText('Snapshot package')).toBeNull()
  })

  it('keeps showing the snapshot when the API fails', async () => {
    getPublicDentists.mockRejectedValue(new Error('network'))
    getPublicSiteContent.mockRejectedValue(new Error('cors'))
    render(<Sections />)

    await waitFor(() => expect(getPublicSiteContent).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByText('Snapshot Snap')).toBeInTheDocument()
    expect(screen.getByText('Snapshot package')).toBeInTheDocument()
    expect(screen.getByText(/Snapshot review/)).toBeInTheDocument()
  })

  it('hides the sections when the API answers successfully with nothing (the API is authoritative)', async () => {
    getPublicDentists.mockResolvedValue([])
    getPublicSiteContent.mockResolvedValue({ promotions: [], testimonials: [] })
    render(<Sections />)

    await waitFor(() => expect(screen.queryByText('Snapshot Snap')).toBeNull())
    await waitFor(() => expect(screen.queryByText('Snapshot package')).toBeNull())
    expect(screen.queryByText(/Snapshot review/)).toBeNull()
    expect(screen.queryByRole('heading', { name: i18n.t('pricing.title') })).toBeNull()
  })

  it('shows only what the snapshot has: packages without reviews renders no reviews section', async () => {
    setSiteSnapshotForTests({ ...SNAPSHOT, testimonials: [] })
    getPublicDentists.mockReturnValue(new Promise(() => {}))
    getPublicSiteContent.mockReturnValue(new Promise(() => {}))
    render(<Sections />)
    expect(screen.getByText('Snapshot package')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: i18n.t('reviews.title') })).toBeNull()
  })
})

describe('without a snapshot (empty, as in dev and when the build could not reach the API)', () => {
  beforeEach(() => setSiteSnapshotForTests())

  it('shows skeletons while loading and then the live data', async () => {
    getPublicDentists.mockResolvedValue(live.dentists)
    getPublicSiteContent.mockResolvedValue(live.content)
    const { container } = render(<Sections />)

    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    expect(await screen.findByText('Live Snap')).toBeInTheDocument()
    expect(await screen.findByText('Live package')).toBeInTheDocument()
  })

  it('hides the sections when the API fails', async () => {
    getPublicDentists.mockRejectedValue(new Error('network'))
    getPublicSiteContent.mockRejectedValue(new Error('cors'))
    const { container } = render(<Sections />)

    await waitFor(() => expect(container.querySelector('section')).toBeNull())
    expect(container).toBeEmptyDOMElement()
  })
})
