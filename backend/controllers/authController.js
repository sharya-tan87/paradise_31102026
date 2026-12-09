const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { User, TokenBlacklist, RefreshToken, sequelize } = require('../models');
const { security } = require('../config/business');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { isDatabaseUnavailable, DATABASE_UNAVAILABLE_BODY } = require('../utils/errorCodes');

// Single source of truth for token lifetimes. The refresh token's DB expiry is
// taken from the signed token itself, so the two can never disagree.
const ACCESS_TOKEN_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '15m';
const REFRESH_TOKEN_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';
const JWT_ALGORITHM = 'HS256';

const MAX_LOGIN_ATTEMPTS = security.maxLoginAttempts;
const LOCKOUT_DURATION_MS = security.lockoutMinutes * 60 * 1000;

const INVALID_CREDENTIALS = 'Invalid username or password';
const INVALID_REFRESH_TOKEN = 'Invalid or expired refresh token';
const SERVER_ERROR = 'An error occurred. Please try again later.';

const PUBLIC_USER_ATTRIBUTES = ['id', 'username', 'email', 'role', 'firstName', 'lastName', 'imagePath', 'active'];

const assertConfiguration = () => {
    for (const expiry of [ACCESS_TOKEN_EXPIRY, REFRESH_TOKEN_EXPIRY]) {
        // jwt.sign throws on an unparseable expiresIn; fail at startup, not at first login.
        jwt.sign({}, 'configuration-check', { expiresIn: expiry });
    }
    if (!Number.isInteger(MAX_LOGIN_ATTEMPTS) || MAX_LOGIN_ATTEMPTS < 1
        || !Number.isFinite(LOCKOUT_DURATION_MS) || LOCKOUT_DURATION_MS <= 0) {
        throw new Error('config/business.js security.maxLoginAttempts and security.lockoutMinutes must be positive numbers');
    }
};
assertConfiguration();

// Compared against when the username does not exist, so the response time does
// not reveal whether an account exists.
let dummyPasswordHash;
const getDummyPasswordHash = () => {
    dummyPasswordHash = dummyPasswordHash || User.hashPassword(crypto.randomBytes(32).toString('hex'));
    return dummyPasswordHash;
};

const sendError = (res, status, message, details) => res.status(status).json({
    success: false,
    message,
    ...(details ? { details } : {})
});

const toPublicUser = (user) => ({
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    imagePath: user.imagePath
});

const signAccessToken = (user) => jwt.sign(
    { userId: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY, algorithm: JWT_ALGORITHM, jwtid: crypto.randomUUID() }
);

const issueTokenPair = async (user, options = {}) => {
    const refreshToken = jwt.sign(
        { userId: user.id },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: REFRESH_TOKEN_EXPIRY, algorithm: JWT_ALGORITHM, jwtid: crypto.randomUUID() }
    );
    const { exp } = jwt.decode(refreshToken);
    await RefreshToken.storeToken(user.id, refreshToken, new Date(exp * 1000), options);
    return { accessToken: signAccessToken(user), refreshToken };
};

const isLocked = (user) => Boolean(user.lockUntil && user.lockUntil > new Date());

const recordFailedAttempt = async (userId) => {
    await User.increment('failedLoginAttempts', { where: { id: userId } });
    const [locked] = await User.update(
        { lockUntil: new Date(Date.now() + LOCKOUT_DURATION_MS), failedLoginAttempts: 0 },
        { where: { id: userId, failedLoginAttempts: { [Op.gte]: MAX_LOGIN_ATTEMPTS } } }
    );
    if (locked > 0) {
        logger.warn('Account locked after repeated failed logins', { userId });
    }
};

const readCredentials = (body) => {
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const details = [];
    if (!username || username.length > 50) {
        details.push({ field: 'username', message: 'Username is required' });
    }
    if (!password || password.length > 1024) {
        details.push({ field: 'password', message: 'Password is required' });
    }
    return { username, password, details };
};

/**
 * POST /api/auth/login
 * Unknown user, wrong password, deactivated and locked accounts all receive the
 * same 401 response so the endpoint does not reveal which usernames exist.
 */
exports.login = async (req, res) => {
    const { username, password, details } = readCredentials(req.body);
    if (details.length > 0) {
        return sendError(res, 400, 'Username and password are required', details);
    }

    try {
        const user = await User.scope('withCredentials').findOne({ where: { username } });
        const passwordMatches = await bcrypt.compare(
            password,
            user ? user.password_hash : await getDummyPasswordHash()
        );

        if (!user || !user.active) {
            logger.warn('Login failed: unknown or deactivated account', { ip: req.ip });
            // An unknown username is not stored: it may be a mistyped password.
            recordAudit(req, user
                ? { action: 'LOGIN_FAILURE', entityType: 'user', entityId: user.id, actor: user, metadata: { reason: 'inactive' } }
                : { action: 'LOGIN_FAILURE', entityType: 'user', actor: null, metadata: { reason: 'unknown_user' } });
            return sendError(res, 401, INVALID_CREDENTIALS);
        }
        if (isLocked(user)) {
            logger.warn('Login rejected: account locked', { userId: user.id, ip: req.ip });
            recordAudit(req, { action: 'LOGIN_FAILURE', entityType: 'user', entityId: user.id, actor: user, metadata: { reason: 'locked' } });
            return sendError(res, 401, INVALID_CREDENTIALS);
        }
        if (!passwordMatches) {
            await recordFailedAttempt(user.id);
            logger.warn('Login failed: wrong password', { userId: user.id, ip: req.ip });
            recordAudit(req, { action: 'LOGIN_FAILURE', entityType: 'user', entityId: user.id, actor: user, metadata: { reason: 'wrong_password' } });
            return sendError(res, 401, INVALID_CREDENTIALS);
        }

        if (user.failedLoginAttempts > 0 || user.lockUntil) {
            await user.update({ failedLoginAttempts: 0, lockUntil: null });
        }

        const tokens = await issueTokenPair(user);
        logger.info('User logged in', { userId: user.id });
        recordAudit(req, { action: 'LOGIN_SUCCESS', entityType: 'user', entityId: user.id, actor: user });

        return res.status(200).json({ success: true, ...tokens, user: toPublicUser(user) });
    } catch (error) {
        logger.error('Login error', { error: error.message, stack: error.stack });
        if (isDatabaseUnavailable(error)) {
            return res.status(503).json({ ...DATABASE_UNAVAILABLE_BODY });
        }
        return sendError(res, 500, SERVER_ERROR);
    }
};

