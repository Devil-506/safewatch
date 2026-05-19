import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { offlinePatientsApi, offlineSensorApi, offlineAnalysisApi } from "@/lib/offlineApi";
import { useNetworkStatus, getCacheAge } from "@/hooks/useOfflineStorage";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Footprints, Moon, AlertTriangle, TrendingDown, Activity, Bell, ChevronRight,
  ChevronDown, Loader2, Zap, Clock, Cpu, BarChart3, Brain, Wifi, WifiOff,
  QrCode, ShieldAlert, ExternalLink, HeartPulse, Gauge, ArrowUpRight
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";
import { Link } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { toast as sonnerToast } from "sonner";
import RiskGauge from "@/components/RiskGauge";
import SensorCube3D from "@/components/SensorCube3D";
import ActivityTimeline from "@/components/ActivityTimeline";
import LiveSensorFeed from "@/components/LiveSensorFeed";
import { motion, AnimatePresence } from "framer-motion";

interface AIInsight {
  classification?: string;
  risk_level?: string;
  observations?: string[];
  recommendations?: string[];
}

interface AIAnalysisState {
  insight: AIInsight | null;
  stats: { samples: number; avgMag: number; stdDev: number; maxMag: number; spanMinutes: number } | null;
  timestamp: Date | null;
  loading: boolean;
}

const PUBLISHED_URL = typeof window !== "undefined" ? window.location.origin : "";

const classificationLabels: Record<string, { label: string; icon: string }> = {
  normal_resting: { label: "Resting", icon: "😴" },
  normal_walking: { label: "Walking", icon: "🚶" },
  abnormal_gait: { label: "Abnormal Gait", icon: "⚠️" },
  shuffling: { label: "Shuffling", icon: "🦶" },
  possible_fall: { label: "Possible Fall", icon: "🚨" },
  post_fall_immobility: { label: "Post-Fall Immobility", icon: "🆘" },
  tremor: { label: "Tremor", icon: "🫨" },
  agitation: { label: "Agitation", icon: "😰" },
  wandering: { label: "Wandering", icon: "🔄" },
  sedentary_prolonged: { label: "Prolonged Sedentary", icon: "🪑" },
  no_data: { label: "No Data", icon: "📡" },
  unknown: { label: "Unknown", icon: "❓" },
};

const riskColors: Record<string, string> = {
  low: "bg-success/10 text-success border-success/30",
  medium: "bg-warning/10 text-warning border-warning/30",
  high: "bg-destructive/10 text-destructive border-destructive/30",
  critical: "bg-destructive/20 text-destructive border-destructive/50",
};

