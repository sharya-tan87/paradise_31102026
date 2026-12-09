const express = require('express');
const router = express.Router();
const { getMe, getAppointments, getTreatments, getInvoices } = require('../controllers/portalController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

// Patient portal: patient accounts only (exact role match). Every handler resolves the patient
// record from the authenticated user, never from request input.
router.use(authenticate);
router.use(authorizeRole(['patient']));

// GET /api/portal/me - Account and linked patient profile
router.get('/me', getMe);

// GET /api/portal/appointments - Upcoming/past appointments and open booking requests
router.get('/appointments', getAppointments);

// GET /api/portal/treatments - Treatment history
router.get('/treatments', getTreatments);

// GET /api/portal/invoices - Invoices, payments and outstanding balance
router.get('/invoices', getInvoices);

module.exports = router;
