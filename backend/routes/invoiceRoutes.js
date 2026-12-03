const express = require('express');
const router = express.Router();
const {
    listInvoices,
    getInvoice,
    createInvoice,
    recordPayment
} = require('../controllers/invoiceController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

// Billing is handled by front-desk staff and management; dentists and patients have no access.
router.use(authenticate, authorizeRole(['staff', 'manager', 'admin']));

// GET /api/invoices
router.get('/', listInvoices);

// POST /api/invoices
router.post('/', createInvoice);

// GET /api/invoices/:invoiceNumber
router.get('/:invoiceNumber', getInvoice);

// PATCH /api/invoices/:id/payment
router.patch('/:id/payment', recordPayment);

module.exports = router;
