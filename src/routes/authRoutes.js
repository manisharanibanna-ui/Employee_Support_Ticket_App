const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// Public auth endpoints
router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', authController.logout);

// Protected session check endpoint
router.get('/me', authController.me);

module.exports = router;
