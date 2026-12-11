import { resetProceduresCache } from '../utils/useProcedures'

/** A small clinic-maintained procedure list, as GET /api/procedures returns it. */
export const PROCEDURES = [
  {
    id: 'p1', code: 'D0120', label: 'Periodic Oral Evaluation', labelTh: 'ตรวจสุขภาพช่องปากตามระยะ',
    patientLabel: 'Routine check-up', patientLabelTh: 'ตรวจสุขภาพช่องปาก', price: '550.00', active: true, sortOrder: 10,
  },
  {
    id: 'p2', code: 'D1110', label: 'Prophylaxis (Adult)', labelTh: 'ขูดหินปูนและขัดฟัน (ผู้ใหญ่)',
    patientLabel: 'Scale and clean', patientLabelTh: 'ขูดหินปูน', price: '800.00', active: true, sortOrder: 20,
  },
  {
    id: 'p3', code: 'D2150', label: 'Composite Filling - 1 Surface', labelTh: null,
    patientLabel: null, patientLabelTh: null, price: '1500.00', active: false, sortOrder: 30,
  },
]

/** Mocks the API module's procedure list (call after vi.mock('../services/api')) and clears the shared cache. */
export const stubProcedures = (api, list = PROCEDURES) => {
  resetProceduresCache()
  api.getProcedures.mockResolvedValue(list.map((procedure) => ({ ...procedure })))
}
