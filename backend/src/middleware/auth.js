// src/middleware/auth.js
const { supabaseAdmin } = require('../utils/supabase');
const logger = require('../utils/logger');

/**
 * Verifies the Supabase JWT from the Authorization header.
 * Attaches req.user and req.userId on success.
 */
async function requireAuth(req, res, next) {
  try {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing authorization token' });
    }

    const token = auth.replace('Bearer ', '');
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user   = user;
    req.userId = user.id;
    next();
  } catch (err) {
    logger.error('Auth middleware error: ' + err.message);
    res.status(500).json({ error: 'Auth verification failed' });
  }
}

/**
 * Requires admin role. Must run AFTER requireAuth.
 */
async function requireAdmin(req, res, next) {
  try {
    const { data: profile, error } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', req.userId)
      .single();

    if (error || !profile || profile.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    req.isAdmin = true;
    next();
  } catch (err) {
    logger.error('Admin check error: ' + err.message);
    res.status(500).json({ error: 'Role verification failed' });
  }
}

module.exports = { requireAuth, requireAdmin };
