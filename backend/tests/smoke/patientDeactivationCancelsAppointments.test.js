const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Models are stubbed: these tests never open a database connection.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = 'patient-deactivation-test-secret';

const app = require('../../app');
const { Appointment, AppointmentRequest, Patient, TokenBlacklist, User, sequelize } = require('../../models');
const { upcomingAppointmentsWhere } = require('../../services/patientService');

afterAll(() => sequelize.close());
afterEach(() => jest.restoreAllMocks());

const staff = { id: crypto.randomUUID(), username: 'desk', role: 'staff', active: true };
const bearer = () => `Bearer ${jwt.sign({ userId: staff.id, username: 'desk', role: 'staff' }, process.env.JWT_SECRET, { expiresIn: '5m' })}`;

const transactionHandle = { LOCK: { UPDATE: 'UPDATE' } };

const stubAuth = () => {
    jest.spyOn(TokenBlacklist, 'isBlacklisted').mockResolvedValue(false);
    jest.spyOn(User, 'findByPk').mockResolvedValue(staff);
};

const stubPatient = (patient) => jest.spyOn(Patient, 'findOne').mockResolvedValue(patient);

describe('DELETE /api/patients/:hn cancels upcoming appointments', () => {
    let patient;
    beforeEach(() => {
        stubAuth();
        patient = { hn: 'HN-09999', update: jest.fn().mockResolvedValue(undefined) };
        jest.spyOn(sequelize, 'transaction').mockImplementation(async (callback) => callback(transactionHandle));
    });

    it('cancels the upcoming appointments and linked open requests in one transaction', async () => {
        stubPatient(patient);
        const findAll = jest.spyOn(Appointment, 'findAll').mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);
        const updateAppointments = jest.spyOn(Appointment, 'update').mockResolvedValue([2]);
        const updateRequests = jest.spyOn(AppointmentRequest, 'update').mockResolvedValue([1]);

        const response = await request(app).delete('/api/patients/HN-09999').set('Authorization', bearer());

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ cancelledAppointments: 2, cancelledRequests: 1 });
        expect(sequelize.transaction).toHaveBeenCalledTimes(1);

        // Every write ran inside the same transaction, with the rows locked first.
        expect(findAll.mock.calls[0][0]).toMatchObject({ transaction: transactionHandle, lock: 'UPDATE' });
        const [appointmentChanges, appointmentOptions] = updateAppointments.mock.calls[0];
        expect(appointmentChanges).toEqual({ status: 'cancelled', updatedBy: staff.id });
        expect(appointmentOptions.transaction).toBe(transactionHandle);
        const [requestChanges, requestOptions] = updateRequests.mock.calls[0];
        expect(requestChanges).toEqual({ status: 'cancelled' });
        expect(requestOptions.transaction).toBe(transactionHandle);
        expect(patient.update).toHaveBeenCalledWith({ active: false }, { transaction: transactionHandle });
    });

    it('only deactivates when there is nothing upcoming', async () => {
        stubPatient(patient);
        jest.spyOn(Appointment, 'findAll').mockResolvedValue([]);
        const updateAppointments = jest.spyOn(Appointment, 'update');
        const updateRequests = jest.spyOn(AppointmentRequest, 'update');

        const response = await request(app).delete('/api/patients/HN-09999').set('Authorization', bearer());

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ cancelledAppointments: 0, cancelledRequests: 0 });
        expect(updateAppointments).not.toHaveBeenCalled();
        expect(updateRequests).not.toHaveBeenCalled();
        expect(patient.update).toHaveBeenCalledWith({ active: false }, expect.anything());
    });

    it('leaves the patient active when cancelling fails (the transaction rolls back)', async () => {
        stubPatient(patient);
        jest.spyOn(Appointment, 'findAll').mockResolvedValue([{ id: 'a1' }]);
        jest.spyOn(Appointment, 'update').mockRejectedValue(new Error('lock wait timeout'));

        const response = await request(app).delete('/api/patients/HN-09999').set('Authorization', bearer());

        expect(response.status).toBe(500);
        expect(patient.update).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown or already inactive patient', async () => {
        stubPatient(null);
        const response = await request(app).delete('/api/patients/HN-00000').set('Authorization', bearer());
        expect(response.status).toBe(404);
    });
});

describe('GET /api/patients/:hn/deactivation-impact', () => {
    it('counts the upcoming appointments that deactivation would cancel', async () => {
        stubAuth();
        stubPatient({ id: 'p1' });
        const count = jest.spyOn(Appointment, 'count').mockResolvedValue(3);

        const response = await request(app).get('/api/patients/HN-09999/deactivation-impact').set('Authorization', bearer());

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ upcomingAppointments: 3 });
        expect(count.mock.calls[0][0].where.patientHN).toBe('HN-09999');
    });

    it('requires authentication', async () => {
        const response = await request(app).get('/api/patients/HN-09999/deactivation-impact');
        expect(response.status).toBe(401);
    });
});

describe('which appointments count as upcoming', () => {
    const { Op } = require('sequelize');

    it('matches only scheduled/confirmed active appointments later today or on a later date', () => {
        const where = upcomingAppointmentsWhere('HN-1', { date: '2026-12-06', time: '14:30' });
        expect(where.patientHN).toBe('HN-1');
        expect(where.active).toBe(true);
        expect(where.status[Op.in]).toEqual(['scheduled', 'confirmed']);
        expect(where[Op.or]).toEqual([
            { appointmentDate: { [Op.gt]: '2026-12-06' } },
            { appointmentDate: '2026-12-06', startTime: { [Op.gte]: '14:30:00' } }
        ]);
    });
});
