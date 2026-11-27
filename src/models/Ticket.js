const { run, get, all } = require('../database/db');

const Ticket = {
  /**
   * Create a new ticket
   * Default status is 'Open'
   */
  async create({ title, description, category, priority, created_by }) {
    const sql = `
      INSERT INTO tickets (title, description, category, priority, status, created_by, created_date, last_updated_date)
      VALUES (?, ?, ?, ?, 'Open', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `;
    const result = await run(sql, [
      title.trim(),
      description.trim(),
      category,
      priority,
      created_by
    ]);
    return this.findById(result.lastID);
  },

  /**
   * Find ticket by ID with author details
   */
  async findById(id) {
    const sql = `
      SELECT 
        t.id,
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.created_by,
        t.created_date,
        t.last_updated_date,
        u.name AS created_by_name,
        u.email AS created_by_email
      FROM tickets t
      JOIN users u ON t.created_by = u.id
      WHERE t.id = ?
    `;
    return await get(sql, [id]);
  },

  /**
   * Find tickets belonging only to a specific employee (Scope Isolation)
   */
  async findByEmployee(employeeId) {
    const sql = `
      SELECT 
        t.id,
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.created_by,
        t.created_date,
        t.last_updated_date,
        u.name AS created_by_name
      FROM tickets t
      JOIN users u ON t.created_by = u.id
      WHERE t.created_by = ?
      ORDER BY t.created_date DESC
    `;
    return await all(sql, [employeeId]);
  },

  /**
   * Find all tickets across the organization (For Support Staff)
   * With optional filters for status, category, priority
   */
  async findAll(filters = {}) {
    let sql = `
      SELECT 
        t.id,
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.created_by,
        t.created_date,
        t.last_updated_date,
        u.name AS created_by_name,
        u.email AS created_by_email
      FROM tickets t
      JOIN users u ON t.created_by = u.id
      WHERE 1=1
    `;
    const params = [];

    if (filters.status) {
      sql += ` AND t.status = ?`;
      params.push(filters.status);
    }
    if (filters.category) {
      sql += ` AND t.category = ?`;
      params.push(filters.category);
    }
    if (filters.priority) {
      sql += ` AND t.priority = ?`;
      params.push(filters.priority);
    }

    sql += ` ORDER BY t.created_date DESC`;
    return await all(sql, params);
  },

  /**
   * Update ticket status (Support Staff only)
   * Automatically refreshes last_updated_date
   */
  async updateStatus(id, newStatus) {
    const validStatuses = ['Open', 'In Progress', 'Resolved', 'Closed'];
    if (!validStatuses.includes(newStatus)) {
      throw new Error(`Invalid status: ${newStatus}`);
    }

    const sql = `
      UPDATE tickets
      SET status = ?, last_updated_date = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
    const result = await run(sql, [newStatus, id]);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(id);
  },

  /**
   * Update core ticket fields.
   * Enforces immutability: Closed tickets cannot be edited.
   */
  async updateFields(id, { title, description, category, priority }) {
    const existing = await this.findById(id);
    if (!existing) {
      return null;
    }

    if (existing.status === 'Closed') {
      throw new Error('Closed tickets cannot be edited.');
    }

    const sql = `
      UPDATE tickets
      SET 
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        category = COALESCE(?, category),
        priority = COALESCE(?, priority),
        last_updated_date = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
    await run(sql, [
      title ? title.trim() : null,
      description ? description.trim() : null,
      category || null,
      priority || null,
      id
    ]);

    return this.findById(id);
  }
};

module.exports = Ticket;
