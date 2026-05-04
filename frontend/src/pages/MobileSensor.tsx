import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { Smartphone, CheckCircle2, XCircle, AlertCircle, Loader2, Gauge, Activity, Zap, Wifi } from "lucide-react";

interface SensorReading {
  ax: number; ay: number; az: number;
  gx: number; gy: number; gz: number;
  magnitude: number;
}

const MobileSensor = () => {
  const [status, setStatus] = useState<"idle" | "permission" | "active" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [reading, setReading] = useState<SensorReading | null>(null);
  const [samples, setSamples] = useState(0);
  const [hz, setHz] = useState(0);
  const [patients, setPatients] = useState<{ id: string; name: string }[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [uploadCount, setUploadCount] = useState(0);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  const latestRef = useRef<SensorReading | null>(null);
  const hzCountRef = useRef(0);
  const hzIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uploadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const motionHandlerRef = useRef<((e: DeviceMotionEvent) => void) | null>(null);

  // Check auth & load patients
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsLoggedIn(!!data.session);
      if (data.session) {
        supabase.from("patients").select("id, name").order("name").then(({ data: p }) => {
          if (p && p.length > 0) {
            setPatients(p);
            setSelectedPatient(p[0].id);
          }
        });
      }
    });

    return () => stopSensors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestPermissionAndStart = async () => {
    if (!selectedPatient) {
      setErrorMsg("Please select a patient first.");
      return;
    }

    // HTTPS check
    if (location.protocol !== "https:" && location.hostname !== "localhost") {
      setStatus("error");
      setErrorMsg("Requires HTTPS. Open the published app URL in Chrome.");
      return;
    }

    // Check API support
    if (typeof DeviceMotionEvent === "undefined") {
      setStatus("error");
      setErrorMsg("Your browser does not support motion sensors. Use Chrome on Android or Safari on iOS.");
      return;
    }

    setStatus("permission");

    // iOS 13+ explicit permission
    if (typeof (DeviceMotionEvent as any).requestPermission === "function") {
      try {
        const result = await (DeviceMotionEvent as any).requestPermission();
        if (result !== "granted") {
          setStatus("error");
          setErrorMsg("Permission denied. Go to iOS Settings → Safari → Motion & Orientation Access → ON.");
          return;
        }
      } catch {
        setStatus("error");
        setErrorMsg("Could not request permission. Tap the button again.");
        return;
      }
    }

    // Android Chrome: try DeviceOrientationEvent permission too
    if (typeof (DeviceOrientationEvent as any).requestPermission === "function") {
      try {
        await (DeviceOrientationEvent as any).requestPermission();
      } catch { /* ignore */ }
    }

    startListening();
  };

  const startListening = () => {
    let firstEvent = false;

    const noDataTimeout = setTimeout(() => {
      if (!firstEvent) {
        setStatus("error");
        setErrorMsg(
          "No sensor data received. On Android:\n" +
          "1. Open Chrome Settings (⋮ menu)\n" +
          "2. Site Settings → Motion sensors → Allow\n" +
          "3. OR: Android Settings → Apps → Chrome → Permissions → Body sensors / Motion"
        );
      }
    }, 4000);

    const handler = (event: DeviceMotionEvent) => {
      if (!firstEvent) {
        firstEvent = true;
        clearTimeout(noDataTimeout);
        setStatus("active");
      }

      // Android: accelerationIncludingGravity is always available; acceleration can be null
      const accel = event.accelerationIncludingGravity ?? event.acceleration;
      if (!accel) return;

      const ax = accel.x ?? 0;
      const ay = accel.y ?? 0;
      const az = accel.z ?? 0;

      // rotationRate can be null on some Android — use 0 as fallback
      const rr = event.rotationRate;
      // Android uses alpha/beta/gamma for deg/s but they map to gz/gx/gy
      const gx = rr?.beta  ?? 0;
      const gy = rr?.gamma ?? 0;
      const gz = rr?.alpha ?? 0;

      const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
      const r: SensorReading = { ax, ay, az, gx, gy, gz, magnitude };
      latestRef.current = r;
      setReading(r);
      hzCountRef.current++;
      setSamples(n => n + 1);
    };

    motionHandlerRef.current = handler;
    window.addEventListener("devicemotion", handler, true);

    // Hz counter
    hzIntervalRef.current = setInterval(() => {
      setHz(hzCountRef.current);
      hzCountRef.current = 0;
    }, 1000);

    // Upload at 2 Hz
    uploadIntervalRef.current = setInterval(async () => {
      const r = latestRef.current;
      if (!r || !selectedPatient) return;
      try {
        const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
        const mSessRes = await supabase.auth.getSession();
        const mToken = mSessRes.data.session?.access_token;
        await fetch(`${API_URL}/api/sensor/reading`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(mToken ? { Authorization: `Bearer ${mToken}` } : {}),
          },
          body: JSON.stringify({
            patient_id: selectedPatient,
            ax: r.ax, ay: r.ay, az: r.az,
            gx: r.gx, gy: r.gy, gz: r.gz,
          }),
        });
        setUploadCount(n => n + 1);
      } catch { /* silent */ }
    }, 500);
  };

  const stopSensors = () => {
    if (motionHandlerRef.current) {
      window.removeEventListener("devicemotion", motionHandlerRef.current, true);
      motionHandlerRef.current = null;
    }
    if (hzIntervalRef.current) clearInterval(hzIntervalRef.current);
    if (uploadIntervalRef.current) clearInterval(uploadIntervalRef.current);
    setStatus("idle");
    setReading(null);
    setSamples(0);
    setHz(0);
    setUploadCount(0);
    latestRef.current = null;
  };

  const fallDetected = reading && reading.magnitude > 25;

  if (isLoggedIn === null) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center gap-4">
        <AlertCircle className="h-12 w-12 text-destructive" />
        <h1 className="text-xl font-bold">Sign in required</h1>
        <p className="text-muted-foreground text-sm">Please log in to the app on this device first.</p>
        <a
          href="/login"
          className="px-6 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-sm"
        >
          Go to Login
        </a>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="bg-card border-b border-border px-4 py-3 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <Smartphone className="h-5 w-5 text-primary" />
          <span className="font-bold text-sm">SafeWatch · Phone Sensor</span>
        </div>
        {status === "active" && (
          <div className="flex items-center gap-1.5">
            <motion.div
              animate={{ scale: [1, 1.4, 1] }}
              transition={{ repeat: Infinity, duration: 1 }}
              className="h-2 w-2 rounded-full bg-success"
            />
            <span className="text-[11px] font-semibold text-success">LIVE · {hz} Hz</span>
          </div>
        )}
      </div>

      <div className="flex-1 p-4 space-y-4 max-w-sm mx-auto w-full">

        {/* Patient selector */}
        <div className="bg-card rounded-2xl border border-border p-4 space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Patient</p>
          {patients.length === 0 ? (
            <p className="text-sm text-muted-foreground">No patients found. Add one in the app first.</p>
          ) : (
            <select
              value={selectedPatient}
              onChange={e => setSelectedPatient(e.target.value)}
              disabled={status === "active"}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {patients.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        {/* Status / Error */}
        <AnimatePresence>
          {status === "error" && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="bg-destructive/10 border border-destructive/30 rounded-2xl p-4"
            >
              <div className="flex gap-2">
                <AlertCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-xs text-destructive whitespace-pre-line leading-relaxed">{errorMsg}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main action button */}
        <div className="bg-card rounded-2xl border border-border p-5">
          {status !== "active" ? (
            <button
              onClick={requestPermissionAndStart}
              disabled={status === "permission" || patients.length === 0}
              className="w-full py-4 rounded-xl bg-primary text-primary-foreground font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95 transition-transform"
            >
              {status === "permission"
                ? <><Loader2 className="h-5 w-5 animate-spin" /> Requesting permission…</>
                : <><Smartphone className="h-5 w-5" /> Start Sensor Stream</>
              }
            </button>
          ) : (
            <button
              onClick={stopSensors}
              className="w-full py-4 rounded-xl bg-destructive text-destructive-foreground font-bold text-base flex items-center justify-center gap-2 active:scale-95 transition-transform"
            >
              <XCircle className="h-5 w-5" /> Stop Streaming
            </button>
          )}

          {status === "idle" && (
            <p className="text-center text-[11px] text-muted-foreground mt-2">
              Tap to start streaming accelerometer & gyroscope data
            </p>
          )}
        </div>

        {/* Live readings */}
        <AnimatePresence>
          {status === "active" && reading && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-3"
            >
              {/* Fall alert banner */}
              {fallDetected && (
                <motion.div
                  animate={{ opacity: [1, 0.6, 1] }}
                  transition={{ repeat: Infinity, duration: 0.5 }}
                  className="bg-destructive rounded-2xl p-4 text-center"
                >
                  <p className="text-white font-black text-lg">⚠️ FALL DETECTED</p>
                  <p className="text-white/80 text-sm">{reading.magnitude.toFixed(1)} m/s²</p>
                </motion.div>
              )}

              {/* Magnitude gauge */}
              <div className="bg-card rounded-2xl border border-border p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground flex items-center gap-1"><Gauge className="h-3.5 w-3.5" /> Magnitude</span>
                  <span className={`text-lg font-black font-mono ${fallDetected ? "text-destructive" : reading.magnitude > 15 ? "text-warning" : "text-success"}`}>
                    {reading.magnitude.toFixed(2)} m/s²
                  </span>
                </div>
                <div className="h-3 rounded-full bg-muted overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full ${fallDetected ? "bg-destructive" : reading.magnitude > 15 ? "bg-warning" : "bg-success"}`}
                    animate={{ width: `${Math.min((reading.magnitude / 30) * 100, 100)}%` }}
                    transition={{ type: "spring", stiffness: 300, damping: 25 }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5">
                  <span>0</span><span>15</span><span>25 (fall)</span><span>30+</span>
                </div>
              </div>

              {/* Accelerometer */}
              <div className="bg-card rounded-2xl border border-border p-4">
                <p className="text-xs font-semibold text-primary mb-2 flex items-center gap-1"><Activity className="h-3.5 w-3.5" /> Accelerometer (m/s²)</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "X", val: reading.ax },
                    { label: "Y", val: reading.ay },
                    { label: "Z", val: reading.az },
                  ].map(({ label, val }) => (
                    <div key={label} className="rounded-xl bg-primary/5 border border-primary/10 p-3 text-center">
                      <p className="text-[10px] text-muted-foreground">{label}</p>
                      <p className="text-sm font-bold font-mono text-primary">{val.toFixed(2)}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gyroscope */}
              <div className="bg-card rounded-2xl border border-border p-4">
                <p className="text-xs font-semibold text-accent mb-2 flex items-center gap-1"><Zap className="h-3.5 w-3.5" /> Gyroscope (°/s)</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "X", val: reading.gx },
                    { label: "Y", val: reading.gy },
                    { label: "Z", val: reading.gz },
                  ].map(({ label, val }) => (
                    <div key={label} className="rounded-xl bg-accent/5 border border-accent/10 p-3 text-center">
                      <p className="text-[10px] text-muted-foreground">{label}</p>
                      <p className="text-sm font-bold font-mono text-accent">{val.toFixed(2)}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Stats */}
              <div className="bg-card rounded-2xl border border-border p-4 grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-[9px] uppercase text-muted-foreground">Samples</p>
                  <p className="text-base font-bold font-mono text-foreground">{samples}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-muted-foreground">Rate</p>
                  <p className="text-base font-bold font-mono text-foreground">{hz} Hz</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-muted-foreground">Uploads</p>
                  <div className="flex items-center justify-center gap-1">
                    <Wifi className="h-3 w-3 text-success" />
                    <p className="text-base font-bold font-mono text-success">{uploadCount}</p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Instructions when idle */}
        {status === "idle" && (
          <div className="bg-muted/40 rounded-2xl border border-border/40 p-4 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">How it works</p>
            {[
              "📱 Open this URL directly in Chrome (Android) or Safari (iOS)",
              "✅ Select the patient to monitor",
              "▶️ Tap Start — sensor data uploads every 500ms",
              "🔔 Fall events are auto-detected (>25 m/s²) and saved as alerts",
            ].map((t, i) => (
              <p key={i} className="text-[11px] text-muted-foreground leading-relaxed">{t}</p>
            ))}
            <div className="mt-2 pt-2 border-t border-border/30 text-[10px] text-muted-foreground">
              <strong>Android issue?</strong> Chrome → ⋮ → Settings → Site Settings → Motion sensors → Allow for this site.
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 text-center">
        <a href="/devices" className="text-[11px] text-muted-foreground hover:text-primary underline underline-offset-2">
          ← Back to Device Connection
        </a>
      </div>
    </div>
  );
};

export default MobileSensor;
