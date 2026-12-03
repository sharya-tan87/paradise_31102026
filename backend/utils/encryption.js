/**
 * AES-256-GCM encryption for PHI (Protected Health Information) at rest,
 * plus a keyed blind index for exact-match lookups on encrypted values.
 *
 * ENCRYPTION_KEY must be a 64-character hex string (32 bytes).
 * Generate with: openssl rand -hex 32
 *
 * Stored format (stable, do not change): iv:authTag:ciphertext, all hex.
 */

const crypto = require('crypto');
const logger = require('./logger');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const KEY_PATTERN = /^[0-9a-f]{64}$/i;
const ENCRYPTED_PATTERN = /^[0-9a-f]{32}:[0-9a-f]{32}:[0-9a-f]*$/i;
const BLIND_INDEX_INFO = 'pdcms:blind-index:v1';

/**
 * Throws a descriptive error unless ENCRYPTION_KEY is a 64-char hex string.
 * Called at startup so a bad key fails the boot instead of the first request.
 */
function assertValidKey() {
    const key = process.env.ENCRYPTION_KEY;
    if (!key) {
        throw new Error('ENCRYPTION_KEY is not set (generate one with: openssl rand -hex 32)');
    }
    if (!KEY_PATTERN.test(key)) {
        throw new Error('ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 bytes)');
    }
}

function getKey() {
    assertValidKey();
    return Buffer.from(process.env.ENCRYPTION_KEY, 'hex');
}

/**
 * @param {string|null|undefined} plaintext
 * @returns {string|null} iv:authTag:ciphertext, or null for an empty value
 */
function encrypt(plaintext) {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
        return null;
    }
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
    const encrypted = cipher.update(String(plaintext), 'utf8', 'hex') + cipher.final('hex');
    return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted}`;
}

/**
 * @param {string} value
 * @returns {boolean} True if the value has the iv:authTag:ciphertext shape
 */
function isEncrypted(value) {
    return typeof value === 'string' && ENCRYPTED_PATTERN.test(value);
}

/**
 * Decrypts a stored value. A value that is not in the stored format, or that
 * fails authentication (wrong key, tampering), is logged and yields null —
 * ciphertext or unverified data is never handed back to the caller.
 *
 * @param {string|null|undefined} encryptedText
 * @returns {string|null}
 */
function decrypt(encryptedText) {
    if (encryptedText === null || encryptedText === undefined || encryptedText === '') {
        return null;
    }
    if (!isEncrypted(encryptedText)) {
        logger.error('Decryption failed: stored value is not in the encrypted format');
        return null;
    }

    const [ivHex, authTagHex, encrypted] = encryptedText.split(':');
    try {
        const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
        return decipher.update(encrypted, 'hex', 'utf8') + decipher.final('utf8');
    } catch (error) {
        logger.error('Decryption failed: authentication check did not pass', { reason: error.message });
        return null;
    }
}

/**
 * Deterministic keyed hash (HMAC-SHA256) for exact-match lookup of encrypted
 * values. The HMAC key is derived from ENCRYPTION_KEY with HKDF so the AES key
 * itself is never used for a second purpose.
 *
 * @param {string} value - Already normalised value
 * @returns {string} 64-char lowercase hex digest
 */
function blindIndex(value) {
    return crypto.createHmac('sha256', getBlindIndexKey()).update(String(value), 'utf8').digest('hex');
}

let blindIndexKeyCache = { source: null, key: null };

function getBlindIndexKey() {
    const source = process.env.ENCRYPTION_KEY;
    if (blindIndexKeyCache.source !== source) {
        const key = Buffer.from(crypto.hkdfSync('sha256', getKey(), Buffer.alloc(0), BLIND_INDEX_INFO, 32));
        blindIndexKeyCache = { source, key };
    }
    return blindIndexKeyCache.key;
}

module.exports = {
    assertValidKey,
    encrypt,
    decrypt,
    isEncrypted,
    blindIndex
};
