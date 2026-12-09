const Joi = require('joi');
const { UniqueConstraintError } = require('sequelize');
const { User, RefreshToken, TokenBlacklist, sequelize } = require('../models');
const { detectImageType, storeImage, removeStoredImage } = require('../middleware/upload');
const { passwordSchema } = require('../utils/passwordGenerator');
const { toDetails, sendValidationError } = require('../utils/validation');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');

const PROFILE_IMAGE_FOLDER = 'profiles';

const STAFF_DIRECTORY_ROLES = ['manager', 'admin'];
const DIRECTORY_ATTRIBUTES = ['id', 'username', 'email', 'role', 'firstName', 'lastName', 'active', 'created_at'];
const DENTIST_OPTION_ATTRIBUTES = ['id', 'username', 'firstName', 'lastName'];
const PORTAL_LINK_ROLES = ['staff', 'dentist'];
const PORTAL_ACCOUNT_ATTRIBUTES = ['id', 'username', 'firstName', 'lastName', 'email'];
const PROFILE_ATTRIBUTES = ['id', 'username', 'email', 'role', 'firstName', 'lastName', 'imagePath', 'created_at'];

const listQuerySchema = Joi.object({
    role: Joi.string().valid(...User.ROLES)
});

const profileSchema = Joi.object({
    username: Joi.string().trim().pattern(/^[A-Za-z0-9._-]{3,50}$/)
        .messages({ 'string.pattern.base': 'Username must be 3-50 characters: letters, digits, dot, dash or underscore' }),
    email: Joi.string().trim().email().max(100),
    currentPassword: Joi.string().max(1024),
    newPassword: passwordSchema
}).with('newPassword', 'currentPassword');

const sendError = (res, status, message, details) => res.status(status).json({
    success: false,
    message,
    ...(details ? { details } : {})
});

const validate = (schema, data) => {
    const { error, value } = schema.validate(data ?? {}, { abortEarly: false });
    return error ? { details: toDetails(error) } : { value };
};

const removeProfileImage = async (imagePath) => {
    try {
        await removeStoredImage(imagePath, PROFILE_IMAGE_FOLDER);
    } catch (error) {
        logger.warn('Failed to remove profile image', { error: error.message });
    }
};

/**
 * GET /api/users
 * Managers and admins may list any role. Everyone else only gets the active
 * dentists (for appointment dropdowns), with name fields only.
 */
const listUsers = async (req, res) => {
    const { value, details } = validate(listQuerySchema, req.query);
    if (details) return sendValidationError(res, details);

    const fullDirectory = STAFF_DIRECTORY_ROLES.includes(req.user.role);
    // Staff and dentists register patients, so they may pick a patient's portal account to link.
    const portalAccounts = !fullDirectory && value.role === 'patient' && PORTAL_LINK_ROLES.includes(req.user.role);
    if (!fullDirectory && !portalAccounts && value.role !== undefined && value.role !== 'dentist') {
        return sendError(res, 403, 'You may only list dentists');
    }

    try {
        if (portalAccounts) {
            const accounts = await User.findAll({
                where: { role: 'patient', active: true },
                attributes: PORTAL_ACCOUNT_ATTRIBUTES,
                order: [['username', 'ASC']]
            });
            return res.status(200).json({ success: true, data: accounts });
        }

        const users = fullDirectory
            ? await User.findAll({
                where: value.role ? { role: value.role } : {},
                attributes: DIRECTORY_ATTRIBUTES,
                order: [['username', 'ASC']]
            })
            : await User.findAll({
                where: { role: 'dentist', active: true },
                attributes: DENTIST_OPTION_ATTRIBUTES,
                order: [['firstName', 'ASC'], ['username', 'ASC']]
            });

        return res.status(200).json({ success: true, data: users });
    } catch (error) {
        logger.error('Failed to list users', { error: error.message });
        return sendError(res, 500, 'Failed to fetch users');
    }
};

/**
 * Rejects requests for another user's profile before any upload is parsed.
 */
