# SafeWatch

[← Profil GitHub / GitHub profile](https://github.com/Devil-506)

Biomedical engineering prototype for exploring wearable motion signals and caregiver alerts. It connects a React dashboard to an Express API and a Python inference service.

**Research prototype only.** Use synthetic records. Do not rely on this project for emergencies, diagnosis or patient monitoring. The current feature extractor returns 47 columns, while the bundled model expects 48. The missing `acc_cv` column shifts subsequent values. The inference endpoint rejects this mismatch with HTTP 503 rather than padding or silently reordering features. Restore and verify the original training transformation before enabling predictions.

## Real-sensor research benchmark

[Independent activity-recognition study](research/README.md) · [Benchmark workflow and result artifacts](https://github.com/Devil-506/safewatch/actions/workflows/activity-benchmark.yml)

The UCI HAR study compares a majority-class baseline and logistic regression on the official subject-separated smartphone inertial dataset. It measures sensitivity to missing samples without changing the bundled model or claiming clinical performance.

## How much signal can a short dropout hide?

[Try the browser experiment](https://habib-projects-portfolio.vercel.app/labs/mouvement.html) or run `python signal_lab/quality.py --gap-ms 300` from this directory. No account, hardware, or third-party dependencies are needed. Run `python -m unittest discover -s signal_lab` to check the experiment.

At 50 Hz, a 300 ms gap removes just 15 of 500 samples. If the gap covers the simulated impulse, the recorded peak falls from 7.30 to 1.46 m/s² despite 97% coverage. The experiment preserves gaps as missing values. It measures signal loss only and does not use the prediction service.

## Build the web interface

Use Node.js 22 and npm. Run these commands from the repository root.

```sh
cd frontend
npm ci
npm run build
```

For development, create an untracked `frontend/.env.local` with your own test project's `VITE_API_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Then run `npm run dev`. A successful web build does not exercise authentication, inference, SMS delivery or Android packaging.

## System overview

| Component | Responsibility | Entry point |
| --- | --- | --- |
| React, Vite and Capacitor | Web dashboard and mobile integration | [App.tsx](frontend/src/App.tsx) |
| Express and Socket.IO | Sensor ingestion, analysis and alert routes | [Server](backend/src/index.js) |
| Supabase | Storage and authentication | [Admin settings migration](backend/migrations/001_admin_settings.sql) |
| FastAPI and Keras | Windowed inference with optional blood pressure inputs | [ML service](ml-service/main.py) |

The bundled [v3 configuration](ml-service/safewatch_v3_config.json) specifies 10 readings per window and 48 features per reading. The Keras model has the same input dimensions. The model, scaler and configuration must stay together. Load only trusted artifacts.

## Deployment notes

Use an isolated test environment. A complete deployment needs a Supabase schema for the application tables. The included admin migration assumes existing tables. Review hosting costs and permissions before provisioning resources.

### Database and model

Review [the migration](backend/migrations/001_admin_settings.sql) against your test schema. The repository already includes `safewatch_v3_model.keras`, `safewatch_v3_scaler.pkl` and `safewatch_v3_config.json` in `ml-service/`. The Render blueprint points to these three v3 artifacts. Existing deployments must verify their environment variables before redeployment.

### Backend services

1. Push this entire folder to GitHub
2. Go to [render.com](https://render.com) → New → Blueprint
3. Connect your GitHub repo → Render auto-reads `render.yaml`
4. Set environment variables in Render dashboard:

**Backend env vars:**
```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
FRONTEND_URL=https://your-app.vercel.app
OPENAI_API_KEY=your_key  (or GEMINI_API_KEY)
ML_SERVICE_URL=https://your-ml-service.onrender.com
ML_SERVICE_API_KEY=some_shared_secret_key
```

**ML service env vars:**
```
ML_SERVICE_API_KEY=same_shared_secret_key_as_above
```

5. Note your backend URL: `https://your-backend.onrender.com`

---

### Web frontend

1. Go to [vercel.com](https://vercel.com) → New Project
2. Import GitHub repo → set **Root Directory** to `frontend`
3. Add environment variables:
```
VITE_API_URL=https://your-backend.onrender.com
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
```
4. Deploy → get your Vercel URL

5. Go back to Render → update backend `FRONTEND_URL` with Vercel URL

---

### Android build

```bash
cd frontend
npm ci
npm run build

# Add the native platform once
npx cap add android
npx cap sync android

# Open in Android Studio
npx cap open android
```

In Android Studio: **Build → Generate Signed Bundle/APK → APK**

---

## Analysis modes

The [analysis service](backend/src/services/aiService.js) can call a local model service, an external language model or both in sequence. The default is local LSTM mode. External LLM requests require explicit server-side opt-in via `ALLOW_EXTERNAL_LLM=true` in isolated synthetic-data demonstrations. Schema errors do not trigger cloud fallback. Use only fictitious examples and disable outbound integrations during local tests.

## Sensor input

The [sensor route](backend/src/routes/sensor.js) accepts a device identifier and a list of readings at `POST /api/sensor/reading`. This example uses fictional values.

```json
{
  "device_id": "DEMO-001",
  "readings": [
    { "ax": 0, "ay": 0, "az": 1, "gx": 0, "gy": 0, "gz": 0 }
  ]
}
```

## Security boundaries

Keep service-role keys, messaging credentials and provider tokens on the server. All Vite variables are visible to browsers. Review access controls on each route, especially sensor ingestion, before exposing the API. Set a strong shared `ML_SERVICE_API_KEY` on both services. Leave SMS disabled in demonstrations.

## Inference contract regression tests

From `ml-service/`, install `requirements.txt` in a Python 3.11 environment and run `python -m unittest -v test_contract`. The suite mocks model and scaler predictions; it does not validate the trained model clinically. A schema mismatch must stop inference until the training-time feature definition is recovered.
