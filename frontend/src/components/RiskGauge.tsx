import { motion } from "framer-motion";
import { Activity } from "lucide-react";

interface RiskGaugeProps {
  riskLevel: string;
  stdDev: number;
  maxMag: number;
  falls: number;
}

function computeRiskPercent(riskLevel: string, stdDev: number, maxMag: number, falls: number): number {
  // Map raw metrics to a 0-100 risk percentage
  if (falls > 2) return Math.min(95, 75 + falls * 4);
  if (falls > 0) return Math.min(85, 60 + falls * 10);
  
  let score = 0;
  // StdDev contribution (0-40)
  score += Math.min(40, (stdDev / 8) * 40);
  // MaxMag contribution (0-40)
  score += Math.min(40, Math.max(0, (maxMag - 9.8) / 25) * 40);
  // Base from level
  if (riskLevel === "high") score = Math.max(score, 65);
  else if (riskLevel === "medium") score = Math.max(score, 35);
  else score = Math.max(score, 8);

  return Math.round(Math.min(100, Math.max(0, score)));
}

function getRiskColor(percent: number) {
  if (percent >= 65) return { stroke: "hsl(var(--destructive))", text: "text-destructive", bg: "bg-destructive/10", label: "High Risk" };
  if (percent >= 35) return { stroke: "hsl(var(--warning))", text: "text-warning", bg: "bg-warning/10", label: "Moderate" };
  return { stroke: "hsl(var(--success))", text: "text-success", bg: "bg-success/10", label: "Low Risk" };
}

const RiskGauge = ({ riskLevel, stdDev, maxMag, falls }: RiskGaugeProps) => {
  const percent = computeRiskPercent(riskLevel, stdDev, maxMag, falls);
  const risk = getRiskColor(percent);
  
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  return (
    <div className={`stat-card ${risk.bg} rounded-2xl border border-border/30 flex flex-col items-center justify-center gap-1`}>
      <div className="flex items-center justify-between w-full mb-1">
        <Activity className={`h-4 w-4 ${risk.text}`} />
        <span className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider">Risk</span>
      </div>
      
      <div className="relative w-20 h-20 md:w-28 md:h-28">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          {/* Background track */}
          <circle
            cx="60" cy="60" r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth="10"
            strokeLinecap="round"
          />
          {/* Animated progress arc */}
          <motion.circle
            cx="60" cy="60" r={radius}
            fill="none"
            stroke={risk.stroke}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 1.2, ease: "easeOut" }}
          />
        </svg>
        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span
            className={`text-lg md:text-2xl font-bold ${risk.text}`}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.4, duration: 0.5 }}
          >
            {percent}%
          </motion.span>
        </div>
      </div>
      
      <motion.p
        className={`text-xs font-semibold ${risk.text}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
      >
        {risk.label}
      </motion.p>
    </div>
  );
};

export { RiskGauge, computeRiskPercent };
export default RiskGauge;
