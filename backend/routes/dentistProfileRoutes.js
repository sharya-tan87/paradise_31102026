const express = require('express');
const dentistProfileController = require('../controllers/dentistProfileController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const { singleImage } = require('../middleware/upload');

const router = express.Router();

const readers = [authenticate, authorizeRole(['staff', 'dentist', 'manager', 'admin'])];
// Ownership (a dentist may only edit their own profile) is enforced per route below.
const writers = [authenticate, authorizeRole(['dentist', 'manager', 'admin'])];

// Public (website "Meet our team"): no authentication; must stay above '/:id'.
router.get('/public', dentistProfileController.getPublicDentistProfiles);

router.get('/specializations', ...readers, dentistProfileController.getSpecializations);
router.get('/', ...readers, dentistProfileController.getAllDentistProfiles);
router.get('/user/:userId', ...readers, dentistProfileController.getDentistProfileByUserId);
router.get('/:id', ...readers, dentistProfileController.getDentistProfileById);

router.put(
    '/user/:userId',
    ...writers,
    dentistProfileController.requireProfileOwnerOrManager,
    singleImage('image'),
    dentistProfileController.upsertDentistProfile
);
router.put('/:id/services', ...writers, dentistProfileController.updateDentistServices);

router.delete('/:id', authenticate, authorizeRole(['admin']), dentistProfileController.deleteDentistProfile);

module.exports = router;
