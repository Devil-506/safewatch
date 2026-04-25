// src/pages/Dashboard.tsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { analysisApi, alertsApi } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Footprints, Moon, AlertTriangle, TrendingDown, Activity, Bell,
  ChevronRight, Loader2, Zap, Clock, Cpu, BarChart3, Brain,
  Wifi, WifiOff, ShieldAlert, HeartPulse, ArrowUpRight, Bot,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { patientsApi, sensorApi } from '@/lib/api';

const classificationLabels: Record<string, { label: string; icon: string }> = {
  normal_resting:        { label: 'Resting',              icon: '😴' },
  normal_walking:        { label: 'Walking',              icon: '🚶' },
  abnormal_gait:         { label: 'Abnormal Gait',        icon: '⚠️' },
  shuffling:             { label: 'Shuffling',            icon: '🦶' },
  possible_fall:         { label: 'Possible Fall',        icon: '🚨' },
  post_fall_immobility:  { label: 'Post-Fall Immobility', icon: '🆘' },
  tremor:                { label: 'Tremor',               icon: '🫨' },
  agitation:             { label: 'Agitation',            icon: '😰' },
  wandering:             { label: 'Wandering',            icon: '🔄' },
  sedentary_prolonged:   { label: 'Prolonged Sedentary',  icon: '🪑' },
  no_data:               { label: 'No Data',              icon: '📡' },
  unknown:               { label: 'Unknown',              icon: '❓' },
};

const riskColors: Record<string, string> = {
  low:      'bg-green-500/10 text-green-600 border-green-500/30',
  medium:   'bg-yellow-500/10 text-yellow-600 border-yellow-500/30',
  high:     'bg-red-500/10 text-red-600 border-red-500/30',
  critical: 'bg-red-600/20 text-red-700 border-red-600/50',
};

