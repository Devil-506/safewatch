import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";

interface SensorCube3DProps {
  accelX: number;
  accelY: number;
  accelZ: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
}

const SensorCube3D = ({ accelX, accelY, accelZ, gyroX, gyroY, gyroZ }: SensorCube3DProps) => {
  // Map accelerometer to rotation angles
  const rotateX = Math.atan2(accelY, accelZ) * (180 / Math.PI);
  const rotateY = Math.atan2(accelX, accelZ) * (180 / Math.PI);
  const rotateZ = Math.atan2(accelX, accelY) * (180 / Math.PI);

  const magnitude = Math.sqrt(accelX ** 2 + accelY ** 2 + accelZ ** 2);
  const gyroMag = Math.sqrt(gyroX ** 2 + gyroY ** 2 + gyroZ ** 2);

  // Determine color based on magnitude
  const getColor = () => {
    if (magnitude > 25) return { base: "hsl(var(--destructive))", glow: "hsl(var(--destructive) / 0.4)" };
    if (magnitude > 15) return { base: "hsl(var(--warning))", glow: "hsl(var(--warning) / 0.4)" };
    return { base: "hsl(var(--primary))", glow: "hsl(var(--primary) / 0.3)" };
  };

  const color = getColor();

  return (
    <div className="flex flex-col items-center gap-3">
      {/* 3D Cube */}
      <div className="relative" style={{ perspective: "600px", width: 140, height: 140 }}>
        <div
          className="absolute inset-0 transition-transform duration-300 ease-out"
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ * 0.3}deg)`,
          }}
        >
          {/* Front */}
          <div
            className="absolute inset-0 flex items-center justify-center text-[10px] font-bold rounded-xl border"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "translateZ(50px)",
              background: `${color.base}22`,
              borderColor: `${color.base}66`,
              color: color.base,
              boxShadow: `0 0 20px ${color.glow}`,
            }}
          >
            <div className="text-center">
              <p className="text-lg font-bold">{magnitude.toFixed(1)}</p>
              <p className="opacity-70">m/s²</p>
            </div>
          </div>
          {/* Back */}
          <div
            className="absolute rounded-xl border"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "rotateY(180deg) translateZ(50px)",
              background: `${color.base}15`,
              borderColor: `${color.base}44`,
            }}
          />
          {/* Right */}
          <div
            className="absolute rounded-xl border flex items-center justify-center"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "rotateY(90deg) translateZ(50px)",
              background: `${color.base}18`,
              borderColor: `${color.base}44`,
            }}
          >
            <div className="text-center text-[9px]" style={{ color: color.base }}>
              <p className="font-bold">{gyroMag.toFixed(1)}°/s</p>
              <p className="opacity-60">Gyro</p>
            </div>
          </div>
          {/* Left */}
          <div
            className="absolute rounded-xl border"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "rotateY(-90deg) translateZ(50px)",
              background: `${color.base}12`,
              borderColor: `${color.base}33`,
            }}
          />
          {/* Top */}
          <div
            className="absolute rounded-xl border"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "rotateX(90deg) translateZ(50px)",
              background: `${color.base}10`,
              borderColor: `${color.base}33`,
            }}
          />
          {/* Bottom */}
          <div
            className="absolute rounded-xl border"
            style={{
              width: 100, height: 100, left: 20, top: 20,
              transform: "rotateX(-90deg) translateZ(50px)",
              background: `${color.base}10`,
              borderColor: `${color.base}33`,
            }}
          />
        </div>
      </div>

      {/* Axis values */}
      <div className="grid grid-cols-3 gap-2 text-center w-full">
        <div className="rounded-lg bg-muted/50 p-1.5">
          <p className="text-[9px] text-muted-foreground">X</p>
          <p className="text-xs font-bold text-foreground">{accelX.toFixed(1)}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-1.5">
          <p className="text-[9px] text-muted-foreground">Y</p>
          <p className="text-xs font-bold text-foreground">{accelY.toFixed(1)}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-1.5">
          <p className="text-[9px] text-muted-foreground">Z</p>
          <p className="text-xs font-bold text-foreground">{accelZ.toFixed(1)}</p>
        </div>
      </div>
    </div>
  );
};

export default SensorCube3D;
