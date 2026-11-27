/**
 * Authentication and Role-Based Access Control (RBAC) middleware
 */

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    const isApiRequest = req.xhr || 
      (req.headers.accept && req.headers.accept.includes('application/json')) || 
      (req.originalUrl && req.originalUrl.startsWith('/api/')) ||
      (req.baseUrl && req.baseUrl.startsWith('/api/'));

    if (isApiRequest) {
      return res.status(401).json({ error: 'Unauthorized: Please log in to proceed.' });
    }
    return res.redirect('/login.html');
  }
  next();
}

function requireRole(allowedRoles) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Unauthorized: Please log in to proceed.' });
    }
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Access requires one of the following roles: ${roles.join(', ')}`
      });
    }
    next();
  };
}

const requireEmployee = requireRole('Employee');
const requireSupportStaff = requireRole('Support Staff');

module.exports = {
  requireAuth,
  requireRole,
  requireEmployee,
  requireSupportStaff
};
