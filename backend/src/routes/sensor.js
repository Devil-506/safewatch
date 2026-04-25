// src/routes/sensor.js
const express = require('express');
const router  = express.Router();
const { supabaseAdmin } = require('../utils/supabase');
const logger = require('../utils/logger');

// POST /api/sensor/reading  — accepts from mobile APK or wearable
router.post('/reading', async (req, res) => {
  try {
    const { patient_id, device_id, readings } = req.body;

    let resolvedPatientId = patient_id;
    if (!resolvedPatientId && device_id) {
      const { data: p } = await supabaseAdmin.from('patients').select('id').eq('device_id', device_id).single();
      if (p) resolvedPatientId = p.id;
    }
    if (!resolvedPatientId) return res.status(400).json({ error: 'patient_id or valid device_id required' });

    const dataPoints = Array.isArray(readings) ? readings : [req.body];
    const rows = dataPoints.map(r => {
      const ax = r.accelerometer_x || r.ax || 0;
      const ay = r.accelerometer_y || r.ay || 0;
      const az = r.accelerometer_z || r.az || 0;
      const gx = r.gyroscope_x || r.gx || 0;
      const gy = r.gyroscope_y || r.gy || 0;
      const gz = r.gyroscope_z || r.gz || 0;
      return { patient_id: resolvedPatientId, accelerometer_x: ax, accelerometer_y: ay, accelerometer_z: az, gyroscope_x: gx, gyroscope_y: gy, gyroscope_z: gz, magnitude: Math.sqrt(ax*ax+ay*ay+az*az) };
    });

    const { data, error } = await supabaseAdmin.from('sensor_data').insert(rows).select();
    if (error) throw error;

    // Threshold fall detection
    for (const row of rows) {
      if (row.magnitude > 25) {
        await supabaseAdmin.from('alerts').insert({ patient_id: resolvedPatientId, type: 'fall', severity: 'critical', message: `Fall detected! Magnitude: ${row.magnitude.toFixed(1)} m/s²` });
      }
    }

    res.json({ success: true, count: rows.length, inserted: data?.length });
  } catch (err) {
    logger.error(`Sensor error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/sensor/:patientId/recent
router.get('/:patientId/recent', async (req, res) => {
  try {
    const { limit = 200, minutes = 30 } = req.query;
    const since = new Date(Date.now() - parseInt(minutes) * 60_000).toISOString();
    const { data, error } = await supabaseAdmin
      .from('sensor_data').select('*').eq('patient_id', req.params.patientId)
      .gte('timestamp', since).order('timestamp', { ascending: false }).limit(parseInt(limit));
    if (error) throw error;
    res.json({ data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
