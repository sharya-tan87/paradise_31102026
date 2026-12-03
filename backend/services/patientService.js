/**
 * Patient validation schemas and creation rules, shared by the patient endpoints and the
 * appointment-request confirmation flow.
 */
const Joi = require('joi');
const { Patient } = require('../models');
const { thaiPhone, dateOnly, isDateOnly, normalisePhone } = require('../utils/validation');
const { ServiceError } = require('./errors');
const { todayInClinic } = require('./clinicCalendar');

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

module.exports = {
    createPatientSchema,
    updatePatientSchema,
    blankToNull,
    isSearchablePhone,
    findPatientsByPhone,
    createPatient
};
