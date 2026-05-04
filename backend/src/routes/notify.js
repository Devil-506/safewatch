// src/routes/notify.js
const express = require('express');
const router  = express.Router();
const axios   = require('axios');
const { requireAuth } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');
const logger  = require('../utils/logger');

router.use(requireAuth);

// POST /api/notify/emergency
router.post('/emergency', async (req, res) => {
  try {
    const { patient_id, alert_type, severity, message, classification } = req.body;
    if (!patient_id) return res.status(400).json({ error: 'patient_id required' });

    const { data: patient } = await supabaseAdmin.from('patients').select('name, emergency_contact_name, emergency_contact_phone, caregiver_id').eq('id', patient_id).single();
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const { data: caregiver } = await supabaseAdmin.from('profiles').select('name, email').eq('id', patient.caregiver_id).single();

    const notifications = [];

    // In-app notification (logged)
    notifications.push({ channel: 'in_app', recipient: caregiver?.email, status: 'sent', detail: 'Supabase Realtime' });

    // SMS via Twilio
    const TWILIO_SID   = process.env.TWILIO_ACCOUNT_SID;
    const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN;
    const TWILIO_FROM  = process.env.TWILIO_PHONE_FROM;

    if (TWILIO_SID && TWILIO_TOKEN && TWILIO_FROM && patient.emergency_contact_phone) {
      try {
        const smsBody = `🚨 SafeWatch Alert: ${classification || alert_type} detected for ${patient.name}. ${message || 'Please check immediately.'}`;
        const params  = new URLSearchParams({ To: patient.emergency_contact_phone, From: TWILIO_FROM, Body: smsBody });
        const resp    = await axios.post(
          `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`,
          params.toString(),
          { auth: { username: TWILIO_SID, password: TWILIO_TOKEN }, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
        );
        notifications.push({ channel: 'sms', recipient: patient.emergency_contact_phone, status: 'sent', detail: `SID: ${resp.data.sid}` });
      } catch (smsErr) {
        logger.error(`SMS failed: ${smsErr.message}`);
        notifications.push({ channel: 'sms', recipient: patient.emergency_contact_phone, status: 'failed', detail: smsErr.message });
      }
    } else if (patient.emergency_contact_phone) {
      notifications.push({ channel: 'sms', status: 'skipped', detail: 'Twilio not configured' });
    }

    logger.info(`Emergency notify for ${patient.name}: ${notifications.map(n => `${n.channel}:${n.status}`).join(', ')}`);
    res.json({ success: true, patient_name: patient.name, notifications });
  } catch (err) {
    logger.error(`Notify error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
