// src/routes/admin.js
const express = require('express');
const router  = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');
const logger = require('../utils/logger');

// All admin routes require auth + admin role
router.use(requireAuth, requireAdmin);

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  try {
    const [
      { count: totalUsers },
      { count: totalPatients },
      { count: totalDevices },
      { count: activeDevices },
      { count: unacknowledgedAlerts },
      { data: recentAlerts },
      { data: userGrowth },
      { data: admins },
      { data: caregivers },
    ] = await Promise.all([
      supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('patients').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('patients').select('*', { count: 'exact', head: true }).not('device_id', 'is', null),
      supabaseAdmin.from('patients').select('*', { count: 'exact', head: true }).not('device_id', 'is', null),
      supabaseAdmin.from('alerts').select('*', { count: 'exact', head: true }).eq('acknowledged', false),
      supabaseAdmin.from('alerts').select('*, patients(name)').order('created_at', { ascending: false }).limit(10),
      supabaseAdmin.from('profiles').select('created_at').order('created_at', { ascending: false }).limit(100),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'caregiver'),
    ]);

    res.json({
      totalUsers,
      totalPatients,
      totalDevices,
      activeDevices,
      unacknowledgedAlerts,
      recentAlerts,
      userGrowth,
      admins: admins?.count || 0,
      caregivers: caregivers?.count || 0,
    });
  } catch (err) {
    logger.error(`Admin stats error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/settings
router.get('/settings', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('admin_settings')
      .select('*')
      .order('key');

    if (error) throw error;
    res.json({ settings: data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/settings
// Update any admin setting (including AI mode)
router.put('/settings', async (req, res) => {
  try {
    const { key, value } = req.body;

    if (!key || value === undefined) {
      return res.status(400).json({ error: 'key and value required' });
    }

    // Validate AI mode values
    if (key === 'ai_mode_global' && !['lstm', 'llm', 'auto'].includes(value)) {
      return res.status(400).json({ error: 'ai_mode must be lstm | llm | auto' });
    }

    const { data, error } = await supabaseAdmin
      .from('admin_settings')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      .select()
      .single();

    if (error) throw error;

    logger.info(`Admin setting updated: ${key} = ${value} by ${req.userId}`);
    res.json({ setting: data, message: `Setting "${key}" updated successfully` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/ai-mode
// Convenient endpoint to switch AI mode globally or per-patient
router.put('/ai-mode', async (req, res) => {
  try {
    const { mode, patient_id } = req.body;

    if (!['lstm', 'llm', 'auto'].includes(mode)) {
      return res.status(400).json({ error: 'mode must be lstm | llm | auto' });
    }

    const key = patient_id ? `ai_mode_patient_${patient_id}` : 'ai_mode_global';

    const { data, error } = await supabaseAdmin
      .from('admin_settings')
      .upsert({ key, value: mode, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      .select()
      .single();

    if (error) throw error;

    logger.info(`AI mode changed to "${mode}" ${patient_id ? `for patient ${patient_id}` : '(global)'} by admin ${req.userId}`);
    res.json({
      message: `AI mode set to "${mode}" ${patient_id ? 'for this patient' : 'globally'}`,
      setting: data,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/ai-mode
// Get current AI mode status
router.get('/ai-mode', async (req, res) => {
  try {
    const { data: settings } = await supabaseAdmin
      .from('admin_settings')
      .select('*')
      .like('key', 'ai_mode%');

    const global_mode = settings?.find(s => s.key === 'ai_mode_global')?.value || process.env.DEFAULT_AI_MODE || 'auto';
    const patient_overrides = (settings || [])
      .filter(s => s.key.startsWith('ai_mode_patient_'))
      .reduce((acc, s) => {
        acc[s.key.replace('ai_mode_patient_', '')] = s.value;
        return acc;
      }, {});

    res.json({ global_mode, patient_overrides });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/users
router.get('/users', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ users: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/users/:id/role
router.put('/users/:id/role', async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!['admin', 'caregiver'].includes(role)) {
      return res.status(400).json({ error: 'role must be admin or caregiver' });
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({ role })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    logger.info(`User ${id} role changed to ${role} by admin ${req.userId}`);
    res.json({ user: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (id === req.userId) {
      return res.status(400).json({ error: 'Cannot delete yourself' });
    }
    const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
    if (error) throw error;
    logger.info(`User ${id} deleted by admin ${req.userId}`);
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
