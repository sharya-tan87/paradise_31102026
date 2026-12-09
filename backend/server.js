/**
 * Process entry point: validates configuration, checks the database schema,
 * starts the HTTP server and the token-cleanup job, and shuts down cleanly.
 *
 * The schema is owned by the migrations (npx sequelize-cli db:migrate); the
 * server never creates or alters tables and refuses to start while
 * migrations are pending.
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { validateEnv } = require('./config/env');
const app = require('./app');
const { sequelize, TokenBlacklist, RefreshToken, PasswordResetToken } = require('./models');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;
const TOKEN_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const SHUTDOWN_TIMEOUT_MS = 30 * 1000;

let server;
let cleanupTimer;

async function findPendingMigrations() {
    const files = fs.readdirSync(path.join(__dirname, 'migrations')).filter((file) => file.endsWith('.js'));
    const queryInterface = sequelize.getQueryInterface();
    if (!(await queryInterface.tableExists('SequelizeMeta'))) {
        return files;
    }
    const applied = await sequelize.query('SELECT name FROM SequelizeMeta', { type: sequelize.QueryTypes.SELECT });
    const appliedNames = new Set(applied.map((row) => row.name));
    return files.filter((file) => !appliedNames.has(file));
}

async function cleanupTokens() {
    try {
        const [blacklistRemoved, refreshTokensRemoved, passwordResetTokensRemoved] = await Promise.all([
            TokenBlacklist.cleanupExpired(),
            RefreshToken.cleanup(),
            PasswordResetToken.cleanup()
        ]);
        logger.info('Token cleanup finished', { blacklistRemoved, refreshTokensRemoved, passwordResetTokensRemoved });
    } catch (error) {
        logger.error('Token cleanup failed', { error: error.message });
    }
}

function shutdown(signal) {
    logger.info(`${signal} received, shutting down`);
    clearInterval(cleanupTimer);
    setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    server.close(async () => {
        try {
            await sequelize.close();
            logger.info('Shutdown complete');
            process.exit(0);
        } catch (error) {
            logger.error('Error while closing database connections', { error: error.message });
            process.exit(1);
        }
    });
}

/** Logs why the server cannot start and lets the process exit with status 1. */
async function abortStartup(message, meta) {
    logger.error(message, meta);
    process.exitCode = 1;
    await sequelize.close();
}

async function start() {
    try {
        validateEnv();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
        return;
    }

    try {
        await sequelize.authenticate();
    } catch (error) {
        await abortStartup('Unable to connect to the database', { error: error.message });
        return;
    }

    const pending = await findPendingMigrations();
    if (pending.length > 0) {
        await abortStartup('Database schema is out of date: run `npx sequelize-cli db:migrate`', { pending });
        return;
    }

    server = app.listen(PORT, () => {
        logger.info(`Server is running on port ${PORT}`);
    });

    cleanupTokens();
    cleanupTimer = setInterval(cleanupTokens, TOKEN_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref();

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
