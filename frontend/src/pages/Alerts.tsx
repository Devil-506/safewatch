import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Check, Bell, Brain, Activity, ShieldAlert, TrendingUp, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface AnalysisResult {
  patient_name: string;
  analysis: {
    classification?: string;
    risk_level?: string;
    observations?: string[];
    recommendations?: string[];
  };
  stats?: {
    samples: number;
    avgMag: number;
    stdDev: number;
  };
  timestamp: string;
}

const AUTO_ANALYSIS_INTERVAL = 60_000; // every 60 seconds

const Alerts = () => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [analysisResults, setAnalysisResults] = useState<AnalysisResult[]>([]);
  const [isAutoAnalyzing, setIsAutoAnalyzing] = useState(false);
  const analysisRunning = useRef(false);

  const fetchAlerts = async () => {
    const { data } = await supabase
      .from("alerts")
      .select("*, patients(name)")
      .order("created_at", { ascending: false });
    setAlerts(data || []);
  };

  const fetchPatients = async () => {
    const { data } = await supabase.from("patients").select("id, name");
    setPatients(data || []);
    return data || [];
  };

  const runAutoAnalysis = useCallback(async (patientList?: any[]) => {
    const list = patientList || patients;
    if (list.length === 0 || analysisRunning.current) return;

    analysisRunning.current = true;
    setIsAutoAnalyzing(true);

    for (const patient of list) {
      try {
        const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
        const sessRes = await supabase.auth.getSession();
        const tok = sessRes.data.session?.access_token;
        const fetchRes = await fetch(`${API_URL}/api/analysis/anomaly`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
          },
          body: JSON.stringify({ patient_id: patient.id, window_minutes: 10 }),
        });
        if (!fetchRes.ok) throw new Error("Analysis failed");
        const data = await fetchRes.json();
        const error = null;

        if (data?.analysis && data.analysis.classification !== "unknown") {
          const result: AnalysisResult = {
            patient_name: patient.name,
            analysis: data.analysis,
            stats: data.stats,
            timestamp: new Date().toISOString(),
          };

          setAnalysisResults(prev => [result, ...prev].slice(0, 10));

          // Toast notification for important findings
          const risk = data.analysis.risk_level;
          if (risk === "high" || risk === "critical") {
            toast.error(`⚠️ ${patient.name}: ${data.analysis.classification}`, {
              description: data.analysis.observations?.[0] || "High risk detected",
              duration: 8000,
            });
          } else if (risk === "medium") {
            toast.warning(`${patient.name}: ${data.analysis.classification}`, {
              description: data.analysis.observations?.[0],
              duration: 5000,
            });
          }
        }
      } catch (e: any) {
        if (e.message?.includes("Rate limited") || e.message?.includes("429")) {
          toast.error("Analysis paused — rate limited, will retry shortly");
          break;
        }
        if (e.message?.includes("402") || e.message?.includes("credits")) {
          toast.error("AI credits exhausted");
          break;
        }
        console.error(`Analysis failed for ${patient.name}:`, e);
      }
    }

    await fetchAlerts();
    setIsAutoAnalyzing(false);
    analysisRunning.current = false;
  }, [patients]);

  useEffect(() => {
    const init = async () => {
      const list = await fetchPatients();
      await fetchAlerts();
      // Run first analysis immediately
      if (list.length > 0) {
        setTimeout(() => runAutoAnalysis(list), 2000);
      }
    };
    init();
  }, []);

  // Auto-analysis interval
  useEffect(() => {
    if (patients.length === 0) return;
    const interval = setInterval(() => runAutoAnalysis(), AUTO_ANALYSIS_INTERVAL);
    return () => clearInterval(interval);
  }, [patients, runAutoAnalysis]);

  // Poll alerts
  useEffect(() => {
    const interval = setInterval(fetchAlerts, 8000);
    return () => clearInterval(interval);
  }, []);

  const acknowledge = async (id: string) => {
    const { error } = await supabase.from("alerts").update({ acknowledged: true }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Alert acknowledged");
    fetchAlerts();
  };

  const severityColor = (s: string) => {
    if (s === "critical" || s === "high") return "destructive" as const;
    return "secondary" as const;
  };

  const riskBadgeVariant = (level?: string) => {
    if (level === "critical" || level === "high") return "destructive" as const;
    if (level === "medium") return "outline" as const;
    return "secondary" as const;
  };

  const typeIcon = (type: string) => {
    if (type === "fall") return <ShieldAlert className="h-5 w-5 text-destructive" />;
    if (type === "anomaly") return <Activity className="h-5 w-5 text-warning" />;
    return <Bell className="h-5 w-5 text-muted-foreground" />;
  };

  const unacknowledged = alerts.filter((a) => !a.acknowledged);
  const acknowledged = alerts.filter((a) => a.acknowledged);

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-2xl font-bold">Alerts & AI Analysis</h1>
          <p className="text-muted-foreground text-xs md:text-sm">AI continuously monitors movement data</p>
        </div>
        {isAutoAnalyzing && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            <span className="text-xs font-medium text-primary">Analyzing...</span>
          </motion.div>
        )}
      </div>

      {/* AI Analysis Feed */}
      {analysisResults.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Brain className="h-4 w-4 text-primary" />
            Recent AI Insights
          </h2>
          <AnimatePresence mode="popLayout">
            {analysisResults.slice(0, 3).map((result, idx) => (
              <motion.div
                key={result.timestamp + result.patient_name}
                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.3, delay: idx * 0.05 }}
              >
                <Card className="glass border-primary/15">
                  <CardContent className="py-3 px-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className="text-xs font-semibold">{result.patient_name}</span>
                          {result.analysis.classification && (
                            <Badge variant="outline" className="rounded-lg text-[10px]">
                              {result.analysis.classification}
                            </Badge>
                          )}
                          {result.analysis.risk_level && (
                            <Badge variant={riskBadgeVariant(result.analysis.risk_level)} className="rounded-lg text-[10px]">
                              {result.analysis.risk_level}
                            </Badge>
                          )}
                        </div>
                        {result.analysis.observations && result.analysis.observations.length > 0 && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {result.analysis.observations[0]}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] text-muted-foreground/60 shrink-0">
                        {new Date(result.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    {result.stats && (
                      <div className="flex gap-3 mt-2 pt-2 border-t border-border/30">
                        <span className="text-[10px] text-muted-foreground">Samples: {result.stats.samples}</span>
                        <span className="text-[10px] text-muted-foreground">Avg: {result.stats.avgMag?.toFixed(1)}</span>
                        <span className="text-[10px] text-muted-foreground">σ: {result.stats.stdDev?.toFixed(2)}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Active Alerts */}
      {unacknowledged.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-destructive flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> Active Alerts ({unacknowledged.length})
          </h2>
          <AnimatePresence>
            {unacknowledged.map((alert, idx) => (
              <motion.div
                key={alert.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
              >
                <Card className="glass border-destructive/30">
                  <CardContent className="py-4">
                    <div className="flex items-start gap-3">
                      {typeIcon(alert.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <Badge variant={severityColor(alert.severity)} className="text-xs">{alert.severity}</Badge>
                          <Badge variant="outline" className="text-xs">{alert.type}</Badge>
                          <span className="text-xs text-muted-foreground">{alert.patients?.name}</span>
                        </div>
                        <p className="text-sm">{alert.message}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(alert.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" className="rounded-xl" onClick={() => acknowledge(alert.id)}>
                        <Check className="h-3 w-3 mr-1" /> Ack
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* History */}
      {acknowledged.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">History ({acknowledged.length})</h2>
          {acknowledged.map((alert) => (
            <Card key={alert.id} className="glass opacity-60">
              <CardContent className="py-3">
                <div className="flex items-start gap-3">
                  {typeIcon(alert.type)}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <Badge variant="secondary" className="text-xs">{alert.severity}</Badge>
                      <Badge variant="outline" className="text-xs">{alert.type}</Badge>
                      <span className="text-xs text-muted-foreground">{alert.patients?.name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{alert.message}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {new Date(alert.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Empty state */}
      {alerts.length === 0 && analysisResults.length === 0 && (
        <Card className="glass">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-3 opacity-40" />
            <p>No alerts yet. AI analysis runs automatically every minute.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default Alerts;
