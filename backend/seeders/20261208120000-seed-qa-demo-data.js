'use strict';

/**
 * Demo data so every screen of the app has content (development/test only; refuses
 * NODE_ENV=production).
 *
 * Adds, on top of the demo users (20251213130757-seed-test-users.js) and the demo patient portal
 * record (20261207000100-seed-demo-patient-portal.js):
 *   - two more dentist logins (dentist2, dentist3; password `password123`) and a public profile
 *     (Thai + English bio, specializations, services) for each dentist login;
 *   - 12 patients; appointments in the past, today and over the next two weeks in every status;
 *     public appointment requests in every status;
 *   - treatments, invoices in every payment state (with discount and VAT) and their payments;
 *   - expenses over six months in several categories; inventory items (some below their reorder
 *     level) with their stock movements;
 *   - extra history for the demo `patient` login (past visits, treatments, a paid and a
 *     partially-paid invoice, another upcoming appointment).
 *
 * Dates are relative to "today" in clinic time (Asia/Bangkok) and skip Mondays (clinic closed).
 *
 * Idempotent and non-destructive: every row has a fixed id (requests a fixed REQ-DEMO-* number)
 * and is only created when missing; existing rows are never changed. Nothing is created when the
 * demo users are absent. Rows are written through the models so the patient phone is encrypted,
 * HN / invoice numbers come from the sequence counters and money columns are formatted the way
 * the application does it. Invoice totals use the same rules as controllers/invoiceController.js
 * (VAT, when charged, is added on top of the discounted subtotal).
 *
 * Run only this seeder: npx sequelize-cli db:seed --seed 20261208120000-seed-qa-demo-data.js
 */

const SEED = 'seed-qa-demo-data';
const log = (message) => console.log(`[${SEED}] ${message}`);

// Fixed UUIDs: 5eed0a00-de00-4000-8000-<group:2 hex><n:10 digits>
const GROUPS = Object.freeze({
    user: '01', profile: '02', patient: '03', appointment: '04', treatment: '05', invoice: '06',
    payment: '07', expense: '08', item: '09', movement: '0a', dentistService: '0b'
});
const id = (group, n) => `5eed0a00-de00-4000-8000-${GROUPS[group]}${String(n).padStart(10, '0')}`;

const DEMO_PATIENT_ID = '7d0c5c1e-4f5a-4e0b-9a51-0d3e5a000001'; // from the patient portal seeder

function assertNotProduction() {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('The QA demo data seeder must not run in production');
    }
}

const EXTRA_DENTISTS = [
    { n: 1, username: 'dentist2', firstName: 'Ploy', lastName: 'Srisuwan', email: 'dentist2@paradisedental.com' },
    { n: 2, username: 'dentist3', firstName: 'Krit', lastName: 'Wongsakul', email: 'dentist3@paradisedental.com' }
];

// keyed by username
const PROFILES = {
    dentist: {
        n: 1,
        licenseNumber: 'ท.12345',
        specializations: ['general_dentistry', 'endodontics'],
        education: [{ degree: 'DDS', institution: 'Chulalongkorn University', year: 2010 }],
        certificates: [{ name: 'Advanced Endodontics', issuedBy: 'Thai Endodontic Society', issuedDate: '2015-06-01', expiryDate: null }],
        experience: '15 years in general practice and root canal treatment.',
        bio: 'Our lead dentist, focused on gentle general care and root canal treatment that saves natural teeth.',
        bioTh: 'ทันตแพทย์หลักของคลินิก เชี่ยวชาญการดูแลสุขภาพช่องปากทั่วไปและการรักษารากฟันอย่างอ่อนโยน',
        consultationFee: '500.00',
        services: ['General Checkup', 'Teeth Cleaning', 'Dental Filling', 'Root Canal Treatment']
    },
    dentist2: {
        n: 2,
        licenseNumber: 'ท.23456',
        specializations: ['orthodontics', 'cosmetic_dentistry'],
        education: [{ degree: 'DDS', institution: 'Mahidol University', year: 2013 }, { degree: 'MSc Orthodontics', institution: 'Mahidol University', year: 2017 }],
        certificates: [{ name: 'Certified Clear Aligner Provider', issuedBy: 'Align Technology', issuedDate: '2019-03-15', expiryDate: null }],
        experience: '10 years of orthodontic and cosmetic practice.',
        bio: 'Orthodontist who designs braces and clear aligner plans, plus whitening and veneers for confident smiles.',
        bioTh: 'ทันตแพทย์จัดฟัน ดูแลการจัดฟันโลหะและจัดฟันใส รวมถึงการฟอกสีฟันและวีเนียร์เพื่อรอยยิ้มที่มั่นใจ',
        consultationFee: '800.00',
        services: ['Braces (Metal)', 'Clear Aligners', 'Teeth Whitening', 'Porcelain Veneer']
    },
    dentist3: {
        n: 3,
        licenseNumber: 'ท.34567',
        specializations: ['oral_surgery', 'implantology', 'pediatric_dentistry'],
        education: [{ degree: 'DDS', institution: 'Chiang Mai University', year: 2008 }],
        certificates: [{ name: 'Implant Surgery Fellowship', issuedBy: 'ITI', issuedDate: '2014-09-10', expiryDate: null }],
        experience: '17 years of oral surgery, implants and children\'s dentistry.',
        bio: 'Oral surgeon for wisdom teeth, extractions and implants, and a calm, friendly dentist for children.',
        bioTh: 'ทันตแพทย์ศัลยกรรมช่องปาก ผ่าฟันคุด ถอนฟัน และรากฟันเทียม ใจดีและดูแลคนไข้เด็กได้อย่างอบอุ่น',
        consultationFee: '1000.00',
        services: ['Tooth Extraction', 'Wisdom Tooth Removal', 'Dental Implant', 'Pediatric Checkup']
    }
};

