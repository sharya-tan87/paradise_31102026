import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import * as api from '../services/api'
import useSession from '../utils/useSession'
import { todayLocal } from '../utils/date'
import { resetBookableServicesCache } from '../utils/useBookableServices'
import { stubProcedures } from '../test/procedureFixtures'
import TreatmentChartingPage from './TreatmentChartingPage'
import PatientsPage from './PatientsPage'
import CalendarPage from './CalendarPage'
import CreateRequestModal from '../components/CreateRequestModal'
import AppointmentFormModal from '../components/AppointmentFormModal'

// Headless UI's Combobox measures its input; jsdom has no ResizeObserver
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock('../utils/useSession', () => ({ default: vi.fn() }))
vi.mock('../components/DashboardLayout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../components/ViewPatientModal', () => ({ default: () => null }))
vi.mock('../services/api', () => ({
  API_ORIGIN: '',
  getPublicServices: vi.fn(),
  getCalendarAppointments: vi.fn(),
  updateAppointment: vi.fn(),
  createAppointment: vi.fn(),
  deleteAppointment: vi.fn(),
  getDentists: vi.fn(),
  searchPatients: vi.fn(),
  getPatient: vi.fn(),
  createPatient: vi.fn(),
  updatePatient: vi.fn(),
  deletePatient: vi.fn(),
  getPatientDeactivationImpact: vi.fn(),
  getTreatments: vi.fn(),
  createTreatment: vi.fn(),
  updateTreatment: vi.fn(),
  getProcedures: vi.fn(),
  getStoredUser: vi.fn(() => ({ id: 's1' })),
}))

const PATIENT = { hn: 'HN-00001', title: 'Ms.', firstName: 'Malee', lastName: 'Jaidee', gender: 'female', dateOfBirth: '1990-01-01', phone: '0812345678' }
const appointment = (status, extra = {}) => ({
  id: 'appt-1', patientHN: PATIENT.hn, patient: PATIENT, appointmentDate: todayLocal(),
  startTime: '10:00:00', endTime: '10:30:00', serviceType: 'General Checkup', status, dentistId: 'd1', ...extra,
})

const renderPage = (ui, state) => render(
  <MemoryRouter initialEntries={[{ pathname: '/page', state }]}>{ui}</MemoryRouter>,
)

beforeEach(async () => {
  resetBookableServicesCache()
  await i18n.changeLanguage('en')
  useSession.mockReturnValue({ id: 's1', username: 'desk', role: 'staff', accessToken: 'tok' })
  api.getPublicServices.mockResolvedValue([])
  api.getDentists.mockResolvedValue({ data: [{ id: 'd1', firstName: 'Demo', lastName: 'Dentist', role: 'dentist' }] })
  api.getTreatments.mockResolvedValue({ data: [] })
  api.getPatient.mockResolvedValue({ data: PATIENT })
  stubProcedures(api)
})
afterEach(() => vi.clearAllMocks())

describe("Treatment page: today's queue", () => {
  it('checks a patient in with one click and announces it', async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [appointment('scheduled')] })
    api.updateAppointment.mockResolvedValue({ data: appointment('confirmed') })
    renderPage(<TreatmentChartingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Check in Malee Jaidee' }, { timeout: 5000 }))

    await waitFor(() => expect(api.updateAppointment).toHaveBeenCalledWith('appt-1', { status: 'confirmed' }))
    expect(await screen.findByText('Malee Jaidee is checked in.')).toBeInTheDocument()
  })

  it('starts treatment (in-progress) and opens the chart', async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [appointment('confirmed')] })
    api.updateAppointment.mockResolvedValue({ data: appointment('in-progress') })
    renderPage(<TreatmentChartingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Start treatment for Malee Jaidee' }))

    await waitFor(() => expect(api.updateAppointment).toHaveBeenCalledWith('appt-1', { status: 'in-progress' }))
    await waitFor(() => expect(api.getPatient).toHaveBeenCalledWith('HN-00001'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Malee Jaidee' })).toBeInTheDocument()
  })

  it("links a new treatment to today's visit and offers to complete the visit in one click", async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [appointment('in-progress')] })
    api.createTreatment.mockResolvedValue({ data: { id: 't1' } })
    api.updateAppointment.mockResolvedValue({ data: appointment('completed') })
    renderPage(<TreatmentChartingPage />, { patientHN: PATIENT.hn, openAdd: true })

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /D0120/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('treatmentForm.save') }))

    await waitFor(() => expect(api.createTreatment).toHaveBeenCalledWith(expect.objectContaining({
      patientHN: 'HN-00001', appointmentId: 'appt-1', performedBy: 'd1', procedureCodes: ['D0120'],
      // the estimate is the clinic's current price for D0120, not a value built into the app
      estimatedCost: 550,
    })))
    fireEvent.click(await screen.findByRole('button', { name: 'Mark visit completed' }))
    await waitFor(() => expect(api.updateAppointment).toHaveBeenCalledWith('appt-1', { status: 'completed' }))
    expect(await screen.findByText('Visit completed for Malee Jaidee.')).toBeInTheDocument()
  })

  it('shows allergies as an alert banner', async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [] })
    api.getPatient.mockResolvedValue({ data: { ...PATIENT, allergies: 'Penicillin' } })
    renderPage(<TreatmentChartingPage />, { patientHN: PATIENT.hn })

    const banner = await screen.findByRole('note')
    expect(banner).toHaveTextContent('Allergy alert')
    expect(banner).toHaveTextContent('Penicillin')
  })
})

