import { useEffect, useRef, useState } from "react";

interface SensorCube3DProps {
  accelX: number; accelY: number; accelZ: number;
  gyroX: number;  gyroY: number;  gyroZ: number;
}

const SensorCube3D = ({ accelX, accelY, accelZ, gyroX, gyroY, gyroZ }: SensorCube3DProps) => {
  // ── Complementary filter: gyro integration + accel correction ──
  const rotRef  = useRef({ x: 15, y: -20, z: 0 });
  const lastRef = useRef<number | null>(null);
  const [rot, setRot] = useState({ x: 15, y: -20, z: 0 });

  useEffect(() => {
    const now = performance.now();
    const dt  = lastRef.current ? Math.min((now - lastRef.current) / 1000, 0.1) : 0.016;
    lastRef.current = now;

    // MPU6050 raw → °/s (±250°/s FS: divide by 131)
    const GYRO_SCALE = 131;
    rotRef.current.x += (gyroX / GYRO_SCALE) * dt;
    rotRef.current.y += (gyroY / GYRO_SCALE) * dt;
    rotRef.current.z += (gyroZ / GYRO_SCALE) * dt;

    // Accel-derived absolute tilt angles
    const aRoll  = Math.atan2(accelY, accelZ) * (180 / Math.PI);
    const aPitch = Math.atan2(-accelX, Math.sqrt(accelY ** 2 + accelZ ** 2)) * (180 / Math.PI);

    // Fuse: 96% gyro (smooth) + 4% accel (drift-free)
    const ALPHA = 0.96;
    rotRef.current.x = ALPHA * rotRef.current.x + (1 - ALPHA) * aRoll;
    rotRef.current.y = ALPHA * rotRef.current.y + (1 - ALPHA) * aPitch;

    setRot({ ...rotRef.current });
  }, [accelX, accelY, accelZ, gyroX, gyroY, gyroZ]);

  const magnitude = Math.sqrt(accelX ** 2 + accelY ** 2 + accelZ ** 2);
  const gyroMag   = Math.sqrt(gyroX  ** 2 + gyroY  ** 2 + gyroZ  ** 2);

  const getColor = () => {
    if (magnitude > 25) return { base: "hsl(var(--destructive))", glow: "hsl(var(--destructive) / 0.4)" };
    if (magnitude > 15) return { base: "hsl(var(--warning))",     glow: "hsl(var(--warning) / 0.4)"     };
    return                     { base: "hsl(var(--primary))",     glow: "hsl(var(--primary) / 0.3)"     };
  };
  const c = getColor();

  const face = (transform: string, alpha = "15", extra: React.CSSProperties = {}): React.CSSProperties => ({
    position: "absolute", width: 100, height: 100, left: 20, top: 20,
    transform, borderRadius: 14,
    border: `1.5px solid ${c.base}55`,
    background: `${c.base}${alpha}`,
    transition: "background 0.3s",
    ...extra,
  });

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Cube */}
      <div style={{ perspective: "600px", width: 140, height: 140, position: "relative" }}>
        <div style={{
          position: "absolute", inset: 0,
          transformStyle: "preserve-3d",
          transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg) rotateZ(${rot.z * 0.25}deg)`,
          transition: "transform 0.08s linear",
        }}>
          {/* Front */}
          <div style={face("translateZ(50px)", "20", { boxShadow: `0 0 24px ${c.glow}`, display: "flex", alignItems: "center", justifyContent: "center" })}>
            <div className="text-center" style={{ color: c.base }}>
              <p style={{ fontSize: 22, fontWeight: 700, lineHeight: 1 }}>{magnitude.toFixed(1)}</p>
              <p style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>m/s²</p>
            </div>
          </div>
          {/* Back */}
          <div style={face("rotateY(180deg) translateZ(50px)", "08")} />
          {/* Right — gyro */}
          <div style={{ ...face("rotateY(90deg) translateZ(50px)", "12"), display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div className="text-center" style={{ color: c.base }}>
              <p style={{ fontSize: 13, fontWeight: 700 }}>{(gyroMag / 131).toFixed(1)}°/s</p>
              <p style={{ fontSize: 9, opacity: 0.6 }}>Gyro</p>
            </div>
          </div>
          {/* Left */}
          <div style={face("rotateY(-90deg) translateZ(50px)", "08")} />
          {/* Top */}
          <div style={face("rotateX(90deg) translateZ(50px)", "06")} />
          {/* Bottom */}
          <div style={face("rotateX(-90deg) translateZ(50px)", "06")} />
        </div>
      </div>

      {/* Accelerometer values */}
      <div className="grid grid-cols-3 gap-1.5 w-full">
        {(["X","Y","Z"] as const).map((a, i) => {
          const val = [accelX, accelY, accelZ][i];
          return (
            <div key={a} className="rounded-lg bg-muted/50 p-1.5 text-center">
              <p className="text-[9px] text-muted-foreground">Acc{a}</p>
              <p className="text-[11px] font-bold font-mono">{val.toFixed(0)}</p>
            </div>
          );
        })}
      </div>

      {/* Gyroscope values */}
      <div className="grid grid-cols-3 gap-1.5 w-full">
        {(["X","Y","Z"] as const).map((a, i) => {
          const val = [gyroX, gyroY, gyroZ][i] / 131;
          return (
            <div key={a} className="rounded-lg bg-accent/5 p-1.5 text-center">
              <p className="text-[9px] text-muted-foreground">Gyr{a}</p>
              <p className="text-[11px] font-bold font-mono text-accent">{val.toFixed(1)}°</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SensorCube3D;