const PATIENTS = [
    { n: 1, title: 'Mr.', firstName: 'Somchai', lastName: 'Jaidee', dateOfBirth: '1982-03-14', gender: 'male', phone: '0812233445', email: 'somchai.j@example.com', allergies: 'Penicillin' },
    { n: 2, title: 'Ms.', firstName: 'สุดารัตน์', lastName: 'ทองดี', dateOfBirth: '1995-07-22', gender: 'female', phone: '0898765432', email: null },
    { n: 3, title: 'Mrs.', firstName: 'Anong', lastName: 'Saelim', dateOfBirth: '1970-11-02', gender: 'female', phone: '0861122334', email: 'anong.s@example.com', medicalHistory: 'Hypertension', currentMedications: 'Amlodipine 5 mg' },
    { n: 4, title: 'Mr.', firstName: 'ธนพล', lastName: 'ศรีสุข', dateOfBirth: '1988-01-30', gender: 'male', phone: '0954455667', email: 'thanapol.s@example.com' },
    { n: 5, title: 'Ms.', firstName: 'Pimchanok', lastName: 'Rattanakorn', dateOfBirth: '2001-05-09', gender: 'female', phone: '0623344556', email: 'pim.r@example.com' },
    { n: 6, title: 'Mr.', firstName: 'Wichai', lastName: 'Boonmee', dateOfBirth: '1959-09-18', gender: 'male', phone: '0817788990', email: null, medicalHistory: 'Type 2 diabetes', currentMedications: 'Metformin' },
    { n: 7, title: 'Ms.', firstName: 'Nattaya', lastName: 'Kongkaew', dateOfBirth: '2012-12-01', gender: 'female', phone: '0869900112', email: 'parent.kongkaew@example.com', emergencyContactName: 'Malee Kongkaew', emergencyContactPhone: '0869900113' },
    { n: 8, title: 'Dr.', firstName: 'Arthit', lastName: 'Chaiyaporn', dateOfBirth: '1979-04-25', gender: 'male', phone: '0991234567', email: 'arthit.c@example.com' },
    { n: 9, title: 'Mrs.', firstName: 'มาลี', lastName: 'วงศ์ใหญ่', dateOfBirth: '1966-08-11', gender: 'female', phone: '0845566778', email: null, allergies: 'Latex' },
    { n: 10, title: 'Mr.', firstName: 'John', lastName: 'Miller', dateOfBirth: '1985-02-17', gender: 'male', phone: '0937788991', email: 'john.miller@example.com' },
    { n: 11, title: 'Ms.', firstName: 'Kanokwan', lastName: 'Phromma', dateOfBirth: '1992-10-05', gender: 'female', phone: '0802233446', email: 'kanokwan.p@example.com' },
    { n: 12, title: 'Mr.', firstName: 'Teerapat', lastName: 'Inthasorn', dateOfBirth: '1999-06-28', gender: 'other', phone: '0644455668', email: 'teerapat.i@example.com' }
];

