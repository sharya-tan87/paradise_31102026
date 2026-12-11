/**
 * Patient portal (PRD F-003): a `patient`-role user reads their OWN appointments, treatment history,
 * invoices and balance.
 *
 * The patient record is always resolved from the authenticated user (req.user.userId ->
 * patients.userId, active records only); no HN or user id is ever taken from the request. An
 * account that staff have not linked yet gets `linked: false` and empty lists (200, not an error).
 *
 * Responses are built field by field from allow-lists, so clinical notes, internal notes, cost
 * estimates, audit columns and request metadata (IP, user agent) can never leak through.
 */
const { Appointment, AppointmentRequest, Invoice, Patient, Payment, Treatment, User, Sequelize } = require('../models');
const { sendError } = require('../services/errors');
const { todayInClinic } = require('../services/clinicCalendar');
const { findProceduresByCodes, LABEL_ATTRIBUTES } = require('../services/procedureService');
const { toSatang, toBaht } = require('../utils/money');

const { Op, fn, col, where: sqlWhere } = Sequelize;

const UPCOMING_STATUSES = ['scheduled', 'confirmed', 'in-progress'];
const OPEN_REQUEST_STATUSES = ['pending', 'contacted'];
const PAST_LIMIT = 50;
const LIST_LIMIT = 200;

const USER_FIELDS = ['id', 'username', 'email', 'firstName', 'lastName'];
const PATIENT_FIELDS = ['hn', 'title', 'firstName', 'lastName', 'dateOfBirth', 'gender', 'phone', 'email', 'address'];
const DENTIST_INCLUDE = { model: User, as: 'dentist', attributes: ['firstName', 'lastName'] };

/** The active patient record linked to the authenticated user, or null. Never `raw` (PHI getters). */
const findLinkedPatient = (userId, attributes = PATIENT_FIELDS) =>
    Patient.findOne({ where: { userId, active: true }, attributes });

const dentistName = (dentist) => {
    if (!dentist) return null;
    const name = `${dentist.firstName || ''} ${dentist.lastName || ''}`.trim();
    return name || null;
};

/** 'HH:mm:ss' (MySQL TIME) -> 'HH:mm'. */
const hhmm = (time) => (typeof time === 'string' ? time.slice(0, 5) : time ?? null);

/** JSON columns may come back as strings (MariaDB stores JSON as LONGTEXT); always return an array. */
const toArray = (value) => {
    let parsed = value;
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed);
        } catch {
            return parsed.trim() ? [parsed] : [];
        }
    }
    if (Array.isArray(parsed)) return parsed;
    return parsed === null || parsed === undefined ? [] : [parsed];
};

const toStringArray = (value) =>
    toArray(value).filter((item) => item !== null && item !== undefined && item !== '').map(String);

const money = (value) => toBaht(toSatang(value));

const toAppointment = (appointment) => ({
    id: appointment.id,
    appointmentDate: appointment.appointmentDate,
    startTime: hhmm(appointment.startTime),
    endTime: hhmm(appointment.endTime),
    serviceType: appointment.serviceType,
    status: appointment.status,
    dentistName: dentistName(appointment.dentist)
});

const toRequest = (request) => ({
    requestId: request.requestId,
    preferredDate: request.preferredDate,
    preferredTime: request.preferredTime,
    serviceType: request.serviceType,
    status: request.status,
    createdAt: request.created_at ?? request.createdAt ?? null
});

const toProcedureLabels = (procedure) => ({
    code: procedure.code,
    label: procedure.label,
    labelTh: procedure.labelTh ?? null,
    patientLabel: procedure.patientLabel ?? null,
    patientLabelTh: procedure.patientLabelTh ?? null
});

const toTreatment = (treatment) => ({
    id: treatment.id,
    treatmentDate: treatment.treatmentDate,
    description: treatment.description ?? null,
    procedureCodes: toStringArray(treatment.procedureCodes),
    toothNumbers: toStringArray(treatment.toothNumbers),
    status: treatment.status,
    dentistName: dentistName(treatment.dentist)
});

