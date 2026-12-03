/**
 * Startup configuration check. Every problem is collected so one failed boot
 * reports all of them.
 */
const { assertValidKey } = require('../utils/encryption');

const MIN_SECRET_LENGTH = 32;

function secretProblems(name) {
    const value = process.env[name];
    if (!value) {
        return [`${name} is not set (generate one with: openssl rand -hex 32)`];
    }
    if (value.length < MIN_SECRET_LENGTH) {
        return [`${name} must be at least ${MIN_SECRET_LENGTH} characters long`];
    }
    return [];
}

function databaseProblems() {
    if (process.env.DATABASE_URL) return [];
    const missing = ['DB_HOST', 'DB_NAME', 'DB_USER'].filter((name) => !process.env[name]);
    return missing.length > 0
        ? [`Database is not configured: set DATABASE_URL, or ${missing.join(', ')}`]
        : [];
}

/**
 * @throws {Error} listing every missing or invalid setting
 */
function validateEnv() {
    const problems = [
        ...secretProblems('JWT_SECRET'),
        ...secretProblems('JWT_REFRESH_SECRET'),
        ...databaseProblems()
    ];

    if (process.env.JWT_SECRET && process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
        problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different');
    }

    try {
        assertValidKey();
    } catch (error) {
        problems.push(error.message);
    }

    if (problems.length > 0) {
        throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
    }
}

module.exports = { validateEnv };
