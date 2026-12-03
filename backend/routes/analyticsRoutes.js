const express = require('express');
const router = express.Router();
const { getDashboardMetrics, getDentistMetrics } = require('../controllers/analyticsController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

// GET /api/analytics/dashboard - clinic-wide figures for management
router.get('/dashboard', authenticate, authorizeRole(['manager', 'admin']), getDashboardMetrics);

// GET /api/analytics/dentist - the calling dentist's own day
router.get('/dentist', authenticate, authorizeRole(['dentist']), getDentistMetrics);

module.exports = router;
