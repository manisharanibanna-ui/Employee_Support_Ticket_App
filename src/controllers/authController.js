const User = require('../models/User');
const { hashPassword, verifyPassword } = require('../utils/auth');

const authController = {
  /**
   * User registration
   */
  async register(req, res) {
    try {
      const { name, email, password, role } = req.body;

      // 1. Mandatory input validations
      if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Name is required.' });
      }
      if (!email || !email.trim()) {
        return res.status(400).json({ error: 'Email is required.' });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (!password || password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      }
      if (!role || !['Employee', 'Support Staff'].includes(role)) {
        return res.status(400).json({ error: "Role must be either 'Employee' or 'Support Staff'." });
      }

      // 2. Check for duplicate email
      const existingUser = await User.findByEmail(email.trim());
      if (existingUser) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }

      // 3. Hash password and persist user
      const hashedPassword = hashPassword(password);
      const newUser = await User.create({
        name: name.trim(),
        email: email.trim(),
        password: hashedPassword,
        role
      });

      // 4. Initialize session
      req.session.user = {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role
      };

      const redirectUrl = newUser.role === 'Support Staff' 
        ? '/support-dashboard.html' 
        : '/employee-dashboard.html';

      res.status(201).json({
        message: 'Registration successful.',
        user: req.session.user,
        redirectUrl
      });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'An unexpected error occurred during registration.' });
    }
  },

  /**
   * User login
   */
  async login(req, res) {
    try {
      const { email, password } = req.body;

      if (!email || !email.trim() || !password) {
        return res.status(400).json({ error: 'Both email and password are required.' });
      }

      const user = await User.findByEmail(email.trim());
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const isMatch = verifyPassword(password, user.password);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      // Initialize session
      req.session.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      };

      const redirectUrl = user.role === 'Support Staff' 
        ? '/support-dashboard.html' 
        : '/employee-dashboard.html';

      res.json({
        message: 'Login successful.',
        user: req.session.user,
        redirectUrl
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'An unexpected error occurred during login.' });
    }
  },

  /**
   * User logout
   */
  logout(req, res) {
    req.session.destroy((err) => {
      if (err) {
        console.error('Logout error:', err);
        return res.status(500).json({ error: 'Failed to log out.' });
      }
      res.clearCookie('connect.sid');
      res.json({ message: 'Logged out successfully.', redirectUrl: '/login.html' });
    });
  },

  /**
  
  /**
   * Change password for the currently logged-in user
   */
  async changePassword(req, res) {
    try {
      const { currentPassword, newPassword, confirmPassword } = req.body;

      if (!currentPassword || !newPassword || !confirmPassword) {
        return res.status(400).json({
          error: 'All password fields are required.'
        });
      }

      if (newPassword.length < 8) {
        return res.status(400).json({
          error: 'New password must be at least 8 characters long.'
        });
      }

      if (newPassword !== confirmPassword) {
        return res.status(400).json({
          error: 'New password and confirmation do not match.'
        });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({
          error: 'New password must be different from the current password.'
        });
      }

      const user = await User.findByEmail(req.session.user.email);

      if (!user || !verifyPassword(currentPassword, user.password)) {
        return res.status(401).json({
          error: 'Current password is incorrect.'
        });
      }

      const hashedPassword = hashPassword(newPassword);
      await User.updatePassword(user.id, hashedPassword);

      // Destroy the old session so the user must log in again.
      req.session.destroy((err) => {
        if (err) {
          console.error('Session destruction error:', err);
          return res.status(500).json({
            error: 'Password changed, but session logout failed. Please log out.'
          });
        }

        res.clearCookie('connect.sid');
        return res.json({
          message: 'Password changed successfully. Please log in again.',
          redirectUrl: '/login.html'
        });
      });
    } catch (err) {
      console.error('Password change error:', err);
      res.status(500).json({
        error: 'Unable to change password.'
      });
    }
  },
  me(req, res) {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    res.json({ user: req.session.user });
  }
};

module.exports = authController;