describe('Walk-in', () => {
  it("books today's walk-in as a checked-in appointment with the patient's HN", async () => {
    api.searchPatients.mockResolvedValue({ data: [PATIENT] })
    api.createAppointment.mockResolvedValue({ data: appointment('confirmed') })
    const onSuccess = vi.fn()
    render(<CreateRequestModal isOpen onClose={vi.fn()} onSuccess={onSuccess} />)

    fireEvent.change(screen.getByPlaceholderText(i18n.t('createRequest.searchPlaceholder')), { target: { value: 'Malee' } })
    fireEvent.click(await screen.findByRole('button', { name: /Malee Jaidee/ }, { timeout: 3000 }))
    fireEvent.change(screen.getByLabelText(i18n.t('createRequest.service'), { exact: false }), { target: { value: 'General Checkup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Book and check in' }))

    await waitFor(() => expect(api.createAppointment).toHaveBeenCalledWith(expect.objectContaining({
      patientHN: 'HN-00001', appointmentDate: todayLocal(), serviceType: 'General Checkup', status: 'confirmed', dentistId: 'd1',
    })))
    expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ id: 'appt-1' }), expect.stringContaining('Malee Jaidee is checked in'))
  })
})

describe('Appointment patient search', () => {
  it('is a combobox with keyboard selection and a register-new row when nothing matches', async () => {
    api.searchPatients.mockResolvedValueOnce({ data: [PATIENT] }).mockResolvedValueOnce({ data: [] })
    render(<AppointmentFormModal isOpen onClose={vi.fn()} onSubmit={vi.fn()} initialData={{ appointmentDate: todayLocal(), startTime: '10:00', endTime: '11:00' }} />)

    const input = screen.getByRole('combobox', { name: /Patient/ })
    expect(input).toHaveAttribute('aria-required', 'true')
    fireEvent.change(input, { target: { value: 'Malee' } })
    expect(await screen.findByRole('option', { name: /Malee Jaidee/ }, { timeout: 3000 })).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByText('HN: HN-00001')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: i18n.t('appointmentForm.changePatient') }))
    const searchAgain = screen.getByRole('combobox', { name: /Patient/ })
    fireEvent.change(searchAgain, { target: { value: 'Nobody' } })
    expect(await screen.findByRole('option', { name: /No patients found — register new/ }, { timeout: 3000 })).toBeInTheDocument()
    // Headless UI selects on pointer release, which jsdom does not model: use the keyboard
    fireEvent.keyDown(searchAgain, { key: 'ArrowDown' })
    fireEvent.keyDown(searchAgain, { key: 'Enter' })
    expect(await screen.findByText(i18n.t('clinicalFlow.appointment.registerIntro'))).toBeInTheDocument()
  })
})

describe('Patient registration', () => {
  it('shows the new HN with one-click Book appointment and Add treatment', async () => {
    api.searchPatients.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 1 } })
    api.createPatient.mockResolvedValue({ data: PATIENT })
    renderPage(<PatientsPage />, { openCreate: true })

    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.firstName'), { exact: false }), { target: { value: 'Malee' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.lastName'), { exact: false }), { target: { value: 'Jaidee' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.dateOfBirth'), { exact: false }), { target: { value: '1990-01-01' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.phone'), { exact: false }), { target: { value: '0812345678' } })
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('patientsPage.modal.register') }))

    expect(await screen.findByText('Malee Jaidee is registered with HN HN-00001.')).toBeInTheDocument()
    const status = screen.getAllByRole('status').find((region) => region.textContent.includes('HN-00001'))
    expect(within(status).getByRole('button', { name: 'Book appointment' })).toBeInTheDocument()
    expect(within(status).getByRole('button', { name: 'Add treatment' })).toBeInTheDocument()
  })

  it('offers "Register anyway" in the pinned footer after a duplicate warning', async () => {
    api.searchPatients.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 1 } })
    api.createPatient.mockRejectedValueOnce({ status: 409, message: 'Duplicate' }).mockResolvedValueOnce({ data: PATIENT })
    renderPage(<PatientsPage />, { openCreate: true })

    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.firstName'), { exact: false }), { target: { value: 'Malee' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.lastName'), { exact: false }), { target: { value: 'Jaidee' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.dateOfBirth'), { exact: false }), { target: { value: '1990-01-01' } })
    fireEvent.change(within(dialog).getByLabelText(i18n.t('patientForm.fields.phone'), { exact: false }), { target: { value: '0812345678' } })
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('patientsPage.modal.register') }))

    const anyway = await within(dialog).findByRole('button', { name: i18n.t('patientsPage.modal.createAnyway') })
    await waitFor(() => expect(anyway).toHaveFocus())
    fireEvent.click(anyway)
    await waitFor(() => expect(api.createPatient).toHaveBeenLastCalledWith(expect.objectContaining({ force: true })))
  })
})

describe('Calendar', () => {
  it('opens the new-appointment form with the patient preselected when asked from another page', async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [] })
    renderPage(<CalendarPage />, { openCreate: true, patient: PATIENT })

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('HN: HN-00001')).toBeInTheDocument()
  })

  it('shows a status legend', async () => {
    api.getCalendarAppointments.mockResolvedValue({ data: [] })
    renderPage(<CalendarPage />)
    const legend = await screen.findByRole('list', { name: /Status colours/ })
    expect(legend).toHaveTextContent('Checked in')
    expect(legend).toHaveTextContent('In Progress')
  })
})
