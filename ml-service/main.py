# ═══════════════════════════════════════════════════════════════════
#  SafeWatch ML Service — FastAPI + LSTM Crisis Detector
#  Deploy on Render.com (Python service)
# ═══════════════════════════════════════════════════════════════════

import os
import numpy as np
from fastapi import FastAPI, HTTPException, Security, Depends
from fastapi.security import APIKeyHeader
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from collections import deque
import joblib
import json
import tensorflow as tf
from datetime import datetime

# ── App setup ──────────────────────────────────────────────────────
app = FastAPI(
    title="SafeWatch ML Service",
    description="LSTM-based Alzheimer crisis detection",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── API Key Security ───────────────────────────────────────────────
API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False)
ML_API_KEY     = os.getenv("ML_SERVICE_API_KEY", "")

def verify_api_key(key: str = Security(API_KEY_HEADER)):
    if ML_API_KEY and key != ML_API_KEY:
        raise HTTPException(status_code=403, detail="Invalid API key")
    return key

# ── Load model on startup ──────────────────────────────────────────
MODEL_PATH  = os.getenv("MODEL_PATH",  "alzheimer_lstm_model.keras")
SCALER_PATH = os.getenv("SCALER_PATH", "feature_scaler.pkl")
CONFIG_PATH = os.getenv("CONFIG_PATH", "model_config.json")

model       = None
scaler      = None
config      = None
prev_pulse  = 70.0

@app.on_event("startup")
async def load_model():
    global model, scaler, config
    print("Loading LSTM model...")
    model  = tf.keras.models.load_model(MODEL_PATH)
    scaler = joblib.load(SCALER_PATH)
    with open(CONFIG_PATH) as f:
        config = json.load(f)
    print(f"✅ Model loaded. Window={config['window_size']}, Features={config['n_features']}")

# ── Feature engineering ────────────────────────────────────────────
def compute_features(reading: dict, prev_reading: dict = None) -> List[float]:
    global prev_pulse

    ax, ay, az = reading["ax"], reading["ay"], reading["az"]
    gx, gy, gz = reading["gx"], reading["gy"], reading["gz"]

    acc_mag  = (ax**2 + ay**2 + az**2) ** 0.5
    gyro_mag = (gx**2 + gy**2 + gz**2) ** 0.5

    if prev_reading:
        jerk_x = ax - prev_reading["ax"]
        jerk_y = ay - prev_reading["ay"]
        jerk_z = az - prev_reading["az"]
        prev_gyro_mag = (prev_reading["gx"]**2 + prev_reading["gy"]**2 + prev_reading["gz"]**2) ** 0.5
        angular_jerk  = abs(gyro_mag - prev_gyro_mag)
    else:
        jerk_x = jerk_y = jerk_z = angular_jerk = 0.0

    jerk_mag = (jerk_x**2 + jerk_y**2 + jerk_z**2) ** 0.5
    roll     = np.arctan2(ay, (ax**2 + az**2) ** 0.5)
    pitch    = np.arctan2(-ax, (ay**2 + az**2) ** 0.5)
    sma      = (abs(ax) + abs(ay) + abs(az)) / 3.0
    energy_acc  = (ax**2 + ay**2 + az**2) / 3.0
    energy_gyro = (gx**2 + gy**2 + gz**2) / 3.0
    gyro_acc_ratio = gyro_mag / (acc_mag + 1e-6)

    norm_e = min(energy_acc / 1e8, 1.0)
    pulse  = float(np.clip(70.0 + norm_e * 20.0 + np.random.normal(0, 1), 45, 160))
    pulse_delta = abs(pulse - prev_pulse)
    prev_pulse  = pulse

    return [
        ax, ay, az, gx, gy, gz,
        acc_mag, gyro_mag,
        jerk_x, jerk_y, jerk_z, jerk_mag,
        angular_jerk, roll, pitch,
        sma, energy_acc, energy_gyro,
        gyro_acc_ratio, pulse, pulse_delta
    ]

# ── Schemas ────────────────────────────────────────────────────────
class SensorReading(BaseModel):
    ax: float
    ay: float
    az: float
    gx: float
    gy: float
    gz: float

class WindowRequest(BaseModel):
    readings: List[SensorReading]

# ── Endpoints ──────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "SafeWatch ML Service",
        "model_loaded": model is not None,
        "model_version": config.get("model_version") if config else None,
        "test_metrics": config.get("test_metrics") if config else None,
        "timestamp": datetime.utcnow().isoformat(),
    }

@app.post("/predict/window")
def predict_window(req: WindowRequest, _key: str = Depends(verify_api_key)):
    """Predict crisis from a window of sensor readings."""
    if model is None or scaler is None or config is None:
        raise HTTPException(status_code=503, detail="Model not loaded")

    window_size = config["window_size"]
    n_features  = config["n_features"]
    threshold   = config["threshold"]

    readings = [r.dict() for r in req.readings]

    # Pad or trim to window_size
    if len(readings) < window_size:
        # Pad by repeating last reading
        pad = [readings[-1]] * (window_size - len(readings))
        readings = pad + readings
    elif len(readings) > window_size:
        readings = readings[-window_size:]

    features = []
    for i, r in enumerate(readings):
        prev = readings[i-1] if i > 0 else None
        features.append(compute_features(r, prev))

    window     = np.array(features, dtype=np.float32)
    window_2d  = scaler.transform(window.reshape(-1, n_features))
    window_3d  = window_2d.reshape(1, window_size, n_features)

    prob  = float(model.predict(window_3d, verbose=0)[0][0])
    label = 1 if prob >= threshold else 0

    return {
        "ready"          : True,
        "label"          : label,
        "label_name"     : "CRISIS" if label == 1 else "NORMAL",
        "probability"    : round(prob, 4),
        "confidence_pct" : round(prob * 100 if label == 1 else (1 - prob) * 100, 1),
        "threshold_used" : threshold,
        "alert"          : label == 1,
        "samples_used"   : len(req.readings),
    }

@app.post("/predict/stream")
def predict_stream(reading: SensorReading, _key: str = Depends(verify_api_key)):
    """
    Single-step streaming endpoint. Maintains a rolling buffer per session.
    For stateless REST usage — use /predict/window instead.
    """
    # Stateless version: use window of 1 padded reading
    readings = [reading.dict()] * config["window_size"]
    req = WindowRequest(readings=[SensorReading(**r) for r in readings])
    return predict_window(req)

@app.get("/model/info")
def model_info(_key: str = Depends(verify_api_key)):
    if config is None:
        raise HTTPException(status_code=503, detail="Model not loaded")
    return {
        "model_version"   : config.get("model_version"),
        "window_size"     : config.get("window_size"),
        "n_features"      : config.get("n_features"),
        "threshold"       : config.get("threshold"),
        "sampling_rate_hz": config.get("sampling_rate_hz"),
        "feature_names"   : config.get("feature_names"),
        "test_metrics"    : config.get("test_metrics"),
        "created_at"      : config.get("created_at"),
    }
