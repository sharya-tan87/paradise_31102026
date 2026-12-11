const express = require('express');
const settingsController = require('../controllers/settingsController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// Every signed-in user reads the settings: the screens (the patient portal included) need them to
// show tooth numbers in the clinic's system. The controller returns only the settings the role may
// see. Only managers and admins change them.
router.get('/', authenticate, settingsController.getSettings);
router.put('/', authenticate, authorizeRole(['manager', 'admin']), settingsController.updateSettings);

module.exports = router;
