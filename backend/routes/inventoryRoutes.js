const express = require('express');
const router = express.Router();
const {
    listInventory,
    createItem,
    updateItem,
    deleteItem,
    recordMovement,
    listMovements
} = require('../controllers/inventoryController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

router.use(authenticate, authorizeRole(['staff', 'manager', 'admin']));

// GET /api/inventory
router.get('/', listInventory);

// POST /api/inventory
router.post('/', createItem);

// PATCH /api/inventory/:id
router.patch('/:id', updateItem);

// DELETE /api/inventory/:id
router.delete('/:id', deleteItem);

// Stock in / out / count adjustment, and an item's movement history
// POST /api/inventory/:id/movements
router.post('/:id/movements', recordMovement);
// GET /api/inventory/:id/movements?page=&limit=
router.get('/:id/movements', listMovements);

module.exports = router;
