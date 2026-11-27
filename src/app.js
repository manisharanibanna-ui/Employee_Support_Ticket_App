const express = require('express');
const path = require('path');
const cors = require('cors');
const session = require('express-session');
const config = require('./config/config');
const { initDatabase } = require('./database/db');
const authRoutes = require('./routes/authRoutes');
const ticketRoutes = require('./routes/ticketRoutes');

const app = express();

// Auto-initialize SQLite database tables
initDatabase().catch((err) => {
  console.error('Failed to initialize database tables:', err);
});

// Middleware setup
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(
  session({
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 24, // 24 hours
      httpOnly: true,
      secure: config.nodeEnv === 'production'
    }
  })
);

// Serve static frontend assets
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Employee Support Ticket Application API is running',
    timestamp: new Date().toISOString()
  });
});

// Start server
if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Server is running at http://localhost:${config.port}`);
  });
}

module.exports = app;
