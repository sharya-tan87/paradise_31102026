const express = require('express');
const {
    listUsers,
    createUser,
    updateUser,
    deactivateUser,
    activateUser,
    resetPassword,
    deleteUser
} = require('../controllers/adminController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// User administration is for managers and admins. Which accounts each of them
// may touch is enforced per target user in adminController.
router.use('/users', authenticate);

const userAdmins = authorizeRole(['manager', 'admin']);

router.get('/users', userAdmins, listUsers);
router.post('/users', userAdmins, createUser);
router.patch('/users/:id', userAdmins, updateUser);
router.delete('/users/:id', userAdmins, deactivateUser);
router.post('/users/:id/activate', userAdmins, activateUser);
router.post('/users/:id/reset-password', userAdmins, resetPassword);
router.delete('/users/:id/hard-delete', authorizeRole(['admin']), deleteUser);

module.exports = router;
