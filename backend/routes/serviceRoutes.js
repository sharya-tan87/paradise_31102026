const express = require('express');
const serviceController = require('../controllers/serviceController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

const router = express.Router();

const readers = [authenticate, authorizeRole(['staff', 'dentist', 'manager', 'admin'])];
const managers = [authenticate, authorizeRole(['manager', 'admin'])];

// Public (website services page, booking form)
router.get('/public', serviceController.getPublicServices);
router.get('/categories', serviceController.getCategories);

router.get('/', ...readers, serviceController.getAllServices);
router.get('/:id', ...readers, serviceController.getServiceById);

router.post('/', ...managers, serviceController.createService);
router.put('/:id', ...managers, serviceController.updateService);
router.delete('/:id', ...managers, serviceController.deleteService);
router.patch('/:id/toggle', ...managers, serviceController.toggleServiceStatus);

module.exports = router;
