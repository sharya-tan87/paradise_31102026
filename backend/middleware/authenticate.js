const jwt = require('jsonwebtoken');
const { User, TokenBlacklist } = require('../models');
const logger = require('../utils/logger');
const { DATABASE_UNAVAILABLE_BODY } = require('../utils/errorCodes');

const unauthorized = (res, code, message) => res.status(401).json({ success: false, code, message });

const extractBearerToken = (header) => {
    if (typeof header !== 'string') return null;
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
};

/**
 * Verifies the access token, rejects revoked tokens and tokens of users that
 * no longer exist or are deactivated, and sets `req.user = { userId, username,
 * role }` from the current database record (so a role change applies at once).
 */
const authenticate = async (req, res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
        return unauthorized(res, 'AUTH_REQUIRED', 'Authentication required');
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            return unauthorized(res, 'TOKEN_EXPIRED', 'Token expired');
        }
        return unauthorized(res, 'TOKEN_INVALID', 'Invalid token');
    }

    if (typeof decoded.userId !== 'string' || typeof decoded.exp !== 'number') {
        return unauthorized(res, 'TOKEN_INVALID', 'Invalid token');
    }

    let revoked;
    let user;
    try {
        [revoked, user] = await Promise.all([
            TokenBlacklist.isBlacklisted(token),
            User.findByPk(decoded.userId, { attributes: ['id', 'username', 'role', 'active'] })
        ]);
    } catch (error) {
        // Fail closed: without the database we cannot tell whether the token was revoked.
        logger.error('Authentication lookup failed', { error: error.message });
        return res.status(503).json({ ...DATABASE_UNAVAILABLE_BODY });
    }

    if (revoked) {
        return unauthorized(res, 'TOKEN_REVOKED', 'Token has been revoked');
    }
    if (!user || !user.active) {
        return unauthorized(res, 'SESSION_INVALID', 'Session is no longer valid');
    }

    req.user = { userId: user.id, username: user.username, role: user.role };
    req.token = token;
    req.tokenExpiresAt = new Date(decoded.exp * 1000);
    return next();
};

module.exports = authenticate;
