const express = require('express');
const { rateLimit } = require('express-rate-limit');
const siteContentController = require('../controllers/siteContentController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

// Website content (home-page promotions and testimonials) is public once published, and only
// managers and admins see drafts or change anything. No other staff role needs it.
const managers = [authenticate, authorizeRole(['manager', 'admin'])];

// Unauthenticated reads, per client IP: the same limits as the public service list
// (generous for a clinic sharing one public IP, tight enough to stop scraping loops).
const publicLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, message: 'Too many requests. Please try again in a minute.' })
});

// Public (website home page): published entries only, read-only.
router.get('/public', publicLimiter, siteContentController.getPublicSiteContent);

const mount = (path, handlers) => {
    router.get(path, ...managers, handlers.list);
    router.post(path, ...managers, handlers.create);
    router.put(`${path}/order`, ...managers, handlers.reorder);
    router.put(`${path}/:id`, ...managers, handlers.update);
    router.patch(`${path}/:id/toggle`, ...managers, handlers.togglePublished);
    router.delete(`${path}/:id`, ...managers, handlers.remove);
};

mount('/promotions', siteContentController.promotions);
mount('/testimonials', siteContentController.testimonials);

module.exports = router;
