import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import SiteContentPanel from './SiteContentPanel'

const promotionsApi = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), update: vi.fn(), togglePublished: vi.fn(), reorder: vi.fn(), remove: vi.fn(),
}))
const testimonialsApi = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), update: vi.fn(), togglePublished: vi.fn(), reorder: vi.fn(), remove: vi.fn(),
}))

vi.mock('../services/api', () => ({
  siteContentApi: (kind) => (kind === 'promotions' ? promotionsApi : testimonialsApi),
  getPublicSiteContent: vi.fn(),
}))

const w = (key, options) => i18n.t(`websiteContent.${key}`, options)

const PROMOTIONS = [
  {
    id: 'p1', icon: 'shield', featured: false, badgeTh: 'Health Package', badgeEn: null, titleTh: 'ขูดหินปูน', titleEn: 'Cleaning',
    itemsTh: 'ขูดหินปูน\nขัดฟัน', itemsEn: null, priceLabelTh: 'ราคาพิเศษ', priceLabelEn: null, priceAmount: '2990.00',
    highlightTh: null, highlightEn: null, finePrintTh: null, finePrintEn: null, published: true, sortOrder: 10,
  },
  {
    id: 'p2', icon: 'star', featured: true, badgeTh: null, badgeEn: null, titleTh: 'จัดฟัน', titleEn: null,
    itemsTh: null, itemsEn: null, priceLabelTh: null, priceLabelEn: null, priceAmount: null,
    highlightTh: 'ส่วนลด 20%', highlightEn: null, finePrintTh: null, finePrintEn: null, published: false, sortOrder: 20,
  },
]

const TESTIMONIALS = [
  {
    id: 't1', authorNameTh: 'คุณสมหญิง', authorNameEn: null, serviceTh: 'จัดฟันแบบใส', serviceEn: null,
    quoteTh: 'หมอมือเบามาก', quoteEn: null, rating: 5, published: true, sortOrder: 10,
  },
]

const itemOf = async (name) => (await screen.findByRole('heading', { level: 3, name: new RegExp(name) })).closest('li')
const announced = (text) => waitFor(() => expect(screen.getAllByRole('status').some((node) => node.textContent.includes(text))).toBe(true))

beforeEach(async () => {
  await i18n.changeLanguage('th')
  promotionsApi.list.mockResolvedValue(PROMOTIONS)
  testimonialsApi.list.mockResolvedValue(TESTIMONIALS)
})
afterEach(() => vi.resetAllMocks())