/**
 * POST /api/auth/refresh
 * Rotates the refresh token. Presenting a token that was already rotated or
 * revoked is treated as theft and ends all of the user's sessions.
 */
exports.refresh = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
        return sendError(res, 400, 'Refresh token required', [
            { field: 'refreshToken', message: 'Refresh token required' }
        ]);
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET, { algorithms: [JWT_ALGORITHM] });
    } catch (error) {
        return sendError(res, 401, INVALID_REFRESH_TOKEN);
    }

    try {
        const stored = await RefreshToken.findByToken(refreshToken);
        if (!stored || stored.userId !== decoded.userId) {
            logger.warn('Refresh rejected: unknown token', { ip: req.ip });
            return sendError(res, 401, INVALID_REFRESH_TOKEN);
        }

        if (stored.isRevoked) {
            const revoked = await RefreshToken.revokeAllUserTokens(stored.userId);
            logger.warn('Refresh token reuse detected; all sessions revoked', { userId: stored.userId, revoked, ip: req.ip });
            return sendError(res, 401, INVALID_REFRESH_TOKEN);
        }

        const user = await User.findByPk(stored.userId, { attributes: PUBLIC_USER_ATTRIBUTES });
        if (!user || !user.active) {
            await RefreshToken.revokeAllUserTokens(stored.userId);
            logger.warn('Refresh rejected: account missing or deactivated', { userId: stored.userId });
            return sendError(res, 401, INVALID_REFRESH_TOKEN);
        }

        const tokens = await sequelize.transaction(async (transaction) => {
            const rotated = await RefreshToken.revokeById(stored.id, { transaction });
            return rotated ? issueTokenPair(user, { transaction }) : null;
        });

        if (!tokens) {
            // Another request rotated this token first: the same token was used twice.
            const revoked = await RefreshToken.revokeAllUserTokens(user.id);
            logger.warn('Concurrent refresh token reuse; all sessions revoked', { userId: user.id, revoked, ip: req.ip });
            return sendError(res, 401, INVALID_REFRESH_TOKEN);
        }

        return res.status(200).json({ success: true, ...tokens, user: toPublicUser(user) });
    } catch (error) {
        logger.error('Refresh error', { error: error.message, stack: error.stack });
        return sendError(res, 500, SERVER_ERROR);
    }
};

/**
 * POST /api/auth/logout  { refreshToken }
 * Blacklists the presented access token and revokes the given refresh token.
 */
exports.logout = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (refreshToken !== undefined && (typeof refreshToken !== 'string' || refreshToken.length === 0)) {
        return sendError(res, 400, 'Invalid refresh token', [
            { field: 'refreshToken', message: 'Refresh token must be a non-empty string' }
        ]);
    }

    try {
        await TokenBlacklist.blacklist(req.token, req.tokenExpiresAt);
        if (refreshToken) {
            await RefreshToken.revokeUserToken(req.user.userId, refreshToken);
        }
        logger.info('User logged out', { userId: req.user.userId });
        recordAudit(req, { action: 'LOGOUT', entityType: 'user', entityId: req.user.userId });
        return res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        logger.error('Logout error', { error: error.message, stack: error.stack });
        return sendError(res, 500, SERVER_ERROR);
    }
};

/**
 * POST /api/auth/logout-all
 * Blacklists the presented access token and revokes every refresh token of the user.
 */
exports.logoutAll = async (req, res) => {
    try {
        await TokenBlacklist.blacklist(req.token, req.tokenExpiresAt);
        const revokedCount = await RefreshToken.revokeAllUserTokens(req.user.userId);
        logger.info('User logged out from all devices', { userId: req.user.userId, revokedCount });
        recordAudit(req, { action: 'LOGOUT_ALL', entityType: 'user', entityId: req.user.userId, metadata: { revokedSessions: revokedCount } });
        return res.status(200).json({
            success: true,
            message: 'Logged out from all devices successfully',
            revokedSessions: revokedCount
        });
    } catch (error) {
        logger.error('Logout all error', { error: error.message, stack: error.stack });
        return sendError(res, 500, SERVER_ERROR);
    }
};

/**
 * GET /api/auth/me
 */
exports.me = (req, res) => res.status(200).json({ success: true, user: req.user });

// Shared with controllers/accountController.js (self-registration answers like login).
exports.issueTokenPair = issueTokenPair;
exports.toPublicUser = toPublicUser;
