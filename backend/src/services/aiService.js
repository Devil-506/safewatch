// src/services/aiService.js
// ═══════════════════════════════════════════════════════════════════
//  AI Orchestration Service
//  Routes analysis requests to LSTM model or LLM based on admin setting.
//
//  Modes (set per-patient or globally via admin panel):
//    "lstm"  → Always use the LSTM model (Python ML service)
//    "llm"   → Always use the LLM (OpenAI/Gemini)
//    "auto"  → Try LSTM first; fall back to LLM if LSTM unavailable
// ═══════════════════════════════════════════════════════════════════

const axios   = require('axios');
const { validateInference } = require('./inferenceContract');
const logger  = require('../utils/logger');
const { supabaseAdmin } = require('../utils/supabase');

const AGE_PROFILES = {
  under_65: { fallThreshold: 28, gaitStdDevNormal: 4, tremorGyroMin: 60, walkMagLow: 9.5, walkMagHigh: 13, restMagLow: 9.0, restMagHigh: 10.5, label: 'Under 65' },
  '65_74':  { fallThreshold: 25, gaitStdDevNormal: 3.5, tremorGyroMin: 50, walkMagLow: 9.2, walkMagHigh: 12, restMagLow: 9.0, restMagHigh: 10.3, label: '65–74' },
  '75_84':  { fallThreshold: 22, gaitStdDevNormal: 3, tremorGyroMin: 45, walkMagLow: 9.0, walkMagHigh: 11, restMagLow: 9.0, restMagHigh: 10.2, label: '75–84' },
  '85_plus':{ fallThreshold: 20, gaitStdDevNormal: 2.5, tremorGyroMin: 40, walkMagLow: 8.8, walkMagHigh: 10.5, restMagLow: 9.0, restMagHigh: 10.0, label: '85+' },
  unknown:  { fallThreshold: 25, gaitStdDevNormal: 3.5, tremorGyroMin: 50, walkMagLow: 9.0, walkMagHigh: 12, restMagLow: 9.0, restMagHigh: 10.5, label: 'Unknown' },
};

// ── Get the current AI mode for a patient (from admin_settings table) ──
async function getAIMode(patientId) {
  try {
    // 1. Check patient-specific override
    const { data: patSetting } = await supabaseAdmin
      .from('admin_settings')
      .select('value')
      .eq('key', `ai_mode_patient_${patientId}`)
      .single();
    if (patSetting?.value) return patSetting.value;

    // 2. Fall back to global setting
    const { data: globalSetting } = await supabaseAdmin
      .from('admin_settings')
      .select('value')
      .eq('key', 'ai_mode_global')
      .single();
    if (globalSetting?.value) return globalSetting.value;
  } catch (_) {}

  return process.env.DEFAULT_AI_MODE || 'lstm';
}

// ── Call the Python LSTM ML service ──────────────────────────────────
async function callLSTM(sensorData) {
  const ML_URL = process.env.ML_SERVICE_URL;
  if (!ML_URL) throw new Error('ML_SERVICE_URL not configured');

  const response = await axios.post(
    `${ML_URL}/predict/window`,
    { readings: sensorData.map(d => ({
        ax: d.accelerometer_x, ay: d.accelerometer_y, az: d.accelerometer_z,
        gx: d.gyroscope_x,     gy: d.gyroscope_y,     gz: d.gyroscope_z,
        // Pass cardiac data — model uses these for cardiac_stress feature
        systolic_bp:  d.systolic_bp  ?? null,
        diastolic_bp: d.diastolic_bp ?? null,
      }))
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': process.env.ML_SERVICE_API_KEY || '',
      },
      timeout: 8000,
    }
  );

  const result = validateInference(response.data);

  // Translate LSTM binary result → rich analysis object
  const isCrisis = result.label === 1;
  const prob     = result.probability;

  return {
    source: 'lstm',
    classification: isCrisis ? 'wandering' : 'normal_resting',
    risk_level: isCrisis
      ? (prob > 0.85 ? 'critical' : 'high')
      : (prob > 0.4  ? 'medium'   : 'low'),
    confidence: result.confidence_pct,
    probability: prob,
    observations: isCrisis
      ? [
          `LSTM model detected crisis pattern with ${result.confidence_pct}% confidence.`,
          `Probability score: ${(prob * 100).toFixed(1)}% (threshold: ${(result.threshold * 100).toFixed(0)}%).`,
        ]
      : [
          `LSTM model classified behavior as normal (confidence: ${result.confidence_pct}%).`,
          `No Alzheimer-related crisis patterns detected in the current window.`,
        ],
    recommendations: isCrisis
      ? ['Immediate caregiver check recommended.', 'Review patient location and activity.']
      : ['Continue routine monitoring.'],
    raw: result,
  };
}

