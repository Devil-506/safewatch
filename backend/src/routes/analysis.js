// src/routes/analysis.js
const express = require('express');
const router  = express.Router();
const { requireAuth } = require('../middleware/auth');
const { analyzePatientData } = require('../services/aiService');
const { supabaseAdmin } = require('../utils/supabase');
const logger = require('../utils/logger');

// POST /api/analysis/anomaly
// Analyze a patient's sensor data using LSTM or LLM (admin-configurable)
router.post('/anomaly', requireAuth, async (req, res) => {
  try {
    const { patient_id, window_minutes } = req.body;

    if (!patient_id) {
      return res.status(400).json({ error: 'patient_id required' });
    }

    // Verify this caregiver owns this patient
    const { data: patient, error: patErr } = await supabaseAdmin
      .from('patients')
      .select('id, caregiver_id')
      .eq('id', patient_id)
      .single();

    if (patErr || !patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    if (patient.caregiver_id !== req.userId) {
      return res.status(403).json({ error: 'Not authorized for this patient' });
    }

    const result = await analyzePatientData(patient_id, window_minutes || 10);

    res.json(result);
  } catch (err) {
    logger.error(`Analysis error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analysis/history/:patientId
// Get past AI analysis results from alerts
router.get('/history/:patientId', requireAuth, async (req, res) => {
  try {
    const { patientId } = req.params;
    const { limit = 20 } = req.query;

    const { data, error } = await supabaseAdmin
      .from('alerts')
      .select('*')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(parseInt(limit));

    if (error) throw error;
    res.json({ data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
