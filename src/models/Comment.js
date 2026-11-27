const { run, all, get } = require('../database/db');

const Comment = {
  /**
   * Add a new comment to a ticket
   * Allowed for both open and closed tickets
   */
  async create({ ticket_id, author_id, content }) {
    if (!content || !content.trim()) {
      throw new Error('Comment content cannot be empty.');
    }

    const sql = `
      INSERT INTO comments (ticket_id, author_id, content, created_date)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    `;
    const result = await run(sql, [ticket_id, author_id, content.trim()]);
    return this.findById(result.lastID);
  },

  /**
   * Find comment by ID with author details
   */
  async findById(id) {
    const sql = `
      SELECT 
        c.id,
        c.ticket_id,
        c.author_id,
        c.content,
        c.created_date,
        u.name AS author_name,
        u.role AS author_role
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.id = ?
    `;
    return await get(sql, [id]);
  },

  /**
   * Get all comments for a ticket in chronological order
   */
  async findByTicketId(ticketId) {
    const sql = `
      SELECT 
        c.id,
        c.ticket_id,
        c.author_id,
        c.content,
        c.created_date,
        u.name AS author_name,
        u.role AS author_role
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.ticket_id = ?
      ORDER BY c.created_date ASC
    `;
    return await all(sql, [ticketId]);
  }
};

module.exports = Comment;