/*
 * Appointments. p: patient n (0 = the demo portal patient), d: day offset from today (moved off
 * Mondays), dent: dentist username, slot: half-hour slot index per dentist (unique per dentist, so
 * no two appointments of one dentist overlap). tx: treatment created for the visit; tx.teeth are
 * UNIVERSAL tooth numbers (1-32), as the API stores them (19 = FDI 36, 5 = FDI 14, 14 = FDI 26,
 * 31 = FDI 47, 4 = FDI 15).
 */
const APPOINTMENTS = [
    // past
    { n: 1, p: 1, d: -40, dent: 'dentist', slot: 2, service: 'General Checkup', status: 'completed', tx: { codes: ['D0120', 'D1110'], desc: 'Check-up and scaling', teeth: [] } },
    { n: 2, p: 3, d: -33, dent: 'dentist', slot: 3, service: 'Root Canal Treatment', status: 'completed', tx: { codes: ['D3330'], desc: 'Root canal, lower left molar', teeth: [19] } },
    { n: 3, p: 4, d: -26, dent: 'dentist2', slot: 1, service: 'Teeth Whitening', status: 'completed', tx: { codes: ['D0140'], desc: 'Whitening consultation and shade check', teeth: [] } },
    { n: 4, p: 6, d: -20, dent: 'dentist3', slot: 1, service: 'Tooth Extraction', status: 'completed', tx: { codes: ['D7140', 'D0220'], desc: 'Extraction of upper right premolar', teeth: [5] } },
    { n: 5, p: 0, d: -45, dent: 'dentist', slot: 4, service: 'Dental Filling', status: 'completed', tx: { codes: ['D2150'], desc: 'Composite filling', teeth: [14] } },
    { n: 6, p: 0, d: -20, dent: 'dentist', slot: 5, service: 'General Checkup', status: 'completed', tx: { codes: ['D0120', 'D0272'], desc: 'Check-up with bitewing X-rays', teeth: [] } },
    { n: 7, p: 2, d: -12, dent: 'dentist', slot: 6, service: 'Teeth Cleaning', status: 'no-show' },
    { n: 8, p: 5, d: -9, dent: 'dentist2', slot: 2, service: 'Clear Aligners', status: 'cancelled' },
    { n: 9, p: 8, d: -6, dent: 'dentist', slot: 7, service: 'Gum Treatment', status: 'completed', tx: { codes: ['D4341'], desc: 'Scaling and root planing, upper arch', teeth: [] } },
    { n: 10, p: 10, d: -3, dent: 'dentist2', slot: 3, service: 'Dental Filling', status: 'completed', tx: { codes: ['D2140'], desc: 'Amalgam filling', teeth: [31] } },
    { n: 11, p: 7, d: -2, dent: 'dentist3', slot: 2, service: 'Pediatric Checkup', status: 'completed', tx: { codes: ['D0120', 'D1206'], desc: 'Child check-up and fluoride varnish', teeth: [] } },
    // today
    { n: 12, p: 1, d: 0, dent: 'dentist', slot: 8, service: 'Dental Filling', status: 'completed', tx: { codes: ['D2150'], desc: 'Composite filling', teeth: [4] } },
    { n: 13, p: 9, d: 0, dent: 'dentist', slot: 9, service: 'Teeth Cleaning', status: 'in-progress', tx: { codes: ['D1110'], desc: 'Scaling and polishing', teeth: [], status: 'in-progress' } },
    { n: 14, p: 11, d: 0, dent: 'dentist', slot: 10, service: 'General Checkup', status: 'confirmed' },
    { n: 15, p: 12, d: 0, dent: 'dentist2', slot: 4, service: 'Braces (Metal)', status: 'scheduled' },
    { n: 16, p: 3, d: 0, dent: 'dentist3', slot: 3, service: 'Dental Implant', status: 'confirmed' },
    { n: 17, p: 6, d: 0, dent: 'dentist3', slot: 4, service: 'Tooth Extraction', status: 'no-show' },
    // next two weeks
    { n: 18, p: 0, d: 3, dent: 'dentist', slot: 11, service: 'Teeth Cleaning', status: 'scheduled' },
    { n: 19, p: 2, d: 1, dent: 'dentist', slot: 12, service: 'Teeth Cleaning', status: 'confirmed' },
    { n: 20, p: 4, d: 2, dent: 'dentist2', slot: 5, service: 'Teeth Whitening', status: 'scheduled' },
    { n: 21, p: 5, d: 4, dent: 'dentist2', slot: 6, service: 'Clear Aligners', status: 'confirmed', tx: { codes: ['D0140'], desc: 'Clear aligner treatment plan', teeth: [], status: 'planned' } },
    { n: 22, p: 3, d: 6, dent: 'dentist', slot: 13, service: 'Root Canal Treatment', status: 'scheduled', tx: { codes: ['D2750'], desc: 'Crown after root canal', teeth: [19], status: 'planned' } },
    { n: 23, p: 8, d: 8, dent: 'dentist3', slot: 5, service: 'Wisdom Tooth Removal', status: 'confirmed' },
    { n: 24, p: 10, d: 9, dent: 'dentist', slot: 14, service: 'General Checkup', status: 'cancelled' },
    { n: 25, p: 11, d: 11, dent: 'dentist2', slot: 7, service: 'Porcelain Veneer', status: 'scheduled' },
    { n: 26, p: 12, d: 13, dent: 'dentist3', slot: 6, service: 'Dental Implant', status: 'scheduled' },
    { n: 27, p: 9, d: 14, dent: 'dentist', slot: 15, service: 'Teeth Cleaning', status: 'confirmed' }
];

