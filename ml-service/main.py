# ═══════════════════════════════════════════════════════════════════
#  SafeWatch ML Service v3 — FastAPI + BiLSTM Crisis Detector
#  Blood pressure sensor is OPTIONAL
#  Deploy on Render.com (Docker service)
# ═══════════════════════════════════════════════════════════════════

import os
import numpy as np
from fastapi import FastAPI, HTTPException, Security, Depends
from fastapi.security import APIKeyHeader
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
import joblib
import json

app = FastAPI(
    title="SafeWatch ML Service v3",
    description="BiLSTM Alzheimer crisis detection — IMU + Clinical + Optional BP",
    version="3.0.0"
)

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False)
ML_API_KEY     = os.getenv("ML_SERVICE_API_KEY", "")

def verify_api_key(key: str = Security(API_KEY_HEADER)):
    if not ML_API_KEY:
        raise HTTPException(status_code=503, detail="ML service API key not configured")
    if key != ML_API_KEY:
        raise HTTPException(status_code=403, detail="Invalid API key")
    return key

MODEL_PATH  = os.getenv("MODEL_PATH",  "safewatch_v3_model.keras")
SCALER_PATH = os.getenv("SCALER_PATH", "safewatch_v3_scaler.pkl")
CONFIG_PATH = os.getenv("CONFIG_PATH", "safewatch_v3_config.json")

model  = None
scaler = None
config = None

@app.on_event("startup")
async def load_model():
    global model, scaler, config
    for m_path, s_path, c_path in [
        (MODEL_PATH, SCALER_PATH, CONFIG_PATH),
        ("alzheimer_lstm_model.keras", "feature_scaler.pkl", "model_config.json"),
    ]:
        if os.path.exists(m_path):
            print(f"Loading model: {m_path}")
            import tensorflow as tf
            model  = tf.keras.models.load_model(m_path)
            scaler = joblib.load(s_path)
            with open(c_path) as f:
                config = json.load(f)
            print(f"✅ Model loaded v{config.get('model_version','?')} | "
                  f"Window={config['window_size']} | Features={config['n_features']}")
            return
    print("⚠️  No model file found.")

# ── Age-based BP norms (WHO reference) ────────────────────────────
AGE_NORM_SBP = {60: 125, 70: 132, 80: 138, 90: 145}
AGE_NORM_DBP = {60: 80,  70: 82,  80: 84,  90: 85}

def _norm_sbp(age): return AGE_NORM_SBP[min(AGE_NORM_SBP, key=lambda k: abs(k-age))]
def _norm_dbp(age): return AGE_NORM_DBP[min(AGE_NORM_DBP, key=lambda k: abs(k-age))]

def compute_features(r: dict, prev: dict = None) -> List[float]:
    ax, ay, az = r.get("ax",0), r.get("ay",0), r.get("az",0)
    gx, gy, gz = r.get("gx",0), r.get("gy",0), r.get("gz",0)

    acc_mag  = (ax**2+ay**2+az**2)**0.5
    gyro_mag = (gx**2+gy**2+gz**2)**0.5

    if prev:
        jx = ax-prev.get("ax",ax); jy = ay-prev.get("ay",ay); jz = az-prev.get("az",az)
        pm = (prev.get("gx",0)**2+prev.get("gy",0)**2+prev.get("gz",0)**2)**0.5
        ang_jerk = abs(gyro_mag-pm)
    else:
        jx=jy=jz=ang_jerk=0.0

    jerk_mag    = (jx**2+jy**2+jz**2)**0.5
    roll        = np.arctan2(ay,(ax**2+az**2)**0.5)
    pitch       = np.arctan2(-ax,(ay**2+az**2)**0.5)
    energy_acc  = (ax**2+ay**2+az**2)/3
    energy_gyro = (gx**2+gy**2+gz**2)/3
    gar         = gyro_mag/(acc_mag+1e-6)

    # BP — OPTIONAL ────────────────────────────────────────────────
    age_val  = r.get("age", 75)
    raw_sbp  = r.get("systolic_bp", None)
    raw_dbp  = r.get("diastolic_bp", None)
    bp_ok    = float(raw_sbp is not None and raw_sbp > 0 and raw_dbp is not None and raw_dbp > 0)
    sbp      = float(raw_sbp) if bp_ok else _norm_sbp(age_val)
    dbp      = float(raw_dbp) if bp_ok else _norm_dbp(age_val)
    pp       = sbp - dbp
    MAP      = dbp + pp/3
    # cardiac_stress = 0 when BP unavailable → conservative, no false alarms
    cardiac  = min(1.0,max(0.0,(sbp-120)/60*0.6+(dbp-80)/40*0.4)) * bp_ok
    sx_mov   = cardiac * acc_mag
    sx_jerk  = cardiac * jerk_mag

    # Cognitive ────────────────────────────────────────────────────
    mmse   = r.get("mmse", 15)
    disori = r.get("disorientation", 0)
    mem    = r.get("memory_complaints", 0)
    mmse_r = max(0.0,min(1.0,1-mmse/30))
    cog_l  = mmse_r*(disori+mem+1)
    cog_m  = cog_l*acc_mag

    # Circadian ────────────────────────────────────────────────────
    hour   = r.get("hour", datetime.now().hour)
    hs     = np.sin(2*np.pi*hour/24)
    hc     = np.cos(2*np.pi*hour/24)
    night  = float(hour>=22 or hour<=5)
    sun    = float(16<=hour<=21)
    sun_m  = sun*acc_mag

    # Clinical ─────────────────────────────────────────────────────
    bmi    = r.get("bmi", 27)
    sleep  = r.get("sleep_quality", 7)
    cv     = float(r.get("cardiovascular_disease", 0))
    hyp    = float(r.get("hypertension", 0))
    age_r  = max(0.0,min(1.0,(age_val-60)/30))
    slp_d  = max(0.0,min(1.0,1-sleep/10))
    bmi_r  = max(0.0,min(1.0,abs(bmi-22)/18))
    comor  = float(bool(cv) or bool(hyp))
    o_risk = min(1.0, cardiac*0.25+mmse_r*0.30+age_r*0.15+slp_d*0.15+comor*0.15)

    return [
        ax,ay,az,gx,gy,gz,
        acc_mag,gyro_mag,jx,jy,jz,jerk_mag,ang_jerk,roll,pitch,
        energy_acc,energy_gyro,gar,
        bp_ok,sbp,dbp,pp,MAP,cardiac,sx_mov,sx_jerk,
        mmse,disori,mem,mmse_r,cog_l,cog_m,
        hs,hc,night,sun,sun_m,
        age_val,bmi,sleep,cv,hyp,age_r,slp_d,bmi_r,comor,o_risk,
    ]

