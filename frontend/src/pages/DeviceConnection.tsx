import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  Wifi, Bluetooth, CheckCircle2, XCircle, Loader2, Copy,
  Cpu, Radio, Signal, SignalHigh, Zap, Info, Terminal,
  PlugZap, AlertCircle, Smartphone, Gauge, RotateCcw, QrCode, ExternalLink
} from "lucide-react";

const PUBLISHED_URL = typeof window !== "undefined" ? window.location.origin : "";

// BLE Service/Characteristic UUIDs for custom ESP32 IMU service
const IMU_SERVICE_UUID = "12345678-1234-1234-1234-123456789abc";
const IMU_CHAR_UUID    = "12345678-1234-1234-1234-123456789abd";

type ConnectionMode = "wifi" | "bluetooth" | "phone" | null;
type ConnStatus = "idle" | "connecting" | "connected" | "error";

interface DeviceReading {
  ax: number; ay: number; az: number;
  gx: number; gy: number; gz: number;
  magnitude: number;
}

const bleArduinoCode = `// SafeWatch ESP32 BLE GATT IMU Server
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <MPU6050.h>
#include <Wire.h>

#define SERVICE_UUID  "12345678-1234-1234-1234-123456789abc"
#define CHAR_UUID     "12345678-1234-1234-1234-123456789abd"

MPU6050 mpu;
BLECharacteristic *pChar;
bool deviceConnected = false;

void setup() {
  Wire.begin();
  mpu.initialize();
  BLEDevice::init("SafeWatch-ESP32");
  BLEServer *srv = BLEDevice::createServer();
  BLEService *svc = srv->createService(SERVICE_UUID);
  pChar = svc->createCharacteristic(CHAR_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  pChar->addDescriptor(new BLE2902());
  svc->start();
  BLEDevice::startAdvertising();
}

void loop() {
  if (!deviceConnected) { delay(100); return; }
  int16_t ax,ay,az,gx,gy,gz;
  mpu.getMotion6(&ax,&ay,&az,&gx,&gy,&gz);
  float data[6] = {
    ax/16384.0f*9.81f, ay/16384.0f*9.81f, az/16384.0f*9.81f,
    gx/131.0f, gy/131.0f, gz/131.0f
  };
  pChar->setValue((uint8_t*)data, 24);
  pChar->notify();
  delay(100);
}`;