const Dashboard = () => {
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [stats, setStats] = useState({ footsteps: 0, resting: 0, falls: 0, riskLevel: "low", stdDev: 0, maxMag: 0 });
  const [recentAlerts, setRecentAlerts] = useState<any[]>([]);
  const [sensorChart, setSensorChart] = useState<any[]>([]);
  const [activityDistribution, setActivityDistribution] = useState<any[]>([]);
  const [rawSensorData, setRawSensorData] = useState<any[]>([]);
  const [latestAxes, setLatestAxes] = useState({ ax: 0, ay: 0, az: 9.8, gx: 0, gy: 0, gz: 0 });
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const { toast } = useToast();

  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisState>({ insight: null, stats: null, timestamp: null, loading: false });
  const aiRunningRef = useRef(false);
  const [sensorStatus, setSensorStatus] = useState({ connected: false, hz: 0, lastTimestamp: null as string | null });
  const [criticalAlert, setCriticalAlert] = useState<any>(null);
  const [sensorPanelOpen, setSensorPanelOpen] = useState(false);

  const runAIAnalysis = useCallback(async () => {
    if (!selectedPatient || aiRunningRef.current) return;
    aiRunningRef.current = true;
    setAiAnalysis(prev => ({ ...prev, loading: true }));
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
      // Refresh session to ensure token is fresh before calling backend
      const { data: { session } } = await supabase.auth.refreshSession();
      const token = session?.access_token;
      if (!token) throw new Error("Not authenticated");
      const res = await fetch(`${API_URL}/api/analysis/anomaly`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ patient_id: selectedPatient, window_minutes: 10 }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Analysis failed (${res.status})`);
      }
      const data = await res.json();
      if (data?.analysis && data.analysis.classification !== "unknown") {
        setAiAnalysis({ insight: data.analysis, stats: data.stats, timestamp: new Date(), loading: false });
      } else {
        setAiAnalysis(prev => ({ ...prev, loading: false }));
      }
    } catch (e: any) {
      console.error("AI analysis error:", e);
      setAiAnalysis(prev => ({ ...prev, loading: false }));
    } finally {
      aiRunningRef.current = false;
    }
  }, [selectedPatient]);

  useEffect(() => {
    const fetchPatients = async () => {
      const { data } = await supabase.from("patients").select("id, name").order("name");
      setPatients(data || []);
      if (data && data.length > 0 && !selectedPatient) setSelectedPatient(data[0].id);
    };
    fetchPatients();
  }, []);

  useEffect(() => {
    if (!selectedPatient) return;
    const fetchData = async () => {
      const { data: sensor } = await supabase
        .from("sensor_data")
        .select("magnitude, accelerometer_x, accelerometer_y, accelerometer_z, gyroscope_x, gyroscope_y, gyroscope_z, timestamp")
        .eq("patient_id", selectedPatient)
        .order("timestamp", { ascending: false })
        .limit(200);

      if (sensor && sensor.length > 0) {
        setRawSensorData(sensor);
        const latest = sensor[0];
        setLatestAxes({
          ax: latest.accelerometer_x, ay: latest.accelerometer_y, az: latest.accelerometer_z,
          gx: latest.gyroscope_x, gy: latest.gyroscope_y, gz: latest.gyroscope_z,
        });

        const chartData = sensor.slice(0, 60).reverse().map((s) => ({
          time: new Date(s.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          magnitude: Number(s.magnitude.toFixed(2)),
          gyro: Number(Math.sqrt(s.gyroscope_x ** 2 + s.gyroscope_y ** 2 + s.gyroscope_z ** 2).toFixed(2)),
        }));
        setSensorChart(chartData);

        const magnitudes = sensor.map((s) => s.magnitude);
        const avgMag = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
        const maxMag = Math.max(...magnitudes);
        const stdDev = Math.sqrt(magnitudes.map(x => Math.pow(x - avgMag, 2)).reduce((a, b) => a + b, 0) / magnitudes.length);

        let footsteps = 0;
        for (let i = 1; i < magnitudes.length - 1; i++) {
          if (magnitudes[i] > avgMag * 1.2 && magnitudes[i] > magnitudes[i - 1] && magnitudes[i] > magnitudes[i + 1]) footsteps++;
        }

        let resting = 0;
        for (const m of magnitudes) { if (m >= 9.0 && m <= 10.5) resting++; }
        const restingPercent = Math.round((resting / magnitudes.length) * 100);
        const falls = magnitudes.filter(m => m > 25).length;

        let riskLevel = "low";
        if (falls > 0 || maxMag > 30) riskLevel = "high";
        else if (stdDev > 5 || maxMag > 20) riskLevel = "medium";

        setStats({ footsteps, resting: restingPercent, falls, riskLevel, stdDev, maxMag });

        const walking = magnitudes.filter(m => m > 10.5 && m <= 20).length;
        const active = magnitudes.filter(m => m > 20).length;
        const total = magnitudes.length;
        setActivityDistribution([
          { activity: "Resting", value: Math.round((resting / total) * 100), fill: "hsl(var(--sky))" },
          { activity: "Walking", value: Math.round((walking / total) * 100), fill: "hsl(var(--mint))" },
          { activity: "Active", value: Math.round((active / total) * 100), fill: "hsl(var(--lavender))" },
        ]);
      } else {
        setSensorChart([]);
        setRawSensorData([]);
        setStats({ footsteps: 0, resting: 0, falls: 0, riskLevel: "low", stdDev: 0, maxMag: 0 });
        setActivityDistribution([]);
      }

      const { data: alerts } = await supabase.from("alerts").select("*").eq("patient_id", selectedPatient).order("created_at", { ascending: false }).limit(5);
      setRecentAlerts(alerts || []);
      setLastUpdate(new Date());
    };

    fetchData();
    const interval = setInterval(fetchData, 8000);
    return () => clearInterval(interval);
  }, [selectedPatient]);

  useEffect(() => {
    if (!selectedPatient) return;
    setAiAnalysis({ insight: null, stats: null, timestamp: null, loading: false });
    const timeout = setTimeout(() => runAIAnalysis(), 3000);
    const interval = setInterval(runAIAnalysis, 60_000);
    return () => { clearTimeout(timeout); clearInterval(interval); };
  }, [selectedPatient, runAIAnalysis]);

  useEffect(() => {
    if (!selectedPatient) return;
    const channel = supabase
      .channel(`dashboard-alerts-${selectedPatient}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "alerts", filter: `patient_id=eq.${selectedPatient}` },
        (payload) => {
          const alert = payload.new as any;
          if (alert.severity === "critical" || alert.severity === "high") {
            sonnerToast.error(`🚨 ${alert.type === "fall" ? "Fall Detected" : "Critical Alert"}`, {
              description: alert.message,
              duration: 10000,
            });
            setCriticalAlert(alert);
            setTimeout(() => setCriticalAlert(null), 15000);
          } else {
            sonnerToast.warning(`Alert: ${alert.type}`, { description: alert.message, duration: 6000 });
          }
          setRecentAlerts(prev => [alert, ...prev].slice(0, 5));
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedPatient]);

  const handleNewReading = useCallback((reading: any) => {
    setLatestAxes({
      ax: reading.accelerometer_x, ay: reading.accelerometer_y, az: reading.accelerometer_z,
      gx: reading.gyroscope_x, gy: reading.gyroscope_y, gz: reading.gyroscope_z,
    });
  }, []);

  const handleSensorStatus = useCallback((status: { connected: boolean; hz: number; lastTimestamp: string | null }) => {
    setSensorStatus(status);
  }, []);

  const selectedName = patients.find(p => p.id === selectedPatient)?.name || "—";

  const statCards = [
    { icon: Footprints, label: "Steps", value: stats.footsteps, sub: "detected", gradient: "gradient-sky", color: "text-sky", borderColor: "border-sky/20" },
    { icon: Moon, label: "Rest", value: `${stats.resting}%`, sub: "at rest", gradient: "gradient-lavender", color: "text-lavender", borderColor: "border-lavender/20" },
    { icon: TrendingDown, label: "Falls", value: stats.falls, sub: "events", gradient: "gradient-peach", color: "text-peach", borderColor: "border-peach/20" },
  ];

  const flowColor = sensorStatus.connected && sensorStatus.hz > 0
    ? "text-success" : sensorStatus.connected ? "text-warning" : "text-muted-foreground";

  const flowBg = sensorStatus.connected && sensorStatus.hz > 0
    ? "bg-success/10 border-success/20" : sensorStatus.connected
    ? "bg-warning/10 border-warning/20" : "bg-muted/40 border-border/30";

  const sensorUrl = `${PUBLISHED_URL}/sensor?patient=${selectedPatient}`;

  const getClassificationDisplay = (classification?: string) => {
    return classificationLabels[classification || "unknown"] || classificationLabels.unknown;
  };

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Critical Alert Flash Banner */}
      <AnimatePresence>
        {criticalAlert && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="rounded-2xl bg-destructive/15 border-2 border-destructive/40 p-3 md:p-4 pulse-alert"
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-5 w-5 md:h-6 md:w-6 text-destructive shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs md:text-sm font-bold text-destructive">
                  {criticalAlert.type === "fall" ? "🚨 Fall Detected" : "⚠️ Critical Alert"}
                </p>
                <p className="text-[10px] md:text-xs text-destructive/80 line-clamp-2">{criticalAlert.message}</p>
              </div>
              <Button variant="destructive" size="sm" className="rounded-xl shrink-0 text-xs" onClick={() => setCriticalAlert(null)}>
                Dismiss
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 md:h-6 md:w-6 text-primary" />
              <h1 className="text-lg md:text-2xl font-bold">Dashboard</h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap mt-0.5">
              <p className="text-muted-foreground text-xs">Monitoring <span className="font-medium text-foreground">{selectedName}</span></p>
              {lastUpdate && (
                <span className="text-[10px] text-muted-foreground/50 flex items-center gap-1">
                  <Clock className="h-2.5 w-2.5" />
                  {lastUpdate.toLocaleTimeString()}
                </span>
              )}
            </div>
          </motion.div>
          {patients.length > 0 && (
            <Select value={selectedPatient} onValueChange={setSelectedPatient}>
              <SelectTrigger className="w-full sm:w-[180px] rounded-xl h-9 text-xs">
                <SelectValue placeholder="Choose person..." />
              </SelectTrigger>
              <SelectContent>
                {patients.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Data Flow Status Bar */}
        {selectedPatient && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className={`flex items-center gap-2 md:gap-3 px-3 md:px-4 py-1.5 md:py-2 rounded-xl border text-[10px] md:text-xs ${flowBg}`}
          >
            <div className="flex items-center gap-1.5">
              {sensorStatus.connected ? <Wifi className="h-3 w-3 text-success" /> : <WifiOff className="h-3 w-3 text-muted-foreground" />}
              <span className={`font-medium ${flowColor}`}>
                {sensorStatus.connected && sensorStatus.hz > 0 ? "Streaming" : sensorStatus.connected ? "Connected" : "Offline"}
              </span>
            </div>
            {sensorStatus.hz > 0 && (
              <span className="font-mono text-primary">{sensorStatus.hz} Hz</span>
            )}
            <div className="flex-1" />
            {aiAnalysis.loading && (
              <span className="flex items-center gap-1 text-primary">
                <Loader2 className="h-3 w-3 animate-spin" /> AI…
              </span>
            )}
            {aiAnalysis.timestamp && !aiAnalysis.loading && (
              <span className="text-muted-foreground flex items-center gap-1 hidden sm:flex">
                <Brain className="h-3 w-3" />
                {aiAnalysis.timestamp.toLocaleTimeString()}
              </span>
            )}
          </motion.div>
        )}
      </div>

      {patients.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-12 md:py-16 text-center">
            <HeartPulse className="h-12 w-12 mx-auto mb-3 text-primary/20" />
            <p className="text-muted-foreground text-sm">No people added yet.</p>
            <Link to="/patients" className="text-primary text-sm mt-2 inline-flex items-center gap-1 hover:underline">
              Add your first person <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stat cards — 2×2 on mobile, 4 on desktop */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3">
            <AnimatePresence>
              {statCards.map((card, i) => (
                <motion.div
                  key={card.label}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className={`stat-card ${card.gradient} rounded-2xl border ${card.borderColor} p-3 md:p-5`}
                >
                  <div className="flex items-center justify-between">
                    <card.icon className={`h-4 w-4 ${card.color}`} />
                    <span className={`text-[9px] font-medium ${card.color} opacity-70 uppercase tracking-wider`}>{card.label}</span>
                  </div>
                  <p className="text-xl md:text-3xl font-bold text-foreground mt-1">{card.value}</p>
                  <p className="text-[10px] text-muted-foreground">{card.sub}</p>
                </motion.div>
              ))}
            </AnimatePresence>
            <RiskGauge riskLevel={stats.riskLevel} stdDev={stats.stdDev} maxMag={stats.maxMag} falls={stats.falls} />
          </div>

          {/* AI + Live Feed + 3D — responsive grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
            {/* AI Panel */}
            <Card className={`glass rounded-2xl transition-all duration-300 ${aiAnalysis.insight && (aiAnalysis.insight.risk_level === "high" || aiAnalysis.insight.risk_level === "critical") ? "border-destructive/40 shadow-destructive/10 shadow-lg" : "border-primary/20"}`}>
              <CardHeader className="pb-2 px-4 pt-4">
                <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                  <Brain className="h-3.5 w-3.5 text-primary" /> AI Clinical Assessment
                  {aiAnalysis.loading && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                {aiAnalysis.insight ? (
                  <motion.div
                    key={aiAnalysis.timestamp?.toISOString()}
                    initial={{ opacity: 0.5, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="space-y-2.5"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      {(() => {
                        const cls = getClassificationDisplay(aiAnalysis.insight.classification);
                        return (
                          <span className="text-sm font-semibold flex items-center gap-1.5">
                            <span>{cls.icon}</span>
                            <span>{cls.label}</span>
                          </span>
                        );
                      })()}
                      {aiAnalysis.insight.risk_level && (
                        <span className={`text-[9px] md:text-[10px] font-semibold px-2 py-0.5 rounded-full border ${riskColors[aiAnalysis.insight.risk_level] || riskColors.low}`}>
                          {aiAnalysis.insight.risk_level.toUpperCase()}
                        </span>
                      )}
                    </div>

                    {aiAnalysis.insight.observations && aiAnalysis.insight.observations.length > 0 && (
                      <div className="space-y-1 bg-muted/30 rounded-xl p-2.5">
                        <p className="text-[8px] md:text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">Observations</p>
                        {aiAnalysis.insight.observations.map((obs, i) => (
                          <p key={i} className="text-[10px] md:text-[11px] text-foreground/80 leading-relaxed">
                            <span className="text-muted-foreground mr-1">{i + 1}.</span> {obs}
                          </p>
                        ))}
                      </div>
                    )}

                    {aiAnalysis.insight.recommendations && aiAnalysis.insight.recommendations.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[8px] md:text-[9px] uppercase tracking-wider text-primary/70 font-semibold">Recommendations</p>
                        {aiAnalysis.insight.recommendations.map((rec, i) => (
                          <p key={i} className="text-[10px] text-primary/90 leading-relaxed flex items-start gap-1.5">
                            <span className="mt-0.5">→</span> <span>{rec}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    {aiAnalysis.stats && (
                      <div className="flex flex-wrap gap-x-2 gap-y-0.5 pt-1.5 border-t border-border/20 text-[9px] md:text-[10px] text-muted-foreground">
                        <span>{aiAnalysis.stats.samples} samples</span>
                        <span>μ={aiAnalysis.stats.avgMag?.toFixed(1)}</span>
                        <span>σ={aiAnalysis.stats.stdDev?.toFixed(2)}</span>
                        <span>max={aiAnalysis.stats.maxMag?.toFixed(1)}</span>
                      </div>
                    )}
                    <p className="text-[8px] text-muted-foreground/40">
                      {aiAnalysis.timestamp?.toLocaleTimeString()} • Auto 60s
                    </p>
                  </motion.div>
                ) : (
                  <div className="py-6 text-center text-muted-foreground text-xs space-y-2">
                    <Brain className="h-8 w-8 mx-auto opacity-20" />
                    <p>AI analysis starting…</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Live Sensor Feed */}
            <Card className="glass rounded-2xl">
              <CardHeader className="pb-2 px-4 pt-4">
                <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                  <Cpu className="h-3.5 w-3.5 text-primary" /> Live Sensor Feed
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <LiveSensorFeed patientId={selectedPatient} onNewReading={handleNewReading} onStatusChange={handleSensorStatus} />
              </CardContent>
            </Card>

            {/* 3D Sensor Cube */}
            <Card className="glass rounded-2xl">
              <CardHeader className="pb-2 px-4 pt-4">
                <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-accent" /> 3D Orientation
                </CardTitle>
              </CardHeader>
              <CardContent className="flex justify-center px-4 pb-4">
                <SensorCube3D
                  accelX={latestAxes.ax} accelY={latestAxes.ay} accelZ={latestAxes.az}
                  gyroX={latestAxes.gx} gyroY={latestAxes.gy} gyroZ={latestAxes.gz}
                />
              </CardContent>
            </Card>
          </div>

          {/* Sensor Connection (collapsible) */}
          <Collapsible open={sensorPanelOpen} onOpenChange={setSensorPanelOpen}>
            <Card className="glass rounded-2xl">
              <CollapsibleTrigger asChild>
                <CardHeader className="pb-2 cursor-pointer hover:bg-muted/20 rounded-t-2xl transition-colors px-4 pt-3">
                  <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                    <QrCode className="h-3.5 w-3.5 text-primary" /> Sensor Connection
                    <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${sensorPanelOpen ? "rotate-180" : ""}`} />
                    {sensorStatus.connected && (
                      <Badge variant="secondary" className="text-[9px] rounded-full ml-auto bg-success/10 text-success border-success/20">
                        Connected
                      </Badge>
                    )}
                  </CardTitle>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="pt-0 px-4 pb-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    <div className="space-y-2">
                      <p className="text-[10px] md:text-xs text-muted-foreground">
                        Open this URL on your phone to stream sensor data:
                      </p>
                      <div className="bg-muted/40 rounded-xl p-2.5 border border-border/30">
                        <p className="text-[9px] md:text-[10px] font-mono break-all text-primary">{sensorUrl}</p>
                      </div>
                      <a href={sensorUrl} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[10px] md:text-xs text-primary hover:underline">
                        <ExternalLink className="h-3 w-3" /> Open in new tab
                      </a>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-muted/30 rounded-lg p-2">
                        <p className="text-[8px] md:text-[9px] text-muted-foreground uppercase">Status</p>
                        <p className={`font-medium text-[11px] ${flowColor}`}>
                          {sensorStatus.connected ? "Connected" : "Disconnected"}
                        </p>
                      </div>
                      <div className="bg-muted/30 rounded-lg p-2">
                        <p className="text-[8px] md:text-[9px] text-muted-foreground uppercase">Rate</p>
                        <p className="font-mono font-medium text-foreground text-[11px]">{sensorStatus.hz} Hz</p>
                      </div>
                      <div className="bg-muted/30 rounded-lg p-2 col-span-2">
                        <p className="text-[8px] md:text-[9px] text-muted-foreground uppercase">Last Data</p>
                        <p className="font-medium text-foreground text-[10px] md:text-[11px]">
                          {sensorStatus.lastTimestamp
                            ? new Date(sensorStatus.lastTimestamp).toLocaleTimeString()
                            : "No data yet"}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>

          {/* Activity Timeline */}
          <Card className="glass rounded-2xl">
            <CardHeader className="pb-2 px-4 pt-3">
              <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                <BarChart3 className="h-3.5 w-3.5 text-lavender" /> Activity Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <ActivityTimeline sensorData={rawSensorData} />
            </CardContent>
          </Card>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-4">
            <Card className="glass rounded-2xl lg:col-span-2">
              <CardHeader className="pb-2 px-4 pt-3">
                <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-primary" />
                  Accelerometer & Gyroscope
                </CardTitle>
                <p className="text-[9px] md:text-[10px] text-muted-foreground">Magnitude over time (m/s² & °/s)</p>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                {sensorChart.length > 0 ? (
                  <ResponsiveContainer width="100%" height={180}>
                    <AreaChart data={sensorChart}>
                      <defs>
                        <linearGradient id="colorMag" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorGyro" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                      <XAxis dataKey="time" tick={{ fontSize: 8 }} interval="preserveStartEnd" />
                      <YAxis tick={{ fontSize: 8 }} width={30} />
                      <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: "10px" }} />
                      <Area type="monotone" dataKey="magnitude" name="Accel" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#colorMag)" />
                      <Area type="monotone" dataKey="gyro" name="Gyro" stroke="hsl(var(--accent))" strokeWidth={1.5} fill="url(#colorGyro)" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[180px] flex flex-col items-center justify-center text-muted-foreground text-xs gap-2">
                    <Activity className="h-8 w-8 opacity-20" />
                    <p>No data yet for {selectedName}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-3 md:space-y-4">
              {activityDistribution.length > 0 && (
                <Card className="glass rounded-2xl">
                  <CardHeader className="pb-2 px-4 pt-3">
                    <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                      <Zap className="h-3.5 w-3.5 text-lavender" /> Activity Breakdown
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-4 pb-4">
                    <ResponsiveContainer width="100%" height={100}>
                      <BarChart data={activityDistribution} layout="vertical" margin={{ left: 0 }}>
                        <XAxis type="number" tick={{ fontSize: 8 }} domain={[0, 100]} unit="%" />
                        <YAxis type="category" dataKey="activity" tick={{ fontSize: 9 }} width={50} />
                        <Tooltip contentStyle={{ borderRadius: "12px", background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: "10px" }} />
                        <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={12} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card className="glass rounded-2xl">
                <CardHeader className="pb-2 px-4 pt-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
                      <Bell className="h-3.5 w-3.5 text-warning" /> Recent Alerts
                    </CardTitle>
                    <Link to="/alerts" className="text-[10px] md:text-xs text-primary hover:underline flex items-center gap-0.5">
                      All <ChevronRight className="h-3 w-3" />
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  {recentAlerts.length > 0 ? (
                    <div className="space-y-1.5">
                      {recentAlerts.slice(0, 3).map((alert) => (
                        <div key={alert.id} className={`p-2 rounded-xl text-[10px] md:text-xs ${alert.severity === "critical" ? "bg-destructive/10 border border-destructive/20" : "bg-muted/60"}`}>
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span>{alert.type === "fall" ? "🚨" : "⚠️"}</span>
                            <Badge variant={alert.severity === "critical" ? "destructive" : "secondary"} className="text-[9px] rounded-full">{alert.severity}</Badge>
                          </div>
                          <p className="text-muted-foreground line-clamp-1">{alert.message}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-3 text-center text-muted-foreground text-xs">
                      <p>✅ All clear</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
