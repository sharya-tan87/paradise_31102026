import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import AppointmentFormModal from './AppointmentFormModal'

vi.mock('../services/api', () => ({
  searchPatients: vi.fn(),
  getDentists: vi.fn(async () => ({ data: [{ id: 'd1', firstName: 'Demo', lastName: 'Dentist' }, { id: 'd2', firstName: 'Ploy', lastName: 'S' }] })),
  getServices: vi.fn(async () => []),
  getBookableServices: vi.fn(async () => []),
}))

describe('AppointmentFormModal', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
  })

  it('keeps the assigned dentist selected when editing (options load after the form mounts)', async () => {
    render(
      <AppointmentFormModal
        isOpen
        isEditMode
        onClose={() => {}}
        onSubmit={() => Promise.resolve()}
        userRole="admin"
        initialData={{ id: 'a1', patientHN: 'HN-1', patient: { hn: 'HN-1', firstName: 'A', lastName: 'B' }, appointmentDate: '2026-12-11', startTime: '14:00:00', endTime: '14:30:00', serviceType: 'Teeth Cleaning', status: 'scheduled', dentistId: 'd1' }}
      />
    )
    await screen.findByRole('option', { name: 'Demo Dentist' })
    const select = screen.getByLabelText('ทันตแพทย์')
    await waitFor(() => expect(select.value).toBe('d1'))
  })
})
