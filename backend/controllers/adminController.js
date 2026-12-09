const Joi = require('joi');
const { Op, UniqueConstraintError, ForeignKeyConstraintError } = require('sequelize');
const { User, RefreshToken, Appointment, DentistProfile, DentistService, sequelize } = require('../models');
const { removeStoredImage } = require('../middleware/upload');
const { generateTempPassword, passwordSchema } = require('../utils/passwordGenerator');
const { toDetails, sendValidationError } = require('../utils/validation');
const logger = require('../utils/logger');
const { recordAudit, recordUserUpdate } = require('../services/auditService');
const { isDatabaseUnavailable, DATABASE_UNAVAILABLE_BODY } = require('../utils/errorCodes');

/**
 * User-administration policy: an admin may manage every account, a manager may
 * manage staff, dentist and patient accounts. Nobody may deactivate, demote or
 * delete their own account (or reset their own password here — that goes
 * through the profile endpoint, which requires the current password).
 */
const MANAGEABLE_ROLES = {
    admin: User.ROLES,
    manager: ['staff', 'dentist', 'patient']
};

const canManageRole = (requesterRole, targetRole) => (MANAGEABLE_ROLES[requesterRole] || []).includes(targetRole);

const LIST_ATTRIBUTES = ['id', 'username', 'email', 'role', 'firstName', 'lastName', 'active', 'created_at'];

/** Clears the login lockout (authController locks after repeated failed logins). */
const CLEAR_LOCK = Object.freeze({ failedLoginAttempts: 0, lockUntil: null });

/**
 * When the account is locked out of login, else null. Only this end time is ever exposed (to the
 * user list, which is behind authentication and the manager/admin role); the attempt counter is not.
 */
const activeLockUntil = (user, now = new Date()) =>
    (user.lockUntil && user.lockUntil > now ? user.lockUntil : null);

const idSchema = Joi.string().guid().required();
const nameSchema = Joi.string().trim().max(100).allow('', null);
const emailSchema = Joi.string().trim().email().max(100);
const roleSchema = Joi.string().valid(...User.ROLES);

const listQuerySchema = Joi.object({
    role: Joi.string().valid('all', ...User.ROLES),
    search: Joi.string().trim().max(100).allow('')
});

const createSchema = Joi.object({
    username: Joi.string().trim().pattern(/^[A-Za-z0-9._-]{3,50}$/).required()
        .messages({ 'string.pattern.base': 'Username must be 3-50 characters: letters, digits, dot, dash or underscore' }),
    email: emailSchema.required(),
    password: passwordSchema.required(),
    role: roleSchema.required(),
    firstName: nameSchema,
    lastName: nameSchema
});

const updateSchema = Joi.object({
    email: emailSchema,
    role: roleSchema,
    firstName: nameSchema,
    lastName: nameSchema,
    active: Joi.boolean(),
    password: passwordSchema
}).min(1);

const resetPasswordSchema = Joi.object({
    newPassword: passwordSchema
});

const sendError = (res, status, message, details) => res.status(status).json({
    success: false,
    message,
    ...(details ? { details } : {})
});

const validate = (schema, data) => {
    const { error, value } = schema.validate(data ?? {}, { abortEarly: false });
    return error ? { details: toDetails(error) } : { value };
};

const toUserResponse = (user) => ({
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    active: user.active
});

const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');

/**
 * Loads the target user of a `/users/:id` request and checks that the caller
 * may manage it. Sends the error response itself and returns null on failure.
 */
const loadManageableUser = async (req, res, action) => {
    const { error } = idSchema.validate(req.params.id);
    if (error) {
        sendValidationError(res, [{ field: 'id', message: 'id must be a valid UUID' }]);
        return null;
    }

    const user = await User.findByPk(req.params.id);
    if (!user) {
        sendError(res, 404, 'User not found');
        return null;
    }

    if (!canManageRole(req.user.role, user.role)) {
        logger.warn('User administration denied', {
            requesterId: req.user.userId, targetId: user.id, action
        });
        sendError(res, 403, `You are not allowed to ${action} this user`);
        return null;
    }

    return user;
};