const toLineItem = (item) => {
    if (!item || typeof item !== 'object') {
        return { description: String(item ?? ''), date: null, cost: 0 };
    }
    return {
        description: item.description ?? '',
        date: item.date ?? null,
        cost: money(item.cost)
    };
};

const toInvoice = (invoice) => {
    const totalSatang = toSatang(invoice.totalAmount);
    const balanceSatang = Math.max(0, totalSatang - toSatang(invoice.amountPaid));
    return {
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        dueDate: invoice.dueDate ?? null,
        lineItems: toArray(invoice.lineItems).map(toLineItem),
        // How the line items become the total: subtotal - discount + VAT (when charged) = total.
        subtotal: money(invoice.subtotal),
        discount: money(invoice.discount),
        vatIncluded: Boolean(invoice.vatIncluded),
        taxAmount: money(invoice.taxAmount),
        total: toBaht(totalSatang),
        balance: toBaht(balanceSatang),
        paymentStatus: invoice.paymentStatus,
        payments: (invoice.payments || []).map((payment) => ({
            amount: money(payment.amount),
            paymentDate: payment.paymentDate,
            paymentMethod: payment.paymentMethod
        }))
    };
};

/**
 * Open booking requests (not converted to an appointment yet) sent from one of `emails`,
 * matched case-insensitively.
 */
const findOpenRequests = (emails) => {
    const addresses = [...new Set(emails.filter(Boolean).map((email) => email.trim().toLowerCase()))];
    if (addresses.length === 0) return [];
    return AppointmentRequest.findAll({
        where: {
            [Op.and]: [
                { appointmentId: null, status: { [Op.in]: OPEN_REQUEST_STATUSES } },
                sqlWhere(fn('LOWER', col('email')), { [Op.in]: addresses })
            ]
        },
        attributes: ['requestId', 'preferredDate', 'preferredTime', 'serviceType', 'status', 'created_at'],
        order: [['preferredDate', 'ASC'], ['created_at', 'ASC']],
        limit: PAST_LIMIT
    });
};

/** GET /api/portal/me */
exports.getMe = async (req, res) => {
    try {
        const [user, patient] = await Promise.all([
            User.findByPk(req.user.userId, { attributes: USER_FIELDS }),
            findLinkedPatient(req.user.userId)
        ]);
        return res.status(200).json({
            success: true,
            data: {
                user: user
                    ? Object.fromEntries(USER_FIELDS.map((field) => [field, user[field] ?? null]))
                    : { id: req.user.userId, username: req.user.username, email: null, firstName: null, lastName: null },
                patient: patient
                    ? Object.fromEntries(PATIENT_FIELDS.map((field) => [field, patient[field] ?? null]))
                    : null
            }
        });
    } catch (error) {
        return sendError(res, error, 'Failed to load your profile', { userId: req.user.userId });
    }
};

/** GET /api/portal/appointments */
exports.getAppointments = async (req, res) => {
    try {
        const [user, patient] = await Promise.all([
            User.findByPk(req.user.userId, { attributes: ['email'] }),
            findLinkedPatient(req.user.userId, ['hn', 'email'])
        ]);
        const requests = await findOpenRequests([user?.email, patient?.email]);

        if (!patient) {
            return res.status(200).json({
                success: true,
                data: { linked: false, upcoming: [], past: [], requests: requests.map(toRequest) }
            });
        }

        const today = todayInClinic();
        const isUpcoming = { appointmentDate: { [Op.gte]: today }, status: { [Op.in]: UPCOMING_STATUSES } };
        const attributes = ['id', 'appointmentDate', 'startTime', 'endTime', 'serviceType', 'status'];

        const [upcoming, past] = await Promise.all([
            Appointment.findAll({
                where: { patientHN: patient.hn, active: true, ...isUpcoming },
                attributes,
                include: [DENTIST_INCLUDE],
                order: [['appointmentDate', 'ASC'], ['startTime', 'ASC']],
                limit: LIST_LIMIT
            }),
            Appointment.findAll({
                where: {
                    patientHN: patient.hn,
                    active: true,
                    [Op.or]: [
                        { appointmentDate: { [Op.lt]: today } },
                        { status: { [Op.notIn]: UPCOMING_STATUSES } }
                    ]
                },
                attributes,
                include: [DENTIST_INCLUDE],
                order: [['appointmentDate', 'DESC'], ['startTime', 'DESC']],
                limit: PAST_LIMIT
            })
        ]);

        return res.status(200).json({
            success: true,
            data: {
                linked: true,
                upcoming: upcoming.map(toAppointment),
                past: past.map(toAppointment),
                requests: requests.map(toRequest)
            }
        });
    } catch (error) {
        return sendError(res, error, 'Failed to load your appointments', { userId: req.user.userId });
    }
};

