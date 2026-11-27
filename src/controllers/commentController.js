const Comment = require('../models/Comment');
const Ticket = require('../models/Ticket');
const { run } = require('../database/db');

const commentController = {
  /**
   * Add a comment to a ticket (SPEC.md Scenario 7)
   * - Employees can comment on their own tickets
   * - Support Staff can comment on any ticket
   * - CRITICAL: Comments are permitted on tickets in ANY status, including Closed
   */
  async addComment(req, res) {
    try {
      const ticketId = parseInt(req.params.id, 10);
      if (isNaN(ticketId)) {
        return res.status(400).json({ error: 'Invalid ticket ID.' });
      }

      const { content } = req.body;
      if (!content || !content.trim()) {
        return res.status(400).json({ error: 'Comment content cannot be empty.' });
      }

      const ticket = await Ticket.findById(ticketId);
      if (!ticket) {
        return res.status(404).json({ error: 'Ticket not found.' });
      }

      const currentUser = req.session.user;

      // Scope Isolation: Employees can only comment on their own tickets
      if (currentUser.role === 'Employee' && ticket.created_by !== currentUser.id) {
        return res.status(403).json({
          error: 'Access denied: You are only authorized to comment on your own tickets.'
        });
      }

      // Add comment (allowed even when ticket.status === 'Closed')
      const newComment = await Comment.create({
        ticket_id: ticketId,
        author_id: currentUser.id,
        content: content.trim()
      });

      // Update ticket's last_updated_date to reflect activity
      await run('UPDATE tickets SET last_updated_date = CURRENT_TIMESTAMP WHERE id = ?', [ticketId]);

      res.status(201).json({
        message: 'Comment posted successfully.',
        comment: newComment
      });
    } catch (err) {
      console.error('Error adding comment:', err);
      res.status(500).json({ error: 'Failed to post comment.' });
    }
  },

  /**
   * Get all comments for a ticket
   */
  async getComments(req, res) {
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
      if (currentUser.role === 'Employee' && ticket.created_by !== currentUser.id) {
        return res.status(403).json({
          error: 'Access denied: You are only authorized to view comments on your own tickets.'
        });
      }

      const comments = await Comment.findByTicketId(ticketId);
      res.json({ comments });
    } catch (err) {
      console.error('Error getting comments:', err);
      res.status(500).json({ error: 'Failed to retrieve comments.' });
    }
  }
};

module.exports = commentController;
