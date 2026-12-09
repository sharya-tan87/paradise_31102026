const express = require('express');
const { rateLimit } = require('express-rate-limit');
const serviceController = require('../controllers/serviceController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

const readers = [authenticate, authorizeRole(['staff', 'dentist', 'manager', 'admin'])];
const managers = [authenticate, authorizeRole(['manager', 'admin'])];

// Unauthenticated reads of the service list, per client IP. Generous enough for a clinic's staff
// sharing one public IP; tight enough to stop scraping loops.
const publicListLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, message: 'Too many requests. Please try again in a minute.' })
});

// Public (website services page, booking form), read-only
router.get('/public', publicListLimiter, serviceController.getPublicServices);
router.get('/categories', serviceController.getCategories);

router.get('/', ...readers, serviceController.getAllServices);
router.get('/:id', ...readers, serviceController.getServiceById);

router.post('/', ...managers, serviceController.createService);
router.put('/:id', ...managers, serviceController.updateService);
router.delete('/:id', ...managers, serviceController.deleteService);
router.patch('/:id/toggle', ...managers, serviceController.toggleServiceStatus);

module.exports = router;
