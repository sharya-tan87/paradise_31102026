/**
 * Forgot / reset password by emailed link.
 *
 *   requestPasswordReset(email, req)  -> background work for POST /api/auth/forgot-password
 *   resetPassword(rawToken, password) -> POST /api/auth/reset-password
 *
 * A reset token is 32 random bytes (base64url, 43 characters). Only its SHA-256 digest is stored
 * (models/PasswordResetToken.js); the raw token exists only in the emailed link. Tokens are valid
 * for RESET_TOKEN_TTL_MINUTES and are single-use. Issuing a new token deletes the user's earlier
 * unused ones; redeeming one deletes the rest, revokes every refresh token (all sessions end) and
 * clears a login lockout.
 */
const crypto = require('crypto');
const { Op, fn, col, where: sqlWhere } = require('sequelize');
const { User, RefreshToken, PasswordResetToken, sequelize } = require('../models');
// Called through the module object so tests can replace the sender.
const emailService = require('./emailService');
const { ServiceError } = require('./errors');
const logger = require('../utils/logger');

const RESET_TOKEN_TTL_MINUTES = 30;
const RESET_TOKEN_BYTES = 32;
// base64url of 32 bytes, unpadded.
const RAW_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

const RESET_TOKEN_INVALID_MESSAGE = 'This password reset link is invalid or has expired';

// Background requests still running; whenIdle() lets tests (and shutdown) wait for them.
const inFlight = new Set();

const generateRawToken = () => crypto.randomBytes(RESET_TOKEN_BYTES).toString('base64url');

/** Reset link for the SPA (includes the app's base path, see emailService.publicAppUrl). */
const buildResetUrl = (rawToken) => `${emailService.publicAppUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;

/**
 * Creates a token for an active user with this email and emails the link.
 * @param {string} email - Validated, trimmed, lower-cased email
 */
const issueAndSend = async (email) => {
    // Compared case-insensitively (Users.email is also unique case-insensitively).
    const user = await User.findOne({
        where: { [Op.and]: [{ active: true }, sqlWhere(fn('LOWER', col('email')), email.toLowerCase())] },
        attributes: ['id', 'username', 'email', 'firstName', 'role', 'active']
    });
    if (!user) {
        logger.info('Password reset requested for an unknown or inactive email');
        return;
    }

    const rawToken = generateRawToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);
    await sequelize.transaction(async (transaction) => {
        await PasswordResetToken.destroy({ where: { userId: user.id, usedAt: null }, transaction });
        await PasswordResetToken.create({
            userId: user.id,
            tokenHash: PasswordResetToken.hashToken(rawToken),
            expiresAt
        }, { transaction });
    });

    const resetUrl = buildResetUrl(rawToken);
    logger.info('Password reset token issued', { userId: user.id, expiresAt: expiresAt.toISOString() });

    if (!emailService.isEmailConfigured() && process.env.NODE_ENV !== 'production') {
        // Local development without SMTP: the link is the only way to finish the flow.
        logger.info('Password reset link (development only; SMTP is not configured)', { userId: user.id, resetUrl });
    }

    await emailService.sendPasswordResetEmail({
        to: user.email,
        displayName: user.firstName || user.username,
        resetUrl,
        expiresMinutes: RESET_TOKEN_TTL_MINUTES,
        userId: user.id
    });
};

/**
 * Starts the forgot-password work WITHOUT the caller awaiting it, so the HTTP response is the
 * same, and takes the same time, whether or not the email belongs to an account.
 * @param {string} email - Validated, trimmed, lower-cased email
 * @returns {Promise<void>} settles when the work is done (never rejects)
 */
const requestPasswordReset = (email) => {
    const work = issueAndSend(email)
        .catch((error) => logger.error('Password reset request failed', { error: error.message }))
        .finally(() => inFlight.delete(work));
    inFlight.add(work);
    return work;
};

/** Resolves once every background reset request has finished. */
const whenIdle = () => Promise.allSettled([...inFlight]).then(() => undefined);

const invalidToken = () => new ServiceError(400, RESET_TOKEN_INVALID_MESSAGE, { code: 'RESET_TOKEN_INVALID' });

/**
 * Redeems a reset token and sets the new password.
 * @param {string} rawToken
 * @param {string} password - Already validated against passwordSchema
 * @returns {Promise<{ id: string, username: string, role: string, revokedSessions: number }>}
 * @throws {ServiceError} 400 RESET_TOKEN_INVALID when the token is unknown, used, expired or
 *   belongs to a missing or deactivated account
 */
const resetPassword = async (rawToken, password) => {
    if (typeof rawToken !== 'string' || !RAW_TOKEN_FORMAT.test(rawToken)) {
        throw invalidToken();
    }
    const tokenHash = PasswordResetToken.hashToken(rawToken);
    const isRedeemable = (token, now) => Boolean(token) && !token.usedAt && new Date(token.expiresAt) > now;

    // Cheap check first, so guessed tokens never cost a bcrypt hash; the row is checked again
    // under a lock below.
    if (!isRedeemable(await PasswordResetToken.findOne({ where: { tokenHash } }), new Date())) {
        throw invalidToken();
    }
    // Hash before taking row locks: bcrypt is deliberately slow.
    const passwordHash = await User.hashPassword(password);

    return sequelize.transaction(async (transaction) => {
        const token = await PasswordResetToken.findOne({
            where: { tokenHash },
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        const now = new Date();
        if (!isRedeemable(token, now)) {
            throw invalidToken();
        }

        const user = await User.findByPk(token.userId, {
            attributes: ['id', 'username', 'role', 'active'],
            transaction
        });
        if (!user || !user.active) {
            throw invalidToken();
        }

        // Conditional update: of two concurrent redemptions only one can win.
        const [claimed] = await PasswordResetToken.update(
            { usedAt: now },
            { where: { id: token.id, usedAt: null }, transaction }
        );
        if (claimed === 0) {
            throw invalidToken();
        }

        await User.update(
            { password_hash: passwordHash, failedLoginAttempts: 0, lockUntil: null },
            { where: { id: user.id }, transaction }
        );
        const revokedSessions = await RefreshToken.revokeAllUserTokens(user.id, { transaction });
        await PasswordResetToken.destroy({ where: { userId: user.id, usedAt: null }, transaction });

        return { id: user.id, username: user.username, role: user.role, revokedSessions };
    });
};

module.exports = {
    requestPasswordReset,
    resetPassword,
    whenIdle,
    buildResetUrl,
    RESET_TOKEN_TTL_MINUTES,
    RESET_TOKEN_INVALID_MESSAGE
};
