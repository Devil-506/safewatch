import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";

interface ActivitySegment {
  activity: string;
  startTime: string;
  endTime: string;
  confidence: number;
  magnitude: number;
}

interface ActivityTimelineProps {
  sensorData: Array<{
    magnitude: number;
    timestamp: string;
    accelerometer_x: number;
    accelerometer_y: number;
    accelerometer_z: number;
  }>;
}

function classifyActivity(magnitude: number): { label: string; color: string; emoji: string } {
  if (magnitude > 25) return { label: "Fall", color: "bg-destructive", emoji: "🚨" };
  if (magnitude > 18) return { label: "Running", color: "bg-warning", emoji: "🏃" };
  if (magnitude > 12) return { label: "Walking", color: "bg-accent", emoji: "🚶" };
  if (magnitude > 10.5) return { label: "Standing", color: "bg-sky", emoji: "🧍" };
  return { label: "Resting", color: "bg-lavender", emoji: "😴" };
}

function buildSegments(data: ActivityTimelineProps["sensorData"]): ActivitySegment[] {
  if (data.length === 0) return [];

  const segments: ActivitySegment[] = [];
  let currentActivity = classifyActivity(data[0].magnitude).label;
  let startIdx = 0;
  let magnitudes: number[] = [data[0].magnitude];

  for (let i = 1; i < data.length; i++) {
    const act = classifyActivity(data[i].magnitude).label;
    if (act !== currentActivity || i === data.length - 1) {
      if (i === data.length - 1) magnitudes.push(data[i].magnitude);
      const avgMag = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
      segments.push({
        activity: currentActivity,
        startTime: data[startIdx].timestamp,
        endTime: data[i - 1].timestamp,
        confidence: Math.min(98, 70 + magnitudes.length * 2),
        magnitude: avgMag,
      });
      currentActivity = act;
      startIdx = i;
      magnitudes = [data[i].magnitude];
    } else {
      magnitudes.push(data[i].magnitude);
    }
  }

  return segments.slice(0, 12);
}

const activityMeta: Record<string, { color: string; barColor: string; emoji: string }> = {
  Fall: { color: "text-destructive", barColor: "bg-destructive", emoji: "🚨" },
  Running: { color: "text-warning", barColor: "bg-warning", emoji: "🏃" },
  Walking: { color: "text-accent", barColor: "bg-accent", emoji: "🚶" },
  Standing: { color: "text-sky", barColor: "bg-sky", emoji: "🧍" },
  Resting: { color: "text-lavender", barColor: "bg-lavender", emoji: "😴" },
};

const ActivityTimeline = ({ sensorData }: ActivityTimelineProps) => {
  const segments = buildSegments(sensorData);

  if (segments.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-muted-foreground">
        No activity data to classify yet
      </div>
    );
  }

  const totalDuration = segments.length;

  return (
    <div className="space-y-3">
      {/* Continuous bar */}
      <div className="flex rounded-full overflow-hidden h-3 bg-muted/50">
        {segments.map((seg, i) => {
          const meta = activityMeta[seg.activity] || activityMeta.Resting;
          const widthPercent = Math.max(4, (1 / totalDuration) * 100);
          return (
            <motion.div
              key={i}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: i * 0.05, duration: 0.3 }}
              className={`${meta.barColor} origin-left`}
              style={{ width: `${widthPercent}%` }}
              title={`${seg.activity} (${seg.confidence}%)`}
            />
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-2">
        {Object.entries(activityMeta).map(([name, meta]) => {
          const count = segments.filter(s => s.activity === name).length;
          if (count === 0) return null;
          return (
            <div key={name} className="flex items-center gap-1.5">
              <div className={`h-2.5 w-2.5 rounded-full ${meta.barColor}`} />
              <span className="text-[10px] text-muted-foreground">
                {meta.emoji} {name} ({count})
              </span>
            </div>
          );
        })}
      </div>

      {/* Segment list */}
      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {segments.map((seg, i) => {
          const meta = activityMeta[seg.activity] || activityMeta.Resting;
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
              className="flex items-center gap-2 p-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
            >
              <div className={`h-2 w-2 rounded-full ${meta.barColor} shrink-0`} />
              <span className="text-[11px] font-medium flex-1">{meta.emoji} {seg.activity}</span>
              <Badge variant="outline" className="text-[9px] rounded-full px-1.5 py-0">
                {seg.confidence}%
              </Badge>
              <span className="text-[9px] text-muted-foreground shrink-0">
                {new Date(seg.startTime).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};

export default ActivityTimeline;