EXPLANATION_RULES = {
    "cardiac_stress":     (0.6,  "High blood pressure — cardiovascular stress"),
    "mmse_risk":          (0.5,  "Significant cognitive impairment (low MMSE)"),
    "acc_mag":            (1.5,  "High movement intensity — possible agitation or wandering"),
    "is_sundown":         (0.5,  "Sundowning window (16:00–21:00) — elevated crisis risk"),
    "is_night":           (0.5,  "Nighttime — higher risk of disorientation and falls"),
    "cognitive_load":     (1.5,  "High cognitive load — disorientation and memory issues"),
    "jerk_mag":           (1.0,  "Abrupt movement — possible fall event"),
    "overall_risk":       (0.7,  "Combined patient risk score is critical"),
    "stress_x_movement":  (0.8,  "Blood pressure spike during physical activity"),
    "sundown_x_movement": (0.8,  "Movement during sundowning hours — wandering risk"),
    "pulse_pressure":     (60.0, "Elevated pulse pressure — arterial stiffness"),
}

FEATURE_NAMES_V2 = [
    "ax","ay","az","gx","gy","gz",
    "acc_mag","gyro_mag","jerk_x","jerk_y","jerk_z","jerk_mag",
    "ang_jerk","roll","pitch","energy_acc","energy_gyro","gyro_acc_ratio",
    "bp_available","SystolicBP_eff","DiastolicBP_eff","pulse_pressure","MAP",
    "cardiac_stress","stress_x_movement","stress_x_jerk",
    "MMSE","Disorientation","MemoryComplaints","mmse_risk","cognitive_load","cognitive_x_motion",
    "hour_sin","hour_cos","is_night","is_sundown","sundown_x_movement",
    "Age","BMI","SleepQuality","CardiovascularDisease","Hypertension",
    "age_risk","sleep_deficit","bmi_risk","has_comorbidity","overall_risk",
]

def explain(feats: np.ndarray, prob: float, label: int, bp_ok: bool) -> dict:
    avg       = feats.mean(axis=0)
    names     = config.get("feature_names", FEATURE_NAMES_V2)
    feat_dict = {n: float(v) for n,v in zip(names, avg)}

    triggered = [
        {"factor": f, "value": round(feat_dict.get(f,0),3), "reason": desc}
        for f,(thr,desc) in EXPLANATION_RULES.items()
        if feat_dict.get(f,0) > thr
    ]
    triggered.sort(
        key=lambda x: x["value"]/(EXPLANATION_RULES[x["factor"]][0]+1e-6),
        reverse=True
    )

    bp_note = "" if bp_ok else " (BP sensor unavailable — cardiac analysis limited)"

    if label == 1:
        if not triggered:
            summary = f"Unusual pattern detected ({prob*100:.1f}% probability).{bp_note}"
        else:
            reasons = "; ".join(t["reason"] for t in triggered[:3])
            summary = f"Crisis — {len(triggered)} risk factor(s): {reasons}.{bp_note}"
    else:
        summary = f"Patient stable ({(1-prob)*100:.1f}% confidence). No critical indicators.{bp_note}"

    return {"summary": summary, "top_factors": triggered[:5], "bp_available": bp_ok}

