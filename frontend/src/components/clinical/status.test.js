import { describe, it, expect } from 'vitest';
import { APPOINTMENT_STATUSES, nextAppointmentStatuses } from './status';

describe('nextAppointmentStatuses', () => {
    it('offers the current status and only its allowed next steps', () => {
        expect(nextAppointmentStatuses('completed')).toEqual(['in-progress', 'completed']);
        expect(nextAppointmentStatuses('cancelled')).toEqual(['scheduled', 'confirmed', 'cancelled']);
        expect(nextAppointmentStatuses('in-progress')).not.toContain('no-show');
        expect(nextAppointmentStatuses('scheduled')).toEqual(APPOINTMENT_STATUSES);
    });

    it('offers every status when the current one is unknown', () => {
        expect(nextAppointmentStatuses(undefined)).toEqual(APPOINTMENT_STATUSES);
    });
});