const isSelf = (req, user) => user.id === req.user.userId;

const RELATED_RECORDS_MESSAGE =
    'This user has related records (appointments, treatments, ...). Deactivate the account instead.';

/** Deletes stored images ([publicPath, folder] pairs); a failure is logged, never thrown. */
const removeImages = async (images, userId) => {
    await Promise.all(images.map(async ([imagePath, folder]) => {
        try {
            await removeStoredImage(imagePath, folder);
        } catch (error) {
            logger.warn('Failed to remove image of deleted user', { userId, folder, error: error.message });
        }
    }));
};

const handleUnexpected = (res, error, message) => {
    if (error instanceof UniqueConstraintError) {
        return sendError(res, 409, 'Username or email already exists');
    }
    if (isDatabaseUnavailable(error)) {
        logger.error(message, { error: error.message, databaseUnavailable: true });
        return res.status(503).json({ ...DATABASE_UNAVAILABLE_BODY });
    }
    logger.error(message, { error: error.message, stack: error.stack });
    return sendError(res, 500, message);
};

// GET /api/admin/users
exports.listUsers = async (req, res) => {
    const { value, details } = validate(listQuerySchema, req.query);
    if (details) return sendValidationError(res, details);

    try {
        const visibleRoles = MANAGEABLE_ROLES[req.user.role];
        const where = {};

        if (value.role && value.role !== 'all') {
            if (!visibleRoles.includes(value.role)) {
                return sendError(res, 403, 'You are not allowed to list users with this role');
            }
            where.role = value.role;
        } else {
            where.role = { [Op.in]: visibleRoles };
        }

        if (value.search) {
            const pattern = `%${escapeLike(value.search)}%`;
            where[Op.or] = ['username', 'email', 'firstName', 'lastName']
                .map((field) => ({ [field]: { [Op.like]: pattern } }));
        }

        // lockUntil is a credential attribute (excluded by the default scope); only it is added here.
        const users = await User.scope('withCredentials').findAll({
            where,
            attributes: [...LIST_ATTRIBUTES, 'lockUntil'],
            order: [['created_at', 'DESC']]
        });

        const now = new Date();
        // Listed columns only (never other credential columns), plus the lock end time while it applies.
        return res.json(users.map((user) => {
            const plain = user.get({ plain: true });
            return {
                ...Object.fromEntries(LIST_ATTRIBUTES.filter((field) => field in plain).map((field) => [field, plain[field]])),
                lockedUntil: activeLockUntil(plain, now)
            };
        }));
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to list users');
    }
};

// POST /api/admin/users
exports.createUser = async (req, res) => {
    const { value, details } = validate(createSchema, req.body);
    if (details) return sendValidationError(res, details);

    if (!canManageRole(req.user.role, value.role)) {
        return sendError(res, 403, 'You are not allowed to create a user with this role');
    }

    try {
        const existing = await User.findOne({
            where: { [Op.or]: [{ username: value.username }, { email: value.email }] },
            attributes: ['username']
        });
        if (existing) {
            const field = existing.username.toLowerCase() === value.username.toLowerCase() ? 'Username' : 'Email';
            return sendError(res, 409, `${field} already exists`);
        }

        const user = await User.create({
            username: value.username,
            email: value.email,
            password_hash: await User.hashPassword(value.password),
            role: value.role,
            firstName: value.firstName || null,
            lastName: value.lastName || null,
            active: true
        });

        logger.info('User created', { requesterId: req.user.userId, userId: user.id, role: user.role });
        recordAudit(req, { action: 'CREATE', entityType: 'user', entityId: user.id, after: toUserResponse(user) });
        return res.status(201).json(toUserResponse(user));
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to create user');
    }
};

