# safewatch_v2_inference.py
# ═══════════════════════════════════════════════════════════
#  SafeWatch v2 Inference Engine
#  Drop into your FastAPI/Flask backend
# ═══════════════════════════════════════════════════════════
import numpy as np
import joblib, json
import tensorflow as tf
from collections import deque
from typing import Dict, List, Optional


class SafeWatchV2Inference:
    """
    SafeWatch v2 — Multi-modal crisis detector with explanations.

    Input per reading:
        IMU:      ax, ay, az, gx, gy, gz
        Cardiac:  systolic_bp, diastolic_bp
        Clinical: mmse, age, bmi, sleep_quality,
                  disorientation, memory_complaints,
                  cardiovascular_disease, hypertension
        Time:     hour (0-23)

    Returns:
        label, probability, risk_level, explanation, top_factors
    """

    EXPLANATION_RULES = {
        "cardiac_stress":       (0.6,  "High blood pressure — cardiovascular stress"),
        "mmse_risk":            (0.5,  "Significant cognitive impairment (low MMSE score)"),
        "acc_mag":              (1.5,  "High movement intensity — possible agitation or wandering"),
        "is_sundown":           (0.5,  "Sundowning window (16:00–21:00) — elevated crisis risk"),
        "is_night":             (0.5,  "Nighttime — higher risk of disorientation and falls"),
        "cognitive_load":       (1.5,  "High cognitive load — disorientation and memory issues"),
        "jerk_mag":             (1.0,  "Abrupt movement — possible fall event"),
        "overall_risk":         (0.7,  "Combined patient risk score is critical"),
        "stress_x_movement":    (0.8,  "Blood pressure spike during physical activity"),
        "sundown_x_movement":   (0.8,  "Movement during sundowning hours — wandering risk"),
        "pulse_pressure":       (60,   "Elevated pulse pressure — arterial stiffness"),
        "cognitive_x_motion":   (1.5,  "Cognitive impairment combined with unusual movement"),
    }

    def __init__(self, model_path: str, scaler_path: str, config_path: str):
        print("Loading SafeWatch v2 model...")
        self.model  = tf.keras.models.load_model(model_path)
        self.scaler = joblib.load(scaler_path)
        with open(config_path) as f:
            self.config = json.load(f)
        self.window_size   = self.config["window_size"]
        self.n_features    = self.config["n_features"]
        self.threshold     = self.config["threshold"]
        self.feature_names = self.config["feature_names"]
        self._buffer       = deque(maxlen=self.window_size)
        self._prev         = {}
        print(f"✅ SafeWatch v2 loaded. Threshold={self.threshold}, Features={self.n_features}")

    def _engineer(self, r: Dict, prev: Optional[Dict] = None) -> List[float]:
        ax, ay, az = r.get("ax",0), r.get("ay",0), r.get("az",0)
        gx, gy, gz = r.get("gx",0), r.get("gy",0), r.get("gz",0)

        acc_mag  = (ax**2+ay**2+az**2)**0.5
        gyro_mag = (gx**2+gy**2+gz**2)**0.5

        if prev:
            jx = ax - prev.get("ax",ax); jy = ay - prev.get("ay",ay); jz = az - prev.get("az",az)
            pm = (prev.get("gx",0)**2+prev.get("gy",0)**2+prev.get("gz",0)**2)**0.5
            ang_jerk = abs(gyro_mag - pm)
        else:
            jx = jy = jz = ang_jerk = 0.0

        jerk_mag = (jx**2+jy**2+jz**2)**0.5
        roll     = np.arctan2(ay, (ax**2+az**2)**0.5)
        pitch    = np.arctan2(-ax, (ay**2+az**2)**0.5)
        energy_acc  = (ax**2+ay**2+az**2)/3
        energy_gyro = (gx**2+gy**2+gz**2)/3
        gar         = gyro_mag/(acc_mag+1e-6)

        # BP is optional — impute from age norm if missing/None/0
        age_val = r.get("age", 75)
        # Age-based population norms (WHO reference)
        def _age_norm_sbp(a):
            norms = {60:125, 70:132, 80:138, 90:145}
            return norms[min(norms, key=lambda k: abs(k-a))]
        def _age_norm_dbp(a):
            norms = {60:80, 70:82, 80:84, 90:85}
            return norms[min(norms, key=lambda k: abs(k-a))]

        raw_sbp = r.get("systolic_bp", None)
        raw_dbp = r.get("diastolic_bp", None)
        bp_available = float(raw_sbp is not None and raw_sbp > 0 and raw_dbp is not None and raw_dbp > 0)
        sbp = raw_sbp if bp_available else _age_norm_sbp(age_val)
        dbp = raw_dbp if bp_available else _age_norm_dbp(age_val)
        pp  = sbp - dbp
        MAP = dbp + pp/3
        # When BP is unavailable: cardiac_stress=0 (conservative, won't over-alarm)
        cardiac_stress      = min(1, max(0, (sbp-120)/60*0.6 + (dbp-80)/40*0.4)) * bp_available
        stress_x_movement   = cardiac_stress * acc_mag
        stress_x_jerk       = cardiac_stress * jerk_mag

        mmse        = r.get("mmse", 15)
        disori      = r.get("disorientation", 0)
        mem         = r.get("memory_complaints", 0)
        mmse_risk   = max(0, min(1, 1 - mmse/30))
        cog_load    = mmse_risk * (disori + mem + 1)
        cog_x_mot   = cog_load * acc_mag

        hour        = r.get("hour", 12)
        hour_sin    = np.sin(2*np.pi*hour/24)
        hour_cos    = np.cos(2*np.pi*hour/24)
        is_night    = int(hour >= 22 or hour <= 5)
        is_sundown  = int(16 <= hour <= 21)
        sun_x_mov   = is_sundown * acc_mag

        age         = r.get("age", 75)
        bmi         = r.get("bmi", 27)
        sleep_q     = r.get("sleep_quality", 7)
        cv_dis      = r.get("cardiovascular_disease", 0)
        hyp         = r.get("hypertension", 0)
        age_risk    = max(0, min(1, (age-60)/30))
        sleep_def   = max(0, min(1, 1-sleep_q/10))
        bmi_risk    = max(0, min(1, abs(bmi-22)/18))
        comorbid    = int(cv_dis or hyp)
        overall_risk= min(1, cardiac_stress*0.25+mmse_risk*0.30+age_risk*0.15+sleep_def*0.15+comorbid*0.15)

        return [
            ax, ay, az, gx, gy, gz,
            acc_mag, gyro_mag,
            jx, jy, jz, jerk_mag, ang_jerk, roll, pitch,
            energy_acc, energy_gyro, gar,
            bp_available, sbp, dbp, pp, MAP, cardiac_stress, stress_x_movement, stress_x_jerk,
            mmse, disori, mem, mmse_risk, cog_load, cog_x_mot,
            hour_sin, hour_cos, is_night, is_sundown, sun_x_mov,
            age, bmi, sleep_q, cv_dis, hyp, age_risk, sleep_def, bmi_risk, comorbid, overall_risk,
        ]

    def _generate_explanation(self, feats: np.ndarray, prob: float, label: int) -> Dict:
        """Generate human-readable explanation of the prediction."""
        avg = feats.mean(axis=0)  # average across window
        feat_dict = {name: float(val) for name, val in zip(self.feature_names, avg)}

        triggered = []
        for feat, (threshold, desc) in self.EXPLANATION_RULES.items():
            if feat in feat_dict and feat_dict.get(feat, 0) > threshold:
                triggered.append({"factor": feat, "value": round(feat_dict[feat], 3), "reason": desc})

        triggered.sort(key=lambda x: x["value"] / (self.EXPLANATION_RULES[x["factor"]][0] + 1e-6), reverse=True)

        if label == 1:
            if len(triggered) == 0:
                summary = f"Unusual pattern detected (probability: {prob*100:.1f}%). Statistical anomaly in sensor-clinical data."
            elif len(triggered) == 1:
                summary = f"Crisis detected: {triggered[0]['reason']}."
            else:
                reasons = "; ".join(t["reason"] for t in triggered[:3])
                summary = f"Crisis detected ({len(triggered)} risk factors): {reasons}."
        else:
            summary = f"Patient appears stable (confidence: {(1-prob)*100:.1f}%). No significant crisis indicators detected."

        return {
            "summary"      : summary,
            "top_factors"  : triggered[:5],
            "all_features" : {k: round(v, 3) for k, v in feat_dict.items()},
        }

    def predict_window(self, readings: List[Dict]) -> Dict:
        """Predict from window_size readings. Returns full result + explanation."""
        if len(readings) < self.window_size:
            readings = [readings[-1]] * (self.window_size - len(readings)) + readings
        elif len(readings) > self.window_size:
            readings = readings[-self.window_size:]

        feats = []
        for i, r in enumerate(readings):
            prev = readings[i-1] if i > 0 else None
            feats.append(self._engineer(r, prev))

        arr      = np.array(feats, dtype=np.float32)
        arr_norm = self.scaler.transform(arr.reshape(-1, self.n_features)).reshape(1, self.window_size, self.n_features)
        prob     = float(self.model.predict(arr_norm, verbose=0)[0][0])
        label    = int(prob >= self.threshold)

        risk_level = (
            "critical" if prob > 0.85 else
            "high"     if prob > 0.65 else
            "medium"   if prob > 0.45 else
            "low"
        ) if label == 1 else (
            "medium"   if prob > 0.40 else
            "low"
        )

        explanation = self._generate_explanation(arr, prob, label)

        return {
            "label"         : label,
            "label_name"    : "CRISIS" if label == 1 else "NORMAL",
            "probability"   : round(prob, 4),
            "confidence_pct": round(prob*100 if label==1 else (1-prob)*100, 1),
            "risk_level"    : risk_level,
            "alert"         : label == 1,
            "threshold"     : self.threshold,
            "explanation"   : explanation,
            "observations"  : [explanation["summary"]] + [t["reason"] for t in explanation["top_factors"][:3]],
            "recommendations": (
                ["Immediate caregiver assessment required.", "Check patient location and safety.", "Review medication and BP readings."]
                if label == 1 else
                ["Continue routine monitoring.", "No immediate action required."]
            ),
        }

    def reset(self):
        self._buffer.clear(); self._prev = {}