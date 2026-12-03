const { nowInClinic, monthRange, clinicUtcOffset, startOfClinicDay } = require('../../utils/clinicTime');

// config/business.js defaults clinic.timezone to Asia/Bangkok (UTC+7, no DST).
describe('clinicTime (Asia/Bangkok)', () => {
    it('uses the clinic calendar date, not the UTC date', () => {
        // 2026-11-30 18:30 UTC is 2026-12-01 01:30 in Bangkok
        expect(nowInClinic(new Date('2026-11-30T18:30:00Z'))).toEqual({ date: '2026-12-01', time: '01:30' });
    });

    it('computes month ranges, including offsets across years', () => {
        expect(monthRange('2026-02-14')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
        expect(monthRange('2028-02-14')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
        expect(monthRange('2026-01-10', -5)).toEqual({ start: '2025-08-01', end: '2025-08-31' });
    });

    it('converts a clinic-local day start to the UTC instant', () => {
        expect(clinicUtcOffset()).toBe('+07:00');
        expect(startOfClinicDay('2026-12-01').toISOString()).toBe('2026-11-30T17:00:00.000Z');
    });
});
