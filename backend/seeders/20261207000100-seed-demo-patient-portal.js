'use strict';

/**
 * Demo data for the patient portal (development/test only; refuses NODE_ENV=production).
 *
 * Links the demo `patient` login (seeders/20251213130757-seed-test-users.js, password
 * `password123`) to a demo patient record HN-DEMO1 that has one upcoming appointment, one
 * completed treatment and one unpaid invoice for it.
 *
 * Idempotent and non-destructive: every demo row has a fixed id and is only created when missing;
 * nothing is created when the demo users are absent, and if the demo login is already linked to a
 * different (real) patient record, nothing is touched. down deletes only the demo rows by id.
 *
 * Rows are written through the models so the patient's phone is encrypted and money columns are
 * formatted exactly as the application does it.
 *
 * Run only this seeder: npx sequelize-cli db:seed --seed 20261207000100-seed-demo-patient-portal.js
 */

const IDS = Object.freeze({
    patient: '7d0c5c1e-4f5a-4e0b-9a51-0d3e5a000001',
    appointment: '7d0c5c1e-4f5a-4e0b-9a51-0d3e5a000002',
    treatment: '7d0c5c1e-4f5a-4e0b-9a51-0d3e5a000003',
    invoice: '7d0c5c1e-4f5a-4e0b-9a51-0d3e5a000004'
});
const DEMO_HN = 'HN-DEMO1';
const DEMO_INVOICE_NUMBER = 'INV-DEMO-00001';
const TREATMENT_COST = '1500.00';

function assertNotProduction() {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('The demo patient portal seeder must not run in production');
    }
}

const log = (message) => console.log(`[seed-demo-patient-portal] ${message}`);

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up() {
        assertNotProduction();
        const models = require('../models');
        const { User, Patient, Appointment, Treatment, Invoice, sequelize } = models;
        const { todayInClinic, addDays } = require('../services/clinicCalendar');

        try {
            const users = await User.findAll({
                where: { username: ['patient', 'dentist', 'staff'] },
                attributes: ['id', 'username', 'role']
            });
            const byName = Object.fromEntries(users.map((user) => [user.username, user]));
            const portalUser = byName.patient;
            if (!portalUser || portalUser.role !== 'patient' || !byName.dentist || !byName.staff) {
                log('demo users (patient, dentist, staff) not found - run the demo user seeder first; skipped');
                return;
            }

            const alreadyLinked = await Patient.findOne({ where: { userId: portalUser.id }, attributes: ['id', 'hn'] });
            if (alreadyLinked && alreadyLinked.id !== IDS.patient) {
                log(`demo patient login is already linked to ${alreadyLinked.hn}; left unchanged`);
                return;
            }

            const today = todayInClinic();
            await sequelize.transaction(async (transaction) => {
                let patient = await Patient.findByPk(IDS.patient, { transaction });
                if (!patient) {
                    patient = await Patient.create({
                        id: IDS.patient,
                        hn: DEMO_HN,
                        title: 'Ms.',
                        firstName: 'Demo',
                        lastName: 'Patient',
                        dateOfBirth: '1990-05-15',
                        gender: 'female',
                        phone: '0812345678',
                        email: 'patient@paradisedental.com',
                        address: '123 Demo Road, Phuket',
                        userId: portalUser.id,
                        active: true
                    }, { transaction });
                    log(`created patient ${DEMO_HN}`);
                } else if (!patient.userId) {
                    await patient.update({ userId: portalUser.id }, { transaction });
                    log(`linked ${patient.hn} to the demo patient login`);
                }

                if (!(await Appointment.findByPk(IDS.appointment, { transaction }))) {
                    await Appointment.create({
                        id: IDS.appointment,
                        patientHN: patient.hn,
                        appointmentDate: addDays(today, 7),
                        startTime: '10:00:00',
                        endTime: '10:30:00',
                        serviceType: 'Dental Check-up & Cleaning',
                        status: 'confirmed',
                        dentistId: byName.dentist.id,
                        notes: 'Demo appointment (internal note, never shown in the portal)',
                        createdBy: byName.staff.id,
                        active: true
                    }, { transaction });
                    log('created upcoming appointment');
                }

                if (!(await Invoice.findByPk(IDS.invoice, { transaction }))) {
                    await Invoice.create({
                        id: IDS.invoice,
                        invoiceNumber: DEMO_INVOICE_NUMBER,
                        patientHN: patient.hn,
                        invoiceDate: addDays(today, -14),
                        dueDate: addDays(today, 16),
                        lineItems: [{
                            treatmentId: IDS.treatment,
                            description: 'Scaling and polishing',
                            date: addDays(today, -14),
                            cost: Number(TREATMENT_COST)
                        }],
                        subtotal: TREATMENT_COST,
                        discount: '0.00',
                        vatIncluded: true,
                        taxAmount: '0.00',
                        totalAmount: TREATMENT_COST,
                        amountPaid: '0.00',
                        createdBy: byName.staff.id
                    }, { transaction });
                    log(`created unpaid invoice ${DEMO_INVOICE_NUMBER}`);
                }

                if (!(await Treatment.findByPk(IDS.treatment, { transaction }))) {
                    await Treatment.create({
                        id: IDS.treatment,
                        patientHN: patient.hn,
                        treatmentDate: addDays(today, -14),
                        procedureCodes: ['D1110'],
                        description: 'Scaling and polishing',
                        toothNumbers: [],
                        performedBy: byName.dentist.id,
                        clinicalNotes: 'Demo clinical note (never shown in the portal)',
                        estimatedCost: TREATMENT_COST,
                        status: 'completed',
                        invoiceId: IDS.invoice
                    }, { transaction });
                    log('created completed treatment');
                }
            });
        } finally {
            await sequelize.close();
        }
    },

    async down(queryInterface, Sequelize) {
        assertNotProduction();
        const { Op } = Sequelize;
        await queryInterface.bulkDelete('treatments', { id: IDS.treatment });
        await queryInterface.bulkDelete('payments', { invoiceId: IDS.invoice });
        await queryInterface.bulkDelete('invoices', { id: IDS.invoice });
        await queryInterface.bulkDelete('appointments', { id: IDS.appointment });
        await queryInterface.bulkDelete('patients', { id: { [Op.eq]: IDS.patient } });
    }
};
