/**
 * Patient validation schemas and creation rules, shared by the patient endpoints and the
 * appointment-request confirmation flow.
 */
const Joi = require('joi');
const { Patient, Appointment, AppointmentRequest, Sequelize } = require('../models');
const { thaiPhone, dateOnly, isDateOnly, normalisePhone } = require('../utils/validation');
const { ServiceError, notFound } = require('./errors');
const { todayInClinic } = require('./clinicCalendar');
const { nowInClinic } = require('../utils/clinicTime');

const { Op } = Sequelize;

const optionalText = (max) => Joi.string().trim().max(max).allow(null, '');

const dateOfBirth = dateOnly.custom((value, helpers) =>
    (!isDateOnly(value) || value <= todayInClinic() ? value : helpers.error('date.future'))
).messages({ 'date.future': 'dateOfBirth cannot be in the future' });

const fields = {
    title: Joi.string().valid('Mr.', 'Ms.', 'Mrs.', 'Dr.'),
    firstName: Joi.string().trim().min(1).max(100),
    lastName: Joi.string().trim().min(1).max(100),
    dateOfBirth,
    gender: Joi.string().valid('male', 'female', 'other'),
    phone: thaiPhone,
    email: Joi.string().trim().email().max(100).allow(null, ''),
    address: optionalText(1000),
    emergencyContactName: optionalText(100),
    emergencyContactPhone: thaiPhone.allow(null, ''),
    dentalComplaint: optionalText(2000),
    lastDentalVisit: optionalText(100),
    medicalHistory: optionalText(5000),
    allergies: optionalText(5000),
    currentMedications: optionalText(5000)
};

const REQUIRED_ON_CREATE = ['title', 'firstName', 'lastName', 'dateOfBirth', 'gender', 'phone'];

const createPatientSchema = Joi.object({
    ...fields,
    ...Object.fromEntries(REQUIRED_ON_CREATE.map((key) => [key, fields[key].required()])),
    force: Joi.boolean().default(false)
});

// hn, id and active are not listed, so stripUnknown makes them immutable through this endpoint.
const updatePatientSchema = Joi.object(fields).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

/** Stores empty optional strings as NULL. */
const blankToNull = (data) =>
    Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value === '' ? null : value]));

const isSearchablePhone = (value) => {
    const digits = normalisePhone(value);
    return /^0\d{8,9}$/.test(digits) && /^[\d\s-]+$/.test(value.trim());
};

/** Active patients whose phone matches exactly (via the phone hash). */
const findPatientsByPhone = (phone, transaction) =>
    Patient.findAll({
        where: { phoneHash: Patient.hashPhone(phone), active: true },
        order: [['created_at', 'ASC']],
        transaction
    });

/**
 * Creates a patient with a new HN. Rejects a probable duplicate (same name, date of birth and
 * phone as an active patient) with 409 unless `force` is true.
 * @param {object} data Output of createPatientSchema (without `force`)
 * @param {{ force?: boolean, transaction?: object }} [options]
 */
const createPatient = async (data, { force = false, transaction } = {}) => {
    const record = blankToNull(data);
    if (!force) {
        const duplicate = await Patient.findOne({
            where: {
                firstName: record.firstName,
                lastName: record.lastName,
                dateOfBirth: record.dateOfBirth,
                phoneHash: Patient.hashPhone(record.phone),
                active: true
            },
            attributes: ['hn'],
            transaction
        });
        if (duplicate) {
            throw new ServiceError(
                409,
                `A patient with the same name, date of birth and phone already exists (${duplicate.hn}). Send force: true to create another record.`,
                { code: 'DUPLICATE_PATIENT' }
            );
        }
    }
    const hn = await Patient.generateHN({ transaction });
    return Patient.create({ ...record, hn }, { transaction });
};

/** Appointments that are still waiting to happen; deactivating the patient cancels these. */
const OPEN_APPOINTMENT_STATUSES = ['scheduled', 'confirmed'];
/** Request statuses that still represent a live booking (the rest are final). */
const OPEN_REQUEST_STATUSES = ['pending', 'contacted', 'confirmed'];

/**
 * Where-clause for the patient's appointments that have not started yet (clinic-local time) and
 * are still scheduled or confirmed. Past, in-progress, completed and no-show ones never match.
 */
const upcomingAppointmentsWhere = (hn, now = nowInClinic()) => ({
    patientHN: hn,
    active: true,
    status: { [Op.in]: OPEN_APPOINTMENT_STATUSES },
    [Op.or]: [
        { appointmentDate: { [Op.gt]: now.date } },
        { appointmentDate: now.date, startTime: { [Op.gte]: `${now.time}:00` } }
    ]
});

/** Number of upcoming appointments a deactivation would cancel (for the confirmation dialog). */
const countUpcomingAppointments = (hn) => Appointment.count({ where: upcomingAppointmentsWhere(hn) });

/**
 * Deactivates an active patient and cancels their upcoming appointments, plus any still-open
 * booking request linked to one of those appointments, using the usual cancel convention (status
 * 'cancelled', updatedBy). Run inside `transaction` so it all commits or none of it does.
 * Reactivating the patient later does not restore the cancelled appointments.
 * @returns {Promise<{ cancelledAppointments: number, cancelledRequests: number }>}
 */
const deactivatePatient = async (hn, { userId, transaction }) => {
    const patient = await Patient.findOne({
        where: { hn, active: true },
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (!patient) {
        throw notFound('Patient not found');
    }

    const upcoming = await Appointment.findAll({
        where: upcomingAppointmentsWhere(hn),
        attributes: ['id'],
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    const ids = upcoming.map((appointment) => appointment.id);

    let cancelledRequests = 0;
    if (ids.length > 0) {
        await Appointment.update(
            { status: 'cancelled', updatedBy: userId },
            { where: { id: { [Op.in]: ids } }, transaction }
        );
        [cancelledRequests] = await AppointmentRequest.update(
            { status: 'cancelled' },
            { where: { appointmentId: { [Op.in]: ids }, status: { [Op.in]: OPEN_REQUEST_STATUSES } }, transaction }
        );
    }

    await patient.update({ active: false }, { transaction });
    return { cancelledAppointments: ids.length, cancelledRequests };
};

module.exports = {
    createPatientSchema,
    updatePatientSchema,
    blankToNull,
    isSearchablePhone,
    findPatientsByPhone,
    createPatient,
    upcomingAppointmentsWhere,
    countUpcomingAppointments,
    deactivatePatient
};
