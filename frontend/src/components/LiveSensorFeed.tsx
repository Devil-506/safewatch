import { useEffect, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { Wifi, WifiOff } from "lucide-react";

interface LiveReading {
  id: number;
  magnitude: number;
  accelerometer_x: number;
  accelerometer_y: number;
  accelerometer_z: number;
  gyroscope_x: number;
  gyroscope_y: number;
  gyroscope_z: number;
  timestamp: string;
}

interface LiveSensorFeedProps {
  patientId: string;
  onNewReading?: (reading: LiveReading) => void;
  onStatusChange?: (status: { connected: boolean; hz: number; lastTimestamp: string | null }) => void;
}

const LiveSensorFeed = ({ patientId, onNewReading, onStatusChange }: LiveSensorFeedProps) => {
  const [connected, setConnected] = useState(false);
  const [latestReading, setLatestReading] = useState<LiveReading | null>(null);
  const [readingsPerSec, setReadingsPerSec] = useState(0);
  const countRef = useRef(0);
  const statusRef = useRef({ connected: false, hz: 0, lastTimestamp: null as string | null });

  useEffect(() => {
    if (!patientId) return;

    // Fetch latest reading immediately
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

    // Subscribe to realtime
    const channel = supabase
      .channel(`sensor-live-${patientId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "sensor_data",
          filter: `patient_id=eq.${patientId}`,
        },
        (payload) => {
          const reading = payload.new as LiveReading;
          setLatestReading(reading);
          onNewReading?.(reading);
          countRef.current++;
          statusRef.current.lastTimestamp = reading.timestamp;
        }
      )
      .subscribe((status) => {
        const isConnected = status === "SUBSCRIBED";
        setConnected(isConnected);
        statusRef.current.connected = isConnected;
      });

    // Throughput counter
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
          <span className="text-[10px] font-mono text-primary">
            {readingsPerSec} Hz
          </span>
        )}
      </div>

      {/* Live values */}
      {latestReading && (
        <AnimatePresence mode="wait">
          <motion.div
            key={latestReading.id}
            initial={{ opacity: 0.5 }}
            animate={{ opacity: 1 }}
            className="grid grid-cols-2 gap-2"
          >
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
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
};

export default LiveSensorFeed;
