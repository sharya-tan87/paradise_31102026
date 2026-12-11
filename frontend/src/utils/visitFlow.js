import { useCallback, useState } from 'react';
import { updateAppointment } from '../services/api';

/**
 * One-click visit flow: scheduled -> confirmed (checked in) -> in-progress -> completed.
 * Every step is an allowed transition in backend/services/appointmentService.js STATUS_TRANSITIONS.
 */
const NEXT_STEP = {
    scheduled: { status: 'confirmed', key: 'checkIn' },
    confirmed: { status: 'in-progress', key: 'start' },
    'in-progress': { status: 'completed', key: 'complete' },
};

/** { status, key } of the next step of a visit in `status`, or null when the visit is finished. */
export const nextVisitStep = (status) => NEXT_STEP[status] || null;

const DONE_KEY = { confirmed: 'checkedIn', 'in-progress': 'started', completed: 'completed' };

/** i18n key of the success message after an appointment moved to `status`, or null. */
export const visitDoneKey = (status) => (DONE_KEY[status] ? `clinicalFlow.visit.${DONE_KEY[status]}` : null);

/**
 * PATCHes an appointment's status. `setStatus(appointment, status)` resolves to the updated
 * appointment, or null when the API refused (the error is then in `error`).
 */
export const useVisitStatus = () => {
    const [pendingId, setPendingId] = useState(null);
    const [error, setError] = useState(null);

    const setStatus = useCallback(async (appointment, status) => {
        setPendingId(appointment.id);
        setError(null);
        try {
            const response = await updateAppointment(appointment.id, { status });
            return { ...appointment, ...(response?.data || {}), status };
        } catch (updateError) {
            setError(updateError);
            return null;
        } finally {
            setPendingId(null);
        }
    }, []);

    const clearError = useCallback(() => setError(null), []);

    return { setStatus, pendingId, error, clearError };
};
