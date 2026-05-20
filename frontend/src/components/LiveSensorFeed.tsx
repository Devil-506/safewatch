import { useEffect, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { Wifi, WifiOff, Heart, Activity, Droplets } from "lucide-react";

interface LiveReading {
  id: number;
  magnitude: number;
  accelerometer_x: number;
  accelerometer_y: number;
  accelerometer_z: number;
  gyroscope_x: number;
  gyroscope_y: number;
  gyroscope_z: number;
  heart_bpm: number | null;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  spo2: number | null;
  timestamp: string;
}

interface LiveSensorFeedProps {
  patientId: string;
  onNewReading?: (reading: LiveReading) => void;
  onStatusChange?: (status: { connected: boolean; hz: number; lastTimestamp: string | null }) => void;
}

function HeartbeatBar({ bpm }: { bpm: number }) {
  // Simple animated ECG-style indicator
  return (
    <motion.div
      className="flex items-center gap-1"
      animate={{ opacity: [1, 0.4, 1] }}
      transition={{ repeat: Infinity, duration: 60 / (bpm || 60), ease: "easeInOut" }}
    >
      <Heart className="h-3.5 w-3.5 fill-red-500 text-red-500" />
    </motion.div>
  );
}

const LiveSensorFeed = ({ patientId, onNewReading, onStatusChange }: LiveSensorFeedProps) => {
  const [connected, setConnected] = useState(false);
  const [latestReading, setLatestReading] = useState<LiveReading | null>(null);
  const [readingsPerSec, setReadingsPerSec] = useState(0);
  const countRef = useRef(0);
  const statusRef = useRef({ connected: false, hz: 0, lastTimestamp: null as string | null });

  useEffect(() => {
    if (!patientId) return;

    const fetchLatest = async () => {
      const { data } = await supabase
        .from("sensor_data")
        .select("*")
        .eq("patient_id", patientId)
        .order("timestamp", { ascending: false })
        .limit(1)
        .single();
      if (data) {
        setLatestReading(data as LiveReading);
        statusRef.current.lastTimestamp = data.timestamp;
      }
    };
    fetchLatest();

    const channel = supabase
      .channel(`sensor-live-${patientId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public",
        table: "sensor_data", filter: `patient_id=eq.${patientId}`,
      }, (payload) => {
        const reading = payload.new as LiveReading;
        setLatestReading(reading);
        onNewReading?.(reading);
        countRef.current++;
        statusRef.current.lastTimestamp = reading.timestamp;
      })
      .subscribe((status) => {
        const isConnected = status === "SUBSCRIBED";
        setConnected(isConnected);
        statusRef.current.connected = isConnected;
      });

    const interval = setInterval(() => {
      setReadingsPerSec(countRef.current);
      statusRef.current.hz = countRef.current;
      onStatusChange?.({ ...statusRef.current });
      countRef.current = 0;
    }, 1000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
    };
  }, [patientId]);

  const hrColor = (bpm: number | null) => {
    if (!bpm) return "text-muted-foreground";
    if (bpm < 50 || bpm > 120) return "text-destructive";
    if (bpm < 60 || bpm > 100) return "text-warning";
    return "text-green-500";
  };

  const spo2Color = (val: number | null) => {
    if (!val) return "text-muted-foreground";
    if (val < 90) return "text-destructive";
    if (val < 94) return "text-warning";
    return "text-blue-400";
  };

  const bpColor = (sbp: number | null) => {
    if (!sbp) return "text-muted-foreground";
    if (sbp > 160 || sbp < 90) return "text-destructive";
    if (sbp > 140) return "text-warning";
    return "text-purple-400";
  };

  return (
    <div className="space-y-3">
      {/* Connection status */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {connected ? (
            <motion.div
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ repeat: Infinity, duration: 2 }}
              className="flex items-center gap-1.5"
            >
              <div className="h-2 w-2 rounded-full bg-success" />
              <Wifi className="h-3.5 w-3.5 text-success" />
            </motion.div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-full bg-muted-foreground" />
              <WifiOff className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          )}
          <span className="text-[10px] font-medium text-muted-foreground">
            {connected ? "Live" : "Connecting..."}
          </span>
        </div>
        {readingsPerSec > 0 && (
          <span className="text-[10px] font-mono text-primary">{readingsPerSec} Hz</span>
        )}
      </div>

      {latestReading && (
        <AnimatePresence mode="wait">
          <motion.div
            key={latestReading.id}
            initial={{ opacity: 0.5 }}
            animate={{ opacity: 1 }}
            className="space-y-2"
          >
            {/* IMU row */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-primary/5 border border-primary/10 p-2 text-center">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Magnitude</p>
                <p className="text-lg font-bold text-primary">{latestReading.magnitude.toFixed(2)}</p>
                <p className="text-[8px] text-muted-foreground">m/s²</p>
              </div>
              <div className="rounded-lg bg-accent/5 border border-accent/10 p-2 text-center">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Rotation</p>
                <p className="text-lg font-bold text-accent">
                  {Math.sqrt(
                    latestReading.gyroscope_x ** 2 +
                    latestReading.gyroscope_y ** 2 +
                    latestReading.gyroscope_z ** 2
                  ).toFixed(2)}
                </p>
                <p className="text-[8px] text-muted-foreground">°/s</p>
              </div>
            </div>

            {/* Cardiac row */}
            <div className="grid grid-cols-3 gap-2">
              {/* Heart Rate */}
              <div className="rounded-lg bg-red-500/5 border border-red-500/20 p-2 text-center">
                <div className="flex items-center justify-center gap-1 mb-0.5">
                  {latestReading.heart_bpm ? (
                    <HeartbeatBar bpm={latestReading.heart_bpm} />
                  ) : (
                    <Heart className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  <p className="text-[9px] text-muted-foreground uppercase tracking-wider">HR</p>
                </div>
                <p className={`text-base font-bold ${hrColor(latestReading.heart_bpm)}`}>
                  {latestReading.heart_bpm ? latestReading.heart_bpm.toFixed(0) : "--"}
                </p>
                <p className="text-[8px] text-muted-foreground">BPM</p>
              </div>

              {/* Blood Pressure */}
              <div className="rounded-lg bg-purple-500/5 border border-purple-500/20 p-2 text-center">
                <div className="flex items-center justify-center gap-1 mb-0.5">
                  <Activity className="h-3 w-3 text-muted-foreground" />
                  <p className="text-[9px] text-muted-foreground uppercase tracking-wider">BP</p>
                </div>
                <p className={`text-[11px] font-bold ${bpColor(latestReading.systolic_bp)}`}>
                  {latestReading.systolic_bp
                    ? `${latestReading.systolic_bp.toFixed(0)}/${latestReading.diastolic_bp?.toFixed(0)}`
                    : "--/--"}
                </p>
                <p className="text-[8px] text-muted-foreground">mmHg</p>
              </div>

              {/* SpO2 */}
              <div className="rounded-lg bg-blue-500/5 border border-blue-500/20 p-2 text-center">
                <div className="flex items-center justify-center gap-1 mb-0.5">
                  <Droplets className="h-3 w-3 text-muted-foreground" />
                  <p className="text-[9px] text-muted-foreground uppercase tracking-wider">SpO2</p>
                </div>
                <p className={`text-base font-bold ${spo2Color(latestReading.spo2)}`}>
                  {latestReading.spo2 ? latestReading.spo2.toFixed(0) : "--"}
                </p>
                <p className="text-[8px] text-muted-foreground">%</p>
              </div>
            </div>

            {/* Cardiac warning banners */}
            {latestReading.heart_bpm && (latestReading.heart_bpm < 50 || latestReading.heart_bpm > 120) && (
              <div className="rounded bg-destructive/10 border border-destructive/30 px-2 py-1 text-[10px] text-destructive font-medium text-center">
                ⚠ Abnormal HR: {latestReading.heart_bpm.toFixed(0)} BPM
              </div>
            )}
            {latestReading.spo2 && latestReading.spo2 < 94 && (
              <div className="rounded bg-destructive/10 border border-destructive/30 px-2 py-1 text-[10px] text-destructive font-medium text-center">
                ⚠ Low SpO2: {latestReading.spo2.toFixed(0)}%
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
};

export default LiveSensorFeed;
