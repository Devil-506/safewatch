import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Bell, Check, AlertTriangle, ShieldAlert, Activity, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

interface AlertItem {
  id: string;
  type: string;
  severity: string;
  message: string;
  acknowledged: boolean;
  created_at: string;
  patient_id: string;
  patient_name?: string;
}

const severityIcon = (severity: string) => {
  if (severity === "critical") return <ShieldAlert className="h-3.5 w-3.5 text-destructive" />;
  if (severity === "high") return <AlertTriangle className="h-3.5 w-3.5 text-destructive" />;
  return <Activity className="h-3.5 w-3.5 text-warning" />;
};

const severityBg = (severity: string, acknowledged: boolean) => {
  if (acknowledged) return "bg-muted/30";
  if (severity === "critical") return "bg-destructive/8 border-destructive/20";
  if (severity === "high") return "bg-destructive/5 border-destructive/15";
  return "bg-warning/5 border-warning/15";
};

const timeAgo = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

const NotificationCenter = () => {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [open, setOpen] = useState(false);

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  const fetchAlerts = useCallback(async () => {
    if (!user) return;
    // Get caregiver's patient IDs first
    const { data: patients } = await supabase
      .from("patients")
      .select("id, name")
      .eq("caregiver_id", user.id);

    if (!patients || patients.length === 0) {
      setAlerts([]);
      return;
    }

    const patientIds = patients.map((p) => p.id);
    const patientMap = Object.fromEntries(patients.map((p) => [p.id, p.name]));

    const { data } = await supabase
      .from("alerts")
      .select("*")
      .in("patient_id", patientIds)
      .order("created_at", { ascending: false })
      .limit(30);

    if (data) {
      setAlerts(
        data.map((a) => ({
          ...a,
          patient_name: patientMap[a.patient_id] || "Unknown",
        }))
      );
    }
  }, [user]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // Realtime subscription for new alerts
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel("notification-center")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "alerts" },
        () => {
          fetchAlerts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, fetchAlerts]);

  const markAsRead = async (alertId: string) => {
    await supabase.from("alerts").update({ acknowledged: true }).eq("id", alertId);
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
  };

  const markAllRead = async () => {
    const unreadIds = alerts.filter((a) => !a.acknowledged).map((a) => a.id);
    if (unreadIds.length === 0) return;
    await supabase.from("alerts").update({ acknowledged: true }).in("id", unreadIds);
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative rounded-xl h-9 w-9 p-0"
        >
          <Bell className="h-4 w-4" />
          <AnimatePresence>
            {unreadCount > 0 && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center"
              >
                {unreadCount > 99 ? "99+" : unreadCount}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[340px] sm:w-[380px] p-0 rounded-2xl border border-border/60 shadow-xl bg-card/95 backdrop-blur-xl"
        sideOffset={8}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/40">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">Notifications</span>
            {unreadCount > 0 && (
              <Badge variant="destructive" className="text-[9px] rounded-full h-4 px-1.5">
                {unreadCount}
              </Badge>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-[10px] h-6 px-2 text-primary hover:text-primary"
              onClick={markAllRead}
            >
              <Check className="h-3 w-3 mr-1" /> Mark all read
            </Button>
          )}
        </div>

        {/* List */}
        <ScrollArea className="max-h-[360px]">
          {alerts.length === 0 ? (
            <div className="py-12 text-center">
              <Bell className="h-8 w-8 mx-auto text-muted-foreground/20 mb-2" />
              <p className="text-xs text-muted-foreground">No notifications yet</p>
            </div>
          ) : (
            <div className="p-1.5 space-y-1">
              {alerts.map((alert) => (
                <motion.div
                  key={alert.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={cn(
                    "flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer group",
                    severityBg(alert.severity, alert.acknowledged),
                    alert.acknowledged && "opacity-60"
                  )}
                  onClick={() => !alert.acknowledged && markAsRead(alert.id)}
                >
                  <div className="mt-0.5 shrink-0">{severityIcon(alert.severity)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[10px] font-semibold text-foreground">
                        {alert.patient_name}
                      </span>
                      <Badge
                        variant={alert.severity === "critical" || alert.severity === "high" ? "destructive" : "secondary"}
                        className="text-[8px] rounded-full h-3.5 px-1"
                      >
                        {alert.severity}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-foreground/70 line-clamp-2 leading-relaxed">
                      {alert.message}
                    </p>
                    <span className="text-[9px] text-muted-foreground mt-0.5 block">
                      {timeAgo(alert.created_at)}
                    </span>
                  </div>
                  {!alert.acknowledged && (
                    <div className="h-2 w-2 rounded-full bg-primary mt-1.5 shrink-0 animate-pulse" />
                  )}
                </motion.div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
};

export default NotificationCenter;
