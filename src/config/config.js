const path = require('path');

// Try loading dotenv if available / .env exists
try {
  require('dotenv').config();
} catch (e) {
  // Dotenv optional if .env is not present
}

module.exports = {
  port: process.env.PORT || 3000,
  sessionSecret: process.env.SESSION_SECRET || 'dev_secret_key_ticket_app_2026',
  nodeEnv: process.env.NODE_ENV || 'development',
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../database.sqlite')
};
