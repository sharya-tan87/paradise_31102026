const crypto = require('crypto');
const Joi = require('joi');

// bcrypt ignores everything after the first 72 bytes, so longer passwords are rejected
// instead of being silently truncated.
const PASSWORD_MAX_BYTES = 72;
const PASSWORD_POLICY_MESSAGE =
    'Password must be at least 8 characters and contain an uppercase letter, a lowercase letter and a digit';

/**
 * The single password policy for every place a password is set.
 */
const passwordSchema = Joi.string()
    .min(8)
    .pattern(/[a-z]/)
    .pattern(/[A-Z]/)
    .pattern(/\d/)
    .custom((value, helpers) => (
        Buffer.byteLength(value, 'utf8') > PASSWORD_MAX_BYTES ? helpers.error('string.max') : value
    ))
    .messages({
        'string.min': PASSWORD_POLICY_MESSAGE,
        'string.pattern.base': PASSWORD_POLICY_MESSAGE,
        'string.max': `Password must be at most ${PASSWORD_MAX_BYTES} bytes`
    });

/**
 * Generate a cryptographically secure random temporary password that satisfies
 * `passwordSchema`.
 * @param {number} length - Password length (default: 12, minimum 8)
 * @returns {string}
 */
function generateTempPassword(length = 12) {
    const uppercase = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lowercase = 'abcdefghijkmnopqrstuvwxyz';
    const numbers = '23456789';
    const symbols = '!@#$%^&*';
    const allChars = uppercase + lowercase + numbers + symbols;
    const size = Math.max(length, 8);

    const pick = (charset) => charset[crypto.randomInt(charset.length)];

    const chars = [pick(uppercase), pick(lowercase), pick(numbers), pick(symbols)];
    while (chars.length < size) {
        chars.push(pick(allChars));
    }

    for (let i = chars.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join('');
}

module.exports = { generateTempPassword, passwordSchema, PASSWORD_POLICY_MESSAGE };
