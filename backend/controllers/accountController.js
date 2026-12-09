/**
 * Public account self-service:
 *   POST /api/auth/register         patient self-registration (answers like login)
 *   POST /api/auth/forgot-password  emails a reset link; always the same 200 answer
 *   POST /api/auth/reset-password   redeems the link and sets a new password
 *
 * Rate limits are applied in routes/authRoutes.js.
 */
const Joi = require('joi');
const { UniqueConstraintError, fn, col, where: sqlWhere } = require('sequelize');
const { User, sequelize } = require('../models');
const { passwordSchema } = require('../utils/passwordGenerator');
const { toDetails, sendValidationError } = require('../utils/validation');
const { sendError } = require('../services/errors');
const { recordAudit } = require('../services/auditService');
const { requestPasswordReset, resetPassword } = require('../services/passwordResetService');
const { issueTokenPair, toPublicUser } = require('./authController');
const logger = require('../utils/logger');

// Same rule as the profile username (controllers/userController.js profileSchema).
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;
const USERNAME_MESSAGE = 'Username must be 3-50 characters: letters, digits, dot, dash or underscore';

const USERNAME_TAKEN = 'Username already taken';
const EMAIL_TAKEN = 'Email already taken';
const SERVER_ERROR = 'An error occurred. Please try again later.';
const FORGOT_PASSWORD_ACCEPTED =
    'If an account with that email exists, a link to reset the password has been sent.';
const PASSWORD_RESET_DONE = 'Your password has been reset. Please sign in with your new password.';

const email = Joi.string().trim().lowercase().email().max(100);

// Unknown fields are dropped. `role` is accepted only as 'patient': self-registration can never
// create staff accounts, and asking for another role is rejected rather than silently ignored.
const registerSchema = Joi.object({
    username: Joi.string().trim().pattern(USERNAME_PATTERN).required()
        .messages({ 'string.pattern.base': USERNAME_MESSAGE }),
    email: email.required(),
    password: passwordSchema.required(),
    firstName: Joi.string().trim().min(1).max(100).required(),
    lastName: Joi.string().trim().min(1).max(100).required(),
    role: Joi.string().valid('patient')
});

const forgotPasswordSchema = Joi.object({
    email: email.required()
});

const resetPasswordSchema = Joi.object({
    token: Joi.string().trim().max(256).required(),
    password: passwordSchema.required()
});

const validate = (schema, data) => {
    const { error, value } = schema.validate(data ?? {}, { abortEarly: false, stripUnknown: true });
    return error ? { details: toDetails(error) } : { value };
};

/** Fields of an existing account that clash with the requested username / email. */
const findConflicts = async ({ username, email: address }) => {
    const [byUsername, byEmail] = await Promise.all([
        User.findOne({ where: { username }, attributes: ['id'] }),
        // Case-insensitive, matching the case-insensitive unique index on Users.email.
        User.findOne({ where: sqlWhere(fn('LOWER', col('email')), address.toLowerCase()), attributes: ['id'] })
    ]);
    const details = [];
    if (byUsername) details.push({ field: 'username', message: USERNAME_TAKEN, code: 'USERNAME_TAKEN' });
    if (byEmail) details.push({ field: 'email', message: EMAIL_TAKEN, code: 'EMAIL_TAKEN' });
    return details;
};

/** The unique field a UniqueConstraintError names, when it can be told. */
const conflictFromError = (error) => {
    const names = [
        ...Object.keys(error.fields || {}),
        ...(error.errors || []).map((item) => item.path || '')
    ].join(' ');
    if (/email/i.test(names)) return [{ field: 'email', message: EMAIL_TAKEN, code: 'EMAIL_TAKEN' }];
    if (/username/i.test(names)) return [{ field: 'username', message: USERNAME_TAKEN, code: 'USERNAME_TAKEN' }];
    return [];
};

const sendConflict = (res, details) => {
    if (details.length === 0) {
        return res.status(409).json({ success: false, message: 'Username or email already taken' });
    }
    const [first] = details;
    return res.status(409).json({ success: false, code: first.code, message: first.message, details });
};

/**
 * POST /api/auth/register  { username, email, password, firstName, lastName }
 * Creates an active `patient` account (never linked to a patient record here: staff do that)
 * and signs it in. 201 { success, accessToken, refreshToken, user }.
 * 409 USERNAME_TAKEN / EMAIL_TAKEN with a `details` entry per clashing field.
 */
exports.register = async (req, res) => {
    const { value, details } = validate(registerSchema, req.body);
    if (details) return sendValidationError(res, details);

    try {
        const conflicts = await findConflicts(value);
        if (conflicts.length > 0) return sendConflict(res, conflicts);

        const passwordHash = await User.hashPassword(value.password);
        let user;
        let tokens;
        try {
            ({ user, tokens } = await sequelize.transaction(async (transaction) => {
                const created = await User.create({
                    username: value.username,
                    email: value.email,
                    password_hash: passwordHash,
                    role: 'patient',
                    active: true,
                    firstName: value.firstName,
                    lastName: value.lastName,
                    // Explicit so the answer carries imagePath: null exactly like login.
                    imagePath: null
                }, { transaction });
                return { user: created, tokens: await issueTokenPair(created, { transaction }) };
            }));
        } catch (error) {
            if (!(error instanceof UniqueConstraintError)) throw error;
            // Lost a race with a concurrent registration: the unique index decided.
            const raced = await findConflicts(value);
            return sendConflict(res, raced.length > 0 ? raced : conflictFromError(error));
        }

        logger.info('Patient account self-registered', { userId: user.id });
        recordAudit(req, {
            action: 'CREATE',
            entityType: 'user',
            entityId: user.id,
            actor: { id: user.id, username: user.username, role: user.role },
            after: { username: user.username, role: user.role, active: user.active },
            metadata: { source: 'self_registration' }
        });

        return res.status(201).json({ success: true, ...tokens, user: toPublicUser(user) });
    } catch (error) {
        return sendError(res, error, SERVER_ERROR);
    }
};

/**
 * POST /api/auth/forgot-password  { email }
 * Always 200 with the same body, and the same timing, whether or not the address belongs to an
 * active account: the lookup, token and email happen after the response, in the background.
 * A malformed email is still a 400 (that reveals nothing about accounts).
 */
exports.forgotPassword = (req, res) => {
    const { value, details } = validate(forgotPasswordSchema, req.body);
    if (details) return sendValidationError(res, details);

    requestPasswordReset(value.email);
    return res.status(200).json({ success: true, message: FORGOT_PASSWORD_ACCEPTED });
};

/**
 * POST /api/auth/reset-password  { token, password }
 * 200 { success, message }; 400 RESET_TOKEN_INVALID for an unknown, used or expired token or an
 * inactive account. Every session of the user ends (refresh tokens revoked).
 */
exports.resetPassword = async (req, res) => {
    const { value, details } = validate(resetPasswordSchema, req.body);
    if (details) return sendValidationError(res, details);

    try {
        const user = await resetPassword(value.token, value.password);
        logger.info('Password reset by email link; all sessions ended', { userId: user.id, revokedSessions: user.revokedSessions });
        recordAudit(req, {
            action: 'PASSWORD_RESET',
            entityType: 'user',
            entityId: user.id,
            actor: { id: user.id, username: user.username, role: user.role },
            metadata: { method: 'email_link', revokedSessions: user.revokedSessions }
        });
        return res.status(200).json({ success: true, message: PASSWORD_RESET_DONE });
    } catch (error) {
        return sendError(res, error, SERVER_ERROR);
    }
};
