const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Only failed requests count, so a clinic whose staff share one public IP is
// not locked out by its own successful logins.
const failureLimiter = ({ limit, keyGenerator, message }) => rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, message })
});

const usernameKey = (req) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 50) : '';
    return `${ipKeyGenerator(req.ip)}|${username}`;
};

// Guessing one account's password from one address.
const loginAccountLimiter = failureLimiter({
    limit: 10,
    keyGenerator: usernameKey,
    message: 'Too many failed login attempts. Please try again in 15 minutes.'
});

// Spraying many usernames from one address.
const loginAddressLimiter = failureLimiter({
    limit: 50,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    message: 'Too many failed login attempts. Please try again in 15 minutes.'
});

const refreshLimiter = failureLimiter({
    limit: 30,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    message: 'Too many failed refresh attempts. Please try again later.'
});

router.post('/login', loginAddressLimiter, loginAccountLimiter, authController.login);
router.post('/refresh', refreshLimiter, authController.refresh);
router.get('/me', authenticate, authController.me);
router.post('/logout', authenticate, authController.logout);
router.post('/logout-all', authenticate, authController.logoutAll);

module.exports = router;