export default function Dashboard() {
  const [patients,       setPatients]       = useState<any[]>([]);
  const [selectedPatient,setSelectedPatient]= useState('');
  const [stats,          setStats]          = useState({ footsteps: 0, resting: 0, falls: 0, riskLevel: 'low', stdDev: 0, maxMag: 0 });
  const [recentAlerts,   setRecentAlerts]   = useState<any[]>([]);
  const [sensorChart,    setSensorChart]    = useState<any[]>([]);
  const [activityDist,   setActivityDist]   = useState<any[]>([]);
  const [latestAxes,     setLatestAxes]     = useState({ ax: 0, ay: 0, az: 9.8, gx: 0, gy: 0, gz: 0 });
  const [lastUpdate,     setLastUpdate]     = useState<Date | null>(null);
  const [connected,      setConnected]      = useState(false);
  const [aiAnalysis,     setAiAnalysis]     = useState<any>(null);
  const [aiLoading,      setAiLoading]      = useState(false);
  const [criticalAlert,  setCriticalAlert]  = useState<any>(null);
  const [aiSource,       setAiSource]       = useState<string>('');
  const aiRunningRef = useRef(false);

  // Load patients from backend
  useEffect(() => {
    patientsApi.list().then(({ patients }) => {
      setPatients(patients || []);
      if (patients?.length && !selectedPatient) setSelectedPatient(patients[0].id);
    }).catch(console.error);
  }, []);

  // Load sensor data
  useEffect(() => {
    if (!selectedPatient) return;

    const fetchData = async () => {
      try {
        const { data: sensor } = await sensorApi.recent(selectedPatient, 30, 200);

        if (sensor?.length) {
          const latest = sensor[0];
          setLatestAxes({
            ax: latest.accelerometer_x, ay: latest.accelerometer_y, az: latest.accelerometer_z,
            gx: latest.gyroscope_x,     gy: latest.gyroscope_y,     gz: latest.gyroscope_z,
          });
          setConnected(true);

          const chartData = sensor.slice(0, 60).reverse().map((s: any) => ({
            time: new Date(s.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            magnitude: Number(s.magnitude.toFixed(2)),
            gyro: Number(Math.sqrt(s.gyroscope_x**2 + s.gyroscope_y**2 + s.gyroscope_z**2).toFixed(2)),
          }));
          setSensorChart(chartData);

          const mags   = sensor.map((s: any) => s.magnitude);
          const avgMag = mags.reduce((a: number, b: number) => a + b, 0) / mags.length;
          const maxMag = Math.max(...mags);
          const stdDev = Math.sqrt(mags.map((x: number) => (x - avgMag) ** 2).reduce((a: number, b: number) => a + b, 0) / mags.length);

          let footsteps = 0;
          for (let i = 1; i < mags.length - 1; i++) {
            if (mags[i] > avgMag * 1.2 && mags[i] > mags[i-1] && mags[i] > mags[i+1]) footsteps++;
          }
          const resting = Math.round(mags.filter((m: number) => m >= 9.0 && m <= 10.5).length / mags.length * 100);
          const falls   = mags.filter((m: number) => m > 25).length;
          let riskLevel = 'low';
          if (falls > 0 || maxMag > 30) riskLevel = 'high';
          else if (stdDev > 5 || maxMag > 20) riskLevel = 'medium';
          setStats({ footsteps, resting, falls, riskLevel, stdDev, maxMag });

          const total   = mags.length;
          const walking = mags.filter((m: number) => m > 10.5 && m <= 20).length;
          const active  = mags.filter((m: number) => m > 20).length;
          setActivityDist([
            { activity: 'Resting', value: Math.round((resting / 100) * 100) },
            { activity: 'Walking', value: Math.round((walking / total) * 100) },
            { activity: 'Active',  value: Math.round((active / total) * 100) },
          ]);
        } else {
          setConnected(false);
        }

        const { alerts } = await alertsApi.list({ patient_id: selectedPatient, limit: 5 });
        setRecentAlerts(alerts || []);
        setLastUpdate(new Date());
      } catch (err: any) {
        console.error('Dashboard fetch error:', err);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 8000);
    return () => clearInterval(interval);
  }, [selectedPatient]);

  // AI analysis
  const runAIAnalysis = useCallback(async () => {
    if (!selectedPatient || aiRunningRef.current) return;
    aiRunningRef.current = true;
    setAiLoading(true);
    try {
      const data = await analysisApi.analyzeAnomaly(selectedPatient, 10);
      if (data?.analysis && data.analysis.classification !== 'unknown') {
        setAiAnalysis(data.analysis);
        setAiSource(data.mode_used || data.analysis.source || '');
      }
    } catch (err: any) {
      console.error('AI analysis error:', err);
    } finally {
      setAiLoading(false);
      aiRunningRef.current = false;
    }
  }, [selectedPatient]);

  useEffect(() => {
    if (!selectedPatient) return;
    setAiAnalysis(null);
    const timeout  = setTimeout(runAIAnalysis, 3000);
    const interval = setInterval(runAIAnalysis, 60_000);
    return () => { clearTimeout(timeout); clearInterval(interval); };
  }, [selectedPatient, runAIAnalysis]);

  // Realtime alert subscription
  useEffect(() => {
    if (!selectedPatient) return;
    const channel = supabase
      .channel(`dashboard-alerts-${selectedPatient}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'alerts', filter: `patient_id=eq.${selectedPatient}` },
        (payload) => {
          const alert = payload.new as any;
          if (alert.severity === 'critical' || alert.severity === 'high') {
            toast.error(`🚨 ${alert.type === 'fall' ? 'Fall Detected' : 'Critical Alert'}`, { description: alert.message, duration: 10000 });
            setCriticalAlert(alert);
            setTimeout(() => setCriticalAlert(null), 15000);
          } else {
            toast.warning(`Alert: ${alert.type}`, { description: alert.message, duration: 6000 });
          }
          setRecentAlerts(prev => [alert, ...prev].slice(0, 5));
        }
      ).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedPatient]);

  const selectedName = patients.find(p => p.id === selectedPatient)?.name || '—';
  const clsDisplay   = classificationLabels[aiAnalysis?.classification || 'unknown'] || classificationLabels.unknown;

  const sourceLabel = aiSource.startsWith('lstm') ? '🧠 LSTM' : aiSource === 'llm_fallback' ? '🤖 LLM (fallback)' : aiSource === 'llm' ? '🤖 LLM' : '';

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Critical Alert Banner */}
      <AnimatePresence>
        {criticalAlert && (
          <motion.div
            initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
            className="rounded-2xl bg-destructive/15 border-2 border-destructive/40 p-3 md:p-4"
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-5 w-5 text-destructive shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs md:text-sm font-bold text-destructive">
                  {criticalAlert.type === 'fall' ? '🚨 Fall Detected' : '⚠️ Critical Alert'}
                </p>
                <p className="text-[10px] md:text-xs text-destructive/80 line-clamp-2">{criticalAlert.message}</p>
              </div>
              <Button variant="destructive" size="sm" className="rounded-xl shrink-0 text-xs" onClick={() => setCriticalAlert(null)}>Dismiss</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <HeartPulse className="h-5 w-5 text-primary" />
            <h1 className="text-lg md:text-2xl font-bold">Dashboard</h1>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-muted-foreground text-xs">Monitoring <span className="font-medium text-foreground">{selectedName}</span></p>
            {lastUpdate && (
              <span className="text-[10px] text-muted-foreground/50 flex items-center gap-1">
                <Clock className="h-2.5 w-2.5" />{lastUpdate.toLocaleTimeString()}
              </span>
            )}
          </div>
        </div>
        {patients.length > 0 && (
          <Select value={selectedPatient} onValueChange={setSelectedPatient}>
            <SelectTrigger className="w-full sm:w-[180px] rounded-xl h-9 text-xs">
              <SelectValue placeholder="Choose patient..." />
            </SelectTrigger>
            <SelectContent>
              {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Connection status bar */}
      {selectedPatient && (
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[10px] ${connected ? 'bg-green-500/10 border-green-500/20' : 'bg-muted/40 border-border/30'}`}>
          {connected ? <Wifi className="h-3 w-3 text-green-500" /> : <WifiOff className="h-3 w-3 text-muted-foreground" />}
          <span className={`font-medium ${connected ? 'text-green-600' : 'text-muted-foreground'}`}>{connected ? 'Streaming' : 'Offline'}</span>
          <div className="flex-1" />
          {aiLoading && <span className="flex items-center gap-1 text-primary"><Loader2 className="h-3 w-3 animate-spin" /> Analyzing…</span>}
          {sourceLabel && !aiLoading && <span className="text-muted-foreground">{sourceLabel}</span>}
        </div>
      )}

      {patients.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-16 text-center">
            <HeartPulse className="h-12 w-12 mx-auto mb-3 text-primary/20" />
            <p className="text-muted-foreground text-sm">No patients added yet.</p>
            <Link to="/patients" className="text-primary text-sm mt-2 inline-flex items-center gap-1 hover:underline">
              Add your first patient <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { icon: Footprints, label: 'Steps',  value: stats.footsteps,      sub: 'detected', color: 'text-blue-500' },
              { icon: Moon,       label: 'Rest',   value: `${stats.resting}%`,  sub: 'at rest',  color: 'text-purple-500' },
              { icon: TrendingDown,label:'Falls',  value: stats.falls,          sub: 'events',   color: 'text-orange-500' },
              { icon: Activity,   label: 'Max G',  value: stats.maxMag.toFixed(1), sub: 'm/s²', color: 'text-primary' },
            ].map((card, i) => (
              <motion.div key={card.label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}>
                <Card className="glass rounded-2xl">
                  <CardContent className="p-4">
                    <card.icon className={`h-4 w-4 ${card.color} mb-1`} />
                    <p className="text-xl font-bold">{card.value}</p>
                    <p className="text-[10px] text-muted-foreground">{card.label} · {card.sub}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          {/* AI Panel */}
          <Card className={`glass rounded-2xl ${aiAnalysis?.risk_level === 'critical' || aiAnalysis?.risk_level === 'high' ? 'border-destructive/40' : 'border-primary/20'}`}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Brain className="h-3.5 w-3.5 text-primary" />
                AI Clinical Assessment
                {aiLoading && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
                {sourceLabel && !aiLoading && (
                  <Badge variant="secondary" className="text-[9px] rounded-full ml-auto">{sourceLabel}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {aiAnalysis ? (
                <motion.div key={aiAnalysis.classification} initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} className="space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{clsDisplay.icon} {clsDisplay.label}</span>
                    {aiAnalysis.risk_level && (
                      <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${riskColors[aiAnalysis.risk_level] || riskColors.low}`}>
                        {aiAnalysis.risk_level.toUpperCase()}
                      </span>
                    )}
                    {aiAnalysis.confidence && (
                      <span className="text-[9px] text-muted-foreground ml-auto">{aiAnalysis.confidence}% confidence</span>
                    )}
                  </div>

                  {aiAnalysis.observations?.length > 0 && (
                    <div className="space-y-1 bg-muted/30 rounded-xl p-2.5">
                      <p className="text-[8px] uppercase tracking-wider text-muted-foreground font-semibold">Observations</p>
                      {aiAnalysis.observations.map((obs: string, i: number) => (
                        <p key={i} className="text-[10px] text-foreground/80 leading-relaxed">
                          <span className="text-muted-foreground mr-1">{i+1}.</span>{obs}
                        </p>
                      ))}
                    </div>
                  )}

                  {aiAnalysis.recommendations?.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[8px] uppercase tracking-wider text-primary/70 font-semibold">Recommendations</p>
                      {aiAnalysis.recommendations.map((rec: string, i: number) => (
                        <p key={i} className="text-[10px] text-primary/90 flex items-start gap-1.5">
                          <span className="mt-0.5">→</span><span>{rec}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </motion.div>
              ) : (
                <div className="py-6 text-center text-muted-foreground text-xs space-y-2">
                  <Brain className="h-8 w-8 mx-auto opacity-20" />
                  <p>AI analysis starting…</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Card className="glass rounded-2xl lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-primary" /> Sensor Magnitude Over Time
                </CardTitle>
              </CardHeader>
              <CardContent>
                {sensorChart.length > 0 ? (
                  <ResponsiveContainer width="100%" height={180}>
                    <AreaChart data={sensorChart}>
                      <defs>
                        <linearGradient id="gradMag" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                      <XAxis dataKey="time" tick={{ fontSize: 8 }} interval="preserveStartEnd" />
                      <YAxis tick={{ fontSize: 8 }} width={30} />
                      <Tooltip contentStyle={{ borderRadius: 12, fontSize: 10 }} />
                      <Area type="monotone" dataKey="magnitude" name="Accel" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#gradMag)" />
                      <Area type="monotone" dataKey="gyro"      name="Gyro"  stroke="hsl(var(--accent))" strokeWidth={1.5} fill="none" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[180px] flex items-center justify-center text-muted-foreground text-xs">
                    <div className="text-center"><Activity className="h-8 w-8 mx-auto opacity-20 mb-2" /><p>No data yet</p></div>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-3">
              {activityDist.length > 0 && (
                <Card className="glass rounded-2xl">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2"><Zap className="h-3.5 w-3.5" /> Activity</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={90}>
                      <BarChart data={activityDist} layout="vertical">
                        <XAxis type="number" tick={{ fontSize: 8 }} unit="%" />
                        <YAxis type="category" dataKey="activity" tick={{ fontSize: 9 }} width={50} />
                        <Tooltip contentStyle={{ borderRadius: 12, fontSize: 10 }} />
                        <Bar dataKey="value" fill="hsl(var(--primary))" radius={[0, 6, 6, 0]} barSize={12} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card className="glass rounded-2xl">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2"><Bell className="h-3.5 w-3.5 text-yellow-500" /> Alerts</CardTitle>
                    <Link to="/alerts" className="text-[10px] text-primary hover:underline flex items-center gap-0.5">All <ChevronRight className="h-3 w-3" /></Link>
                  </div>
                </CardHeader>
                <CardContent>
                  {recentAlerts.length > 0 ? (
                    <div className="space-y-1.5">
                      {recentAlerts.slice(0, 3).map((alert: any) => (
                        <div key={alert.id} className={`p-2 rounded-xl text-[10px] ${alert.severity === 'critical' ? 'bg-destructive/10 border border-destructive/20' : 'bg-muted/60'}`}>
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span>{alert.type === 'fall' ? '🚨' : '⚠️'}</span>
                            <Badge variant={alert.severity === 'critical' ? 'destructive' : 'secondary'} className="text-[9px] rounded-full">{alert.severity}</Badge>
                          </div>
                          <p className="text-muted-foreground line-clamp-1">{alert.message}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-3 text-center text-muted-foreground text-xs">✅ All clear</div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