// PATCH /api/admin/users/:id
exports.updateUser = async (req, res) => {
    const { value, details } = validate(updateSchema, req.body);
    if (details) return sendValidationError(res, details);

    try {
        const user = await loadManageableUser(req, res, 'modify');
        if (!user) return undefined;

        if (isSelf(req, user)) {
            if (value.role !== undefined && value.role !== user.role) {
                return sendError(res, 403, 'You cannot change your own role');
            }
            if (value.active === false) {
                return sendError(res, 403, 'You cannot deactivate your own account');
            }
            if (value.password !== undefined) {
                return sendError(res, 403, 'Change your own password from your profile');
            }
        }

        if (value.role !== undefined && !canManageRole(req.user.role, value.role)) {
            return sendError(res, 403, 'You are not allowed to assign this role');
        }

        if (value.email !== undefined && value.email !== user.email) {
            // The comparison is case-insensitive, so a case-only change finds the user itself.
            const emailTaken = await User.findOne({ where: { email: value.email }, attributes: ['id'] });
            if (emailTaken && emailTaken.id !== user.id) {
                return sendError(res, 409, 'Email already exists');
            }
        }

        const updates = {};
        for (const field of ['email', 'role', 'active']) {
            if (value[field] !== undefined) updates[field] = value[field];
        }
        if (value.active === true && !user.active) {
            // Reactivating a suspended account also clears any login lock left from before.
            Object.assign(updates, CLEAR_LOCK);
        }
        for (const field of ['firstName', 'lastName']) {
            if (value[field] !== undefined) updates[field] = value[field] || null;
        }
        if (value.password !== undefined) {
            updates.password_hash = await User.hashPassword(value.password);
            updates.failedLoginAttempts = 0;
            updates.lockUntil = null;
        }

        const before = toUserResponse(user);
        const endsSessions = value.password !== undefined || value.active === false;
        await sequelize.transaction(async (transaction) => {
            await user.update(updates, { transaction });
            if (endsSessions) {
                await RefreshToken.revokeAllUserTokens(user.id, { transaction });
            }
        });

        logger.info('User updated', {
            requesterId: req.user.userId, userId: user.id, fields: Object.keys(value)
        });
        recordUserUpdate(req, { userId: user.id, before, after: toUserResponse(user), fields: Object.keys(value) });
        return res.json(toUserResponse(user));
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to update user');
    }
};

// DELETE /api/admin/users/:id (deactivate)
exports.deactivateUser = async (req, res) => {
    try {
        const user = await loadManageableUser(req, res, 'deactivate');
        if (!user) return undefined;

        if (isSelf(req, user)) {
            return sendError(res, 403, 'You cannot deactivate your own account');
        }

        await sequelize.transaction(async (transaction) => {
            await user.update({ active: false }, { transaction });
            await RefreshToken.revokeAllUserTokens(user.id, { transaction });
        });

        logger.info('User deactivated', { requesterId: req.user.userId, userId: user.id });
        recordAudit(req, { action: 'SUSPEND', entityType: 'user', entityId: user.id, before: { active: true }, after: { active: false } });
        return res.json({ message: 'User deactivated successfully', id: user.id });
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to deactivate user');
    }
};

// POST /api/admin/users/:id/activate
exports.activateUser = async (req, res) => {
    try {
        const user = await loadManageableUser(req, res, 'activate');
        if (!user) return undefined;

        // A lock left over from before the suspension must not keep the reactivated user out.
        await user.update({ active: true, ...CLEAR_LOCK });

        logger.info('User activated', { requesterId: req.user.userId, userId: user.id });
        recordAudit(req, { action: 'ACTIVATE', entityType: 'user', entityId: user.id, after: { active: true }, fields: ['active'] });
        return res.json({ message: 'User activated successfully', id: user.id });
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to activate user');
    }
};

