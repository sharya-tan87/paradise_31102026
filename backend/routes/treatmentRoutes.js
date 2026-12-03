const express = require('express');
const {
    getTreatments,
    createTreatment,
    updateTreatment,
    getTreatmentDetails
} = require('../controllers/treatmentController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// Editing is further limited to admin, manager or the performing dentist (see updateTreatment).
router.use(authenticate, authorizeRole(['staff', 'dentist', 'manager', 'admin']));

router.get('/', getTreatments);
router.post('/', createTreatment);
router.get('/:id', getTreatmentDetails);
router.patch('/:id', updateTreatment);

module.exports = router;
