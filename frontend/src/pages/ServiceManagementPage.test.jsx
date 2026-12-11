import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import useSession from '../utils/useSession'
import * as api from '../services/api'
import ServiceManagementPage from './ServiceManagementPage'
import { stubProcedures } from '../test/procedureFixtures'

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../services/api', () => ({
  getServices: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  deleteService: vi.fn(),
  toggleServiceStatus: vi.fn(),
  getProcedures: vi.fn(),
  createProcedure: vi.fn(),
  updateProcedure: vi.fn(),
  toggleProcedureStatus: vi.fn(),
  reorderProcedures: vi.fn(),
  getClinicSettings: vi.fn(() => Promise.resolve({ toothNumbering: 'universal' })),
  updateClinicSettings: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 'm1' })),
}))

const SERVICE = { id: 's1', name: 'Scaling', nameTh: 'ขูดหินปูน', category: 'preventive', basePrice: '800.00', duration: 30, sortOrder: 0, active: true }

describe('ServiceManagementPage status toggle', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue({ id: 'a1', role: 'admin', accessToken: 'tok' })
    api.getServices.mockResolvedValue([SERVICE])
  })
  afterEach(() => vi.clearAllMocks())

  it('sends one toggle request for a double click and reports success', async () => {
    let finish
    api.toggleServiceStatus.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(<ServiceManagementPage />)
    const row = (await screen.findAllByRole('row')).find((r) => within(r).queryByText('ขูดหินปูน'))
    const toggle = within(row).getByRole('button', { name: `${i18n.t('serviceManagement.actions.disable')}: ขูดหินปูน` })

    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(toggle).toBeDisabled()
    expect(api.toggleServiceStatus).toHaveBeenCalledTimes(1)

    finish({ ...SERVICE, active: false })
    // The live region is always mounted; the success message is the text it receives.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(i18n.t('serviceManagement.success.disabled')))
    await waitFor(() => expect(api.getServices).toHaveBeenCalledTimes(2))
  })
})

describe('ServiceManagementPage for a manager', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    useSession.mockReturnValue({ id: 'm1', role: 'manager', accessToken: 'tok' })
    api.getServices.mockResolvedValue([SERVICE])
  })
  afterEach(() => vi.clearAllMocks())

  const openCreateForm = async () => {
    render(<ServiceManagementPage />)
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('serviceManagement.addService') }))
    return screen.findByRole('dialog')
  }

  const fillAndSubmit = async (dialog, { name, price }) => {
    fireEvent.change(within(dialog).getByLabelText(`${i18n.t('serviceManagement.form.name')} *`), { target: { value: name } })
    if (price !== undefined) {
      fireEvent.change(within(dialog).getByLabelText(i18n.t('serviceManagement.form.basePrice')), { target: { value: price } })
    }
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('serviceManagement.modal.create') }))
  }

  it('creates a service with the price as a number and an empty price as null', async () => {
    api.createService.mockResolvedValue({ id: 's2' })
    const dialog = await openCreateForm()
    await fillAndSubmit(dialog, { name: '  QA-Polish  ', price: '1500.50' })

    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1))
    expect(api.createService).toHaveBeenCalledWith({
      name: 'QA-Polish',
      nameTh: null,
      description: null,
      descriptionTh: null,
      category: 'general',
      basePrice: 1500.5,
      duration: 30,
      sortOrder: 0,
      active: true,
    })
    // The live region is always mounted; the success message is the text it receives.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(i18n.t('serviceManagement.success.created')))
  })

  it('blocks a price with more than 2 decimals before it reaches the server', async () => {
    const dialog = await openCreateForm()
    await fillAndSubmit(dialog, { name: 'QA-Polish', price: '10.999' })

    expect(await within(dialog).findByText(i18n.t('serviceManagement.validation.priceCents'))).toBeInTheDocument()
    expect(api.createService).not.toHaveBeenCalled()
  })

  it('explains a duplicate name in the UI language and keeps the form open', async () => {
    api.createService.mockRejectedValue({ status: 409, code: 'SERVICE_NAME_TAKEN', message: 'Service with this name already exists', details: [] })
    const dialog = await openCreateForm()
    await fillAndSubmit(dialog, { name: 'Scaling' })

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent(i18n.t('serviceManagement.error.nameTaken'))
    expect(alert).not.toHaveTextContent('already exists')
  })

  it('tells the manager to disable a service that dentists still offer instead of deleting it', async () => {
    api.deleteService.mockRejectedValue({
      status: 409,
      code: 'SERVICE_IN_USE',
      message: 'This service is offered by 2 dentist profile(s). Deactivate it instead of deleting it.',
      details: [],
    })
    render(<ServiceManagementPage />)
    const row = (await screen.findAllByRole('row')).find((r) => within(r).queryByText('ขูดหินปูน'))
    fireEvent.click(within(row).getByRole('button', { name: `${i18n.t('serviceManagement.actions.delete')}: ขูดหินปูน` }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('serviceManagement.modal.delete') }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(i18n.t('serviceManagement.error.inUse'))
    expect(api.getServices).toHaveBeenCalledTimes(1)
  })

  it('shows a description that exists only in Thai', async () => {
    api.getServices.mockResolvedValue([{ ...SERVICE, description: null, descriptionTh: 'ขจัดคราบหินปูน' }])
    render(<ServiceManagementPage />)
    expect(await screen.findByText('ขจัดคราบหินปูน')).toBeInTheDocument()
  })

  it('gives staff a read-only list', async () => {
    useSession.mockReturnValue({ id: 's1', role: 'staff', accessToken: 'tok' })
    render(<ServiceManagementPage />)
    await screen.findAllByRole('row')
    expect(screen.queryByRole('button', { name: i18n.t('serviceManagement.addService') })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(i18n.t('serviceManagement.actions.delete')) })).not.toBeInTheDocument()
  })
})