/** GET /api/portal/treatments */
exports.getTreatments = async (req, res) => {
    try {
        const patient = await findLinkedPatient(req.user.userId, ['hn']);
        if (!patient) {
            return res.status(200).json({ success: true, data: { linked: false, treatments: [] } });
        }

        const treatments = await Treatment.findAll({
            where: { patientHN: patient.hn },
            attributes: ['id', 'treatmentDate', 'description', 'procedureCodes', 'toothNumbers', 'status', 'created_at'],
            include: [DENTIST_INCLUDE],
            order: [['treatmentDate', 'DESC'], ['created_at', 'DESC']],
            limit: LIST_LIMIT
        });

        // Names (never prices) of just the procedures in this patient's own records, so the portal
        // can show plain-language names without any access to the clinic's procedure list.
        const codes = treatments.flatMap((treatment) => toStringArray(treatment.procedureCodes));
        const procedures = [...(await findProceduresByCodes(codes, { attributes: LABEL_ATTRIBUTES })).values()]
            .map(toProcedureLabels);

        return res.status(200).json({
            success: true,
            data: { linked: true, treatments: treatments.map(toTreatment), procedures }
        });
    } catch (error) {
        return sendError(res, error, 'Failed to load your treatment history', { userId: req.user.userId });
    }
};

/** GET /api/portal/invoices */
exports.getInvoices = async (req, res) => {
    try {
        const patient = await findLinkedPatient(req.user.userId, ['hn']);
        if (!patient) {
            return res.status(200).json({
                success: true,
                data: { linked: false, outstandingBalance: 0, invoices: [] }
            });
        }

        const invoices = await Invoice.findAll({
            where: { patientHN: patient.hn },
            attributes: [
                'id', 'invoiceNumber', 'invoiceDate', 'dueDate', 'lineItems', 'subtotal', 'discount',
                'vatIncluded', 'taxAmount', 'totalAmount', 'amountPaid', 'paymentStatus', 'created_at'
            ],
            include: [{
                model: Payment,
                as: 'payments',
                attributes: ['amount', 'paymentDate', 'paymentMethod', 'created_at']
            }],
            order: [
                ['invoiceDate', 'DESC'],
                ['created_at', 'DESC'],
                [{ model: Payment, as: 'payments' }, 'paymentDate', 'ASC'],
                [{ model: Payment, as: 'payments' }, 'created_at', 'ASC']
            ]
        });

        const serialised = invoices.map(toInvoice);
        const outstandingSatang = serialised
            .filter((invoice) => invoice.paymentStatus !== 'paid')
            .reduce((sum, invoice) => sum + toSatang(invoice.balance), 0);

        return res.status(200).json({
            success: true,
            data: { linked: true, outstandingBalance: toBaht(outstandingSatang), invoices: serialised }
        });
    } catch (error) {
        return sendError(res, error, 'Failed to load your invoices', { userId: req.user.userId });
    }
};

// Exposed for unit tests.
exports._internal = { toArray, toStringArray, toInvoice, toTreatment, toAppointment };
