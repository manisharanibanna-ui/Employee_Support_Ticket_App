
const { run, get, all } = require('../database/db');

const User = {
  /**
   * Create a new user record
   */
  async create({ name, email, password, role }) {
    const sql = `
      INSERT INTO users (name, email, password, role)
      VALUES (?, ?, ?, ?)
    `;
    const result = await run(sql, [
      name.trim(),
      email.trim().toLowerCase(),
      password,
      role
    ]);
    return this.findById(result.lastID);
  },

  /**
   * Find a user by email
   */
  async findByEmail(email) {
    const sql = `SELECT * FROM users WHERE email = ?`;
    return await get(sql, [email.trim().toLowerCase()]);
  },

  /**
   * Find a user by ID
   */
  async findById(id) {
    const sql = `SELECT id, name, email, role, created_at FROM users WHERE id = ?`;
    return await get(sql, [id]);
  },

  /**
   * Update a user's password
   */
  async updatePassword(id, hashedPassword) {
    const sql = `UPDATE users SET password = ? WHERE id = ?`;
    return await run(sql, [hashedPassword, id]);
  },

  /**
   * Get all users
   */
  async listAll() {
    const sql = `SELECT id, name, email, role, created_at FROM users ORDER BY name ASC`;
    return await all(sql);
  }
};

module.exports = User;
