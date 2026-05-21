// src/routes/ai.js
const express = require('express');
const router  = express.Router();
const axios   = require('axios');
const { requireAuth } = require('../middleware/auth');
const { supabaseAdmin } = require('../utils/supabase');
const { getAIMode } = require('../services/aiService');
const logger  = require('../utils/logger');

router.use(requireAuth);

// POST /api/ai/chat
router.post('/chat', async (req, res) => {
  try {
    const { messages, patient_id } = req.body;
    if (!messages || !Array.isArray(messages))
      return res.status(400).json({ error: 'messages array required' });

    // ── Build patient context ─────────────────────────────────────
    let patientContext = '';
    if (patient_id) {
      const { data: patient } = await supabaseAdmin
        .from('patients').select('name, age, age_group, condition_notes')
        .eq('id', patient_id).single();
      if (patient) {
        patientContext = `\n\nCURRENT PATIENT:\n- Name: ${patient.name}\n- Age: ${patient.age || 'Unknown'} (${patient.age_group || 'unknown'})\n- Notes: ${patient.condition_notes || 'None'}`;
        const since = new Date(Date.now() - 30 * 60_000).toISOString();
        const { data: sd } = await supabaseAdmin
          .from('sensor_data').select('magnitude, heart_bpm, timestamp')
          .eq('patient_id', patient_id).gte('timestamp', since)
          .order('timestamp', { ascending: false }).limit(100);
        if (sd?.length) {
          const mags = sd.map(d => d.magnitude);
          const avg  = (mags.reduce((a, b) => a + b, 0) / mags.length).toFixed(2);
          const hrs  = sd.filter(d => d.heart_bpm > 0).map(d => d.heart_bpm);
          const avgHR = hrs.length ? (hrs.reduce((a,b)=>a+b,0)/hrs.length).toFixed(0) : null;
          patientContext += `\n- Sensor (30min): ${sd.length} readings, avg magnitude: ${avg} m/s²`;
          if (avgHR) patientContext += `, avg HR: ${avgHR} bpm`;
        }
        const { data: alerts } = await supabaseAdmin
          .from('alerts').select('type, severity, message')
          .eq('patient_id', patient_id)
          .order('created_at', { ascending: false }).limit(5);
        if (alerts?.length)
          patientContext += `\n- Recent alerts: ${alerts.map(a => `[${a.severity}] ${a.message}`).join('; ')}`;
      }
    }

    const systemPrompt = `You are SafeWatch AI — a clinical health assistant for elderly patient monitoring. Expert in fall detection, gait analysis, tremor assessment, and caregiver support. Analyze real-time IMU sensor data (accelerometer + gyroscope + heart rate). Be professional, empathetic, and clinically precise. Respond in the same language as the user.${patientContext}`;

    const OPENAI_KEY = process.env.OPENAI_API_KEY;
    const GEMINI_KEY = process.env.GEMINI_API_KEY;
    const BASE_URL   = process.env.OPENAI_BASE_URL || 'https://api.openai.com';
    const MODEL      = process.env.OPENAI_MODEL    || 'gpt-4o';

    if (!OPENAI_KEY && !GEMINI_KEY)
      return res.status(503).json({ error: 'No AI API key configured. Add GEMINI_API_KEY or OPENAI_API_KEY in Render environment.' });

    // ── SSE headers ───────────────────────────────────────────────
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendChunk = (text) => {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
    };

    // ── OpenAI / OpenRouter ───────────────────────────────────────
    if (OPENAI_KEY) {
      const isOpenRouter = BASE_URL.includes('openrouter');
      const url = `${BASE_URL}/v1/chat/completions`;

      logger.info(`AI chat → ${url} model=${MODEL}`);

      try {
        if (isOpenRouter) {
          // OpenRouter: use non-streaming (more reliable for free models)
          const resp = await axios.post(url,
            {
              model   : MODEL,
              messages: [{ role: 'system', content: systemPrompt }, ...messages],
              stream  : false,
            },
            {
              headers : {
                Authorization      : `Bearer ${OPENAI_KEY}`,
                'Content-Type'     : 'application/json',
                'HTTP-Referer'     : 'https://safewatch-kcma.vercel.app',
                'X-Title'          : 'SafeWatch',
              },
              timeout : 30000,
            }
          );
          const text = resp.data?.choices?.[0]?.message?.content || 'No response from AI.';
          sendChunk(text);
          res.write('data: [DONE]\n\n');
          res.end();
        } else {
          // OpenAI: streaming
          const resp = await axios.post(url,
            { model: MODEL, messages: [{ role: 'system', content: systemPrompt }, ...messages], stream: true },
            { headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' }, responseType: 'stream', timeout: 30000 }
          );
          resp.data.pipe(res);
        }
      } catch (aiErr) {
        const status = aiErr.response?.status;
        const detail = aiErr.response?.data ? JSON.stringify(aiErr.response.data) : aiErr.message;
        logger.error(`OpenAI/OpenRouter error ${status}: ${detail}`);
        throw new Error(`AI provider error ${status}: ${detail}`);
      }
    }

    // ── Gemini fallback ───────────────────────────────────────────
    else {
      const allMessages = [{ role: 'system', content: systemPrompt }, ...messages];
      const prompt = allMessages.map(m => `${m.role === 'system' ? '[System]' : m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');

      const gResp = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_KEY}`,
        { contents: [{ role: 'user', parts: [{ text: prompt }] }] },
        { timeout: 20000 }
      );
      const text = gResp.data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from Gemini.';
      sendChunk(text);
      res.write('data: [DONE]\n\n');
      res.end();
    }

  } catch (err) {
    logger.error(`AI chat error: ${err.message}`);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      // Stream already started — send error as a chunk
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `\n\n⚠️ Error: ${err.message}` } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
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
