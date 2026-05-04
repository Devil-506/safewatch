import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft, Heart, Phone, Activity, Brain, AlertTriangle, Clock,
  Footprints, Moon, TrendingDown, Loader2, FileDown, ShieldAlert, Zap
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, BarChart, Bar, PieChart, Pie, Cell } from "recharts";
import { motion } from "framer-motion";
import { generatePatientPDF } from "@/lib/generatePatientPDF";
import { toast } from "sonner";

interface PatientData {
  id: string;
  name: string;
  age: number | null;
  age_group: string | null;
  condition_notes: string | null;
  device_id: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  created_at: string;
}

interface AIInsight {
  classification?: string;
  risk_level?: string;
  observations?: string[];
  recommendations?: string[];
}

const FALL_THRESHOLD = 25;

const PatientDetail = () => {
  const { id } = useParams<{ id: string }>();
  const [patient, setPatient] = useState<PatientData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sensorData, setSensorData] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [stats, setStats] = useState({ footsteps: 0, resting: 0, falls: 0, avgMag: 0, maxMag: 0, stdDev: 0, totalReadings: 0 });
  const [aiInsight, setAiInsight] = useState<AIInsight | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const aiRef = useRef(false);

  useEffect(() => {
    if (!id) return;
    const fetchAll = async () => {
      setLoading(true);
      const [patientRes, sensorRes, alertRes] = await Promise.all([
        supabase.from("patients").select("*").eq("id", id).single(),
        supabase.from("sensor_data").select("*").eq("patient_id", id).order("timestamp", { ascending: false }).limit(500),
        supabase.from("alerts").select("*").eq("patient_id", id).order("created_at", { ascending: false }).limit(50),
      ]);

      if (patientRes.data) setPatient(patientRes.data as PatientData);
      const sensor = sensorRes.data || [];
      setSensorData(sensor);
      setAlerts(alertRes.data || []);

      // Compute stats
      if (sensor.length > 0) {
        const magnitudes = sensor.map((s: any) => s.magnitude);
        const avgMag = magnitudes.reduce((a: number, b: number) => a + b, 0) / magnitudes.length;
        const maxMag = Math.max(...magnitudes);
        const stdDev = Math.sqrt(magnitudes.map((x: number) => Math.pow(x - avgMag, 2)).reduce((a: number, b: number) => a + b, 0) / magnitudes.length);
        let footsteps = 0;
        for (let i = 1; i < magnitudes.length - 1; i++) {
          if (magnitudes[i] > avgMag * 1.2 && magnitudes[i] > magnitudes[i - 1] && magnitudes[i] > magnitudes[i + 1]) footsteps++;
        }
        const resting = magnitudes.filter((m: number) => m >= 9.0 && m <= 10.5).length;
        const restingPct = Math.round((resting / magnitudes.length) * 100);
        const falls = magnitudes.filter((m: number) => m > FALL_THRESHOLD).length;
        setStats({ footsteps, resting: restingPct, falls, avgMag, maxMag, stdDev, totalReadings: sensor.length });
      }
      setLoading(false);
    };
    fetchAll();
  }, [id]);

  // Run AI analysis
  const runAI = useCallback(async () => {
    if (!id || aiRef.current) return;
    aiRef.current = true;
    setAiLoading(true);
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
      const pdSessRes = await supabase.auth.getSession();
      const pdToken = pdSessRes.data.session?.access_token;
      const res = await fetch(`${API_URL}/api/analysis/anomaly`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(pdToken ? { Authorization: `Bearer ${pdToken}` } : {}),
        },
        body: JSON.stringify({ patient_id: id, window_minutes: 30 }),
      });
      const data = res.ok ? await res.json() : null;
      if (data?.analysis) setAiInsight(data.analysis);
    } catch {}
    setAiLoading(false);
    aiRef.current = false;
  }, [id]);

  useEffect(() => {
    if (!id || sensorData.length === 0) return;
    const t = setTimeout(runAI, 2000);
    return () => clearTimeout(t);
  }, [id, sensorData.length, runAI]);

  // Chart data
  const chartData = sensorData.slice(0, 100).reverse().map((s: any) => ({
    time: new Date(s.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    magnitude: Number(s.magnitude.toFixed(2)),
    gyro: Number(Math.sqrt(s.gyroscope_x ** 2 + s.gyroscope_y ** 2 + s.gyroscope_z ** 2).toFixed(2)),
  }));

  // Fall events for scatter
  const fallEvents = sensorData
    .filter((s: any) => s.magnitude > FALL_THRESHOLD)
    .map((s: any) => ({
      time: new Date(s.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      magnitude: Number(s.magnitude.toFixed(2)),
      timestamp: s.timestamp,
    }));

  const riskColor = stats.falls > 0 ? "destructive" : stats.stdDev > 5 ? "outline" : "secondary";
  const riskLabel = stats.falls > 0 ? "High" : stats.stdDev > 5 ? "Medium" : "Low";

  // PDF generation
  const handleGeneratePDF = async () => {
    if (!patient) return;
    setGenerating(true);
    try {
      const filename = generatePatientPDF({
        patient,
        stats,
        aiInsight,
        alerts: alerts.slice(0, 20),
        generatedAt: new Date().toISOString(),
      });
      toast.success(`PDF report downloaded: ${filename}`);
    } catch (err: any) {
      toast.error("PDF generation failed: " + err.message);
    }
    setGenerating(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="text-center py-20 space-y-3">
        <Heart className="h-12 w-12 mx-auto text-muted-foreground/30" />
        <p className="text-muted-foreground">Patient not found</p>
        <Link to="/patients" className="text-primary text-sm hover:underline">← Back to My People</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/patients" className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="h-10 w-10 md:h-12 md:w-12 rounded-full bg-primary/10 flex items-center justify-center">
            <Heart className="h-5 w-5 md:h-6 md:w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-lg md:text-2xl font-bold">{patient.name}</h1>
            <div className="flex items-center gap-2 flex-wrap">
              {patient.age && <Badge variant="outline" className="text-[10px] rounded-full">Age {patient.age}</Badge>}
              <Badge variant={riskColor as any} className="text-[10px] rounded-full">{riskLabel} Risk</Badge>
              {patient.device_id && <Badge variant="secondary" className="text-[10px] rounded-full font-mono">{patient.device_id}</Badge>}
            </div>
          </div>
        </div>
        <Button onClick={handleGeneratePDF} disabled={generating} variant="outline" className="rounded-xl gap-2 text-xs">
          <FileDown className="h-3.5 w-3.5" /> {generating ? "Generating..." : "Export Report"}
        </Button>
      </div>

      {/* Emergency Contact + Notes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(patient.emergency_contact_name || patient.emergency_contact_phone) && (
          <Card className="glass rounded-2xl">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0">
                <Phone className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Emergency Contact</p>
                <p className="text-sm font-semibold">{patient.emergency_contact_name || "—"}</p>
                {patient.emergency_contact_phone && (
                  <a href={`tel:${patient.emergency_contact_phone}`} className="text-xs text-primary hover:underline">
                    {patient.emergency_contact_phone}
                  </a>
                )}
              </div>
            </CardContent>
          </Card>
        )}
        {patient.condition_notes && (
          <Card className="glass rounded-2xl">
            <CardContent className="p-4">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Health Notes</p>
              <p className="text-xs text-foreground/80 leading-relaxed">{patient.condition_notes}</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        {[
          { icon: Footprints, label: "Steps", value: stats.footsteps, color: "text-sky" },
          { icon: Moon, label: "Rest", value: `${stats.resting}%`, color: "text-lavender" },
          { icon: TrendingDown, label: "Falls", value: stats.falls, color: "text-destructive" },
          { icon: Activity, label: "Avg", value: stats.avgMag.toFixed(1), color: "text-primary" },
          { icon: Zap, label: "Max", value: stats.maxMag.toFixed(1), color: "text-warning" },
        ].map((c, i) => (
          <motion.div
            key={c.label}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            className="glass rounded-2xl p-3 md:p-4"
          >
            <div className="flex items-center justify-between">
              <c.icon className={`h-4 w-4 ${c.color}`} />
              <span className="text-[9px] text-muted-foreground uppercase">{c.label}</span>
            </div>
            <p className="text-xl md:text-2xl font-bold mt-1">{c.value}</p>
          </motion.div>
        ))}
      </div>

      {/* AI Assessment */}
      <Card className={`glass rounded-2xl ${aiInsight?.risk_level === "high" || aiInsight?.risk_level === "critical" ? "border-destructive/40" : "border-primary/20"}`}>
        <CardHeader className="pb-2 px-4 pt-4">
          <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
            <Brain className="h-3.5 w-3.5 text-primary" /> AI Clinical Assessment
            {aiLoading && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {aiInsight ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold">{aiInsight.classification}</span>
                {aiInsight.risk_level && (
                  <Badge variant={aiInsight.risk_level === "high" || aiInsight.risk_level === "critical" ? "destructive" : "secondary"} className="text-[10px] rounded-full">
                    {aiInsight.risk_level.toUpperCase()}
                  </Badge>
                )}
              </div>
              {aiInsight.observations && aiInsight.observations.length > 0 && (
                <div className="bg-muted/30 rounded-xl p-2.5 space-y-1">
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">Observations</p>
                  {aiInsight.observations.map((obs, i) => (
                    <p key={i} className="text-[11px] text-foreground/80">{i + 1}. {obs}</p>
                  ))}
                </div>
              )}
              {aiInsight.recommendations && aiInsight.recommendations.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[9px] uppercase tracking-wider text-primary/70 font-semibold">Recommendations</p>
                  {aiInsight.recommendations.map((rec, i) => (
                    <p key={i} className="text-[10px] text-primary/90">→ {rec}</p>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-6 text-center text-muted-foreground text-xs">
              <Brain className="h-8 w-8 mx-auto opacity-20 mb-2" />
              <p>{aiLoading ? "Running AI analysis..." : "No analysis yet"}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sensor History Chart */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2 px-4 pt-3">
          <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-primary" /> Sensor History
            <span className="text-[10px] text-muted-foreground font-normal ml-auto">{stats.totalReadings} readings</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorMagDetail" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorGyroDetail" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="time" tick={{ fontSize: 8 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 8 }} width={30} />
                <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: "10px" }} />
                <ReferenceLine y={FALL_THRESHOLD} stroke="hsl(var(--destructive))" strokeDasharray="5 5" label={{ value: "Fall threshold", fontSize: 8, fill: "hsl(var(--destructive))" }} />
                <Area type="monotone" dataKey="magnitude" name="Accel" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#colorMagDetail)" />
                <Area type="monotone" dataKey="gyro" name="Gyro" stroke="hsl(var(--accent))" strokeWidth={1.5} fill="url(#colorGyroDetail)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[220px] flex items-center justify-center text-muted-foreground text-xs">
              No sensor data yet
            </div>
          )}
        </CardContent>
      </Card>

      {/* Activity Distribution + Gyro Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card className="glass rounded-2xl">
          <CardHeader className="pb-2 px-4 pt-3">
            <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-accent" /> Activity Distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {(() => {
              const magnitudes = sensorData.map((s: any) => s.magnitude);
              const total = magnitudes.length;
              if (total === 0) return <p className="text-center text-muted-foreground text-xs py-8">No data</p>;
              const resting = magnitudes.filter((m: number) => m >= 9.0 && m <= 10.5).length;
              const walking = magnitudes.filter((m: number) => m > 10.5 && m <= 20).length;
              const active = magnitudes.filter((m: number) => m > 20).length;
              const pieData = [
                { name: "Resting", value: Math.round((resting / total) * 100), fill: "hsl(var(--sky))" },
                { name: "Walking", value: Math.round((walking / total) * 100), fill: "hsl(var(--mint))" },
                { name: "Active", value: Math.round((active / total) * 100), fill: "hsl(var(--lavender))" },
              ];
              return (
                <div className="flex items-center gap-4">
                  <ResponsiveContainer width={120} height={120}>
                    <PieChart>
                      <Pie data={pieData} cx="50%" cy="50%" innerRadius={30} outerRadius={50} dataKey="value" strokeWidth={2} stroke="hsl(var(--card))">
                        {pieData.map((entry, idx) => <Cell key={idx} fill={entry.fill} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-2">
                    {pieData.map((d) => (
                      <div key={d.name} className="flex items-center gap-2">
                        <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.fill }} />
                        <span className="text-[11px] text-foreground/80">{d.name}</span>
                        <span className="text-[11px] font-bold">{d.value}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>

        <Card className="glass rounded-2xl">
          <CardHeader className="pb-2 px-4 pt-3">
            <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-warning" /> Gyroscope Intensity
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={120}>
                <BarChart data={chartData.slice(-30)}>
                  <XAxis dataKey="time" tick={{ fontSize: 7 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 7 }} width={25} />
                  <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: "10px" }} />
                  <Bar dataKey="gyro" name="Gyro °/s" fill="hsl(var(--warning))" radius={[4, 4, 0, 0]} opacity={0.8} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[120px] flex items-center justify-center text-muted-foreground text-xs">No data</div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Fall Events */}
      {fallEvents.length > 0 && (
        <Card className="glass rounded-2xl border-destructive/20">
          <CardHeader className="pb-2 px-4 pt-3">
            <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-3.5 w-3.5" /> Fall Events ({fallEvents.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="space-y-1.5">
              {fallEvents.slice(0, 10).map((f, i) => (
                <div key={i} className="flex items-center justify-between p-2 rounded-xl bg-destructive/5 border border-destructive/10 text-xs">
                  <span className="text-muted-foreground">{new Date(f.timestamp).toLocaleString()}</span>
                  <span className="font-bold text-destructive">{f.magnitude} m/s²</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Alert History */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2 px-4 pt-3">
          <CardTitle className="text-xs md:text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 text-warning" /> Alert History ({alerts.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {alerts.length > 0 ? (
            <div className="space-y-1.5">
              {alerts.slice(0, 15).map((alert: any) => (
                <div key={alert.id} className={`flex items-center gap-2 p-2 rounded-xl text-xs ${alert.severity === "critical" || alert.severity === "high" ? "bg-destructive/5 border border-destructive/10" : "bg-muted/40"}`}>
                  <Badge variant={alert.severity === "critical" || alert.severity === "high" ? "destructive" : "secondary"} className="text-[9px] rounded-full shrink-0">
                    {alert.severity}
                  </Badge>
                  <span className="text-muted-foreground truncate flex-1">{alert.message}</span>
                  <span className="text-[10px] text-muted-foreground/60 shrink-0">
                    {new Date(alert.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-muted-foreground text-xs py-4">No alerts yet</p>
          )}
        </CardContent>
      </Card>

      {/* Monitoring since */}
      <p className="text-[10px] text-muted-foreground/50 text-center">
        Monitoring since {new Date(patient.created_at).toLocaleDateString()} · σ={stats.stdDev.toFixed(2)} · max={stats.maxMag.toFixed(1)} m/s²
      </p>
    </div>
  );
};

export default PatientDetail;