const requireOwnProfile = (req, res, next) => {
    if (req.params.id !== req.user.userId) {
        return sendError(res, 403, 'You can only update your own profile');
    }
    return next();
};

const findConflict = async (user, value) => {
    if (value.username !== undefined && value.username !== user.username) {
        const taken = await User.findOne({ where: { username: value.username }, attributes: ['id'] });
        if (taken && taken.id !== user.id) return 'Username already taken';
    }
    if (value.email !== undefined && value.email !== user.email) {
        const taken = await User.findOne({ where: { email: value.email }, attributes: ['id'] });
        if (taken && taken.id !== user.id) return 'Email already taken';
    }
    return null;
};

/**
 * PATCH /api/users/:id/profile (own id only, see requireOwnProfile)
 * Accepts JSON or multipart (optional `image` file: jpeg/png/webp, max 5 MB).
 * Changing the password ends every session of the user, including this one.
 */
const updateUserProfile = async (req, res) => {
    const { value, details } = validate(profileSchema, req.body);
    if (details) return sendValidationError(res, details);

    // The type is decided from the file content, never from the client's name or mimetype.
    if (req.file && !detectImageType(req.file.buffer)) {
        return sendValidationError(res, [{ field: 'image', message: 'Image must be a JPEG, PNG or WebP file' }]);
    }

    let newImagePath = null;
    let committed = false;
    try {
        const user = await User.scope('withCredentials').findByPk(req.user.userId);
        if (!user) {
            return sendError(res, 404, 'User not found');
        }

        const conflict = await findConflict(user, value);
        if (conflict) {
            return sendError(res, 409, conflict);
        }

        const updates = {};
        if (value.username !== undefined) updates.username = value.username;
        if (value.email !== undefined) updates.email = value.email;

        const changingPassword = value.newPassword !== undefined;
        if (changingPassword) {
            if (!(await user.validatePassword(value.currentPassword))) {
                return sendValidationError(res, [{ field: 'currentPassword', message: 'Current password is incorrect' }]);
            }
            updates.password_hash = await User.hashPassword(value.newPassword);
        }

        if (req.file) {
            newImagePath = await storeImage(req.file, PROFILE_IMAGE_FOLDER);
            updates.imagePath = newImagePath;
        }

        const previousImagePath = user.imagePath;
        const before = { username: user.username, email: user.email, imagePath: user.imagePath };
        await sequelize.transaction(async (transaction) => {
            await user.update(updates, { transaction });
            if (changingPassword) {
                await RefreshToken.revokeAllUserTokens(user.id, { transaction });
            }
        });
        committed = true;

        const profileFields = Object.keys(updates)
            .filter((field) => field !== 'password_hash' && updates[field] !== before[field]);
        if (profileFields.length > 0) {
            recordAudit(req, { action: 'UPDATE', entityType: 'user', entityId: user.id, before, after: updates, fields: profileFields });
        }
        if (changingPassword) {
            recordAudit(req, { action: 'PASSWORD_CHANGE', entityType: 'user', entityId: user.id });
        }

        if (newImagePath && previousImagePath) {
            await removeProfileImage(previousImagePath);
        }
        if (changingPassword) {
            await TokenBlacklist.blacklist(req.token, req.tokenExpiresAt);
            logger.info('User changed password; all sessions ended', { userId: user.id });
        }

        const updatedUser = await User.findByPk(user.id, { attributes: PROFILE_ATTRIBUTES });
        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            ...updatedUser.toJSON()
        });
    } catch (error) {
        if (newImagePath && !committed) {
            await removeProfileImage(newImagePath);
        }
        if (error instanceof UniqueConstraintError) {
            return sendError(res, 409, 'Username or email already taken');
        }
        logger.error('Failed to update user profile', { error: error.message, stack: error.stack });
        return sendError(res, 500, 'Failed to update profile');
    }
};

module.exports = {
    listUsers,
    requireOwnProfile,
    updateUserProfile
};
