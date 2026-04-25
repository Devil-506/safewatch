// src/routes/patients.js
const express = require('express');
const router  = express.Router();
const { requireAuth } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('patients').select('*').eq('caregiver_id', req.userId).order('name');
    if (error) throw error;
    res.json({ patients: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', async (req, res) => {
  try {
    const { name, age, age_group, condition_notes, device_id, emergency_contact_name, emergency_contact_phone } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const { data, error } = await supabaseAdmin.from('patients').insert({ name, age, age_group, condition_notes, device_id, emergency_contact_name, emergency_contact_phone, caregiver_id: req.userId }).select().single();
    if (error) throw error;
    res.status(201).json({ patient: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('patients').select('*').eq('id', req.params.id).eq('caregiver_id', req.userId).single();
    if (error || !data) return res.status(404).json({ error: 'Patient not found' });
    res.json({ patient: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/:id', async (req, res) => {
  try {
    const { name, age, age_group, condition_notes, device_id, emergency_contact_name, emergency_contact_phone } = req.body;
    const { data, error } = await supabaseAdmin.from('patients').update({ name, age, age_group, condition_notes, device_id, emergency_contact_name, emergency_contact_phone }).eq('id', req.params.id).eq('caregiver_id', req.userId).select().single();
    if (error) throw error;
    res.json({ patient: data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:id', async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('patients').delete().eq('id', req.params.id).eq('caregiver_id', req.userId);
    if (error) throw error;
    res.json({ message: 'Patient deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
