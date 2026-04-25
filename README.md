# 🏥 SafeWatch v2.0 — Alzheimer Monitoring System

> PFA Biomedical Engineering Project  
> BiLSTM Crisis Detection + LLM Clinical Analysis + Real-Time Wearable Monitoring

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     MOBILE APK                          │
│            React + Capacitor (Android Studio)            │
│              ↕ REST + Socket.IO                         │
├─────────────────────────────────────────────────────────┤
│              FRONTEND (Vercel)                          │
│         React 18 + Vite + TailwindCSS                   │
│              ↕ REST API calls                           │
├─────────────────────────────────────────────────────────┤
│              BACKEND (Render.com)                       │
│            Node.js + Express + Socket.IO                │
│     ┌────────────────────────────────────────┐          │
│     │  AI Orchestrator (aiService.js)         │          │
│     │  ┌─────────┐     ┌──────────────────┐  │          │
│     │  │  LSTM   │  OR │   LLM (GPT/Gem)  │  │          │
│     │  │ Service │     │   API Gateway    │  │          │
│     │  └────┬────┘     └──────────────────┘  │          │
│     └───────┼────────────────────────────────┘          │
│             ↕                                           │
├─────────────────────────────────────────────────────────┤
│           ML SERVICE (Render.com)                       │
│         Python FastAPI + TensorFlow                     │
│     BiLSTM Model (alzheimer_lstm_model.keras)           │
├─────────────────────────────────────────────────────────┤
│              DATABASE (Supabase)                        │
│    PostgreSQL + Realtime + Auth + Row Level Security    │
└─────────────────────────────────────────────────────────┘
```

## 📁 Project Structure

```
safewatch/
├── backend/                    ← Node.js/Express
│   ├── src/
│   │   ├── index.js            ← Server entry point
│   │   ├── middleware/auth.js  ← JWT + admin guard
│   │   ├── services/
│   │   │   ├── aiService.js    ← LSTM/LLM orchestrator ⭐
│   │   │   └── socketService.js← Real-time streaming
│   │   └── routes/
│   │       ├── admin.js        ← AI mode switcher ⭐
│   │       ├── analysis.js     ← /analyze endpoint
│   │       ├── ai.js           ← Chat streaming
│   │       ├── sensor.js       ← Sensor data ingestion
│   │       ├── patients.js     ← Patient CRUD
│   │       ├── alerts.js       ← Alert management
│   │       └── notify.js       ← SMS/emergency
│   ├── migrations/
│   │   └── 001_admin_settings.sql
│   ├── .env.example
│   └── package.json
│
├── frontend/                   ← React/Vite
│   ├── src/
│   │   ├── App.tsx             ← Routes + layout
│   │   ├── lib/api.ts          ← Backend API client ⭐
│   │   ├── hooks/useAuth.tsx   ← Auth context
│   │   ├── integrations/supabase/client.ts
│   │   └── pages/
│   │       ├── Dashboard.tsx   ← Real-time monitoring
│   │       ├── AdminDashboard.tsx ← AI mode control ⭐
│   │       ├── AIAssistant.tsx ← Streaming chat
│   │       ├── Patients.tsx    ← Patient management
│   │       ├── Alerts.tsx      ← Alert center
│   │       ├── Settings.tsx    ← User + AI settings
│   │       └── Auth.tsx        ← Login/Register
│   ├── capacitor.config.ts     ← Android APK config
│   ├── vercel.json
│   └── package.json
│
├── ml-service/                 ← Python FastAPI
│   ├── main.py                 ← LSTM inference API
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── alzheimer_lstm_model.keras  ← PUT YOUR MODEL HERE
│   ├── feature_scaler.pkl          ← PUT YOUR SCALER HERE
│   └── model_config.json           ← PUT YOUR CONFIG HERE
│
├── render.yaml                 ← Render deployment config
└── README.md
```

---

## 🚀 Deployment Guide

### Step 0 — Prerequisites
- Supabase project (existing)
- Render.com account (free)
- Vercel account (free)
- GitHub repository

---

### Step 1 — Supabase Migration

Run this SQL in your **Supabase SQL Editor**:

```sql
-- Copy content from: backend/migrations/001_admin_settings.sql
```

---

### Step 2 — Add ML Model Files

Copy your trained model files into `ml-service/`:
```
ml-service/
├── alzheimer_lstm_model.keras   ← from Colab training
├── feature_scaler.pkl           ← from Colab training
└── model_config.json            ← from Colab training
```

---

### Step 3 — Deploy to Render (Backend + ML)

1. Push this entire folder to GitHub
2. Go to [render.com](https://render.com) → New → Blueprint
3. Connect your GitHub repo → Render auto-reads `render.yaml`
4. Set environment variables in Render dashboard:

**Backend env vars:**
```
SUPABASE_URL=https://uglsvmcekiexewbtsngp.supabase.co
SUPABASE_ANON_KEY=your_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
FRONTEND_URL=https://your-app.vercel.app
OPENAI_API_KEY=your_key  (or GEMINI_API_KEY)
ML_SERVICE_URL=https://safewatch-ml.onrender.com
ML_SERVICE_API_KEY=some_shared_secret_key
```

**ML service env vars:**
```
ML_SERVICE_API_KEY=same_shared_secret_key_as_above
```

5. Note your backend URL: `https://safewatch-backend.onrender.com`

