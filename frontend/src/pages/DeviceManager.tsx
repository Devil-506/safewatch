// src/pages/DeviceManager.tsx
// ═══════════════════════════════════════════════════════════════════
//  Device Management — pair wearable devices to patients,
//  view live streaming status, test sensor connection
// ═══════════════════════════════════════════════════════════════════
import { useEffect, useState, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Cpu, Wifi, WifiOff, Plus, Unlink, Activity,
  Zap, AlertTriangle, CheckCircle2, Loader2,
  Radio, Smartphone, RefreshCw, Send,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { patientsApi, sensorApi } from '@/lib/api';
import { supabase } from '@/integrations/supabase/client';

interface LiveReading {
  ax: number; ay: number; az: number;
  gx: number; gy: number; gz: number;
  magnitude: number;
  timestamp: string;
}

export default function DeviceManager() {
  const [patients,     setPatients]     = useState<any[]>([]);
  const [selected,     setSelected]     = useState('');
  const [deviceId,     setDeviceId]     = useState('');
  const [saving,       setSaving]       = useState(false);
  const [live,         setLive]         = useState<LiveReading[]>([]);
  const [streaming,    setStreaming]     = useState(false);
  const [lastPing,     setLastPing]     = useState<Date | null>(null);
  const [testMode,     setTestMode]     = useState(false);
  const [testInterval, setTestInterval] = useState<any>(null);
  const liveRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    patientsApi.list().then(({ patients }) => {
      setPatients(patients || []);
      if (patients?.length) {
        setSelected(patients[0].id);
        setDeviceId(patients[0].device_id || '');
      }
    }).catch(console.error);
  }, []);

  // Real-time sensor subscription via Supabase Realtime
  useEffect(() => {
    if (!selected) return;

    setLive([]);
    const channel = supabase
      .channel(`device-live-${selected}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public',
        table: 'sensor_data',
        filter: `patient_id=eq.${selected}`,
      }, (payload) => {
        const row = payload.new as any;
        const reading: LiveReading = {
          ax: row.accelerometer_x, ay: row.accelerometer_y, az: row.accelerometer_z,
          gx: row.gyroscope_x,     gy: row.gyroscope_y,     gz: row.gyroscope_z,
          magnitude: row.magnitude,
          timestamp: row.timestamp,
        };
        setLive(prev => [reading, ...prev].slice(0, 50));
        setLastPing(new Date());
        setStreaming(true);
      })
      .subscribe();

    // Check if streaming by looking at last data point age
    const pingCheck = setInterval(async () => {
      try {
        const { data } = await sensorApi.recent(selected, 1, 1);
        if (data?.length) {
          const age = Date.now() - new Date(data[0].timestamp).getTime();
          setStreaming(age < 15000); // streaming if data < 15s old
        } else {
          setStreaming(false);
        }
      } catch (_) {}
    }, 5000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pingCheck);
    };
  }, [selected]);

  // Pair device to patient
  const handlePairDevice = async () => {
    if (!selected || !deviceId.trim()) return toast.error('Select patient and enter device ID');
    setSaving(true);
    try {
      await patientsApi.update(selected, { device_id: deviceId.trim() });
      setPatients(prev => prev.map(p => p.id === selected ? { ...p, device_id: deviceId.trim() } : p));
      toast.success(`Device "${deviceId}" paired successfully!`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Unpair device
  const handleUnpair = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await patientsApi.update(selected, { device_id: '' });
      setDeviceId('');
      setPatients(prev => prev.map(p => p.id === selected ? { ...p, device_id: '' } : p));
      toast.success('Device unpaired');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Simulate sensor data for testing (when no physical device)
  const startTestStream = () => {
    if (testInterval) { clearInterval(testInterval); setTestInterval(null); setTestMode(false); return; }

    const patient = patients.find(p => p.id === selected);
    if (!patient) return toast.error('Select a patient first');

    toast.info('Test stream started — simulating wearable data');
    setTestMode(true);

    const interval = setInterval(async () => {
      // Simulate realistic IMU data
      const t       = Date.now() / 1000;
      const walking = Math.sin(t * 2) > 0.3;
      const ax      = walking ? Math.sin(t * 8) * 2000 + 1800 : Math.sin(t * 0.5) * 200 + 300;
      const ay      = walking ? Math.cos(t * 8) * 1500 + 14000 : Math.cos(t * 0.3) * 150 + 13500;
      const az      = walking ? Math.sin(t * 4) * 3000 - 3500 : Math.sin(t * 0.2) * 300 + 7800;
      const gx      = walking ? Math.sin(t * 6) * 500 - 500 : Math.sin(t * 0.4) * 50;
      const gy      = walking ? Math.cos(t * 6) * 4000 : Math.cos(t * 0.3) * 30;
      const gz      = walking ? Math.sin(t * 5) * 500 : Math.sin(t * 0.2) * 20;

      try {
        await sensorApi.sendReading({ patient_id: selected, ax, ay, az, gx, gy, gz });
      } catch (err: any) {
        console.error('Test stream error:', err.message);
      }
    }, 500); // 2Hz for testing

    setTestInterval(interval);
  };

  // Stop test stream
  useEffect(() => () => { if (testInterval) clearInterval(testInterval); }, [testInterval]);

  const selectedPatient = patients.find(p => p.id === selected);
  const hasPairedDevice = !!selectedPatient?.device_id;

  const latestReading = live[0];
  const magnitude     = latestReading?.magnitude || 0;
  const isCritical    = magnitude > 25;
  const isActive      = magnitude > 10.5;

  // API endpoint instructions
  const API_URL    = import.meta.env.VITE_API_URL || 'http://localhost:4000';
  const deviceCode = `POST ${API_URL}/api/sensor/reading
Content-Type: application/json

{
  "device_id": "${selectedPatient?.device_id || 'YOUR_DEVICE_ID'}",
  "readings": [
    { "ax": 272, "ay": 13524, "az": 7848,
      "gx": -679, "gy": -183, "gz": -61 }
  ]
}`;

  return (
    <div className="space-y-4">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center gap-2 mb-0.5">
          <Cpu className="h-5 w-5 text-primary" />
          <h1 className="text-lg md:text-2xl font-bold">Device Manager</h1>
        </div>
        <p className="text-xs text-muted-foreground">Pair wearable sensors · Monitor live data · Test connectivity</p>
      </motion.div>

      {/* Patient selector */}
      <div className="flex gap-2 items-center">
        <Select value={selected} onValueChange={v => {
          setSelected(v);
          setDeviceId(patients.find(p => p.id === v)?.device_id || '');
          setLive([]);
        }}>
          <SelectTrigger className="w-[180px] rounded-xl h-9 text-xs">
            <SelectValue placeholder="Select patient…" />
          </SelectTrigger>
          <SelectContent>
            {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>

        {/* Streaming indicator */}
        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-medium border ${
          streaming ? 'bg-green-500/10 border-green-500/20 text-green-600' : 'bg-muted/40 border-border/30 text-muted-foreground'
        }`}>
          {streaming
            ? <><Radio className="h-3 w-3 animate-pulse" /> LIVE</>
            : <><WifiOff className="h-3 w-3" /> Offline</>
          }
        </div>

        {lastPing && streaming && (
          <span className="text-[9px] text-muted-foreground/60">
            Last ping: {lastPing.toLocaleTimeString()}
          </span>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {/* ── Device Pairing ──────────────────────────────── */}
        <Card className="glass rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" /> Device Pairing
            </CardTitle>
            <CardDescription className="text-xs">
              Link a physical wearable device to this patient
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Current device status */}
            <div className={`flex items-center gap-3 p-3 rounded-xl border ${
              hasPairedDevice
                ? 'bg-green-500/10 border-green-500/20'
                : 'bg-muted/40 border-border/30'
            }`}>
              <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                hasPairedDevice ? 'bg-green-500/20' : 'bg-muted'
              }`}>
                {hasPairedDevice
                  ? <CheckCircle2 className="h-4 w-4 text-green-500" />
                  : <Cpu className="h-4 w-4 text-muted-foreground" />
                }
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold">
                  {hasPairedDevice ? 'Device Paired' : 'No Device'}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {hasPairedDevice ? selectedPatient?.device_id : 'Pair a device below'}
                </p>
              </div>
              {hasPairedDevice && (
                <Button variant="ghost" size="sm" className="h-7 rounded-lg text-[10px] text-destructive hover:text-destructive gap-1" onClick={handleUnpair} disabled={saving}>
                  <Unlink className="h-3 w-3" /> Unpair
                </Button>
              )}
            </div>

            {/* Pair new device */}
            <div className="space-y-1.5">
              <Label className="text-xs">Device ID</Label>
              <div className="flex gap-2">
                <Input
                  value={deviceId}
                  onChange={e => setDeviceId(e.target.value.toUpperCase())}
                  placeholder="e.g. SW-A1B2C3"
                  className="rounded-xl h-9 text-xs font-mono flex-1"
                />
                <Button size="sm" className="rounded-xl gap-1 text-xs shrink-0" onClick={handlePairDevice} disabled={saving || !deviceId.trim()}>
                  {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                  Pair
                </Button>
              </div>
              <p className="text-[9px] text-muted-foreground">
                Enter the unique ID printed on the wearable device
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── Live Reading ────────────────────────────────── */}
        <Card className={`glass rounded-2xl ${isCritical ? 'border-destructive/40' : ''}`}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> Live Sensor Reading
              {streaming && <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse ml-auto" />}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {latestReading ? (
              <div className="space-y-3">
                {/* Magnitude gauge */}
                <div className={`p-3 rounded-xl text-center ${
                  isCritical ? 'bg-destructive/10 border border-destructive/30' :
                  isActive   ? 'bg-primary/10 border border-primary/20' :
                               'bg-muted/40'
                }`}>
                  <p className={`text-2xl font-bold ${isCritical ? 'text-destructive' : isActive ? 'text-primary' : ''}`}>
                    {magnitude.toFixed(2)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">m/s² magnitude</p>
                  <Badge className={`text-[9px] mt-1 rounded-full ${
                    isCritical ? 'bg-destructive/20 text-destructive border-destructive/30' :
                    isActive   ? 'bg-primary/20 text-primary border-primary/30' :
                                 'bg-muted text-muted-foreground'
                  }`}>
                    {isCritical ? '🚨 FALL DETECTED' : isActive ? '🚶 WALKING' : '😴 RESTING'}
                  </Badge>
                </div>

                {/* Raw values */}
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'AccX', value: latestReading.ax },
                    { label: 'AccY', value: latestReading.ay },
                    { label: 'AccZ', value: latestReading.az },
                    { label: 'GyroX', value: latestReading.gx },
                    { label: 'GyroY', value: latestReading.gy },
                    { label: 'GyroZ', value: latestReading.gz },
                  ].map(item => (
                    <div key={item.label} className="bg-muted/40 rounded-lg p-1.5 text-center">
                      <p className="text-[8px] text-muted-foreground">{item.label}</p>
                      <p className="text-[10px] font-mono font-semibold">{item.value.toFixed(0)}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center space-y-2">
                <Activity className="h-10 w-10 mx-auto text-primary/20" />
                <p className="text-xs text-muted-foreground">No live data yet</p>
                <p className="text-[10px] text-muted-foreground/60">
                  Start the test stream or connect a physical device
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Test Stream ─────────────────────────────────────── */}
      <Card className={`glass rounded-2xl ${testMode ? 'border-primary/30' : ''}`}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" /> Test Stream (No Physical Device)
            {testMode && <Badge className="text-[9px] rounded-full bg-primary/20 text-primary border-primary/30 ml-auto animate-pulse">STREAMING</Badge>}
          </CardTitle>
          <CardDescription className="text-xs">
            Simulate wearable sensor data to test the full analysis pipeline
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            <Button
              onClick={startTestStream}
              disabled={!selected}
              variant={testMode ? 'destructive' : 'default'}
              size="sm"
              className="rounded-xl gap-1.5 text-xs"
            >
              {testMode ? <><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Stop Stream</> : <><Radio className="h-3.5 w-3.5" /> Start Test Stream</>}
            </Button>
            <p className="text-[10px] text-muted-foreground">
              {testMode
                ? 'Sending simulated IMU data at 2Hz — check Dashboard for live analysis'
                : 'Simulates walking + resting patterns from a virtual wearable'}
            </p>
          </div>

          {/* Live stream log */}
          {live.length > 0 && (
            <div ref={liveRef} className="bg-muted/30 rounded-xl p-2 max-h-32 overflow-y-auto font-mono">
              <AnimatePresence initial={false}>
                {live.slice(0, 10).map((r, i) => (
                  <motion.div
                    key={r.timestamp}
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`text-[9px] py-0.5 border-b border-border/20 last:border-0 flex items-center gap-2 ${
                      r.magnitude > 25 ? 'text-destructive' : r.magnitude > 10.5 ? 'text-primary' : 'text-muted-foreground'
                    }`}
                  >
                    <span className="opacity-50">{new Date(r.timestamp).toLocaleTimeString()}</span>
                    <span>|mag: {r.magnitude.toFixed(2)}</span>
                    <span className="opacity-70">ax:{r.ax.toFixed(0)} ay:{r.ay.toFixed(0)} az:{r.az.toFixed(0)}</span>
                    {r.magnitude > 25 && <span className="text-destructive font-bold">⚠️FALL</span>}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Integration Guide ──────────────────────────────── */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Send className="h-4 w-4 text-primary" /> Physical Device Integration
          </CardTitle>
          <CardDescription className="text-xs">
            Send data from your wearable MCU (Arduino, ESP32, Raspberry Pi…) to this endpoint
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="bg-muted/40 rounded-xl p-3">
            <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-2 font-semibold">HTTP POST Endpoint</p>
            <pre className="text-[10px] font-mono text-foreground/80 whitespace-pre-wrap leading-relaxed overflow-x-auto">
              {deviceCode}
            </pre>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            {[
              { title: 'Sampling Rate', value: '50 Hz recommended (min 10Hz)' },
              { title: 'Batch size', value: 'Send 10–100 readings per request' },
              { title: 'Protocol', value: 'HTTP REST or Socket.IO' },
              { title: 'Auth', value: 'No auth needed — use device_id only' },
            ].map(item => (
              <div key={item.title} className="bg-muted/30 rounded-xl p-2.5">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider">{item.title}</p>
                <p className="text-[11px] font-medium mt-0.5">{item.value}</p>
              </div>
            ))}
          </div>

          {/* Socket.IO alternative */}
          <div className="bg-primary/5 border border-primary/15 rounded-xl p-3">
            <p className="text-[9px] uppercase tracking-wider text-primary/70 mb-2 font-semibold">⚡ Real-time via Socket.IO (lower latency)</p>
            <pre className="text-[10px] font-mono text-foreground/70 whitespace-pre-wrap leading-relaxed">
{`const socket = io('${API_URL}/sensor');
socket.emit('join_patient', { patientId: '...' });
socket.emit('sensor_reading', {
  patientId: '${selected || 'PATIENT_UUID'}',
  ax, ay, az, gx, gy, gz
});`}
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
