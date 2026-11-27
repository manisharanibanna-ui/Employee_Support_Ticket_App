const express = require('express');
const router = express.Router();
const ticketController = require('../controllers/ticketController');
const commentController = require('../controllers/commentController');
const { requireAuth, requireSupportStaff } = require('../middleware/authMiddleware');

// Create a new support ticket (Employees / Users)
router.post('/', requireAuth, ticketController.createTicket);

// Get global ticket queue (Support Staff only - SPEC.md Scenario 4)
router.get('/all', requireAuth, requireSupportStaff, ticketController.getAllTickets);

// Get current user's tickets (Scope Isolation enforced)
router.get('/my-tickets', requireAuth, ticketController.getMyTickets);

// Get single ticket details with scope isolation enforcement
router.get('/:id', requireAuth, ticketController.getTicketById);

// Update ticket attributes (PUT /api/tickets/:id - Enforces Closed immutability and Scope Isolation)
router.put('/:id', requireAuth, ticketController.updateTicketFields);

// Update ticket status (Support Staff only - SPEC.md Scenario 5)
router.patch('/:id/status', requireAuth, requireSupportStaff, ticketController.updateTicketStatus);

// Add comment to ticket (Employees on own tickets, Support Staff on all, including Closed - SPEC.md Scenario 7)
router.post('/:id/comments', requireAuth, commentController.addComment);
router.get('/:id/comments', requireAuth, commentController.getComments);

module.exports = router;
