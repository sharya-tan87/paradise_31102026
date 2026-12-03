/**
 * Appointment scheduling rules shared by the calendar and the request-confirmation flow:
 * the end must be after the start, an assigned dentist must be an active dentist, and a dentist
 * cannot hold two overlapping active appointments.
 *
 * Callers pass a transaction: the dentist's user row is locked while checking for overlaps, which
 * serialises concurrent bookings for the same dentist.
 */
const { Appointment, Patient, User, Sequelize } = require('../models');
const { badRequest, conflict, notFound } = require('./errors');
const { toMinutes } = require('./clinicCalendar');

const { Op } = Sequelize;

/** The only user attributes any clinical response may include. */
const USER_PUBLIC_ATTRIBUTES = ['id', 'username', 'firstName', 'lastName', 'role'];

/** Statuses that occupy the dentist's time. */
const BLOCKING_STATUSES = ['scheduled', 'confirmed', 'in-progress', 'completed'];

const SCHEDULE_FIELDS = ['appointmentDate', 'startTime', 'endTime', 'dentistId', 'status'];

const appointmentIncludes = () => [
    { model: Patient, as: 'patient', attributes: ['hn', 'firstName', 'lastName', 'phone'] },
    { model: User, as: 'dentist', attributes: USER_PUBLIC_ATTRIBUTES }
];

const hhmm = (time) => time.slice(0, 5);

/**
 * Throws 400 unless `userId` is an active user with role dentist.
 * @param {string} userId
 * @param {{ field?: string, transaction?: object, lock?: boolean }} [options]
 */
const assertActiveDentist = async (userId, { field = 'dentistId', transaction, lock = false } = {}) => {
    const dentist = await User.findByPk(userId, {
        attributes: ['id', 'role', 'active'],
        transaction,
        ...(lock && transaction ? { lock: transaction.LOCK.UPDATE } : {})
    });
    if (!dentist || dentist.role !== 'dentist' || !dentist.active) {
        throw badRequest('Validation failed', [{ field, message: `${field} must be an active dentist` }]);
    }
};

const assertPatientExists = async (hn, transaction) => {
    const patient = await Patient.findOne({ where: { hn, active: true }, attributes: ['id'], transaction });
    if (!patient) {
        throw notFound('Patient not found');
    }
};

const assertTimeOrder = (startTime, endTime) => {
    if (toMinutes(endTime) <= toMinutes(startTime)) {
        throw badRequest('Validation failed', [{ field: 'endTime', message: 'endTime must be after startTime' }]);
    }
};

const assertNoOverlap = async ({ id, dentistId, appointmentDate, startTime, endTime }, transaction) => {
    const where = {
        dentistId,
        appointmentDate,
        active: true,
        status: { [Op.in]: BLOCKING_STATUSES },
        startTime: { [Op.lt]: endTime },
        endTime: { [Op.gt]: startTime }
    };
    if (id) {
        where.id = { [Op.ne]: id };
    }
    // A locking read sees rows committed by a transaction that held the dentist lock before us.
    const clash = await Appointment.findOne({
        where,
        attributes: ['id', 'startTime', 'endTime'],
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (clash) {
        throw conflict(
            `The dentist already has an appointment from ${hhmm(clash.startTime)} to ${hhmm(clash.endTime)} on this date`
        );
    }
};

const validateSchedule = async (appointment, transaction) => {
    assertTimeOrder(appointment.startTime, appointment.endTime);
    if (!appointment.dentistId) {
        return;
    }
    await assertActiveDentist(appointment.dentistId, { transaction, lock: true });
    if (BLOCKING_STATUSES.includes(appointment.status)) {
        await assertNoOverlap(appointment, transaction);
    }
};

/**
 * Creates an appointment after validating the patient and the schedule.
 * @param {object} fields Validated appointment fields
 * @param {{ userId: string, transaction: object }} context
 */
const createAppointment = async (fields, { userId, transaction }) => {
    const data = { status: 'scheduled', dentistId: null, ...fields };
    await assertPatientExists(data.patientHN, transaction);
    await validateSchedule(data, transaction);
    return Appointment.create({ ...data, createdBy: userId, updatedBy: userId }, { transaction });
};

/**
 * Applies `changes` to a (locked) appointment, re-validating the schedule when it changes.
 * @param {object} appointment Appointment instance loaded inside `transaction`
 * @param {object} changes Validated subset of appointment fields
 * @param {{ userId: string, transaction: object }} context
 */
const updateAppointment = async (appointment, changes, { userId, transaction }) => {
    if (changes.patientHN && changes.patientHN !== appointment.patientHN) {
        await assertPatientExists(changes.patientHN, transaction);
    }
    if (SCHEDULE_FIELDS.some((field) => field in changes)) {
        const merged = {
            id: appointment.id,
            appointmentDate: appointment.appointmentDate,
            startTime: hhmm(appointment.startTime),
            endTime: hhmm(appointment.endTime),
            dentistId: appointment.dentistId,
            status: appointment.status,
            ...changes
        };
        await validateSchedule(merged, transaction);
    }
    return appointment.update({ ...changes, updatedBy: userId }, { transaction });
};

module.exports = {
    USER_PUBLIC_ATTRIBUTES,
    BLOCKING_STATUSES,
    appointmentIncludes,
    assertActiveDentist,
    createAppointment,
    updateAppointment
};