describe('ServiceManagementPage procedures tab', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    api.getServices.mockResolvedValue([SERVICE])
    stubProcedures(api)
  })
  afterEach(() => vi.clearAllMocks())

  it('opens the clinic procedure list from a tab and swaps the Add Service button for Add Procedure', async () => {
    useSession.mockReturnValue({ id: 'm1', role: 'manager', accessToken: 'tok' })
    render(<ServiceManagementPage />)
    expect(await screen.findByRole('button', { name: i18n.t('serviceManagement.addService') })).toBeInTheDocument()
    expect(api.getProcedures).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('tab', { name: i18n.t('serviceManagement.tabs.procedures') }))

    expect(await screen.findByText('Periodic Oral Evaluation')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: i18n.t('serviceManagement.procedures.add') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('serviceManagement.addService') })).not.toBeInTheDocument()
  })

  it('is read-only on the procedures tab for staff', async () => {
    useSession.mockReturnValue({ id: 's1', role: 'staff', accessToken: 'tok' })
    render(<ServiceManagementPage />)
    fireEvent.click(await screen.findByRole('tab', { name: i18n.t('serviceManagement.tabs.procedures') }))

    expect(await screen.findByText('Periodic Oral Evaluation')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('serviceManagement.procedures.add') })).not.toBeInTheDocument()
  })
})

describe('ServiceManagementPage settings tab', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
    api.getServices.mockResolvedValue([SERVICE])
  })
  afterEach(() => vi.clearAllMocks())

  it('is the third tab ("ตั้งค่า") and lets a manager choose the tooth numbering system', async () => {
    useSession.mockReturnValue({ id: 'm1', role: 'manager', accessToken: 'tok' })
    render(<ServiceManagementPage />)

    const tabs = await screen.findAllByRole('tab')
    expect(tabs).toHaveLength(3)
    expect(tabs[2]).toHaveTextContent('ตั้งค่า')
    fireEvent.click(tabs[2])

    expect(await screen.findByRole('heading', { name: i18n.t('serviceManagement.settings.title') })).toBeInTheDocument()
    expect(await screen.findByRole('button', {
      name: i18n.t('serviceManagement.settings.useNamed', { system: i18n.t('toothNumbering.name.fdi') }),
    })).toBeInTheDocument()
  })

  it('shows the setting to staff without a way to change it', async () => {
    useSession.mockReturnValue({ id: 's1', role: 'staff', accessToken: 'tok' })
    render(<ServiceManagementPage />)

    fireEvent.click((await screen.findAllByRole('tab'))[2])

    expect(await screen.findByText(i18n.t('serviceManagement.settings.readOnly'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(i18n.t('serviceManagement.settings.use')) })).not.toBeInTheDocument()
  })
})