/*
 * Invoices: the treatments (by appointment n) they bill, discount and whether VAT is added, and
 * the payments made [dayOffset, amount, method]. Payment states: unpaid / partially-paid / paid.
 */
const INVOICES = [
    { n: 1, p: 1, appts: [1], discount: 0, vat: true, payments: [[-40, 'all', 'cash']] },                       // paid
    { n: 2, p: 3, appts: [2], discount: 500, vat: true, payments: [[-33, 3000, 'card'], [-10, 2000, 'transfer']] }, // partially-paid
    { n: 3, p: 4, appts: [3], discount: 0, vat: false, payments: [] },                                          // unpaid
    { n: 4, p: 6, appts: [4], discount: 200, vat: true, payments: [[-20, 'all', 'promptpay']] },                // paid with discount
    { n: 5, p: 0, appts: [5], discount: 0, vat: true, payments: [[-45, 'all', 'card']] },                       // portal: paid
    { n: 6, p: 0, appts: [6], discount: 100, vat: true, payments: [[-20, 500, 'cash']] },                       // portal: partially-paid
    { n: 7, p: 8, appts: [9], discount: 0, vat: true, payments: [] },                                           // unpaid
    { n: 8, p: 10, appts: [10], discount: 0, vat: false, payments: [[-3, 1200, 'cash']] },                      // paid, no VAT
    { n: 9, p: 7, appts: [11], discount: 150, vat: true, payments: [[-2, 300, 'promptpay']] },                  // partially-paid
    { n: 10, p: 1, appts: [12], discount: 0, vat: true, payments: [] }                                          // unpaid (today)
];

// [n, monthsAgo, day of month, category, description, amount, vendor]
const EXPENSES = [
    [1, 0, 1, 'Rent', 'Clinic rent - this month', '35000.00', 'Klaeng Property Co.'],
    [2, 0, 3, 'Supplies', 'Composite resin and bonding agents', '8450.00', 'Siam Dental Supply'],
    [3, 0, 5, 'Utilities', 'Electricity', '6120.50', 'PEA'],
    [4, 1, 1, 'Rent', 'Clinic rent', '35000.00', 'Klaeng Property Co.'],
    [5, 1, 25, 'Salaries', 'Staff salaries', '96000.00', null],
    [6, 1, 8, 'Supplies', 'Gloves, masks and disposables', '5230.00', 'MedPlus Rayong'],
    [7, 1, 12, 'Marketing', 'Facebook ads - whitening promotion', '4500.00', 'Meta'],
    [8, 1, 15, 'Utilities', 'Water and internet', '2340.00', '3BB'],
    [9, 2, 1, 'Rent', 'Clinic rent', '35000.00', 'Klaeng Property Co.'],
    [10, 2, 25, 'Salaries', 'Staff salaries', '96000.00', null],
    [11, 2, 10, 'Equipment', 'Intraoral camera', '28900.00', 'Dentech Thailand'],
    [12, 2, 18, 'Other', 'Autoclave maintenance', '3200.00', 'Dentech Thailand'],
    [13, 3, 1, 'Rent', 'Clinic rent', '35000.00', 'Klaeng Property Co.'],
    [14, 3, 25, 'Salaries', 'Staff salaries', '94000.00', null],
    [15, 3, 14, 'Supplies', 'Impression materials', '6780.00', 'Siam Dental Supply'],
    [16, 4, 1, 'Rent', 'Clinic rent', '35000.00', 'Klaeng Property Co.'],
    [17, 4, 25, 'Salaries', 'Staff salaries', '94000.00', null],
    [18, 4, 20, 'Marketing', 'Printed brochures', '2150.00', 'Rayong Print'],
    [19, 5, 1, 'Rent', 'Clinic rent', '35000.00', 'Klaeng Property Co.'],
    [20, 5, 25, 'Salaries', 'Staff salaries', '94000.00', null],
    [21, 5, 9, 'Equipment', 'Dental chair upholstery', '12500.00', 'Dentech Thailand']
];