# ── Schemas ───────────────────────────────────────────────────────
class SensorReading(BaseModel):
    # IMU — required
    ax: float; ay: float; az: float
    gx: float; gy: float; gz: float
    # BP — optional
    systolic_bp:  Optional[float] = None
    diastolic_bp: Optional[float] = None
    # Clinical — optional
    mmse:                   Optional[float] = None
    age:                    Optional[float] = None
    bmi:                    Optional[float] = None
    sleep_quality:          Optional[float] = None
    disorientation:         Optional[float] = 0
    memory_complaints:      Optional[float] = 0
    cardiovascular_disease: Optional[float] = 0
    hypertension:           Optional[float] = 0
    hour:                   Optional[int]   = None

    def to_dict(self) -> dict:
        d = self.model_dump()
        if d["hour"]          is None: d["hour"]          = datetime.now().hour
        if d["age"]           is None: d["age"]           = 75
        if d["mmse"]          is None: d["mmse"]          = 15
        if d["bmi"]           is None: d["bmi"]           = 27
        if d["sleep_quality"] is None: d["sleep_quality"] = 7
        for key in ("disorientation", "memory_complaints", "cardiovascular_disease", "hypertension"):
            if d[key] is None:
                d[key] = 0
        return d

class WindowRequest(BaseModel):
    readings: List[SensorReading] = Field(min_length=1)

# ── Endpoints ─────────────────────────────────────────────────────
def feature_schema_matches():
    return bool(config and config.get("n_features") == len(FEATURE_NAMES_V2)
                and config.get("feature_names") == FEATURE_NAMES_V2)


@app.get("/health")
def health():
    return {
        "status":       ("no_model" if model is None else
                         "ok" if feature_schema_matches()
                         else "feature_schema_mismatch"),
        "service":      "SafeWatch ML Service v3",
        "model_loaded": model is not None,
        "version":      config.get("model_version", config.get("version")) if config else None,
        "metrics":      config.get("test_metrics") if config else None,
        "bp_optional":  True,
        "timestamp":    datetime.now(timezone.utc).isoformat(),
    }

@app.post("/predict/window")
def predict_window(req: WindowRequest, _: str = Depends(verify_api_key)):
    if model is None:
        raise HTTPException(503, "Model not loaded")

    if not feature_schema_matches():
        raise HTTPException(503, "feature_schema_mismatch")

    ws  = config["window_size"]
    nf  = config["n_features"]
    thr = config["threshold"]

    readings = [r.to_dict() for r in req.readings]

    # Pad or trim
    if len(readings) < ws:
        readings = [readings[0]] * (ws - len(readings)) + readings
    elif len(readings) > ws:
        readings = readings[-ws:]

    feats = [compute_features(r, readings[i-1] if i>0 else None) for i,r in enumerate(readings)]
    arr   = np.array(feats, dtype=np.float32)

    # A missing feature in the middle would shift every following input.
    if arr.shape[1] != nf:
        raise HTTPException(503, "feature_schema_mismatch")
    if not np.isfinite(arr).all():
        raise HTTPException(422, "Non-finite input features")

    arr_norm = scaler.transform(arr.reshape(-1,nf)).reshape(1,ws,nf)
    if not np.isfinite(arr_norm).all():
        raise HTTPException(503, "Non-finite scaled features")
    prob     = float(model.predict(arr_norm, verbose=0)[0][0])
    if not np.isfinite(prob) or not 0 <= prob <= 1:
        raise HTTPException(503, "Invalid model output")
    label    = int(prob >= thr)
    risk     = ("critical" if prob>.85 else "high" if prob>.65 else "medium") if label else ("medium" if prob>.40 else "low")
    bp_ok    = any(r.get("systolic_bp") and r["systolic_bp"]>0 for r in readings)
    expl     = explain(arr, prob, label, bp_ok)

    return {
        "label":           label,
        "label_name":      "CRISIS" if label else "NORMAL",
        "probability":     round(prob, 4),
        "confidence_pct":  round((prob if label else 1-prob)*100, 1),
        "risk_level":      risk,
        "alert":           bool(label),
        "threshold":       thr,
        "bp_available":    bp_ok,
        "explanation":     expl,
        "observations":    [expl["summary"]] + [t["reason"] for t in expl["top_factors"][:3]],
        "recommendations": (
            ["Immediate caregiver assessment required.",
             "Check patient location and safety.",
             "Review medication and vital signs."]
            if label else
            ["Continue routine monitoring.", "No immediate action required."]
        ),
    }

@app.get("/model/info")
def model_info(_: str = Depends(verify_api_key)):
    if not config:
        raise HTTPException(503, "Model not loaded")
    return {
        "model_version": config.get("model_version", config.get("version")),
        "window_size":   config.get("window_size"),
        "n_features":    config.get("n_features"),
        "threshold":     config.get("threshold"),
        "test_metrics":  config.get("test_metrics"),
        "bp_optional":   True,
        "bp_note":       "systolic_bp/diastolic_bp are optional. When absent: cardiac_stress=0, BP imputed from WHO age norms.",
        "created_at":    config.get("created_at"),
    }
