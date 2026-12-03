const express = require('express');
const { listUsers, requireOwnProfile, updateUserProfile } = require('../controllers/userController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const { singleImage } = require('../middleware/upload');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRole(['staff', 'dentist', 'manager', 'admin']), listUsers);

// Ownership is checked before the (in-memory) upload is parsed.
router.patch('/:id/profile', requireOwnProfile, singleImage('image'), updateUserProfile);

module.exports = router;