// [n, itemName, reorderLevel, unitCost, supplier, movements: [type, signedQty, daysAgo, note]]
const ITEMS = [
    [1, 'Nitrile Gloves (box of 100)', 20, '180.00', 'MedPlus Rayong', [['in', 60, 60, 'Initial stock'], ['out', -18, 30, 'Monthly use'], ['out', -14, 5, 'Monthly use']]],
    [2, 'Surgical Masks (box of 50)', 15, '120.00', 'MedPlus Rayong', [['in', 40, 60, 'Initial stock'], ['out', -30, 10, 'Monthly use']]],
    [3, 'Composite Resin A2 (4g)', 5, '950.00', 'Siam Dental Supply', [['in', 12, 45, 'Initial stock'], ['out', -9, 4, 'Used in fillings']]],
    [4, 'Bonding Agent (5ml)', 3, '1450.00', 'Siam Dental Supply', [['in', 6, 45, 'Initial stock'], ['out', -2, 7, 'Used in fillings']]],
    [5, 'Lidocaine 2% Cartridges (box of 50)', 4, '1250.00', 'Siam Dental Supply', [['in', 10, 50, 'Initial stock'], ['out', -7, 3, 'Used']]],
    [6, 'Prophy Paste (200g)', 5, '420.00', 'Siam Dental Supply', [['in', 15, 40, 'Initial stock'], ['adjust', -2, 20, 'Stock count correction']]],
    [7, 'Disposable Bibs (pack of 500)', 2, '650.00', 'MedPlus Rayong', [['in', 5, 40, 'Initial stock']]],
    [8, 'Alginate Impression Material (500g)', 4, '380.00', 'Siam Dental Supply', [['in', 8, 35, 'Initial stock'], ['out', -6, 6, 'Impressions']]],
    [9, 'Sterilisation Pouches (box of 200)', 6, '310.00', 'MedPlus Rayong', [['in', 20, 30, 'Initial stock'], ['out', -8, 2, 'Weekly use']]],
    [10, 'Fluoride Varnish (pack of 50)', 2, '1800.00', 'Siam Dental Supply', [['in', 3, 25, 'Initial stock'], ['out', -1, 2, 'Pediatric use']]],
    [11, 'Saliva Ejectors (pack of 100)', 10, '150.00', 'MedPlus Rayong', [['in', 25, 30, 'Initial stock'], ['out', -10, 8, 'Weekly use'], ['in', 10, 1, 'Restock']]],
    [12, 'Whitening Gel 35% (kit)', 3, '2400.00', 'Dentech Thailand', [['in', 4, 20, 'Initial stock'], ['out', -2, 1, 'Whitening cases']]]
];

// [n, name, phone, email, dayOffset, time, service, status, notes, linkedAppointment n]
const REQUESTS = [
    [1, 'Chanida Meesuk', '0812340001', 'chanida.m@example.com', 3, '11:00', 'Teeth Cleaning', 'pending', 'First visit, sensitive teeth', null],
    [2, 'Prasert Nakorn', '0912340002', null, 5, '14:30', 'General Checkup', 'pending', null, null],
    [3, 'Lalita Chan', '0862340003', 'lalita.c@example.com', 6, '17:00', 'Teeth Whitening', 'contacted', 'Asked about price for whitening', null],
    [4, 'Kittipong Sae-Tang', '0952340004', 'kittipong.s@example.com', 1, '13:00', 'Teeth Cleaning', 'confirmed', null, 19],
    [5, 'Orawan Pattana', '0832340005', 'orawan.p@example.com', 2, '10:30', 'Clear Aligners', 'cancelled', 'Patient cancelled by phone', null],
    [6, 'Somsak Rueangrit', '0642340006', null, -6, '15:00', 'Gum Treatment', 'completed', null, 9]
];