const StatusBadge = ({ status }: { status: ConnStatus }) => {
  const map = {
    idle: { label: "Disconnected", class: "bg-muted text-muted-foreground", icon: XCircle },
    connecting: { label: "Connecting...", class: "bg-warning/20 text-warning", icon: Loader2 },
    connected: { label: "Live", class: "bg-success/20 text-success", icon: CheckCircle2 },
    error: { label: "Error", class: "bg-destructive/20 text-destructive", icon: AlertCircle },
  };
  const { label, class: cls, icon: Icon } = map[status];
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${cls}`}>
      <Icon className={`h-3 w-3 ${status === "connecting" ? "animate-spin" : ""}`} />
      {label}
    </span>
  );
};

const ReadingGrid = ({ r }: { r: DeviceReading }) => (
  <div className="grid grid-cols-3 gap-2 mt-3">
    {[
      { label: "Ax", val: r.ax, unit: "m/s²", color: "text-primary" },
      { label: "Ay", val: r.ay, unit: "m/s²", color: "text-primary" },
      { label: "Az", val: r.az, unit: "m/s²", color: "text-primary" },
      { label: "Gx", val: r.gx, unit: "°/s", color: "text-accent" },
      { label: "Gy", val: r.gy, unit: "°/s", color: "text-accent" },
      { label: "Gz", val: r.gz, unit: "°/s", color: "text-accent" },
    ].map(({ label, val, unit, color }) => (
      <div key={label} className="rounded-lg bg-muted/40 p-2 text-center">
        <p className="text-[9px] text-muted-foreground uppercase">{label}</p>
        <p className={`text-sm font-bold font-mono ${color}`}>{val.toFixed(2)}</p>
        <p className="text-[8px] text-muted-foreground">{unit}</p>
      </div>
    ))}
  </div>
);

const DeviceConnection = () => {
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [mode, setMode] = useState<ConnectionMode>(null);

  // WiFi state
  const [wifiStatus, setWifiStatus] = useState<ConnStatus>("idle");
  const [esp32Ip, setEsp32Ip] = useState("192.168.1.100");
  const [wifiTestResult, setWifiTestResult] = useState<string | null>(null);
  const [lastWifiReading, setLastWifiReading] = useState<DeviceReading | null>(null);
  const wifiIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // BLE state
  const [bleStatus, setBleStatus] = useState<ConnStatus>("idle");
  const [bleDevice, setBleDevice] = useState<any>(null);
  const [bleChar, setBleChar] = useState<any>(null);
  const [lastBleReading, setLastBleReading] = useState<DeviceReading | null>(null);
  const [bleReadings, setBleReadings] = useState(0);

  // Phone sensor state
  const [phoneStatus, setPhoneStatus] = useState<ConnStatus>("idle");
  const [lastPhoneReading, setLastPhoneReading] = useState<DeviceReading | null>(null);
  const [phoneReadings, setPhoneReadings] = useState(0);
  const [phoneSampleRate, setPhoneSampleRate] = useState(0);
  const phoneCountRef = useRef(0);
  const phoneIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const phoneUploadIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const latestPhoneRef = useRef<DeviceReading | null>(null);

  // Shared endpoint info
  const endpointUrl = `${import.meta.env.VITE_API_URL || "http://localhost:4000"}/api/sensor/reading`;
  const anonKey = ""; // Not needed - backend uses Supabase session

  useEffect(() => {
    supabase.from("patients").select("id, name, device_id").order("name").then(({ data }) => {
      setPatients(data || []);
      if (data && data.length > 0) setSelectedPatient(data[0].id);
    });
    return () => {
      if (wifiIntervalRef.current) clearInterval(wifiIntervalRef.current);
      if (phoneIntervalRef.current) clearInterval(phoneIntervalRef.current);
      if (phoneUploadIntervalRef.current) clearInterval(phoneUploadIntervalRef.current);
    };
  }, []);

  // ─── Phone Sensor Methods ────────────────────────────────────────────────────

  const handleDeviceMotion = (event: DeviceMotionEvent) => {
    // Use accelerationIncludingGravity for best Android/iOS compatibility
    const accel = event.accelerationIncludingGravity || event.acceleration;
    if (!accel) return;

    // Android & iOS may return null for some axes — default to 0
    const ax = accel.x ?? 0;
    const ay = accel.y ?? 0;
    const az = accel.z ?? 0;

    // rotationRate can be null on some Android devices — default to 0
    const gyro = event.rotationRate;
    const gx = gyro?.alpha ?? 0;
    const gy = gyro?.beta  ?? 0;
    const gz = gyro?.gamma ?? 0;

    const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
    const reading: DeviceReading = { ax, ay, az, gx, gy, gz, magnitude };
    latestPhoneRef.current = reading;
    setLastPhoneReading(reading);
    phoneCountRef.current++;
    setPhoneReadings(n => n + 1);
  };

  const startPhoneSensors = async () => {
    if (!selectedPatient) { toast.error("Select a patient first"); return; }

    // Must be HTTPS — devicemotion won't fire on http://
    if (location.protocol !== "https:" && location.hostname !== "localhost") {
      toast.error("Phone sensors require HTTPS. Open the app via the published HTTPS URL on your phone.");
      setPhoneStatus("error");
      return;
    }

    // Check if the API exists at all (old Android WebView may lack it)
    if (!window.DeviceMotionEvent) {
      toast.error("This browser doesn't support motion sensors. Try Chrome on Android or Safari on iOS.");
      setPhoneStatus("error");
      return;
    }

    setPhoneStatus("connecting");

    // iOS 13+ requires explicit requestPermission — must be called from a user gesture
    if (typeof (DeviceMotionEvent as any).requestPermission === "function") {
      try {
        const perm = await (DeviceMotionEvent as any).requestPermission();
        if (perm !== "granted") {
          toast.error("Motion sensor permission denied. Enable it in iOS Settings > Safari > Motion & Orientation Access.");
          setPhoneStatus("error");
          return;
        }
      } catch {
        toast.error("Could not request sensor permission. Tap the button again.");
        setPhoneStatus("error");
        return;
      }
    }

    // Android Chrome 91+: DeviceMotionEvent permission is granted automatically
    // but we test by waiting for the first event with a short timeout
    let firstEventReceived = false;
    const testTimeout = setTimeout(() => {
      if (!firstEventReceived) {
        toast.warning("No sensor data received. Make sure Chrome has Motion Sensor permission in Android Settings.");
      }
    }, 3000);

    const wrappedHandler = (event: DeviceMotionEvent) => {
      if (!firstEventReceived) {
        firstEventReceived = true;
        clearTimeout(testTimeout);
      }
      handleDeviceMotion(event);
    };

    window.addEventListener("devicemotion", wrappedHandler);
    setPhoneStatus("connected");
    toast.success("📱 Phone sensors active! Move the phone to generate data.");

    // Store wrapped ref for cleanup
    (phoneIntervalRef as any).__motionHandler = wrappedHandler;

    // Hz counter
    phoneIntervalRef.current = setInterval(() => {
      setPhoneSampleRate(phoneCountRef.current);
      phoneCountRef.current = 0;
    }, 1000);

    // Upload to cloud every 500ms (2 Hz)
    phoneUploadIntervalRef.current = setInterval(async () => {
      const r = latestPhoneRef.current;
      if (!r || !selectedPatient) return;
      try {
        const dcSessRes = await supabase.auth.getSession(); const sess = dcSessRes.data.session;
        const apiBase = import.meta.env.VITE_API_URL || "http://localhost:4000";
        await fetch(`${apiBase}/api/sensor/reading`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(sess?.access_token ? { Authorization: `Bearer ${sess.access_token}` } : {}) },
          body: JSON.stringify({ patient_id: selectedPatient, ax: r.ax, ay: r.ay, az: r.az, gx: r.gx, gy: r.gy, gz: r.gz }),
        });
      } catch {}
    }, 500);
  };

  const stopPhoneSensors = () => {
    // Remove the wrapped handler stored at start time
    const handler = (phoneIntervalRef as any).__motionHandler || handleDeviceMotion;
    window.removeEventListener("devicemotion", handler);
    delete (phoneIntervalRef as any).__motionHandler;
    if (phoneIntervalRef.current) clearInterval(phoneIntervalRef.current);
    if (phoneUploadIntervalRef.current) clearInterval(phoneUploadIntervalRef.current);
    setPhoneStatus("idle");
    setLastPhoneReading(null);
    setPhoneReadings(0);
    setPhoneSampleRate(0);
    latestPhoneRef.current = null;
    toast("Phone sensor stream stopped");
  };

  // ─── WiFi Methods ───────────────────────────────────────────────────────────

  const startWifiPolling = async () => {
    if (!selectedPatient) { toast.error("Select a patient first"); return; }
    setWifiStatus("connecting");
    setWifiTestResult(null);
    try {
      // Test: fetch one reading from ESP32
      const res = await fetch(`http://${esp32Ip}/imu`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`ESP32 responded with ${res.status}`);
      const json = await res.json();
      setWifiStatus("connected");
      setWifiTestResult("ESP32 reachable ✓");
      toast.success("ESP32 connected via WiFi!");
      // start polling
      wifiIntervalRef.current = setInterval(() => pollEsp32(json), 500);
    } catch (e: any) {
      setWifiStatus("error");
      setWifiTestResult(e.message);
      toast.error("Cannot reach ESP32: " + e.message);
    }
  };

  const pollEsp32 = async (mockData?: any) => {
    try {
      const data = mockData || await fetch(`http://${esp32Ip}/imu`, { signal: AbortSignal.timeout(3000) }).then(r => r.json());
      const ax = data.ax ?? data.accelerometer_x ?? 0;
      const ay = data.ay ?? data.accelerometer_y ?? 0;
      const az = data.az ?? data.accelerometer_z ?? 9.8;
      const gx = data.gx ?? data.gyroscope_x ?? 0;
      const gy = data.gy ?? data.gyroscope_y ?? 0;
      const gz = data.gz ?? data.gyroscope_z ?? 0;
      const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
      setLastWifiReading({ ax, ay, az, gx, gy, gz, magnitude });

      // Push to cloud
const wSessRes = await supabase.auth.getSession(); const wSess = wSessRes.data.session;
      const wApiBase = import.meta.env.VITE_API_URL || "http://localhost:4000";
      await fetch(`${wApiBase}/api/sensor/reading`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(wSess?.access_token ? { Authorization: `Bearer ${wSess.access_token}` } : {}) },
        body: JSON.stringify({ patient_id: selectedPatient, ax, ay, az, gx, gy, gz }),
      });
    } catch {}
  };

  const stopWifi = () => {
    if (wifiIntervalRef.current) clearInterval(wifiIntervalRef.current);
    setWifiStatus("idle");
    setLastWifiReading(null);
    setWifiTestResult(null);
    toast("WiFi stream stopped");
  };

  const copyEndpoint = () => {
    navigator.clipboard.writeText(endpointUrl);
    toast.success("Endpoint URL copied!");
  };

  // ─── Bluetooth Methods ──────────────────────────────────────────────────────

  const connectBluetooth = async () => {
    if (!selectedPatient) { toast.error("Select a patient first"); return; }
    if (!("bluetooth" in navigator)) {
      toast.error("Web Bluetooth not supported in this browser. Use Chrome/Edge.");
      setBleStatus("error");
      return;
    }
    setBleStatus("connecting");
    try {
      const device = await (navigator as any).bluetooth.requestDevice({
        filters: [
          { namePrefix: "ESP32" },
          { namePrefix: "SafeWatch" },
          { services: [IMU_SERVICE_UUID] },
        ],
        optionalServices: [IMU_SERVICE_UUID],
      });
      setBleDevice(device);
      const server = await device.gatt.connect();
      toast("GATT connected, discovering services...");
      const service = await server.getPrimaryService(IMU_SERVICE_UUID);
      const characteristic = await service.getCharacteristic(IMU_CHAR_UUID);
      setBleChar(characteristic);
      setBleStatus("connected");
      toast.success(`Connected to ${device.name || "ESP32"} via Bluetooth!`);

      // Start notifications
      await characteristic.startNotifications();
      characteristic.addEventListener("characteristicvaluechanged", handleBleNotification);

      device.addEventListener("gattserverdisconnected", () => {
        setBleStatus("idle");
        setBleDevice(null);
        setBleChar(null);
        toast("Bluetooth device disconnected");
      });
    } catch (e: any) {
      setBleStatus("error");
      toast.error("Bluetooth error: " + e.message);
    }
  };

  const handleBleNotification = async (event: any) => {
    const value = event.target.value as DataView;
    // Expected: 6 floats (ax, ay, az, gx, gy, gz) packed as little-endian
    if (value.byteLength < 24) return;
    const ax = value.getFloat32(0, true);
    const ay = value.getFloat32(4, true);
    const az = value.getFloat32(8, true);
    const gx = value.getFloat32(12, true);
    const gy = value.getFloat32(16, true);
    const gz = value.getFloat32(20, true);
    const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
    setLastBleReading({ ax, ay, az, gx, gy, gz, magnitude });
    setBleReadings(n => n + 1);

    // Push to cloud
    try {
const wSessRes = await supabase.auth.getSession(); const wSess = wSessRes.data.session;
      const wApiBase = import.meta.env.VITE_API_URL || "http://localhost:4000";
      await fetch(`${wApiBase}/api/sensor/reading`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(wSess?.access_token ? { Authorization: `Bearer ${wSess.access_token}` } : {}) },
        body: JSON.stringify({ patient_id: selectedPatient, ax, ay, az, gx, gy, gz }),
      });
    } catch {}
  };

  const disconnectBluetooth = async () => {
    if (bleDevice?.gatt?.connected) bleDevice.gatt.disconnect();
    setBleStatus("idle");
    setBleDevice(null);
    setBleChar(null);
    setBleReadings(0);
    setLastBleReading(null);
  };

  // ─── Helpers ────────────────────────────────────────────────────────────────

  const arduinoCode = `// SafeWatch ESP32 — WiFi HTTP endpoint
#include <WiFi.h>
#include <HTTPClient.h>
#include <MPU6050.h>
#include <Wire.h>

const char* ssid     = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
const char* endpoint = "${endpointUrl}";
const char* apiKey   = "${anonKey}";
const char* patientId = "YOUR_PATIENT_ID";

MPU6050 mpu;

void setup() {
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) delay(500);
  Wire.begin();
  mpu.initialize();
}

void loop() {
  int16_t ax,ay,az,gx,gy,gz;
  mpu.getMotion6(&ax,&ay,&az,&gx,&gy,&gz);
  float fax = ax/16384.0*9.81, fay = ay/16384.0*9.81, faz = az/16384.0*9.81;
  float fgx = gx/131.0, fgy = gy/131.0, fgz = gz/131.0;

  HTTPClient http;
  http.begin(endpoint);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", apiKey);
  String body = "{\\"patient_id\\":\\"" + String(patientId) + "\\","
    + "\\"ax\\":" + fax + ",\\"ay\\":" + fay + ",\\"az\\":" + faz + ","
    + "\\"gx\\":" + fgx + ",\\"gy\\":" + fgy + ",\\"gz\\":" + fgz + "}";
  http.POST(body);
  http.end();
  delay(500); // 2 Hz
}`;

  return (
    <div className="space-y-4 md:space-y-6 max-w-4xl mx-auto">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-lg md:text-2xl font-bold flex items-center gap-2">
          <PlugZap className="h-5 w-5 md:h-6 md:w-6 text-primary" /> Device Connection
        </h1>
        <p className="text-muted-foreground text-xs md:text-sm mt-1">
          Connect your ESP32 IMU sensor via WiFi or Bluetooth Low Energy
        </p>
      </motion.div>

      {/* Patient selector */}
      <Card className="glass rounded-2xl">
        <CardContent className="pt-4 pb-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <Label className="shrink-0 flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 text-primary" /> Assign readings to:</Label>
            <Select value={selectedPatient} onValueChange={setSelectedPatient}>
              <SelectTrigger className="rounded-xl w-full sm:w-64">
                <SelectValue placeholder="Select patient..." />
              </SelectTrigger>
              <SelectContent>
                {patients.map(p => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} {p.device_id && <span className="text-muted-foreground ml-1 text-xs font-mono">({p.device_id})</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedPatient && (
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Info className="h-3 w-3" /> Patient ID:
                <span
                  className="font-mono text-primary cursor-pointer hover:underline"
                  onClick={() => { navigator.clipboard.writeText(selectedPatient); toast.success("Patient ID copied"); }}
                >
                  {selectedPatient.slice(0, 8)}…
                </span>
                <Copy className="h-3 w-3 cursor-pointer text-muted-foreground hover:text-primary" onClick={() => { navigator.clipboard.writeText(selectedPatient); toast.success("Copied!"); }} />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Mode selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => setMode(mode === "wifi" ? null : "wifi")}
          className={`rounded-2xl border-2 p-5 text-left transition-all ${mode === "wifi" ? "border-primary bg-primary/5 shadow-md" : "border-border/40 bg-card hover:border-primary/30"}`}
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Wifi className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="font-bold text-sm">WiFi / HTTP</p>
              <p className="text-[10px] text-muted-foreground">ESP32 sends data via HTTP POST</p>
            </div>
            {mode === "wifi" && <CheckCircle2 className="h-4 w-4 text-primary ml-auto" />}
          </div>
          <div className="flex gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] rounded-full">2.4 GHz WiFi</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">Up to 100m</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">2 Hz</Badge>
          </div>
        </motion.button>

        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => setMode(mode === "bluetooth" ? null : "bluetooth")}
          className={`rounded-2xl border-2 p-5 text-left transition-all ${mode === "bluetooth" ? "border-accent bg-accent/5 shadow-md" : "border-border/40 bg-card hover:border-accent/30"}`}
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-accent/10 flex items-center justify-center">
              <Bluetooth className="h-5 w-5 text-accent" />
            </div>
            <div>
              <p className="font-bold text-sm">Bluetooth LE</p>
              <p className="text-[10px] text-muted-foreground">Direct BLE GATT connection</p>
            </div>
            {mode === "bluetooth" && <CheckCircle2 className="h-4 w-4 text-accent ml-auto" />}
          </div>
          <div className="flex gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] rounded-full">BLE 4.2+</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">Up to 10m</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">10 Hz</Badge>
          </div>
        </motion.button>

        {/* Phone sensor card */}
        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => setMode(mode === "phone" ? null : "phone")}
          className={`rounded-2xl border-2 p-5 text-left transition-all ${mode === "phone" ? "border-success bg-success/5 shadow-md" : "border-border/40 bg-card hover:border-success/30"}`}
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-success/10 flex items-center justify-center">
              <Smartphone className="h-5 w-5 text-success" />
            </div>
            <div>
              <p className="font-bold text-sm">Phone Sensors</p>
              <p className="text-[10px] text-muted-foreground">Use your phone's built-in IMU</p>
            </div>
            {mode === "phone" && <CheckCircle2 className="h-4 w-4 text-success ml-auto" />}
          </div>
          <div className="flex gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] rounded-full">Accel + Gyro</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">No hardware</Badge>
            <Badge variant="outline" className="text-[10px] rounded-full">2 Hz upload</Badge>
          </div>
        </motion.button>
      </div>

      {/* WiFi Panel */}
      <AnimatePresence>
        {mode === "wifi" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden space-y-4"
          >
            <Card className="glass rounded-2xl border-primary/20">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2 justify-between">
                  <span className="flex items-center gap-2"><Signal className="h-4 w-4 text-primary" /> WiFi Connection</span>
                  <StatusBadge status={wifiStatus} />
                </CardTitle>
                <CardDescription>Pull sensor data from your ESP32's local HTTP server at 2 Hz</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-3 flex-col sm:flex-row">
                  <div className="flex-1 space-y-1.5">
                    <Label className="text-xs">ESP32 Local IP</Label>
                    <Input
                      className="rounded-xl font-mono text-sm"
                      value={esp32Ip}
                      onChange={e => setEsp32Ip(e.target.value)}
                      placeholder="192.168.1.100"
                      disabled={wifiStatus === "connected"}
                    />
                    <p className="text-[10px] text-muted-foreground">Find via Serial Monitor: <span className="font-mono">WiFi.localIP()</span></p>
                  </div>
                  <div className="flex items-end">
                    {wifiStatus === "connected" ? (
                      <Button variant="destructive" onClick={stopWifi} className="rounded-xl gap-2 w-full sm:w-auto">
                        <XCircle className="h-4 w-4" /> Disconnect
                      </Button>
                    ) : (
                      <Button onClick={startWifiPolling} disabled={wifiStatus === "connecting" || !selectedPatient} className="rounded-xl gap-2 w-full sm:w-auto">
                        {wifiStatus === "connecting" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
                        {wifiStatus === "connecting" ? "Connecting..." : "Connect & Start"}
                      </Button>
                    )}
                  </div>
                </div>

                {wifiTestResult && (
                  <div className={`text-xs rounded-xl p-3 flex items-center gap-2 ${wifiStatus === "connected" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
                    {wifiStatus === "connected" ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                    {wifiTestResult}
                  </div>
                )}

                {lastWifiReading && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    <div className="flex items-center gap-2 mb-1">
                      <SignalHigh className="h-3.5 w-3.5 text-success" />
                      <span className="text-xs font-semibold text-success">Live Readings</span>
                      <span className="text-[10px] text-muted-foreground ml-auto">|Mag|: {lastWifiReading.magnitude.toFixed(2)} m/s²</span>
                    </div>
                    <ReadingGrid r={lastWifiReading} />
                  </motion.div>
                )}
              </CardContent>
            </Card>

            {/* Arduino Code */}
            <Card className="glass rounded-2xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2"><Terminal className="h-4 w-4 text-muted-foreground" /> ESP32 Arduino Code</span>
                  <Button size="sm" variant="outline" className="rounded-lg h-7 text-[11px] gap-1" onClick={() => { navigator.clipboard.writeText(arduinoCode); toast.success("Code copied!"); }}>
                    <Copy className="h-3 w-3" /> Copy
                  </Button>
                </CardTitle>
                <CardDescription className="text-[10px]">Flash this to your ESP32 — it will push data directly to the cloud</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-xl bg-muted/60 border border-border/30 overflow-auto max-h-64">
                  <pre className="text-[10px] sm:text-xs font-mono p-4 leading-relaxed text-muted-foreground whitespace-pre-wrap">{arduinoCode}</pre>
                </div>
                <div className="mt-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">Setup steps:</p>
                  {[
                    "Install ESP32 board in Arduino IDE",
                    "Install MPU6050 library (Jrowberg or Adafruit)",
                    "Replace SSID, password & Patient ID",
                    "Upload → open Serial Monitor → note the IP",
                    "Enter IP above and click Connect",
                  ].map((step, i) => (
                    <div key={i} className="flex items-start gap-2 text-[10px] text-muted-foreground">
                      <span className="h-4 w-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[9px] font-bold shrink-0">{i + 1}</span>
                      {step}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Cloud Endpoint info */}
            <Card className="glass rounded-2xl border-dashed border-accent/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Zap className="h-4 w-4 text-accent" /> Direct Cloud Push (Alternative)
                </CardTitle>
                <CardDescription className="text-[10px]">
                  Configure ESP32 to POST directly to this endpoint — no browser required!
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Endpoint URL</Label>
                  <div className="flex gap-2">
                    <Input value={endpointUrl} readOnly className="rounded-xl font-mono text-[11px]" />
                    <Button size="icon" variant="outline" className="rounded-xl shrink-0" onClick={copyEndpoint}><Copy className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">JSON Body Format</Label>
                  <pre className="rounded-xl bg-muted/60 p-3 text-[10px] font-mono text-muted-foreground leading-relaxed">
{`{
  "patient_id": "${selectedPatient || "<patient-uuid>"}",
  "ax": 0.12, "ay": -0.05, "az": 9.81,
  "gx": 1.2,  "gy": -0.8,  "gz": 0.3
}`}
                  </pre>
                </div>
                <div className="flex gap-2 text-[10px] text-muted-foreground p-2 rounded-lg bg-info/5 border border-info/20">
                  <Info className="h-3.5 w-3.5 shrink-0 text-info mt-0.5" />
                  <span>The server auto-computes magnitude and triggers fall alerts. Send readings at 2–10 Hz for best results.</span>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bluetooth Panel */}
      <AnimatePresence>
        {mode === "bluetooth" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden space-y-4"
          >
            <Card className="glass rounded-2xl border-accent/20">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2 justify-between">
                  <span className="flex items-center gap-2"><Bluetooth className="h-4 w-4 text-accent" /> Bluetooth LE Connection</span>
                  <StatusBadge status={bleStatus} />
                </CardTitle>
                <CardDescription>Direct GATT connection — browser pairs with ESP32 and streams IMU data in real time</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!("bluetooth" in navigator) && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-warning/10 border border-warning/20 text-xs text-warning">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    Web Bluetooth is only supported in Chrome and Edge on desktop/Android. Not available on iOS Safari.
                  </div>
                )}

                <div className="flex gap-3">
                  {bleStatus === "connected" ? (
                    <Button variant="destructive" onClick={disconnectBluetooth} className="rounded-xl gap-2">
                      <XCircle className="h-4 w-4" /> Disconnect
                    </Button>
                  ) : (
                    <Button
                      onClick={connectBluetooth}
                      disabled={bleStatus === "connecting" || !selectedPatient}
                      className="rounded-xl gap-2 bg-accent hover:bg-accent/90 text-accent-foreground"
                    >
                      {bleStatus === "connecting" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bluetooth className="h-4 w-4" />}
                      {bleStatus === "connecting" ? "Scanning..." : "Scan & Pair ESP32"}
                    </Button>
                  )}
                  {bleStatus === "connected" && (
                    <div className="flex items-center gap-2 text-xs text-success">
                      <motion.div animate={{ scale: [1, 1.3, 1] }} transition={{ repeat: Infinity, duration: 1.5 }}
                        className="h-2 w-2 rounded-full bg-success" />
                      <span className="font-semibold">{bleDevice?.name || "ESP32"}</span>
                      <span className="text-muted-foreground">· {bleReadings} readings</span>
                    </div>
                  )}
                </div>

                {lastBleReading && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    <div className="flex items-center gap-2 mb-1">
                      <Radio className="h-3.5 w-3.5 text-accent" />
                      <span className="text-xs font-semibold text-accent">BLE Live Stream</span>
                      <span className="text-[10px] text-muted-foreground ml-auto">|Mag|: {lastBleReading.magnitude.toFixed(2)} m/s²</span>
                    </div>
                    <ReadingGrid r={lastBleReading} />
                  </motion.div>
                )}
              </CardContent>
            </Card>

            {/* BLE ESP32 code */}
            <Card className="glass rounded-2xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2"><Terminal className="h-4 w-4 text-muted-foreground" /> ESP32 BLE Arduino Code</span>
                  <Button size="sm" variant="outline" className="rounded-lg h-7 text-[11px] gap-1"
                    onClick={() => { navigator.clipboard.writeText(bleArduinoCode); toast.success("BLE code copied!"); }}>
                    <Copy className="h-3 w-3" /> Copy
                  </Button>
                </CardTitle>
                <CardDescription className="text-[10px]">Flash this BLE server sketch to your ESP32</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-xl bg-muted/60 border border-border/30 overflow-auto max-h-64">
                  <pre className="text-[10px] sm:text-xs font-mono p-4 leading-relaxed text-muted-foreground whitespace-pre-wrap">{bleArduinoCode}</pre>
                </div>
                <div className="mt-3 flex gap-2 text-[10px] text-muted-foreground p-2 rounded-lg bg-accent/5 border border-accent/20">
                  <Info className="h-3.5 w-3.5 shrink-0 text-accent mt-0.5" />
                  <span>The BLE GATT service notifies the browser every 100ms with a 24-byte packet (6×float32). The browser relays readings to the cloud automatically.</span>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Phone Sensor Panel */}
      <AnimatePresence>
        {mode === "phone" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden space-y-4"
          >
            {/* Primary: Open dedicated mobile page */}
            <Card className="glass rounded-2xl border-success/30">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-success" /> Open Phone Sensor Page
                </CardTitle>
                <CardDescription>
                  A dedicated page optimized for Android & iOS — open it directly on your phone browser
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* QR + URL */}
                <div className="flex flex-col sm:flex-row gap-4 items-center">
                  {/* QR code via Google Charts API */}
                  <div className="bg-white rounded-xl p-2 border border-border/30">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(PUBLISHED_URL + "/sensor")}&bgcolor=ffffff&color=000000&margin=4`}
                      alt="QR code to mobile sensor page"
                      className="h-[140px] w-[140px] rounded-lg"
                    />
                  </div>
                  <div className="flex-1 space-y-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Direct URL</p>
                      <div className="flex gap-2">
                        <code className="flex-1 rounded-xl bg-muted/60 px-3 py-2 text-[11px] font-mono text-foreground border border-border/30 break-all">
                          {PUBLISHED_URL}/sensor
                        </code>
                        <Button
                          size="icon"
                          variant="outline"
                          className="rounded-xl shrink-0"
                          onClick={() => { navigator.clipboard.writeText(PUBLISHED_URL + "/sensor"); toast.success("URL copied!"); }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <a
                      href={`${PUBLISHED_URL}/sensor`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-success/10 border border-success/20 text-success text-sm font-semibold hover:bg-success/20 transition-colors"
                    >
                      <ExternalLink className="h-4 w-4" /> Open on this device
                    </a>
                  </div>
                </div>

                {/* Android-specific warning */}
                <div className="p-3 rounded-xl bg-primary/8 border border-primary/20 text-[11px] space-y-1.5">
                  <p className="font-semibold text-primary">📱 Android Chrome — if sensors don't work:</p>
                  <ol className="list-decimal ml-4 space-y-0.5 text-muted-foreground">
                    <li>In Chrome, tap ⋮ → <strong>Settings</strong> → <strong>Site Settings</strong></li>
                    <li>Tap <strong>Motion sensors</strong> → set to <strong>Allow</strong></li>
                    <li>Or go to Android <strong>Settings → Apps → Chrome → Permissions</strong></li>
                    <li>Refresh the page and tap Start again</li>
                  </ol>
                </div>
                <div className="p-3 rounded-xl bg-warning/10 border border-warning/20 text-[11px] space-y-1 text-muted-foreground">
                  <p className="font-semibold text-warning">🍎 iOS Safari:</p>
                  <p>A permission popup appears automatically. If you denied it: <strong>Settings → Safari → Motion & Orientation Access → ON</strong></p>
                </div>

                <div className="flex gap-2 text-[10px] text-muted-foreground p-2 rounded-lg bg-muted/40">
                  <Info className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" />
                  <span>Scan the QR code with your phone camera to open the sensor page instantly. Data uploads to the cloud every 500ms and fall alerts are auto-detected above 25 m/s².</span>
                </div>
              </CardContent>
            </Card>

            {/* Steps */}
            <Card className="glass rounded-2xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Info className="h-4 w-4 text-muted-foreground" /> Setup steps
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {[
                    { icon: "1", text: "Select a patient above (required before starting the stream)" },
                    { icon: "2", text: "Scan the QR code with your phone camera OR copy the URL and open it in Chrome / Safari" },
                    { icon: "3", text: "Log in on your phone if prompted, then select the same patient" },
                    { icon: "4", text: 'Tap "Start Sensor Stream" — grant permission if asked' },
                    { icon: "5", text: "Attach the phone to the patient — live data appears on the Dashboard" },
                  ].map((step) => (
                    <div key={step.icon} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                      <span className="h-5 w-5 rounded-full bg-success/10 text-success flex items-center justify-center text-[10px] font-bold shrink-0">
                        {step.icon}
                      </span>
                      {step.text}
                    </div>
                  ))}
                </div>
                <div className="mt-3 p-2.5 rounded-xl bg-muted/40 border border-border/30 flex gap-2 text-[10px] text-muted-foreground">
                  <Zap className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span>Gravity ≈ 9.8 m/s² at rest on the Z axis. Fall detection triggers above <strong>25 m/s²</strong> and generates a critical alert in the system.</span>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* No mode selected */}
      {!mode && (
        <Card className="glass rounded-2xl">
          <CardContent className="py-12 text-center text-muted-foreground">
            <PlugZap className="h-12 w-12 mx-auto mb-3 opacity-20" />
            <p className="font-medium text-sm">Choose a connection method above</p>
            <p className="text-xs mt-1">WiFi for ESP32 hardware · BLE for direct pairing · Phone for quick no-hardware testing</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default DeviceConnection;
