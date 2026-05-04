// src/routes/ai.js  — AI Chat with streaming (LLM or LSTM summary)
const express = require('express');
const router  = express.Router();
const axios   = require('axios');
const { requireAuth } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');
const { getAIMode } = require('../services/aiService');
const logger  = require('../utils/logger');

router.use(requireAuth);

// POST /api/ai/chat  — streaming chat
router.post('/chat', async (req, res) => {
  try {
    const { messages, patient_id } = req.body;
    if (!messages || !Array.isArray(messages)) return res.status(400).json({ error: 'messages array required' });

    let patientContext = '';
    if (patient_id) {
      const { data: patient } = await supabaseAdmin.from('patients').select('name, age, age_group, condition_notes').eq('id', patient_id).single();
      if (patient) {
        patientContext = `\n\nCURRENT PATIENT:\n- Name: ${patient.name}\n- Age: ${patient.age || 'Unknown'} (${patient.age_group || 'unknown'})\n- Notes: ${patient.condition_notes || 'None'}`;
        const since = new Date(Date.now() - 30 * 60_000).toISOString();
        const { data: sd } = await supabaseAdmin.from('sensor_data').select('magnitude, timestamp').eq('patient_id', patient_id).gte('timestamp', since).order('timestamp', { ascending: false }).limit(100);
        if (sd?.length) {
          const mags = sd.map(d => d.magnitude);
          const avg = (mags.reduce((a, b) => a + b, 0) / mags.length).toFixed(2);
          patientContext += `\n- Recent sensor (30min): ${sd.length} readings, avg magnitude: ${avg} m/s²`;
        }
        const { data: alerts } = await supabaseAdmin.from('alerts').select('type, severity, message').eq('patient_id', patient_id).order('created_at', { ascending: false }).limit(5);
        if (alerts?.length) patientContext += `\n- Recent alerts: ${alerts.map(a => `[${a.severity}] ${a.message}`).join('; ')}`;
      }
    }

    const systemPrompt = `You are SafeWatch AI — an advanced clinical health assistant for elderly patient monitoring. Expert in fall detection, gait analysis, tremor assessment, activity optimization, emergency protocols, and caregiver support. Analyze real-time IMU sensor data (accelerometer + gyroscope). Be professional, empathetic, and clinically precise.${patientContext}`;

    const OPENAI_KEY = process.env.OPENAI_API_KEY;
    const GEMINI_KEY = process.env.GEMINI_API_KEY;

    if (!OPENAI_KEY && !GEMINI_KEY) {
      return res.status(503).json({ error: 'No AI API key configured' });
    }

    // Set SSE headers for streaming
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    if (OPENAI_KEY) {
      const resp = await axios.post(
        `${process.env.OPENAI_BASE_URL || 'https://api.openai.com'}/v1/chat/completions`,
        { model: process.env.OPENAI_MODEL || 'gpt-4o', messages: [{ role: 'system', content: systemPrompt }, ...messages], stream: true },
        { headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' }, responseType: 'stream', timeout: 30000 }
      );
      resp.data.pipe(res);
    } else {
      // Gemini non-streaming fallback
      const gResp = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_KEY}`,
        { contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${messages[messages.length-1]?.content}` }] }] },
        { timeout: 15000 }
      );
      const text = gResp.data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (err) {
    logger.error(`AI chat error: ${err.message}`);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

// GET /api/ai/mode/:patientId
router.get('/mode/:patientId', async (req, res) => {
  try {
    const mode = await getAIMode(req.params.patientId);
    res.json({ mode, patient_id: req.params.patientId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
