import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users, Activity, Bell, Cpu, TrendingUp, ShieldCheck,
  AlertTriangle, UserCheck, Brain, Zap, Bot, ToggleLeft,
  CheckCircle2, Loader2, RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { toast } from "sonner";

type AIMode = "lstm" | "llm" | "auto";

const COLORS = ["hsl(var(--primary))", "hsl(var(--accent))", "hsl(var(--warning))", "hsl(var(--destructive))"];

const AI_MODE_INFO: Record<AIMode, { label: string; desc: string; color: string; icon: any }> = {
  lstm: {
    label: "LSTM Model",
    desc: "Uses the trained BiLSTM neural network. Fast, offline-capable, zero API cost.",
    color: "bg-sky/10 border-sky/30 text-sky",
    icon: Brain,
  },
  llm: {
    label: "LLM (GPT / Gemini)",
    desc: "Uses a large language model for rich clinical analysis. Requires internet & API credits.",
    color: "bg-lavender/10 border-lavender/30 text-lavender",
    icon: Bot,
  },
  auto: {
    label: "Auto (LSTM → LLM)",
    desc: "Tries LSTM first. Falls back to LLM if ML service is unavailable. Recommended.",
    color: "bg-mint/10 border-mint/30 text-mint",
    icon: Zap,
  },
};

