// src/routes/alerts.js
const express = require('express');
const router  = express.Router();
const { requireAuth } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const { patient_id, severity, acknowledged, limit = 50 } = req.query;
    let q = supabaseAdmin.from('alerts').select('*, patients!inner(name, caregiver_id)').eq('patients.caregiver_id', req.userId).order('created_at', { ascending: false }).limit(parseInt(limit));
    if (patient_id) q = q.eq('patient_id', patient_id);
    if (severity)   q = q.eq('severity', severity);
    if (acknowledged !== undefined) q = q.eq('acknowledged', acknowledged === 'true');
    const { data, error } = await q;
    if (error) throw error;
    res.json({ alerts: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/:id/acknowledge', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('alerts').update({ acknowledged: true }).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json({ alert: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/acknowledge-all', async (req, res) => {
  try {
    const { patient_id } = req.body;
    let q = supabaseAdmin.from('alerts').update({ acknowledged: true }).eq('acknowledged', false);
    if (patient_id) q = q.eq('patient_id', patient_id);
    const { error } = await q;
    if (error) throw error;
    res.json({ message: 'All alerts acknowledged' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