---

### Step 4 — Deploy Frontend to Vercel

1. Go to [vercel.com](https://vercel.com) → New Project
2. Import GitHub repo → set **Root Directory** to `frontend`
3. Add environment variables:
```
VITE_API_URL=https://safewatch-backend.onrender.com
VITE_SUPABASE_URL=https://uglsvmcekiexewbtsngp.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
```
4. Deploy → get your Vercel URL

5. Go back to Render → update backend `FRONTEND_URL` with Vercel URL

---

### Step 5 — Build Android APK

```bash
cd frontend
npm install
npm run build

# Install Capacitor
npx cap add android
npx cap sync android

# Open in Android Studio
npx cap open android
```

In Android Studio: **Build → Generate Signed Bundle/APK → APK**

---

## ⭐ AI Mode Switching (Admin Feature)

The admin can control which AI engine analyzes patient data:

| Mode | Behavior | Best For |
|------|----------|----------|
| **LSTM** | Uses trained BiLSTM model only | Offline, fast, no API cost |
| **LLM** | Uses GPT-4o or Gemini only | Rich clinical explanations |
| **Auto** | LSTM first → LLM fallback | Production (recommended) |

**Via Admin Dashboard UI:** Settings tab → AI Engine card → click mode button

**Via API:**
```bash
PUT /api/admin/ai-mode
{ "mode": "lstm" }                          # Global
{ "mode": "llm", "patient_id": "uuid" }     # Per-patient
```

---

## 🔌 Sensor Data API

Send wearable data to the backend:

```bash
POST /api/sensor/reading
Content-Type: application/json

{
  "device_id": "SW-A1B2C3",
  "readings": [
    { "ax": 272, "ay": 13524, "az": 7848, "gx": -679, "gy": -183, "gz": -61 },
    ...
  ]
}
```

Or real-time via Socket.IO:
```javascript
socket.emit('sensor_reading', {
  patientId: 'uuid',
  ax: 272, ay: 13524, az: 7848,
  gx: -679, gy: -183, gz: -61
});
```

---

## 🧠 LSTM Model Details

| Parameter | Value |
|-----------|-------|
| Architecture | Bidirectional LSTM × 2 + Multi-Head Attention |
| Input | (100 timesteps, 21 features) |
| Features | 6 raw IMU + 15 engineered |
| Regularization | Dropout 0.4 + BatchNorm + L2 + Early Stopping |
| Output | Crisis probability [0,1] |
| Sampling rate | 50 Hz |
| Window | 2 seconds |

---

## 📞 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /health | Server health check |
| POST | /api/auth/login | Sign in |
| GET | /api/patients | List patients |
| POST | /api/patients | Add patient |
| POST | /api/sensor/reading | Ingest sensor data |
| POST | /api/analysis/anomaly | Run LSTM/LLM analysis |
| GET | /api/alerts | Get alerts |
| PUT | /api/alerts/:id/acknowledge | Acknowledge alert |
| POST | /api/ai/chat | Streaming AI chat |
| PUT | /api/admin/ai-mode | Switch AI mode (admin) |
| GET | /api/admin/stats | System statistics (admin) |
| POST | /api/notify/emergency | Send SMS alert |

---

## 🛡️ Security

- JWT auth via Supabase on all routes
- Admin role guard on `/api/admin/*`
- Helmet.js security headers
- Rate limiting (200 req/min global, 20/15min for auth)
- CORS restricted to frontend URL + Capacitor
- ML service protected by shared API key

---

*SafeWatch v2.0 — PFA Biomedical Engineering*