const AdminDashboard = () => {
  const [stats, setStats]               = useState<any>(null);
  const [loading, setLoading]           = useState(true);
  const [aiMode, setAiMode]             = useState<AIMode>("auto");
  const [aiModeLoading, setAiModeLoading] = useState(false);
  const [patientOverrides, setPatientOverrides] = useState<Record<string,string>>({});
  const [refreshing, setRefreshing]     = useState(false);

  const getToken = async () => {
    const adminSessRes = await supabase.auth.getSession(); const session = adminSessRes.data.session;
    return session?.access_token;
  };

  const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

  const loadData = async () => {
    try {
      const token = await getToken();
      const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };

      const [statsRes, aiRes] = await Promise.all([
        fetch(`${API}/api/admin/stats`, { headers }),
        fetch(`${API}/api/admin/ai-mode`, { headers }),
      ]);

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        const days: Record<string, number> = {};
        const now = new Date();
        for (let i = 6; i >= 0; i--) {
          const d = new Date(now);
          d.setDate(d.getDate() - i);
          const key = d.toLocaleDateString("en", { weekday: "short" });
          days[key] = 0;
        }
        (statsData.userGrowth || []).forEach((p: any) => {
          const key = new Date(p.created_at).toLocaleDateString("en", { weekday: "short" });
          if (key in days) days[key]++;
        });
        setStats({ ...statsData, userGrowthChart: Object.entries(days).map(([day, count]) => ({ day, count })) });
      }

      if (aiRes.ok) {
        const aiData = await aiRes.json();
        setAiMode((aiData.global_mode as AIMode) || "auto");
        setPatientOverrides(aiData.patient_overrides || {});
      }
    } catch (err: any) {
      toast.error("Failed to load admin data: " + err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleAIModeChange = async (newMode: AIMode) => {
    setAiModeLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API}/api/admin/ai-mode`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ mode: newMode }),
      });
      if (!res.ok) throw new Error("Failed to update AI mode");
      setAiMode(newMode);
      toast.success(`AI mode switched to "${AI_MODE_INFO[newMode].label}"`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAiModeLoading(false);
    }
  };

  const handleRefresh = () => { setRefreshing(true); loadData(); };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Activity className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!stats) return null;

  const roleData = [
    { name: "Admins", value: stats.admins || 0 },
    { name: "Caregivers", value: stats.caregivers || 0 },
  ];

  const statCards = [
    { label: "Total Users", value: stats.totalUsers, icon: Users, color: "text-primary" },
    { label: "Total Patients", value: stats.totalPatients, icon: UserCheck, color: "text-accent" },
    { label: "Active Devices", value: `${stats.activeDevices}/${stats.totalDevices}`, icon: Cpu, color: "text-mint" },
    { label: "Unread Alerts", value: stats.unacknowledgedAlerts, icon: AlertTriangle, color: "text-destructive" },
  ];

  const currentModeInfo = AI_MODE_INFO[aiMode];

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <h1 className="text-lg md:text-2xl font-bold">Admin Control Panel</h1>
              <Badge className="text-[9px] rounded-full bg-primary/10 text-primary border-0">Backend-secured</Badge>
            </div>
            <p className="text-xs text-muted-foreground">Full system control — manage AI engine, users, and monitoring.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={handleRefresh} disabled={refreshing} className="rounded-xl">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </motion.div>

      {/* ── AI MODE SWITCHER ─────────────────────────────────────── */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
        <Card className="glass rounded-2xl border-primary/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <ToggleLeft className="h-4 w-4 text-primary" />
              AI Analysis Engine
              {aiModeLoading && <Loader2 className="h-3 w-3 animate-spin text-primary ml-1" />}
            </CardTitle>
            <CardDescription className="text-xs">
              Choose which AI engine powers patient anomaly detection. Changes apply globally in real-time.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Mode cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(Object.entries(AI_MODE_INFO) as [AIMode, typeof AI_MODE_INFO[AIMode]][]).map(([mode, info]) => {
                const Icon = info.icon;
                const isActive = aiMode === mode;
                return (
                  <motion.button
                    key={mode}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => handleAIModeChange(mode)}
                    disabled={aiModeLoading}
                    className={`relative text-left p-4 rounded-2xl border-2 transition-all duration-200 ${
                      isActive
                        ? `${info.color} border-current shadow-sm`
                        : "bg-muted/30 border-border/40 hover:border-border hover:bg-muted/50"
                    }`}
                  >
                    {isActive && (
                      <CheckCircle2 className="absolute top-3 right-3 h-4 w-4 text-current opacity-70" />
                    )}
                    <Icon className={`h-5 w-5 mb-2 ${isActive ? "text-current" : "text-muted-foreground"}`} />
                    <p className={`text-sm font-semibold mb-1 ${isActive ? "text-current" : "text-foreground"}`}>
                      {info.label}
                    </p>
                    <p className="text-[10px] text-muted-foreground leading-relaxed">{info.desc}</p>
                  </motion.button>
                );
              })}
            </div>

            {/* Active status bar */}
            <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${currentModeInfo.color}`}>
              <currentModeInfo.icon className="h-4 w-4 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold">Active: {currentModeInfo.label}</p>
                <p className="text-[10px] opacity-70">{currentModeInfo.desc}</p>
              </div>
              <Badge className="text-[9px] rounded-full border-current bg-transparent shrink-0">LIVE</Badge>
            </div>

            {/* Patient overrides */}
            {Object.keys(patientOverrides).length > 0 && (
              <div className="mt-2">
                <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Per-patient overrides</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(patientOverrides).map(([pid, m]) => (
                    <Badge key={pid} variant="secondary" className="text-[9px] rounded-full">
                      Patient …{pid.slice(-6)}: {m}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card className="glass rounded-2xl">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-muted flex items-center justify-center">
                  <s.icon className={`h-5 w-5 ${s.color}`} />
                </div>
                <div>
                  <p className="text-xl font-bold">{s.value}</p>
                  <p className="text-[10px] text-muted-foreground">{s.label}</p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="glass rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" /> User Registrations (7d)
            </CardTitle>
          </CardHeader>
          <CardContent className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.userGrowthChart}>
                <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 12 }} />
                <Bar dataKey="count" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="glass rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" /> Role Distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="h-48 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={roleData} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}>
                  {roleData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent alerts */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Bell className="h-4 w-4 text-destructive" /> Latest System Alerts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(stats.recentAlerts || []).length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">No alerts in the system</p>
          ) : (
            (stats.recentAlerts || []).map((alert: any) => (
              <div key={alert.id} className="flex items-center gap-3 p-2 rounded-xl bg-muted/30">
                <div className={`h-2 w-2 rounded-full ${
                  alert.severity === "high" || alert.severity === "critical" ? "bg-destructive" :
                  alert.severity === "medium" ? "bg-warning" : "bg-success"
                }`} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{alert.message}</p>
                  <p className="text-[9px] text-muted-foreground">
                    {alert.patients?.name || "Unknown"} · {new Date(alert.created_at).toLocaleString()}
                  </p>
                </div>
                <Badge variant={alert.acknowledged ? "secondary" : "destructive"} className="text-[8px] h-4 rounded-full">
                  {alert.acknowledged ? "Ack" : "New"}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminDashboard;
