const express = require('express');
const {
    listUsers,
    createUser,
    updateUser,
    deactivateUser,
    activateUser,
    unlockUser,
    resetPassword,
    deleteUser
} = require('../controllers/adminController');
const { listAuditLogs } = require('../controllers/auditLogController');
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
// Lifting a login lockout is admin only (managers see the lock state in the list).
router.post('/users/:id/unlock', authorizeRole(['admin']), unlockUser);
router.post('/users/:id/reset-password', userAdmins, resetPassword);
router.delete('/users/:id/hard-delete', authorizeRole(['admin']), deleteUser);

// The audit trail is read-only and admin only: it records what managers do too,
// so the people it oversees cannot read it (see auditLogController).
router.get('/audit-logs', authenticate, authorizeRole(['admin']), listAuditLogs);

module.exports = router;
