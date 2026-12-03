const express = require('express');
const router = express.Router();
const {
    generatePandL,
    generateDailyCollections,
    generateMonthlySummary
} = require('../controllers/reportsController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

// Financial reports are for management only.
router.use(authenticate, authorizeRole(['manager', 'admin']));

// GET /api/reports/p-and-l?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&format=pdf|csv
router.get('/p-and-l', generatePandL);

// GET /api/reports/daily-collections?startDate=...&endDate=...&format=pdf|csv
router.get('/daily-collections', generateDailyCollections);

// GET /api/reports/monthly-summary?startDate=...&endDate=...&format=pdf|csv
router.get('/monthly-summary', generateMonthlySummary);

module.exports = router;
