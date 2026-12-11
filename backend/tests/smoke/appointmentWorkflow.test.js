const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'appointment-workflow-test-secret';

const app = require('../../app');
const { Appointment, AppointmentRequest, Patient, Procedure, TokenBlacklist, Treatment, User, sequelize } = require('../../models');
const { STATUS_TRANSITIONS, createAppointment, updateAppointment } = require('../../services/appointmentService');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

const manager = { id: crypto.randomUUID(), username: 'manager', role: 'manager', active: true };
const dentist = { id: crypto.randomUUID(), role: 'dentist', active: true };
const bearer = () => `Bearer ${jwt.sign({ userId: manager.id, username: 'manager', role: 'manager' }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;
const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const APPOINTMENT_ID = crypto.randomUUID();

const stubAuth = () => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => (id === dentist.id ? dentist : manager));
    jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transaction));
};

const appointmentRow = (overrides = {}) => {
    const row = {
        id: APPOINTMENT_ID,
        patientHN: 'HN-09999',
        appointmentDate: '2026-12-08',
        startTime: '10:00:00',
        endTime: '11:00:00',
        dentistId: null,
        status: 'scheduled',
        active: true,
        ...overrides
    };
    row.update = jest.fn(async (changes) => Object.assign(row, changes));
    return row;
};

describe('appointment status transitions', () => {
    const attempt = (from, to) => updateAppointment(appointmentRow({ status: from }), { status: to }, { userId: manager.id, transaction });

    beforeEach(() => {
        jest.spyOn(Appointment, 'findOne').mockResolvedValue(null);
    });

    it.each([
        ['scheduled', 'confirmed'], ['confirmed', 'in-progress'], ['in-progress', 'completed'],
        ['scheduled', 'cancelled'], ['confirmed', 'no-show'], ['cancelled', 'scheduled'],
        ['no-show', 'scheduled'], ['completed', 'in-progress'], ['completed', 'completed']
    ])('allows %s -> %s', async (from, to) => {
        await expect(attempt(from, to)).resolves.toMatchObject({ status: to });
    });

    it.each([
        ['completed', 'scheduled'], ['completed', 'cancelled'], ['completed', 'no-show'],
        ['cancelled', 'in-progress'], ['cancelled', 'completed'], ['no-show', 'completed'], ['in-progress', 'no-show']
    ])('rejects %s -> %s with 409', async (from, to) => {
        await expect(attempt(from, to)).rejects.toMatchObject({ status: 409, code: 'APPOINTMENT_STATUS_TRANSITION_INVALID' });
    });

    it('defines transitions for every appointment status', () => {
        expect(Object.keys(STATUS_TRANSITIONS).sort()).toEqual([...Appointment.rawAttributes.status.values].sort());
    });
});

describe('patient double-booking', () => {
    it('rejects a second overlapping appointment for the same patient, even without a dentist', async () => {
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ id: 'p1' });
        const findClash = jest.spyOn(Appointment, 'findOne').mockResolvedValue({ id: 'other', startTime: '10:00:00', endTime: '11:00:00' });
        const create = jest.spyOn(Appointment, 'create');

        await expect(createAppointment({
            patientHN: 'HN-09999', appointmentDate: '2026-12-08', startTime: '10:30', endTime: '11:30', serviceType: 'General Checkup'
        }, { userId: manager.id, transaction })).rejects.toMatchObject({ status: 409, code: 'APPOINTMENT_PATIENT_BUSY' });

        expect(findClash.mock.calls[0][0].where).toMatchObject({ patientHN: 'HN-09999', appointmentDate: '2026-12-08', active: true });
        expect(create).not.toHaveBeenCalled();
    });

    it('does not check overlaps when the appointment is being cancelled', async () => {
        const findClash = jest.spyOn(Appointment, 'findOne');
        await updateAppointment(appointmentRow(), { status: 'cancelled' }, { userId: manager.id, transaction });
        expect(findClash).not.toHaveBeenCalled();
    });
});

describe('PATCH /api/appointments/:id keeps the linked booking request in step', () => {
    beforeEach(stubAuth);

    const patchStatus = async (from, to) => {
        const row = appointmentRow({ status: from });
        jest.spyOn(Appointment, 'findOne').mockImplementation(async ({ where }) => (where.id === APPOINTMENT_ID ? row : null));
        jest.spyOn(Appointment, 'findByPk').mockResolvedValue(row);
        const updateRequests = jest.spyOn(AppointmentRequest, 'update').mockResolvedValue([1]);
        const response = await request(app).patch(`/api/appointments/${APPOINTMENT_ID}`).set('Authorization', bearer()).send({ status: to });
        return { response, updateRequests };
    };

    it.each([
        ['in-progress', 'completed', 'completed'],
        ['scheduled', 'cancelled', 'cancelled'],
        ['confirmed', 'no-show', 'cancelled'],
        ['cancelled', 'scheduled', 'confirmed']
    ])('appointment %s -> %s sets the request to %s', async (from, to, requestStatus) => {
        const { response, updateRequests } = await patchStatus(from, to);
        expect(response.status).toBe(200);
        expect(updateRequests).toHaveBeenCalledWith({ status: requestStatus }, { where: { appointmentId: APPOINTMENT_ID }, transaction });
    });

    it('answers 409 and leaves the request alone for an invalid transition', async () => {
        const { response, updateRequests } = await patchStatus('completed', 'cancelled');
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('APPOINTMENT_STATUS_TRANSITION_INVALID');
        expect(updateRequests).not.toHaveBeenCalled();
    });

    it('DELETE closes the open request of the deleted appointment', async () => {
        jest.spyOn(Appointment, 'update').mockResolvedValue([1]);
        const updateRequests = jest.spyOn(AppointmentRequest, 'update').mockResolvedValue([1]);
        const response = await request(app).delete(`/api/appointments/${APPOINTMENT_ID}`).set('Authorization', bearer());
        expect(response.status).toBe(200);
        expect(updateRequests.mock.calls[0][0]).toEqual({ status: 'cancelled' });
        expect(updateRequests.mock.calls[0][1].where.appointmentId).toBe(APPOINTMENT_ID);
    });
});

describe('PATCH /api/appointments/:requestId/status respects the booked appointment', () => {
    beforeEach(stubAuth);

    const patchRequest = async (requestStatus, linkedStatus, to) => {
        const row = { requestId: 'REQ-2026-09999', status: requestStatus, appointmentId: APPOINTMENT_ID, update: jest.fn() };
        jest.spyOn(AppointmentRequest, 'findOne').mockResolvedValue(row);
        jest.spyOn(Appointment, 'findOne').mockResolvedValue(appointmentRow({ status: linkedStatus }));
        const response = await request(app).patch('/api/appointments/REQ-2026-09999/status').set('Authorization', bearer()).send({ status: to });
        return { response, row };
    };

    it.each([
        ['confirmed', 'scheduled', 'pending', 'APPOINTMENT_REQUEST_BOOKED'],
        ['confirmed', 'completed', 'contacted', 'APPOINTMENT_REQUEST_BOOKED'],
        ['confirmed', 'scheduled', 'completed', 'APPOINTMENT_NOT_COMPLETED'],
        ['completed', 'completed', 'confirmed', 'APPOINTMENT_ALREADY_CLOSED'],
        ['confirmed', 'completed', 'cancelled', 'APPOINTMENT_ALREADY_CLOSED']
    ])('request %s with a %s appointment cannot become %s', async (requestStatus, linkedStatus, to, code) => {
        const { response, row } = await patchRequest(requestStatus, linkedStatus, to);
        expect(response.status).toBe(409);
        expect(response.body.code).toBe(code);
        expect(row.update).not.toHaveBeenCalled();
    });

    it('lets a request be completed once its appointment is completed', async () => {
        const { response, row } = await patchRequest('confirmed', 'completed', 'completed');
        expect(response.status).toBe(200);
        expect(row.update).toHaveBeenCalledWith({ status: 'completed' }, { transaction });
    });

    it('lets a request with a cancelled appointment go back to pending', async () => {
        const { response } = await patchRequest('cancelled', 'cancelled', 'pending');
        expect(response.status).toBe(200);
    });
});

describe('POST /api/treatments date rules', () => {
    beforeEach(() => {
        stubAuth();
        jest.spyOn(Procedure, 'findAll').mockResolvedValue([{ code: 'D0120', label: 'Periodic Oral Evaluation', price: '500.00', active: true }]);
    });

    const body = (overrides) => ({
        patientHN: 'HN-09999', treatmentDate: '2999-01-01', procedureCodes: ['D0120'], performedBy: dentist.id, ...overrides
    });

    it('rejects a completed treatment dated in the future', async () => {
        const create = jest.spyOn(Treatment, 'create');
        const response = await request(app).post('/api/treatments').set('Authorization', bearer()).send(body({ status: 'completed' }));
        expect(response.status).toBe(400);
        expect(response.body.details[0]).toMatchObject({ field: 'treatmentDate', code: 'DATE_IN_FUTURE' });
        expect(create).not.toHaveBeenCalled();
    });

    it('accepts a planned treatment dated in the future', async () => {
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ hn: 'HN-09999' });
        jest.spyOn(Treatment, 'create').mockImplementation(async (values) => ({ id: 't1', ...values }));
        const response = await request(app).post('/api/treatments').set('Authorization', bearer()).send(body({ status: 'planned' }));
        expect(response.status).toBe(201);
    });

    it('rejects an estimatedCost finer than one satang instead of rounding it', async () => {
        const create = jest.spyOn(Treatment, 'create');
        const response = await request(app).post('/api/treatments').set('Authorization', bearer()).send(body({ status: 'planned', estimatedCost: 10.999 }));
        expect(response.status).toBe(400);
        expect(response.body.details[0]).toMatchObject({ field: 'estimatedCost' });
        expect(create).not.toHaveBeenCalled();
    });

    it('stores a 2-decimal estimatedCost unchanged', async () => {
        jest.spyOn(Patient, 'findOne').mockResolvedValue({ hn: 'HN-09999' });
        const create = jest.spyOn(Treatment, 'create').mockImplementation(async (values) => ({ id: 't1', ...values }));
        const response = await request(app).post('/api/treatments').set('Authorization', bearer()).send(body({ status: 'planned', estimatedCost: 10.99 }));
        expect(response.status).toBe(201);
        expect(create.mock.calls[0][0].estimatedCost).toBe(10.99);
    });
});
