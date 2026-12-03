const express = require('express');
const router = express.Router();
const {
    listExpenses,
    createExpense,
    updateExpense,
    deleteExpense
} = require('../controllers/expenseController');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');

router.use(authenticate, authorizeRole(['staff', 'manager', 'admin']));

// GET /api/expenses
router.get('/', listExpenses);

// POST /api/expenses
router.post('/', createExpense);

// PATCH /api/expenses/:id
router.patch('/:id', updateExpense);

// DELETE /api/expenses/:id
router.delete('/:id', deleteExpense);

module.exports = router;