// ── Call the LLM (OpenAI/Gemini) ─────────────────────────────────────
async function callLLM(patient, sensorData) {
  if (process.env.ALLOW_EXTERNAL_LLM !== 'true') {
    throw new Error('External LLM disabled; use synthetic records only in explicitly enabled test deployments');
  }
  const ageGroup = patient?.age_group || 'unknown';
  const profile  = AGE_PROFILES[ageGroup] || AGE_PROFILES.unknown;

  const magnitudes = sensorData.map(d => d.magnitude);
  const avgMag     = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
  const maxMag     = Math.max(...magnitudes);
  const minMag     = Math.min(...magnitudes);
  const stdDev     = Math.sqrt(magnitudes.map(x => (x - avgMag) ** 2).reduce((a, b) => a + b, 0) / magnitudes.length);

  const gyroMags   = sensorData.map(d => Math.sqrt(d.gyroscope_x ** 2 + d.gyroscope_y ** 2 + d.gyroscope_z ** 2));
  const avgGyro    = gyroMags.reduce((a, b) => a + b, 0) / gyroMags.length;
  const maxGyro    = Math.max(...gyroMags);

  const restingPct = Math.round(magnitudes.filter(m => m >= profile.restMagLow && m <= profile.restMagHigh).length / magnitudes.length * 100);
  const spikes     = magnitudes.filter(m => m > profile.fallThreshold).length;

  // Cardiac stats (only from rows that have data)
  const cardiacRows = sensorData.filter(d => d.heart_bpm && d.heart_bpm > 0);
  const hasCardiac  = cardiacRows.length > 0;
  const avgHR   = hasCardiac ? cardiacRows.reduce((a, d) => a + d.heart_bpm, 0) / cardiacRows.length : null;
  const maxHR   = hasCardiac ? Math.max(...cardiacRows.map(d => d.heart_bpm)) : null;
  const avgSBP  = hasCardiac ? cardiacRows.reduce((a, d) => a + (d.systolic_bp  || 0), 0) / cardiacRows.length : null;
  const avgDBP  = hasCardiac ? cardiacRows.reduce((a, d) => a + (d.diastolic_bp || 0), 0) / cardiacRows.length : null;
  const spo2Rows = sensorData.filter(d => d.spo2 && d.spo2 > 0);
  const avgSpO2 = spo2Rows.length > 0 ? spo2Rows.reduce((a, d) => a + d.spo2, 0) / spo2Rows.length : null;

  const cardiacSummary = hasCardiac
    ? `- Heart rate: avg=${avgHR.toFixed(0)} bpm, max=${maxHR.toFixed(0)} bpm\n- Blood pressure: ${avgSBP.toFixed(0)}/${avgDBP.toFixed(0)} mmHg (estimated)\n- SpO2: ${avgSpO2 ? avgSpO2.toFixed(0)+'%' : 'no data'}`
    : '- Cardiac sensor: no data in this window';

  const systemPrompt = 'You are a clinical biomedical AI for SafeWatch elderly monitoring. Respond ONLY with valid JSON. No markdown, no explanation.';
  const userPrompt = `Analyze IMU + cardiac sensor data for an elderly patient and return a clinical assessment.

PATIENT: ${patient?.name || 'Unknown'}, Age: ${patient?.age || 'Unknown'} (${profile.label})
NOTES: ${patient?.condition_notes || 'None'}

THRESHOLDS (age-adapted ${profile.label}):
- Fall impact: >${profile.fallThreshold} m/s²
- Normal gait σ: <${profile.gaitStdDevNormal}
- Tremor gyro: >${profile.tremorGyroMin}°/s
- Normal walking: ${profile.walkMagLow}–${profile.walkMagHigh} m/s²
- Resting: ${profile.restMagLow}–${profile.restMagHigh} m/s²

IMU SUMMARY (${sensorData.length} samples):
- Acc magnitude: mean=${avgMag.toFixed(2)}, max=${maxMag.toFixed(2)}, min=${minMag.toFixed(2)}, σ=${stdDev.toFixed(2)} m/s²
- Gyro magnitude: mean=${avgGyro.toFixed(2)}, max=${maxGyro.toFixed(2)} °/s
- Resting: ${restingPct}% of samples
- Fall threshold spikes: ${spikes}

CARDIAC SUMMARY:
${cardiacSummary}

Classify as ONE of: normal_resting, normal_walking, abnormal_gait, shuffling, possible_fall, post_fall_immobility, tremor, agitation, wandering, sedentary_prolonged
Risk: low | medium | high | critical

Respond ONLY with: {"classification":"...","risk_level":"...","observations":["...","..."],"recommendations":["...","..."]}`;

  // Try OpenAI/Lovable gateway
  const OPENAI_KEY = process.env.OPENAI_API_KEY;
  const GEMINI_KEY = process.env.GEMINI_API_KEY;

  let content;

  if (OPENAI_KEY) {
    const resp = await axios.post(
      `${process.env.OPENAI_BASE_URL || 'https://api.openai.com'}/v1/chat/completions`,
      {
        model: process.env.OPENAI_MODEL || 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: userPrompt   },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      },
      {
        headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
        timeout: 15000,
      }
    );
    content = resp.data.choices?.[0]?.message?.content || '';
  } else if (GEMINI_KEY) {
    const resp = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_KEY}`,
      {
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      },
      { timeout: 15000 }
    );
    content = resp.data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else {
    throw new Error('No LLM API key configured (OPENAI_API_KEY or GEMINI_API_KEY)');
  }

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  const analysis  = jsonMatch ? JSON.parse(jsonMatch[0]) : {};

  return {
    source: 'llm',
    classification: analysis.classification || 'unknown',
    risk_level:     analysis.risk_level     || 'unknown',
    observations:   (analysis.observations  || []).slice(0, 4),
    recommendations:(analysis.recommendations || []).slice(0, 3),
    raw: analysis,
  };
}

// ── Main orchestrator ─────────────────────────────────────────────────
async function analyzePatientData(patientId, windowMinutes = 10) {
  // 1. Fetch patient
  const { data: patient } = await supabaseAdmin
    .from('patients')
    .select('name, age, age_group, condition_notes')
    .eq('id', patientId)
    .single();

  // 2. Fetch recent sensor data
  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const { data: sensorData, error } = await supabaseAdmin
    .from('sensor_data')
    .select('*')
    .eq('patient_id', patientId)
    .gte('timestamp', since)
    .order('timestamp', { ascending: true });

  if (error) throw error;

  if (!sensorData || sensorData.length === 0) {
    return {
      analysis: {
        source: 'none',
        classification: 'no_data',
        risk_level: 'unknown',
        observations: ['No sensor data received in the analysis window.'],
        recommendations: ['Ensure the wearable device is connected and streaming.'],
      },
      stats: null,
      patient_info: { name: patient?.name, age: patient?.age },
    };
  }

  // 3. Determine AI mode
  const mode = await getAIMode(patientId);
  logger.info(`AI mode for patient ${patientId}: ${mode}`);

  let analysis;
  let usedMode = mode;

  if (mode === 'lstm') {
    // LSTM only
    try {
      analysis = await callLSTM(sensorData);
    } catch (err) {
      logger.error(`LSTM failed: ${err.message}`);
      throw new Error(`LSTM service unavailable: ${err.message}`);
    }
  } else if (mode === 'llm') {
    // LLM only
    analysis = await callLLM(patient, sensorData);
  } else {
    // auto: LSTM first, LLM fallback
    try {
      analysis = await callLSTM(sensorData);
      logger.info('✅ Used LSTM model');
    } catch (err) {
      // Invalid inputs and schema errors must not trigger an external transfer.
      if (err.code === 'ML_INVALID_RESULT' || err.response?.status === 422 || err.response?.data?.detail === 'feature_schema_mismatch') {
        throw err;
      }
      logger.warn(`LSTM unavailable, falling back to LLM: ${err.message}`);
      analysis = await callLLM(patient, sensorData);
      usedMode = 'llm_fallback';
      logger.info('✅ Used LLM fallback');
    }
  }

  // 4. Compute stats
  const magnitudes = sensorData.map(d => d.magnitude);
  const avgMag     = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
  const maxMag     = Math.max(...magnitudes);
  const stdDev     = Math.sqrt(magnitudes.map(x => (x - avgMag) ** 2).reduce((a, b) => a + b, 0) / magnitudes.length);
  const gyroMags   = sensorData.map(d => Math.sqrt(d.gyroscope_x ** 2 + d.gyroscope_y ** 2 + d.gyroscope_z ** 2));
  const avgGyro    = gyroMags.reduce((a, b) => a + b, 0) / gyroMags.length;

  const firstTs = new Date(sensorData[0].timestamp).getTime();
  const lastTs  = new Date(sensorData[sensorData.length - 1].timestamp).getTime();

  const stats = {
    samples:     sensorData.length,
    avgMag:      parseFloat(avgMag.toFixed(2)),
    maxMag:      parseFloat(maxMag.toFixed(2)),
    minMag:      parseFloat(Math.min(...magnitudes).toFixed(2)),
    stdDev:      parseFloat(stdDev.toFixed(2)),
    avgGyro:     parseFloat(avgGyro.toFixed(2)),
    maxGyro:     parseFloat(Math.max(...gyroMags).toFixed(2)),
    spanMinutes: parseFloat(((lastTs - firstTs) / 60000).toFixed(1)),
  };

  // 5. Auto-create alert for high/critical risk
  if (analysis.risk_level === 'high' || analysis.risk_level === 'critical') {
    const topObs     = (analysis.observations || []).slice(0, 1).join('. ');
    const alertType  = analysis.classification?.includes('fall') ? 'fall' : 'anomaly';
    const alertMsg   = `[${analysis.source.toUpperCase()}] ${analysis.classification}: ${topObs}`;

    await supabaseAdmin.from('alerts').insert({
      patient_id: patientId,
      type:       alertType,
      severity:   analysis.risk_level,
      message:    alertMsg,
    });
    logger.warn(`🚨 Alert created for ${patient?.name}: ${alertMsg}`);
  }

  return {
    analysis,
    stats,
    patient_info: { name: patient?.name, age: patient?.age, age_group: patient?.age_group },
    mode_used: usedMode,
  };
}

module.exports = { analyzePatientData, getAIMode, callLSTM, callLLM };
