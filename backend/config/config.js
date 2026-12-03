/**
 * Database configuration, shared by the app (models/index.js) and sequelize-cli.
 *
 * Connection: DATABASE_URL (mysql://user:pass@host:port/db) or DB_HOST, DB_PORT,
 * DB_NAME, DB_USER, DB_PASSWORD.
 * TLS: DB_SSL=true enables it with full certificate verification; DB_SSL_CA
 * supplies the CA certificate for providers with a private CA, either as the
 * PEM text itself or as a path to a PEM file.
 * Pool: DB_POOL_MAX (default 5, kept small for shared hosting limits).
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');

function readCertificate(value) {
    return value.includes('-----BEGIN') ? value : fs.readFileSync(value, 'utf8');
}

function sslOptions() {
    if (process.env.DB_SSL !== 'true') return undefined;
    const ssl = { rejectUnauthorized: true };
    if (process.env.DB_SSL_CA) {
        ssl.ca = readCertificate(process.env.DB_SSL_CA);
    }
    return ssl;
}

function poolMax() {
    const parsed = Number.parseInt(process.env.DB_POOL_MAX, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 5;
}

function buildConfig() {
    const config = {
        dialect: 'mysql',
        logging: false,
        pool: {
            max: poolMax(),
            min: 0,
            acquire: 30000,
            idle: 10000
        }
    };

    const ssl = sslOptions();
    if (ssl) {
        config.dialectOptions = { ssl };
    }

    if (process.env.DATABASE_URL) {
        config.use_env_variable = 'DATABASE_URL';
    } else {
        Object.assign(config, {
            username: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME,
            host: process.env.DB_HOST,
            port: process.env.DB_PORT || 3306
        });
    }

    return config;
}

const config = buildConfig();

module.exports = {
    development: config,
    test: config,
    production: config
};
