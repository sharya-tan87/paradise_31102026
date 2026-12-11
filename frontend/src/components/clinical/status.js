/**
 * Status presentation for requests, appointments, treatments and invoices.
 * Neutral / in-flow states use the brand palette; status-* tokens only mark
 * outcomes that carry meaning (needs attention, done, cancelled / unpaid).
 * A new request waiting for the clinic is a normal state, so it is neutral, not a warning.
 *
 * `patientLabelKey` (optional) is the wording for patient-facing screens; staff screens keep `labelKey`.
 */

const TONE_BADGE = {
    neutral: 'bg-brand-light text-brand-dark border-brand-light',
    brand: 'bg-brand text-white border-brand',
    warning: 'bg-white text-status-warning border-status-warning/50',
    success: 'bg-white text-status-success border-status-success/50',
    danger: 'bg-white text-status-danger border-status-danger/50',
};

// FullCalendar event chips: FullCalendar reads these CSS variables for fill, border, text and month-view dot
const TONE_EVENT = {
    neutral: [
        '[--fc-event-bg-color:theme(colors.brand.light)]',
        '[--fc-event-border-color:theme(colors.brand.DEFAULT)]',
        '[--fc-event-text-color:theme(colors.brand.dark)]',
    ],
    brand: [
        '[--fc-event-bg-color:theme(colors.brand.DEFAULT)]',
        '[--fc-event-border-color:theme(colors.brand.DEFAULT)]',
        '[--fc-event-text-color:theme(colors.white)]',
    ],
    warning: [
        '[--fc-event-bg-color:theme(colors.status.warning)]',
        '[--fc-event-border-color:theme(colors.status.warning)]',
        '[--fc-event-text-color:theme(colors.white)]',
    ],
    success: [
        '[--fc-event-bg-color:theme(colors.status.success)]',
        '[--fc-event-border-color:theme(colors.status.success)]',
        '[--fc-event-text-color:theme(colors.white)]',
    ],
    danger: [
        '[--fc-event-bg-color:theme(colors.status.danger)]',
        '[--fc-event-border-color:theme(colors.status.danger)]',
        '[--fc-event-text-color:theme(colors.white)]',
    ],
};

const STATUS_DEFINITIONS = {
    request: {
        pending: { tone: 'neutral', labelKey: 'queueDashboard.filter.pending', patientLabelKey: 'status.patient.pending' },
        contacted: { tone: 'neutral', labelKey: 'queueDashboard.filter.contacted' },
        confirmed: { tone: 'brand', labelKey: 'queueDashboard.filter.confirmed' },
        completed: { tone: 'success', labelKey: 'queueDashboard.filter.completed' },
        cancelled: { tone: 'danger', labelKey: 'queueDashboard.filter.cancelled' },
    },
    appointment: {
        scheduled: { tone: 'neutral', labelKey: 'dentistAppointments.status.scheduled' },
        confirmed: { tone: 'brand', labelKey: 'dentistAppointments.status.confirmed', patientLabelKey: 'status.patient.confirmed' },
        'in-progress': { tone: 'warning', labelKey: 'dentistAppointments.status.inProgress' },
        completed: { tone: 'success', labelKey: 'dentistAppointments.status.completed' },
        cancelled: { tone: 'danger', labelKey: 'dentistAppointments.status.cancelled' },
        'no-show': { tone: 'danger', labelKey: 'dentistAppointments.status.noShow' },
    },
    treatment: {
        planned: { tone: 'neutral', labelKey: 'treatmentForm.status.planned' },
        'in-progress': { tone: 'brand', labelKey: 'treatmentForm.status.inProgress' },
        completed: { tone: 'success', labelKey: 'treatmentForm.status.completed' },
    },
    invoice: {
        unpaid: { tone: 'danger', labelKey: 'viewPatient.paymentStatus.unpaid' },
        'partially-paid': { tone: 'warning', labelKey: 'viewPatient.paymentStatus.partiallyPaid' },
        paid: { tone: 'success', labelKey: 'viewPatient.paymentStatus.paid' },
    },
};

const FALLBACK = { tone: 'neutral', labelKey: null };

export const getStatusDefinition = (type, status) =>
    STATUS_DEFINITIONS[type]?.[String(status || '').toLowerCase()] || FALLBACK;

/** Label key for patient-facing screens: the patient wording when there is one, else the staff label. */
export const getPatientStatusLabelKey = (type, status) => {
    const definition = getStatusDefinition(type, status);
    return definition.patientLabelKey || definition.labelKey;
};

export const statusBadgeClasses = (type, status) => TONE_BADGE[getStatusDefinition(type, status).tone];

export const appointmentEventClasses = (status) => TONE_EVENT[getStatusDefinition('appointment', status).tone];

export const APPOINTMENT_STATUSES = Object.keys(STATUS_DEFINITIONS.appointment);
// Mirrors STATUS_TRANSITIONS in backend/services/appointmentService.js (the API answers 409 otherwise)
const APPOINTMENT_TRANSITIONS = {
    scheduled: ['confirmed', 'in-progress', 'completed', 'cancelled', 'no-show'],
    confirmed: ['scheduled', 'in-progress', 'completed', 'cancelled', 'no-show'],
    'in-progress': ['scheduled', 'confirmed', 'completed', 'cancelled'],
    completed: ['in-progress'],
    cancelled: ['scheduled', 'confirmed'],
    'no-show': ['scheduled', 'confirmed', 'cancelled'],
};

/** The statuses an appointment in `current` may be saved with: itself plus its allowed next steps. */
export const nextAppointmentStatuses = (current) => {
    const allowed = APPOINTMENT_TRANSITIONS[current];
    return allowed ? APPOINTMENT_STATUSES.filter((status) => status === current || allowed.includes(status)) : APPOINTMENT_STATUSES;
};

export const REQUEST_STATUSES = Object.keys(STATUS_DEFINITIONS.request);
export const TREATMENT_STATUSES = Object.keys(STATUS_DEFINITIONS.treatment);
