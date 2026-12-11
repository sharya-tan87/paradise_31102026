import { toAmount } from '../../utils/money';
import { toDateOnly, toTime24h } from '../clinical/format';
import { todayLocal } from '../../utils/date';

/** "First Last" or '' (never the username). */
export const fullName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ').trim();

const appointmentKey = (appointment) => `${toDateOnly(appointment?.appointmentDate)} ${toTime24h(appointment?.startTime)}`;

/** Copy of `appointments` ordered by date and start time; `descending` for history lists. */
export const sortAppointments = (appointments, descending = false) => {
    const sorted = [...(appointments || [])].sort((a, b) => appointmentKey(a).localeCompare(appointmentKey(b)));
    return descending ? sorted.reverse() : sorted;
};

/** "HH:mm–HH:mm", or just the start time when the end is unknown. */
export const timeRange = (start, end) => {
    const from = toTime24h(start);
    const to = toTime24h(end);
    return from && to ? `${from}–${to}` : from || to || '-';
};

/**
 * An invoice line item in any of the shapes the billing screens produce:
 * { description, date, cost } from treatments, or { description|name, quantity, unitPrice|price, amount|total }.
 */
export const normalizeLineItem = (item) => {
    const source = item && typeof item === 'object' ? item : {};
    const quantity = Number(source.quantity);
    const unitPrice = source.unitPrice ?? source.price;
    const explicit = source.cost ?? source.amount ?? source.total ?? source.lineTotal;
    let amount = null;
    if (explicit !== undefined && explicit !== null && explicit !== '') amount = toAmount(explicit);
    else if (unitPrice !== undefined && unitPrice !== null) amount = toAmount(unitPrice) * (Number.isFinite(quantity) && quantity > 0 ? quantity : 1);
    return {
        label: String(source.description || source.name || source.serviceName || source.procedureCode || '').trim(),
        date: source.date || source.treatmentDate || null,
        quantity: Number.isFinite(quantity) && quantity > 1 ? quantity : null,
        amount,
    };
};

/** Something is still owed and the due date has passed (dates compared on the clinic calendar). */
export const isOverdue = (invoice, today = todayLocal()) => {
    const due = toDateOnly(invoice?.dueDate);
    return Boolean(due) && due < today && (Number(invoice?.balance) || 0) > 0;
};
