/**
 * Builds the Express application. No port is opened and no database
 * connection is made here (see server.js), so tests can mount the app with
 * supertest.
 */
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { sequelize } = require('./models');
const logger = require('./utils/logger');
const { HttpError, notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { attachErrorCodes } = require('./middleware/errorCodes');

const CORS_ORIGINS = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    'https://sharya-tan87.github.io',
    process.env.FRONTEND_URL
].filter(Boolean);

const app = express();

// Deployed behind exactly one reverse proxy (Render, Hostinger/Apache): trust
// its X-Forwarded-For so req.ip, and the rate limiters keyed on it, see the
// real client instead of the proxy.
app.set('trust proxy', 1);

// Every JSON error response gets a machine-readable `code` (see utils/errorCodes.js).
app.use(attachErrorCodes);

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:', 'blob:'],
            scriptSrc: ["'self'"]
        }
    },
    crossOriginEmbedderPolicy: false
}));

app.use(cors({
    origin: (origin, callback) => {
        // Requests without an Origin header (same-origin, curl, server-to-server) are not CORS requests.
        if (!origin || CORS_ORIGINS.includes(origin)) {
            return callback(null, true);
        }
        logger.warn('CORS blocked origin', { origin });
        return callback(new HttpError(403, 'Origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
    setHeaders: (res) => {
        res.set('X-Content-Type-Options', 'nosniff');
        // Profile photos are public and shown by the frontend on another origin (dev server, static hosting)
        res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    }
}));

if (process.env.NODE_ENV !== 'production') {
    app.use((req, res, next) => {
        logger.info(`${req.method} ${req.path}`);
        next();
    });
}

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/ready', async (req, res) => {
    try {
        await sequelize.authenticate();
        res.status(200).json({ status: 'ready', database: 'connected', timestamp: new Date().toISOString() });
    } catch (error) {
        logger.error('Readiness check failed', { error: error.message });
        res.status(503).json({ status: 'not ready', database: 'disconnected', timestamp: new Date().toISOString() });
    }
});

app.get('/', (req, res) => {
    res.json({ message: 'Welcome to Paradise Dental API' });
});

app.use('/api/appointments', require('./routes/appointmentRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/patients', require('./routes/patientRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/treatments', require('./routes/treatmentRoutes'));
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/reports', require('./routes/reportsRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/expenses', require('./routes/expenseRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/services', require('./routes/serviceRoutes'));
app.use('/api/procedures', require('./routes/procedureRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/site-content', require('./routes/siteContentRoutes'));
app.use('/api/dentist-profiles', require('./routes/dentistProfileRoutes'));
app.use('/api/portal', require('./routes/portalRoutes'));

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