// POST /api/admin/users/:id/unlock (admin only)
// Lifts a login lockout: clears the failed-attempt counter and the lock end time.
exports.unlockUser = async (req, res) => {
    try {
        const user = await loadManageableUser(req, res, 'unlock');
        if (!user) return undefined;

        const lock = await User.scope('withCredentials').findByPk(user.id, { attributes: ['id', 'lockUntil'] });
        const wasLocked = Boolean(lock && activeLockUntil(lock));
        await user.update({ ...CLEAR_LOCK });

        logger.info('User login lock cleared', { requesterId: req.user.userId, userId: user.id, wasLocked });
        recordAudit(req, {
            action: 'UPDATE',
            entityType: 'user',
            entityId: user.id,
            fields: ['lockUntil', 'failedLoginAttempts'],
            metadata: { unlocked: true, wasLocked }
        });
        return res.json({ message: 'User unlocked successfully', id: user.id, wasLocked });
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to unlock user');
    }
};

// POST /api/admin/users/:id/reset-password
// Sets the given password, or generates a temporary one that is returned once.
exports.resetPassword = async (req, res) => {
    const { value, details } = validate(resetPasswordSchema, req.body);
    if (details) return sendValidationError(res, details);

    try {
        const user = await loadManageableUser(req, res, 'reset the password of');
        if (!user) return undefined;

        if (isSelf(req, user)) {
            return sendError(res, 403, 'Change your own password from your profile');
        }

        const generated = value.newPassword === undefined;
        const newPassword = generated ? generateTempPassword(12) : value.newPassword;
        const password_hash = await User.hashPassword(newPassword);

        await sequelize.transaction(async (transaction) => {
            await user.update({ password_hash, failedLoginAttempts: 0, lockUntil: null }, { transaction });
            await RefreshToken.revokeAllUserTokens(user.id, { transaction });
        });

        logger.info('User password reset', { requesterId: req.user.userId, userId: user.id });
        recordAudit(req, { action: 'PASSWORD_RESET', entityType: 'user', entityId: user.id, metadata: { generated } });
        res.set('Cache-Control', 'no-store');
        return res.json({
            message: 'Password reset successfully',
            username: user.username,
            ...(generated ? { temporaryPassword: newPassword } : {})
        });
    } catch (error) {
        return handleUnexpected(res, error, 'Failed to reset password');
    }
};

// DELETE /api/admin/users/:id/hard-delete (admin only)
exports.deleteUser = async (req, res) => {
    try {
        const user = await loadManageableUser(req, res, 'delete');
        if (!user) return undefined;

        if (isSelf(req, user)) {
            return sendError(res, 403, 'You cannot delete your own account');
        }

        // appointments.dentistId is ON DELETE SET NULL, so the database would
        // silently unassign the dentist's appointments: refuse instead.
        if (await Appointment.count({ where: { dentistId: user.id } }) > 0) {
            return sendError(res, 409, RELATED_RECORDS_MESSAGE);
        }

        // The dentist profile (and its service links) is removed here rather than
        // relying on ON DELETE CASCADE, which older databases do not have.
        // refresh_tokens rows go with the user (ON DELETE CASCADE); any other
        // reference (treatments, invoices, ...) makes the delete fail with a
        // foreign-key error and rolls everything back.
        const dentistImagePath = await sequelize.transaction(async (transaction) => {
            const profile = await DentistProfile.findOne({ where: { userId: user.id }, transaction });
            if (profile) {
                await DentistService.destroy({ where: { dentistProfileId: profile.id }, transaction });
                await profile.destroy({ transaction });
            }
            await user.destroy({ transaction });
            return profile ? profile.imagePath : null;
        });

        // The photos are personal data: remove them with the account.
        await removeImages([
            [user.imagePath, 'profiles'],
            [dentistImagePath, 'dentist-profiles']
        ], user.id);

        logger.info('User permanently deleted', { requesterId: req.user.userId, userId: user.id });
        recordAudit(req, { action: 'DELETE', entityType: 'user', entityId: user.id, before: { username: user.username, role: user.role }, fields: ['username', 'role'] });
        return res.json({ message: 'User deleted successfully', id: user.id });
    } catch (error) {
        if (error instanceof ForeignKeyConstraintError) {
            return sendError(res, 409, RELATED_RECORDS_MESSAGE);
        }
        return handleUnexpected(res, error, 'Failed to delete user');
    }
};
