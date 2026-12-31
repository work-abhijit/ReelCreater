import React, { useMemo } from 'react';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'storm-car':
      return 0;
    case 'lightning-strike':
      return 1;
    case 'faraday-shell':
      return 2;
    case 'wet-tire-ground':
      return 3;
    case 'faraday-loop-reset':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const LightningCarScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const raindrops = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        x: ((i % 6) - 2.5) * 1.15,
        z: ((Math.floor(i / 6) % 4) - 1.5) * 1.1,
        yOff: i * 0.48,
      })),
    [],
  );

  const wheels: [number, number][] = [
    [-1.4, 0.9],
    [-1.4, -0.9],
    [1.4, 0.9],
    [1.4, -0.9],
  ];

  let camPos: [number, number, number] = [2.8, 0.4, 7.2];
  let camTarget: [number, number, number] = [0, 0.1, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#22D3EE';
  let accentPos: [number, number, number] = [0, 2.2, 2.5];

  if (stage === 0) {
    // 3D car driving through dark thunderstorm rain
    const phaseA = lerpVec3([2.8, 0.4, 7.2], [2.1, 0.8, 5.6], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.8, 0.65, 5.1], [1.4, 0.4, 4.8], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.2, 0];
    fov = lerp(42, 44, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#0EA5E9';
  } else if (stage === 1) {
    // 300M-volt cyan lightning bolt hitting car roof top
    const phaseA = lerpVec3([2.0, 1.4, 5.4], [1.4, 1.1, 4.3], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.3, 1.2, 4.1], [1.65, 0.95, 4.4], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.95, 0];
    fov = lerp(43, 40, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#38BDF8';
    accentPos = [0, 1.8, 2.2];
  } else if (stage === 2) {
    // Faraday cage outer conductive shell current vs 0V safe cabin inside
    const phaseA = lerpVec3([2.45, 0.85, 5.65], [1.95, 0.65, 5.05], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([-1.85, 0.72, 5.1], [2.25, 0.58, 5.35], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.05, 0.12, 0];
    fov = lerp(42, 40, halfCut);
    rimColor = '#34D399';
    accentColor = '#22D3EE';
    accentPos = [0, 0.8, 2.4];
  } else if (stage === 3) {
    // Current arcing past wet tire sidewalls straight to wet ground
    const phaseA = lerpVec3([1.9, -0.05, 4.1], [1.4, -0.35, 3.2], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-0.9, -0.25, 3.1], [1.65, -0.2, 3.6], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [1.05, -0.58, 0.7];
    fov = lerp(38, 36, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#38BDF8';
    accentPos = [1.4, -0.4, 2.0];
  } else {
    // Calm cleared storm returning cleanly to stage 0 resetCam
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const wideCam = lerpVec3([-2.0, 0.55, 5.5], [2.2, 0.45, 6.2], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.8, 0.4, 7.2];
    camPos = lerpVec3(wideCam, resetCam, cutLoop);
    camTarget = [0, 0.1, 0];
    fov = lerp(41, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  const strikePulse = stage === 1 ? 0.65 + Math.abs(Math.sin(globalSec * 22)) * 0.65 : stage === 2 ? 0.75 : 0;
  const faradayGlow = stage === 2 || stage === 3 ? 0.95 : stage === 1 ? 0.7 : 0.08;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.8} />

      {/* Wet Reflective Asphalt Road Surface */}
      <mesh position={[0, -0.94, 0]}>
        <boxGeometry args={[18, 0.1, 8]} />
        <meshStandardMaterial color="#0F172A" metalness={0.55} roughness={0.25} />
      </mesh>

      {/* Dark Storm Cloud Canopy Above Car (Stages 0-1) */}
      {stage <= 2 && (
        <group position={[0, 2.8, -0.3]}>
          {[-1.1, 0, 1.2].map((cx, ci) => (
            <mesh key={ci} position={[cx, ci % 2 ? 0.15 : 0, 0]}>
              <sphereGeometry args={[0.82, 16, 16]} />
              <meshStandardMaterial
                color="#1E293B"
                emissive={stage === 1 ? '#38BDF8' : '#0F172A'}
                emissiveIntensity={strikePulse * 0.6}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Slanted Cyan Rain Streaks */}
      {raindrops.map((r, idx) => {
        const ry = 2.6 - ((globalSec * 9.5 + r.yOff) % 3.6);
        return (
          <mesh key={idx} position={[r.x, ry, r.z]} rotation={[0, 0, 0.12]}>
            <boxGeometry args={[0.02, 0.42, 0.02]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={stage <= 3 ? 0.42 : 0.12} />
          </mesh>
        );
      })}

      {/* 300M-Volt Cyan Lightning Bolt Hitting Metal Roof (Stage 1) */}
      {(stage === 1 || (stage === 2 && p < 0.25)) && (
        <group position={[0.15, 1.65, 0]}>
          <mesh position={[-0.12, 0.62, 0]} rotation={[0, 0, -0.32]}>
            <cylinderGeometry args={[0.055, 0.075, 1.1, 8]} />
            <meshBasicMaterial color="#E0F2FE" />
          </mesh>
          <mesh position={[0.08, -0.15, 0]} rotation={[0, 0, 0.36]}>
            <cylinderGeometry args={[0.07, 0.095, 1.0, 8]} />
            <meshBasicMaterial color="#22D3EE" />
          </mesh>
          <mesh position={[0.02, -0.82, 0]} rotation={[0, 0, -0.25]}>
            <cylinderGeometry args={[0.06, 0.08, 0.72, 8]} />
            <meshBasicMaterial color="#38BDF8" />
          </mesh>
          <pointLight position={[0.05, -0.7, 0.4]} color="#22D3EE" intensity={10} distance={7} />
        </group>
      )}

      {/* Main Car Chassis & Conductive Metallic Faraday Shell */}
      <group>
        <mesh position={[0, -0.16, 0]}>
          <boxGeometry args={[4.15, 0.66, 1.86]} />
          <meshStandardMaterial
            color="#1E293B"
            emissive={faradayGlow > 0.3 ? '#06B6D4' : '#000000'}
            emissiveIntensity={faradayGlow * 0.45}
            transparent
            opacity={stage === 2 ? 0.24 : 0.88}
            metalness={0.86}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.15, 0.38, 0]}>
          <boxGeometry args={[2.1, 0.56, 1.62]} />
          <meshStandardMaterial
            color="#334155"
            emissive={faradayGlow > 0.3 ? '#22D3EE' : '#000000'}
            emissiveIntensity={faradayGlow * 0.5}
            transparent
            opacity={stage === 2 ? 0.22 : 0.85}
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>

        {/* Conductive Glowing Outer Steel Faraday Frame Ribs */}
        <mesh position={[0.15, 0.38, 0]}>
          <boxGeometry args={[2.15, 0.6, 1.66]} />
          <meshBasicMaterial color="#22D3EE" wireframe transparent opacity={faradayGlow * 0.85} />
        </mesh>

        {/* Safe 0V Interior Occupant Silhouette Glowing Emerald in Stage 2 */}
        <group position={[0.05, 0.14, 0]}>
          <mesh position={[0, 0.25, 0]}>
            <sphereGeometry args={[0.18, 16, 16]} />
            <meshStandardMaterial
              color="#34D399"
              emissive="#10B981"
              emissiveIntensity={stage === 2 ? 0.95 : 0.2}
            />
          </mesh>
          <mesh position={[0, -0.1, 0]}>
            <capsuleGeometry args={[0.18, 0.36, 8, 14]} />
            <meshStandardMaterial
              color="#10B981"
              emissive="#059669"
              emissiveIntensity={stage === 2 ? 0.85 : 0.15}
            />
          </mesh>
        </group>

        {/* 4 Wheels + Ground Discharge Arc Past Wet Tires (Stage 3) */}
        {wheels.map(([wx, wz], idx) => (
          <group key={idx} position={[wx, -0.52, wz]}>
            <mesh rotation={[Math.PI / 2, globalSec * 7, 0]}>
              <cylinderGeometry args={[0.37, 0.37, 0.24, 24]} />
              <meshStandardMaterial color="#090D16" roughness={0.85} metalness={0.2} />
            </mesh>
            <mesh rotation={[Math.PI / 2, globalSec * 7, 0]}>
              <cylinderGeometry args={[0.21, 0.21, 0.26, 12]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
            </mesh>
            {stage === 3 && idx >= 2 && (
              <group position={[0, -0.18, wz > 0 ? 0.18 : -0.18]}>
                <mesh rotation={[0, 0, 0.28]}>
                  <cylinderGeometry args={[0.04, 0.04, 0.56, 8]} />
                  <meshBasicMaterial color="#22D3EE" />
                </mesh>
                <mesh position={[0.1, -0.22, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.16, 0.28, 24]} />
                  <meshBasicMaterial color="#38BDF8" side={2} transparent opacity={0.85} />
                </mesh>
              </group>
            )}
          </group>
        ))}
      </group>
    </>
  );
};
