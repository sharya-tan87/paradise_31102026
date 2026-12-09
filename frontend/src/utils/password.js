/**
 * Client-side mirror of the backend password policy (backend/utils/passwordGenerator.js
 * `passwordSchema`): at least 8 characters, an uppercase letter, a lowercase letter and a
 * digit, and at most 72 bytes in UTF-8 (bcrypt ignores anything longer).
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

const utf8Length = (value) => new TextEncoder().encode(value).length;

export const meetsPasswordPolicy = (value) =>
    typeof value === 'string'
    && value.length >= PASSWORD_MIN_LENGTH
    && /[a-z]/.test(value)
    && /[A-Z]/.test(value)
    && /\d/.test(value);

export const fitsPasswordMaxBytes = (value) => typeof value !== 'string' || utf8Length(value) <= PASSWORD_MAX_BYTES;

// Usernames: same rule as the server (3-50 letters, digits, dot, dash, underscore)
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;