describe('SiteContentPanel: promotions', () => {
  it('lists every promotion with its price and whether the website shows it', async () => {
    render(<SiteContentPanel kind="promotions" />)

    const published = await itemOf('ขูดหินปูน')
    expect(published).toHaveTextContent('฿2,990')
    expect(published).toHaveTextContent('Health Package')
    expect(within(published).getByText(w('status.published'))).toBeInTheDocument()

    const draft = await itemOf('จัดฟัน')
    expect(within(draft).getByText(w('status.draft'))).toBeInTheDocument()
    expect(within(draft).getByText(w('featuredTag'))).toBeInTheDocument()
    expect(draft).toHaveTextContent('ส่วนลด 20%')
  })

  it('shows an empty state that says the home page hides the section', async () => {
    promotionsApi.list.mockResolvedValue([])
    render(<SiteContentPanel kind="promotions" />)
    expect(await screen.findByText(w('promotions.empty'))).toBeInTheDocument()
    expect(screen.getByText(w('promotions.emptyDesc'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: w('promotions.add') })).toBeInTheDocument()
  })

  it('shows a retry notice when the list cannot be loaded', async () => {
    promotionsApi.list.mockRejectedValueOnce(new Error('offline'))
    render(<SiteContentPanel kind="promotions" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('offline')

    fireEvent.click(screen.getByRole('button', { name: i18n.t('errorNotice.retry') }))
    expect(await itemOf('ขูดหินปูน')).toBeInTheDocument()
  })

  it('adds a promotion: Thai name required, limits enforced, saved as a draft with empty text as null', async () => {
    promotionsApi.create.mockResolvedValue({ id: 'p9' })
    render(<SiteContentPanel kind="promotions" />)

    fireEvent.click(await screen.findByRole('button', { name: w('promotions.add') }))
    const dialog = await screen.findByRole('dialog')
    const title = within(dialog).getByLabelText(`${w('promotions.form.titleTh')} *`)
    expect(title).toHaveAttribute('aria-required', 'true')
    expect(title).toHaveAttribute('maxlength', '120')
    expect(within(dialog).getByLabelText(w('promotions.form.published'))).not.toBeChecked()

    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))
    expect(await within(dialog).findByText(w('validation.required'))).toBeInTheDocument()
    expect(promotionsApi.create).not.toHaveBeenCalled()

    fireEvent.change(title, { target: { value: '  ฟอกสีฟัน  ' } })
    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.itemsTh')), { target: { value: 'ฟอกสีฟัน\nตรวจสุขภาพฟัน' } })
    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.priceAmount')), { target: { value: '10.999' } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))
    expect(await within(dialog).findByText(w('validation.priceCents'))).toBeInTheDocument()
    expect(promotionsApi.create).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.priceAmount')), { target: { value: '3500.50' } })
    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.icon')), { target: { value: 'gift' } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))

    await waitFor(() => expect(promotionsApi.create).toHaveBeenCalledWith({
      titleTh: 'ฟอกสีฟัน', titleEn: null, badgeTh: null, badgeEn: null, itemsTh: 'ฟอกสีฟัน\nตรวจสุขภาพฟัน', itemsEn: null,
      priceLabelTh: null, priceLabelEn: null, priceAmount: 3500.5, icon: 'gift',
      highlightTh: null, highlightEn: null, finePrintTh: null, finePrintEn: null, featured: false, published: false,
    }))
    await announced(w('promotions.success.created'))
    await waitFor(() => expect(promotionsApi.list.mock.calls.length).toBeGreaterThan(1))
  })

  it('rejects more than 8 included items', async () => {
    render(<SiteContentPanel kind="promotions" />)
    fireEvent.click(await screen.findByRole('button', { name: w('promotions.add') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(`${w('promotions.form.titleTh')} *`), { target: { value: 'x' } })
    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.itemsTh')), { target: { value: Array.from({ length: 9 }, (_, i) => `item ${i}`).join('\n') } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))
    expect(await within(dialog).findByText(w('validation.tooManyLines', { max: 8 }))).toBeInTheDocument()
    expect(promotionsApi.create).not.toHaveBeenCalled()
  })

  it('edits a promotion in two clicks from the list: Edit, then Save', async () => {
    promotionsApi.update.mockResolvedValue({ ...PROMOTIONS[0] })
    render(<SiteContentPanel kind="promotions" />)

    fireEvent.click(within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.edit')}: ขูดหินปูน` }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(`${w('promotions.form.titleTh')} *`)).toHaveValue('ขูดหินปูน')
    expect(within(dialog).getByLabelText(w('promotions.form.priceAmount'))).toHaveValue(2990)
    expect(within(dialog).getByLabelText(w('promotions.form.published'))).toBeChecked()

    fireEvent.change(within(dialog).getByLabelText(w('promotions.form.priceAmount')), { target: { value: '' } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.save') }))

    await waitFor(() => expect(promotionsApi.update).toHaveBeenCalledWith('p1', expect.objectContaining({
      titleTh: 'ขูดหินปูน', titleEn: 'Cleaning', priceAmount: null, itemsTh: 'ขูดหินปูน\nขัดฟัน', icon: 'shield', published: true,
    })))
    await announced(w('promotions.success.updated'))
  })

  it('shows the server validation details inside the form and keeps it open', async () => {
    promotionsApi.update.mockRejectedValue({ message: 'Validation failed', details: [{ field: 'titleTh', message: 'titleTh must be plain text on one line' }] })
    render(<SiteContentPanel kind="promotions" />)
    fireEvent.click(within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.edit')}: ขูดหินปูน` }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.save') }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('titleTh must be plain text on one line')
  })

  it('unpublishes a published promotion and publishes a draft with one click', async () => {
    promotionsApi.togglePublished.mockResolvedValue({})
    render(<SiteContentPanel kind="promotions" />)

    const unpublish = within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.unpublish')}: ขูดหินปูน` })
    expect(unpublish).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(unpublish)
    await waitFor(() => expect(promotionsApi.togglePublished).toHaveBeenCalledWith('p1'))
    await announced(w('promotions.success.unpublished'))

    fireEvent.click(within(await itemOf('จัดฟัน')).getByRole('button', { name: `${w('actions.publish')}: จัดฟัน` }))
    await waitFor(() => expect(promotionsApi.togglePublished).toHaveBeenCalledWith('p2'))
    await announced(w('promotions.success.published'))
  })

  it('reorders with the arrows; the ends cannot move further', async () => {
    promotionsApi.reorder.mockResolvedValue([])
    render(<SiteContentPanel kind="promotions" />)

    const first = await itemOf('ขูดหินปูน')
    expect(within(first).getByRole('button', { name: `${w('actions.moveUp')}: ขูดหินปูน` })).toBeDisabled()
    expect(within(await itemOf('จัดฟัน')).getByRole('button', { name: `${w('actions.moveDown')}: จัดฟัน` })).toBeDisabled()

    fireEvent.click(within(first).getByRole('button', { name: `${w('actions.moveDown')}: ขูดหินปูน` }))
    await waitFor(() => expect(promotionsApi.reorder).toHaveBeenCalledWith(['p2', 'p1']))
    await announced(w('promotions.success.reordered'))
  })

  it('deletes only after confirmation', async () => {
    promotionsApi.remove.mockResolvedValue({ success: true })
    render(<SiteContentPanel kind="promotions" />)

    fireEvent.click(within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.delete')}: ขูดหินปูน` }))
    const dialog = await screen.findByRole('dialog', { name: w('promotions.deleteTitle') })
    expect(dialog).toHaveTextContent('ขูดหินปูน')
    expect(dialog).toHaveTextContent(w('delete.warning'))
    expect(promotionsApi.remove).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.cancel') }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(promotionsApi.remove).not.toHaveBeenCalled()

    fireEvent.click(within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.delete')}: ขูดหินปูน` }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: w('delete.confirm') }))
    await waitFor(() => expect(promotionsApi.remove).toHaveBeenCalledWith('p1'))
    await announced(w('promotions.success.deleted'))
  })

  it('reports a failed action without losing the list', async () => {
    promotionsApi.togglePublished.mockRejectedValue(new Error('Forbidden'))
    render(<SiteContentPanel kind="promotions" />)
    fireEvent.click(within(await itemOf('ขูดหินปูน')).getByRole('button', { name: `${w('actions.unpublish')}: ขูดหินปูน` }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden')
    expect(await itemOf('จัดฟัน')).toBeInTheDocument()
  })
})

describe('SiteContentPanel: testimonials', () => {
  it('lists testimonials with service, rating and quote', async () => {
    render(<SiteContentPanel kind="testimonials" />)
    const item = await itemOf('คุณสมหญิง')
    expect(item).toHaveTextContent('จัดฟันแบบใส')
    expect(item).toHaveTextContent(w('ratingValue', { rating: 5 }))
    expect(item).toHaveTextContent('หมอมือเบามาก')
  })

  it('adds a testimonial: name and quote required, no stars unless chosen', async () => {
    testimonialsApi.create.mockResolvedValue({ id: 't9' })
    render(<SiteContentPanel kind="testimonials" />)

    fireEvent.click(await screen.findByRole('button', { name: w('testimonials.add') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))
    expect(await within(dialog).findAllByText(w('validation.required'))).toHaveLength(2)

    fireEvent.change(within(dialog).getByLabelText(`${w('testimonials.form.authorNameTh')} *`), { target: { value: 'คุณวิทยา' } })
    fireEvent.change(within(dialog).getByLabelText(`${w('testimonials.form.quoteTh')} *`), { target: { value: 'บริการดีมาก' } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.create') }))

    await waitFor(() => expect(testimonialsApi.create).toHaveBeenCalledWith({
      authorNameTh: 'คุณวิทยา', authorNameEn: null, serviceTh: null, serviceEn: null,
      quoteTh: 'บริการดีมาก', quoteEn: null, rating: null, published: false,
    }))
  })

  it('sends the chosen star rating as a number', async () => {
    testimonialsApi.update.mockResolvedValue({})
    render(<SiteContentPanel kind="testimonials" />)
    fireEvent.click(within(await itemOf('คุณสมหญิง')).getByRole('button', { name: `${w('actions.edit')}: คุณสมหญิง` }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(w('testimonials.form.rating'))).toHaveValue('5')
    fireEvent.change(within(dialog).getByLabelText(w('testimonials.form.rating')), { target: { value: '4' } })
    fireEvent.click(within(dialog).getByRole('button', { name: w('modal.save') }))
    await waitFor(() => expect(testimonialsApi.update).toHaveBeenCalledWith('t1', expect.objectContaining({ rating: 4, published: true })))
  })
})
