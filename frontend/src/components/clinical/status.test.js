import { describe, it, expect } from 'vitest';
import {
    APPOINTMENT_STATUSES,
    getPatientStatusLabelKey,
    getStatusDefinition,
    nextAppointmentStatuses,
    statusBadgeClasses,
} from './status';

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

describe('status tones and labels', () => {
    it('shows a pending request in the neutral brand tone, not as a warning', () => {
        expect(getStatusDefinition('request', 'pending').tone).toBe('neutral');
        expect(statusBadgeClasses('request', 'pending')).not.toMatch(/status-warning/);
    });

    it('gives patients their own wording for a pending request and keeps the staff label', () => {
        expect(getPatientStatusLabelKey('request', 'pending')).toBe('status.patient.pending');
        expect(getStatusDefinition('request', 'pending').labelKey).toBe('queueDashboard.filter.pending');
    });

    it('falls back to the staff label when there is no patient wording', () => {
        expect(getPatientStatusLabelKey('request', 'confirmed')).toBe('queueDashboard.filter.confirmed');
        expect(getPatientStatusLabelKey('request', 'unknown')).toBeNull();
    });
});
