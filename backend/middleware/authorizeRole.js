const { User } = require('../models');
const logger = require('../utils/logger');

/**
 * Admits only users whose role is listed in `allowedRoles` (exact match, no
 * implicit hierarchy). Must run after `authenticate`.
 * @param {string[]} allowedRoles
 * @returns {Function} Express middleware
 */
const authorizeRole = (allowedRoles) => {
    if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) {
        throw new TypeError('authorizeRole requires a non-empty array of roles');
    }
    const unknownRoles = allowedRoles.filter((role) => !User.ROLES.includes(role));
    if (unknownRoles.length > 0) {
        throw new TypeError(`authorizeRole received unknown roles: ${unknownRoles.join(', ')}`);
    }
    const allowed = new Set(allowedRoles);

    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'Authentication required' });
        }

        if (allowed.has(req.user.role)) {
            return next();
        }

        logger.warn('Authorization failed', {
            userId: req.user.userId,
            userRole: req.user.role,
            requiredRoles: allowedRoles,
            method: req.method,
            resource: req.originalUrl
        });

        return res.status(403).json({
            success: false,
            code: 'ACCESS_DENIED',
            message: 'Access denied. Insufficient permissions.'
        });
    };
};

module.exports = authorizeRole;