/** Moves a date off Monday (clinic closed): back to Sunday for past dates, else forward to Tuesday. */
function openDay(calendar, today, offset) {
    const date = calendar.addDays(today, offset);
    if (calendar.dayOfWeek(date) !== 1) return date;
    return calendar.addDays(date, offset < 0 ? -1 : 1);
}

/** monthsAgo months before today, on the given day of month (clamped to today for this month). */
function dayInPastMonth(calendar, today, monthsAgo, day) {
    const first = `${calendar.addMonths(today, -monthsAgo).slice(0, 7)}-01`;
    const date = calendar.addDays(first, day - 1);
    return date > today ? today : date;
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up() {
        assertNotProduction();
        const models = require('../models');
        const {
            User, Patient, Appointment, AppointmentRequest, Treatment, Invoice, Payment, Expense,
            InventoryItem, InventoryMovement, DentistProfile, DentistService, Service, sequelize
        } = models;
        const calendar = require('../services/clinicCalendar');
        const procedures = require('../seedData/demoProcedurePrices');
        const { tax } = require('../config/business');
        const { toSatang, toDecimalString, toBaht, applyRate } = require('../utils/money');

        const created = {};
        const count = (table) => { created[table] = (created[table] || 0) + 1; };
        const priceOf = (code) => {
            const procedure = procedures.find((p) => p.code === code);
            if (!procedure) throw new Error(`Unknown procedure code ${code}`);
            return procedure.price;
        };

        try {
            const today = calendar.todayInClinic();

            const baseUsers = await User.findAll({
                where: { username: ['admin', 'manager', 'dentist', 'staff', 'patient'] },
                attributes: ['id', 'username', 'role']
            });
            const users = Object.fromEntries(baseUsers.map((user) => [user.username, user]));
            if (!users.dentist || !users.staff || !users.manager) {
                log('demo users not found - run the demo user seeder first; skipped');
                return;
            }
            const demoPatient = await Patient.findByPk(DEMO_PATIENT_ID);
            if (!demoPatient) {
                log('demo portal patient HN-DEMO1 not found - run 20261207000100-seed-demo-patient-portal.js first; skipped');
                return;
            }

            await sequelize.transaction(async (transaction) => {
                const opts = { transaction };

                // --- dentist logins -------------------------------------------------------------
                const passwordHash = await User.hashPassword('password123');
                for (const dentist of EXTRA_DENTISTS) {
                    let user = await User.findOne({ where: { username: dentist.username }, ...opts });
                    if (!user) {
                        user = await User.create({
                            id: id('user', dentist.n),
                            username: dentist.username,
                            password_hash: passwordHash,
                            role: 'dentist',
                            email: dentist.email,
                            firstName: dentist.firstName,
                            lastName: dentist.lastName,
                            active: true
                        }, opts);
                        count('Users');
                    }
                    users[dentist.username] = user;
                }

                // --- dentist profiles + services -----------------------------------------------
                const services = await Service.findAll({ attributes: ['id', 'name'], ...opts });
                const serviceByName = Object.fromEntries(services.map((s) => [s.name, s]));
                for (const [username, profile] of Object.entries(PROFILES)) {
                    const user = users[username];
                    if (!user || user.role !== 'dentist') continue;
                    let row = await DentistProfile.findOne({ where: { userId: user.id }, ...opts });
                    if (!row) {
                        const { n, services: serviceNames, ...fields } = profile;
                        row = await DentistProfile.create({
                            id: id('profile', n),
                            userId: user.id,
                            ...fields,
                            availableDays: [0, 2, 3, 4, 5, 6],
                            workingHours: { start: '10:00', end: '20:00' }
                        }, opts);
                        count('dentist_profiles');
                        for (const [index, name] of serviceNames.entries()) {
                            const service = serviceByName[name];
                            if (!service) continue;
                            await DentistService.findOrCreate({
                                where: { dentistProfileId: row.id, serviceId: service.id },
                                defaults: { id: id('dentistService', n * 100 + index) },
                                ...opts
                            });
                            count('dentist_services');
                        }
                    }
                }

                // --- patients -------------------------------------------------------------------
                const patients = { 0: demoPatient };
                for (const patient of PATIENTS) {
                    let row = await Patient.findByPk(id('patient', patient.n), opts);
                    if (!row) {
                        const { n, ...fields } = patient;
                        row = await Patient.create({
                            id: id('patient', n),
                            hn: await Patient.generateHN(opts),
                            address: 'Klaeng District, Rayong',
                            active: true,
                            ...fields
                        }, opts);
                        count('patients');
                    }
                    patients[patient.n] = row;
                }

                // --- appointments + treatments -----------------------------------------------------
                const appointments = {};
                const treatments = {};
                const slotTime = (slot) => calendar.fromMinutes(10 * 60 + slot * 30);
                for (const appt of APPOINTMENTS) {
                    const date = openDay(calendar, today, appt.d);
                    let row = await Appointment.findByPk(id('appointment', appt.n), opts);
                    if (!row) {
                        row = await Appointment.create({
                            id: id('appointment', appt.n),
                            patientHN: patients[appt.p].hn,
                            appointmentDate: date,
                            startTime: `${slotTime(appt.slot)}:00`,
                            endTime: `${slotTime(appt.slot + 1)}:00`,
                            serviceType: appt.service,
                            status: appt.status,
                            dentistId: users[appt.dent].id,
                            notes: appt.status === 'cancelled' ? 'Cancelled by patient' : null,
                            createdBy: users.staff.id,
                            active: true
                        }, opts);
                        count('appointments');
                    }
                    appointments[appt.n] = row;

                    if (appt.tx) {
                        let treatment = await Treatment.findByPk(id('treatment', appt.n), opts);
                        if (!treatment) {
                            const cost = appt.tx.codes.reduce((sum, code) => sum + toSatang(priceOf(code)), 0);
                            treatment = await Treatment.create({
                                id: id('treatment', appt.n),
                                patientHN: patients[appt.p].hn,
                                appointmentId: row.id,
                                treatmentDate: row.appointmentDate,
                                procedureCodes: appt.tx.codes,
                                description: appt.tx.desc,
                                toothNumbers: appt.tx.teeth,
                                performedBy: users[appt.dent].id,
                                clinicalNotes: 'Demo clinical note',
                                estimatedCost: toDecimalString(cost),
                                status: appt.tx.status || 'completed'
                            }, opts);
                            count('treatments');
                        }
                        treatments[appt.n] = treatment;
                    }
                }

                // --- invoices + payments ------------------------------------------------------------
                for (const invoice of INVOICES) {
                    if (await Invoice.findByPk(id('invoice', invoice.n), opts)) continue;
                    const billed = invoice.appts.map((n) => treatments[n]);
                    if (billed.some((t) => !t || (t.invoiceId && t.invoiceId !== id('invoice', invoice.n)))) {
                        log(`invoice ${invoice.n}: treatment missing or already billed; skipped`);
                        continue;
                    }
                    const costs = billed.map((t) => toSatang(t.estimatedCost));
                    const subtotal = costs.reduce((a, b) => a + b, 0);
                    const discount = toSatang(invoice.discount);
                    const taxable = subtotal - discount;
                    const taxAmount = invoice.vat ? applyRate(taxable, tax.vatRate) : 0;
                    const total = taxable + taxAmount;

                    const ledger = invoice.payments.map(([offset, amount, method]) => ({
                        date: openDay(calendar, today, offset),
                        amount: amount === 'all' ? total : toSatang(amount),
                        method
                    }));
                    const paid = ledger.reduce((sum, p) => sum + p.amount, 0);
                    if (paid > total) throw new Error(`invoice ${invoice.n}: payments exceed total`);
                    const invoiceDate = billed[0].treatmentDate;
                    const last = ledger[ledger.length - 1];

                    const row = await Invoice.create({
                        id: id('invoice', invoice.n),
                        invoiceNumber: await Invoice.generateInvoiceNumber(opts),
                        patientHN: patients[invoice.p].hn,
                        invoiceDate,
                        dueDate: calendar.addDays(invoiceDate, 30),
                        lineItems: billed.map((t, index) => ({
                            treatmentId: t.id,
                            description: t.description,
                            date: t.treatmentDate,
                            cost: toBaht(costs[index])
                        })),
                        subtotal: toDecimalString(subtotal),
                        discount: toDecimalString(discount),
                        vatIncluded: invoice.vat,
                        taxAmount: toDecimalString(taxAmount),
                        totalAmount: toDecimalString(total),
                        amountPaid: toDecimalString(paid),
                        paymentDate: last ? last.date : null,
                        paymentMethod: last ? last.method : null,
                        createdBy: users.staff.id
                    }, opts);
                    count('invoices');
                    for (const [index, payment] of ledger.entries()) {
                        await Payment.create({
                            id: id('payment', invoice.n * 10 + index),
                            invoiceId: row.id,
                            amount: toDecimalString(payment.amount),
                            paymentDate: payment.date,
                            paymentMethod: payment.method,
                            receivedBy: users.staff.id
                        }, opts);
                        count('payments');
                    }
                    for (const t of billed) {
                        await t.update({ invoiceId: row.id }, opts);
                    }
                }

                // --- appointment requests --------------------------------------------------------
                for (const [n, name, phone, email, offset, time, service, status, notes, apptN] of REQUESTS) {
                    const requestId = `REQ-DEMO-${String(n).padStart(5, '0')}`;
                    if (await AppointmentRequest.findOne({ where: { requestId }, ...opts })) continue;
                    const appointment = apptN ? appointments[apptN] : null;
                    await AppointmentRequest.create({
                        requestId,
                        name,
                        phone,
                        email,
                        preferredDate: appointment ? appointment.appointmentDate : openDay(calendar, today, offset),
                        preferredTime: time,
                        serviceType: service,
                        notes,
                        status,
                        appointmentId: appointment ? appointment.id : null,
                        userAgent: SEED
                    }, opts);
                    count('appointment_requests');
                }

                // --- expenses -------------------------------------------------------------------------
                for (const [n, monthsAgo, day, category, description, amount, vendor] of EXPENSES) {
                    if (await Expense.findByPk(id('expense', n), opts)) continue;
                    await Expense.create({
                        id: id('expense', n),
                        expenseDate: dayInPastMonth(calendar, today, monthsAgo, day),
                        category,
                        description,
                        amount,
                        vendor
                    }, opts);
                    count('Expenses');
                }

                // --- inventory items + movements ----------------------------------------------------
                for (const [n, itemName, reorderLevel, unitCost, supplier, movements] of ITEMS) {
                    if (await InventoryItem.findByPk(id('item', n), opts)) continue;
                    const quantity = movements.reduce((sum, m) => sum + m[1], 0);
                    const item = await InventoryItem.create({
                        id: id('item', n),
                        itemName,
                        quantity,
                        reorderLevel,
                        unitCost,
                        supplier
                    }, opts);
                    count('InventoryItems');
                    let balance = 0;
                    for (const [index, [type, change, daysAgo, note]] of movements.entries()) {
                        balance += change;
                        const at = new Date(`${calendar.addDays(today, -daysAgo)}T03:00:00.000Z`);
                        await InventoryMovement.create({
                            id: id('movement', n * 10 + index),
                            itemId: item.id,
                            type,
                            quantity: change,
                            balanceAfter: balance,
                            note,
                            performedBy: users.staff.id,
                            created_at: at,
                            updated_at: at
                        }, { ...opts, silent: true });
                        count('inventory_movements');
                    }
                }
            });

            log(Object.keys(created).length
                ? `created ${Object.entries(created).map(([table, n]) => `${table}=${n}`).join(', ')}`
                : 'everything already present; nothing created');
        } finally {
            await sequelize.close();
        }
    },

    async down(queryInterface, Sequelize) {
        assertNotProduction();
        const { Op } = Sequelize;
        const prefix = (group) => ({ [Op.like]: `5eed0a00-de00-4000-8000-${GROUPS[group]}%` });
        // Payments and inventory movements are append-only through the models; the raw deletes
        // below are the deliberate exception for removing demo rows.
        await queryInterface.bulkDelete('appointment_requests', { request_id: { [Op.like]: 'REQ-DEMO-%' }, user_agent: SEED });
        await queryInterface.bulkDelete('payments', { id: prefix('payment') });
        await queryInterface.bulkDelete('treatments', { id: prefix('treatment') });
        await queryInterface.bulkDelete('invoices', { id: prefix('invoice') });
        await queryInterface.bulkDelete('appointments', { id: prefix('appointment') });
        await queryInterface.bulkDelete('patients', { id: prefix('patient') });
        await queryInterface.bulkDelete('inventory_movements', { id: prefix('movement') });
        await queryInterface.bulkDelete('InventoryItems', { id: prefix('item') });
        await queryInterface.bulkDelete('Expenses', { id: prefix('expense') });
        await queryInterface.bulkDelete('dentist_services', { id: prefix('dentistService') });
        await queryInterface.bulkDelete('dentist_profiles', { id: prefix('profile') });
        await queryInterface.bulkDelete('Users', { id: prefix('user') });
    }
};
