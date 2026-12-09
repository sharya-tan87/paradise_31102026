const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const authController = require('../controllers/authController');
const accountController = require('../controllers/accountController');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Only failed requests count, so a clinic whose staff share one public IP is
// not locked out by its own successful logins.
const failureLimiter = ({ limit, keyGenerator, code, message }) => rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, code, message })
});

const usernameKey = (req) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 50) : '';
    return `${ipKeyGenerator(req.ip)}|${username}`;
};

// Guessing one account's password from one address.
const loginAccountLimiter = failureLimiter({
    limit: 10,
    keyGenerator: usernameKey,
    code: 'LOGIN_RATE_LIMITED',
    message: 'Too many failed login attempts. Please try again in 15 minutes.'
});

// Spraying many usernames from one address.
const loginAddressLimiter = failureLimiter({
    limit: 50,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    code: 'LOGIN_RATE_LIMITED',
    message: 'Too many failed login attempts. Please try again in 15 minutes.'
});

const refreshLimiter = failureLimiter({
    limit: 30,
    keyGenerator: (req) => ipKeyGenerator(req.ip),
    code: 'REFRESH_RATE_LIMITED',
    message: 'Too many failed refresh attempts. Please try again later.'
});

// --- Account self-service (controllers/accountController.js) -----------------

const ONE_HOUR = 60 * 60 * 1000;
const addressKey = (req) => ipKeyGenerator(req.ip);

// Every request counts (successful ones create accounts or send email).
const everyRequestLimiter = ({ windowMs, limit, keyGenerator, code, message }) => rateLimit({
    windowMs,
    limit,
    keyGenerator,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, code, message })
});

const registerLimiter = everyRequestLimiter({
    windowMs: ONE_HOUR,
    limit: 5,
    keyGenerator: addressKey,
    code: 'REGISTER_RATE_LIMITED',
    message: 'Too many registration attempts. Please try again later.'
});

// Flooding the reset form from one address.
const forgotPasswordAddressLimiter = everyRequestLimiter({
    windowMs: FIFTEEN_MINUTES,
    limit: 5,
    keyGenerator: addressKey,
    code: 'PASSWORD_RESET_RATE_LIMITED',
    message: 'Too many password reset requests. Please try again later.'
});

// Flooding one inbox from any number of addresses. Keyed on the address as typed, whether or not
// it belongs to an account, so the limit itself reveals nothing.
const forgotPasswordEmailLimiter = everyRequestLimiter({
    windowMs: ONE_HOUR,
    limit: 3,
    keyGenerator: (req) => {
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 100) : '';
        return email ? `email|${email}` : `address|${ipKeyGenerator(req.ip)}`;
    },
    code: 'PASSWORD_RESET_RATE_LIMITED',
    message: 'Too many password reset requests. Please try again later.'
});

// Guessing reset tokens: only failed attempts count.
const resetPasswordLimiter = failureLimiter({
    limit: 10,
    keyGenerator: addressKey,
    code: 'PASSWORD_RESET_RATE_LIMITED',
    message: 'Too many failed password reset attempts. Please try again later.'
});

router.post('/login', loginAddressLimiter, loginAccountLimiter, authController.login);
router.post('/refresh', refreshLimiter, authController.refresh);
router.post('/register', registerLimiter, accountController.register);
router.post('/forgot-password', forgotPasswordAddressLimiter, forgotPasswordEmailLimiter, accountController.forgotPassword);
router.post('/reset-password', resetPasswordLimiter, accountController.resetPassword);
router.get('/me', authenticate, authController.me);
router.post('/logout', authenticate, authController.logout);
router.post('/logout-all', authenticate, authController.logoutAll);

module.exports = router;
