const express = require('express');
const procedureController = require('../controllers/procedureController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// Same split as the services routes: every clinical role reads the list (treatment forms,
// invoices, charting); only managers and admins change it. Patients never reach this router;
// the portal receives the names of its own procedures inside GET /api/portal/treatments.
const readers = [authenticate, authorizeRole(['staff', 'dentist', 'manager', 'admin'])];
const managers = [authenticate, authorizeRole(['manager', 'admin'])];

router.get('/', ...readers, procedureController.getAllProcedures);

router.post('/', ...managers, procedureController.createProcedure);
router.put('/order', ...managers, procedureController.reorderProcedures);
router.put('/:id', ...managers, procedureController.updateProcedure);
router.patch('/:id/toggle', ...managers, procedureController.toggleProcedureStatus);

module.exports = router;
