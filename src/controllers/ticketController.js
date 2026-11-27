const Ticket = require('../models/Ticket');
const Comment = require('../models/Comment');

const ticketController = {
  /**
   * Get single ticket by ID with access control enforcement:
   * - Employees can ONLY view their own tickets (Scope Isolation)
   * - Support Staff can view all tickets
   */
  async getTicketById(req, res) {
    try {
      const ticketId = parseInt(req.params.id, 10);
      if (isNaN(ticketId)) {
        return res.status(400).json({ error: 'Invalid ticket ID.' });
      }

      const ticket = await Ticket.findById(ticketId);
      if (!ticket) {
        return res.status(404).json({ error: 'Ticket not found.' });
      }

      const currentUser = req.session.user;

      // Scope Isolation: Employees can view ONLY their own tickets
      if (currentUser.role === 'Employee' && ticket.created_by !== currentUser.id) {
        return res.status(403).json({
          error: 'Access denied: You are only authorized to view your own tickets.'
        });
      }

      // Retrieve associated comments
      const comments = await Comment.findByTicketId(ticketId);

      res.json({
        ticket,
        comments,
        user: currentUser
      });
    } catch (err) {
      console.error('Error fetching ticket details:', err);
      res.status(500).json({ error: 'Failed to retrieve ticket details.' });
    }
  },

  /**
   * Create a new support ticket (Scenario 1 & 2 from SPEC.md)
   * Mandatory: title, description, category, priority
   * Status defaults to 'Open'
   */
  async createTicket(req, res) {
    try {
      const { title, description, category, priority } = req.body;
      const userId = req.session.user.id;

      // 1. Mandatory Title Validation
      if (!title || !title.trim()) {
        return res.status(400).json({ error: 'Title is mandatory and cannot be empty.' });
      }
      if (title.trim().length > 200) {
        return res.status(400).json({ error: 'Title must not exceed 200 characters.' });
      }

      // 2. Mandatory Description Validation
      if (!description || !description.trim()) {
        return res.status(400).json({ error: 'Description is mandatory and cannot be empty.' });
      }

      // 3. Category Validation
      const validCategories = ['Hardware', 'Software', 'Network', 'Access', 'Other'];
      if (!category || !validCategories.includes(category)) {
        return res.status(400).json({
          error: `Category must be one of: ${validCategories.join(', ')}`
        });
      }

      // 4. Priority Validation
      const validPriorities = ['Low', 'Medium', 'High'];
      if (!priority || !validPriorities.includes(priority)) {
        return res.status(400).json({
          error: `Priority must be one of: ${validPriorities.join(', ')}`
        });
      }

      // 5. Create ticket with default status 'Open'
      const newTicket = await Ticket.create({
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        created_by: userId
      });

      res.status(201).json({
        message: 'Support ticket submitted successfully.',
        ticket: newTicket
      });
    } catch (err) {
      console.error('Error creating ticket:', err);
      res.status(500).json({ error: 'Failed to create support ticket.' });
    }
  },

  /**
   * Update core ticket fields (PUT /api/tickets/:id)
   * - Enforces Closed Ticket Immutability (SPEC.md Scenario 6)
   * - Employees can only edit their own tickets (Scope Isolation)
   * - Status cannot be altered through this endpoint (Status updates restricted to Support Staff via PATCH)
   */
  async updateTicketFields(req, res) {
    try {
      const ticketId = parseInt(req.params.id, 10);
      if (isNaN(ticketId)) {
        return res.status(400).json({ error: 'Invalid ticket ID.' });
      }

      const existingTicket = await Ticket.findById(ticketId);
      if (!existingTicket) {
        return res.status(404).json({ error: 'Ticket not found.' });
      }

      const currentUser = req.session.user;

      // 1. Scope Isolation: Employees can only edit their own tickets
      if (currentUser.role === 'Employee' && existingTicket.created_by !== currentUser.id) {
        return res.status(403).json({
          error: 'Access denied: You are only authorized to edit your own tickets.'
        });
      }

      // 2. Closed Ticket Immutability Lock (SPEC.md Scenario 6)
      if (existingTicket.status === 'Closed') {
        return res.status(409).json({
          error: 'Closed tickets cannot be edited. Ticket attributes are locked.'
        });
      }

      // 3. Status Tampering Prevention
      if (req.body.status && req.body.status !== existingTicket.status) {
        return res.status(403).json({
          error: 'Forbidden: Ticket status cannot be modified via this endpoint. Only Support Staff may update status using the status transition endpoint.'
        });
      }

      const { title, description, category, priority } = req.body;

      // 4. Input Validations
      if (title !== undefined) {
        if (!title || !title.trim()) {
          return res.status(400).json({ error: 'Title cannot be empty or whitespace.' });
        }
        if (title.trim().length > 200) {
          return res.status(400).json({ error: 'Title must not exceed 200 characters.' });
        }
      }

      if (description !== undefined) {
        if (!description || !description.trim()) {
          return res.status(400).json({ error: 'Description cannot be empty or whitespace.' });
        }
      }

      const validCategories = ['Hardware', 'Software', 'Network', 'Access', 'Other'];
      if (category !== undefined && !validCategories.includes(category)) {
        return res.status(400).json({
          error: `Category must be one of: ${validCategories.join(', ')}`
        });
      }

      const validPriorities = ['Low', 'Medium', 'High'];
      if (priority !== undefined && !validPriorities.includes(priority)) {
        return res.status(400).json({
          error: `Priority must be one of: ${validPriorities.join(', ')}`
        });
      }

      // 5. Update ticket fields
      const updatedTicket = await Ticket.updateFields(ticketId, {
        title: title ? title.trim() : undefined,
        description: description ? description.trim() : undefined,
        category,
        priority
      });

      res.json({
        message: 'Ticket updated successfully.',
        ticket: updatedTicket
      });
    } catch (err) {
      console.error('Error updating ticket fields:', err);
      if (err.message && err.message.includes('Closed tickets cannot be edited')) {
        return res.status(409).json({ error: err.message });
      }
      res.status(500).json({ error: 'Failed to update ticket.' });
    }
  },

  /**
   * Update ticket status (Support Staff only - SPEC.md Scenario 5)
   * Only Support Staff can change status
   * Automatically updates last_updated_date
   */
  async updateTicketStatus(req, res) {
    try {
      const ticketId = parseInt(req.params.id, 10);
      if (isNaN(ticketId)) {
        return res.status(400).json({ error: 'Invalid ticket ID.' });
      }

      const currentUser = req.session.user;

      // Strict Role Check: Only Support Staff can change ticket status
      if (!currentUser || currentUser.role !== 'Support Staff') {
        return res.status(403).json({
          error: 'Forbidden: Only support staff are permitted to update ticket status.'
        });
      }

      const { status } = req.body;
      const validStatuses = ['Open', 'In Progress', 'Resolved', 'Closed'];

      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({
          error: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
        });
      }

      const existingTicket = await Ticket.findById(ticketId);
      if (!existingTicket) {
        return res.status(404).json({ error: 'Ticket not found.' });
      }

      const updatedTicket = await Ticket.updateStatus(ticketId, status);

      res.json({
        message: `Ticket status successfully updated to ${status}.`,
        ticket: updatedTicket
      });
    } catch (err) {
      console.error('Error updating ticket status:', err);
      res.status(500).json({ error: 'Failed to update ticket status.' });
    }
  },

  /**
   * Get all tickets across the organization (Support Staff only - SPEC.md Scenario 4)
   * Supports optional query filtering by status, category, and priority
   */
  async getAllTickets(req, res) {
    try {
      const { status, category, priority } = req.query;
      const filters = {};

      if (status && status !== 'All') filters.status = status;
      if (category && category !== 'All') filters.category = category;
      if (priority && priority !== 'All') filters.priority = priority;

      const tickets = await Ticket.findAll(filters);

      // Organization-wide status metrics
      // Fetch all for global counter stats if filters were applied
      let allForStats = tickets;
      if (Object.keys(filters).length > 0) {
        allForStats = await Ticket.findAll({});
      }

      const stats = {
        total: allForStats.length,
        open: allForStats.filter(t => t.status === 'Open').length,
        inProgress: allForStats.filter(t => t.status === 'In Progress').length,
        resolved: allForStats.filter(t => t.status === 'Resolved').length,
        closed: allForStats.filter(t => t.status === 'Closed').length
      };

      res.json({
        tickets,
        stats,
        user: req.session.user
      });
    } catch (err) {
      console.error('Error fetching global tickets queue:', err);
      res.status(500).json({ error: 'Failed to retrieve tickets queue.' });
    }
  },

  /**
   * Get all tickets belonging to the authenticated employee (Scope Isolation)
   */
  async getMyTickets(req, res) {
    try {
      const userId = req.session.user.id;
      const tickets = await Ticket.findByEmployee(userId);

      // Compute status metrics for the employee dashboard
      const stats = {
        total: tickets.length,
        open: tickets.filter(t => t.status === 'Open').length,
        inProgress: tickets.filter(t => t.status === 'In Progress').length,
        resolved: tickets.filter(t => t.status === 'Resolved').length,
        closed: tickets.filter(t => t.status === 'Closed').length
      };

      res.json({
        tickets,
        stats,
        user: req.session.user
      });
    } catch (err) {
      console.error('Error fetching employee tickets:', err);
      res.status(500).json({ error: 'Failed to retrieve tickets.' });
    }
  }
};

module.exports = ticketController;
