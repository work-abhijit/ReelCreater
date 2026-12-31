import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'jet-cruise':
      return 0;
    case 'handle-pull':
      return 1;
    case 'pressure-arrows':
      return 2;
    case 'plug-wedge-lock':
      return 3;
    case 'safe-cabin-loop':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const AirplaneDoorScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const airStreaks = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        y: -2.4 + (i % 6) * 0.95,
        z: -2.2 + Math.floor(i / 6) * 1.4,
        xOff: i * 1.7,
        len: 1.5 + (i % 3) * 0.8,
      })),
    [],
  );

  const pressureGrid = useMemo(
    () => [
      [-0.25, 0.35],
      [0.25, 0.35],
      [-0.25, -0.25],
      [0.25, -0.25],
      [0, 0.05],
    ],
    [],
  );

  let camPos: [number, number, number] = [2.8, 0.2, 7.4];
  let camTarget: [number, number, number] = [0, 0.1, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#0EA5E9';
  let accentPos: [number, number, number] = [0, 1.8, 3.2];

  if (stage === 0) {
    // 0-5s: Passenger jet fuselage cruising smoothly at 35,000 ft
    const phaseA = lerpVec3([2.8, 0.2, 7.4], [1.75, 0.55, 5.4], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.85, 0.35, 4.4], [1.3, 0.15, 4.7], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.1, 0];
    fov = lerp(42, 39, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#38BDF8';
  } else if (stage === 1) {
    // 5-10s: Interior cabin X-ray pulling emergency door lever handle
    const phaseA = lerpVec3([1.4, 0.5, 4.5], [0.55, 0.4, 3.4], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-0.75, 0.35, 3.2], [0.2, 0.28, 3.1], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.2, 0.12, 0.35];
    fov = lerp(38, 34, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#F97316';
    accentPos = [0.2, 0.4, 2.2];
  } else if (stage === 2) {
    // 10-16s: 11,000 kg outward cabin air pressure arrows pounding inner door
    const phaseA = lerpVec3([2.45, 0.72, 4.15], [2.75, 0.55, 3.35], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([2.15, 0.9, 3.45], [2.65, 0.45, 3.85], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.25, 0.08, 0.95];
    fov = lerp(42, 40, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#22D3EE';
    accentPos = [1.8, 0.6, 2.6];
  } else if (stage === 3) {
    // 16-22s: Top/macro cutaway showing wider tapered plug door wedged inside narrower frame
    const phaseA = lerpVec3([0.65, 1.85, 3.85], [0.35, 1.35, 3.1], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-0.4, 1.1, 3.0], [1.45, 0.6, 3.4], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.3, 0.05, 0.2];
    fov = lerp(35, 34, halfCut);
    rimColor = '#10B981';
    accentColor = '#34D399';
    accentPos = [0.4, 0.6, 2.4];
  } else {
    // 22-28s: Wide stable cabin loop returning cleanly to stage 0 camera
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const wideCam = lerpVec3([2.2, 0.65, 5.2], [2.6, 0.35, 6.2], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.8, 0.2, 7.4];
    camPos = lerpVec3(wideCam, resetCam, cutLoop);
    camTarget = [0, 0.1, 0];
    fov = lerp(40, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  const handlePull = stage === 1 ? Easing.out(Easing.cubic)(clamp01(p / 0.75)) : stage >= 2 ? 0.9 : 0;
  const wedgeShift = stage === 3 ? Easing.out(Easing.cubic)(clamp01(p / 0.65)) * 0.1 : stage === 2 ? 0.04 : 0;
  const hullOpacity = stage === 0 ? 0.92 : stage === 4 ? lerp(0.28, 0.9, clamp01(p / 0.75)) : 0.18;
  const cruiseBob = Math.sin(globalSec * 2.1) * 0.045;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.2} />

      {/* High-altitude 35,000 ft wind velocity streaks */}
      <group>
        {airStreaks.map((s, idx) => {
          const sx = 12 - ((globalSec * 14 + s.xOff) % 24);
          return (
            <mesh key={idx} position={[sx, s.y, s.z]}>
              <boxGeometry args={[s.len, 0.025, 0.025]} />
              <meshBasicMaterial color="#38BDF8" transparent opacity={stage === 0 || stage === 4 ? 0.42 : 0.18} />
            </mesh>
          );
        })}
      </group>

      <group position={[0, cruiseBob, 0]} rotation={[0.02, 0, Math.sin(globalSec * 1.4) * 0.02]}>
        {/* Main Cylindrical Jet Fuselage Shell (horizontally oriented along X) */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.45, 1.45, 5.4, 32, 1, true]} />
          <meshStandardMaterial
            color="#334155"
            transparent
            opacity={hullOpacity}
            metalness={0.82}
            roughness={0.26}
            side={2}
          />
        </mesh>

        {/* Rounded Cockpit Nose Cone */}
        <mesh position={[-3.35, -0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[1.44, 1.45, 32]} />
          <meshStandardMaterial color="#1E293B" transparent opacity={Math.max(0.25, hullOpacity)} metalness={0.85} roughness={0.24} />
        </mesh>

        {/* Stub Left/Right Wing Roots + Spinning Turbine Fan */}
        <mesh position={[-0.2, -0.35, -2.1]} rotation={[0, 0.25, 0]}>
          <boxGeometry args={[1.65, 0.14, 2.2]} />
          <meshStandardMaterial color="#475569" transparent opacity={Math.max(0.25, hullOpacity)} metalness={0.82} roughness={0.28} />
        </mesh>
        <group position={[-0.55, -0.65, -2.1]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.42, 0.38, 1.05, 22]} />
            <meshStandardMaterial color="#1E293B" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[-0.54, 0, 0]} rotation={[globalSec * 18, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.36, 0.36, 0.08, 12]} />
            <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.6} />
          </mesh>
        </group>

        {/* Cabin Floor Deck & Glowing Blue Passenger Strip Lighting */}
        <mesh position={[0, -0.58, 0]}>
          <boxGeometry args={[4.8, 0.12, 2.45]} />
          <meshStandardMaterial color="#0F172A" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.15, 0]}>
          <boxGeometry args={[4.6, 0.08, 0.35]} />
          <meshBasicMaterial color={stage === 1 ? '#F59E0B' : '#38BDF8'} />
        </mesh>

        {/* Structural Titanium Door Frame Opening on Front Side (+Z) */}
        <group position={[0.35, 0.12, 1.18]}>
          {/* Tapered Frame Jam Columns (narrower gap outside!) */}
          <mesh position={[-0.56, 0, 0.12]} rotation={[0, -0.26, 0]}>
            <boxGeometry args={[0.16, 1.48, 0.32]} />
            <meshStandardMaterial
              color="#94A3B8"
              emissive={stage === 3 ? '#10B981' : '#000000'}
              emissiveIntensity={stage === 3 ? 0.65 : 0}
              metalness={0.9}
              roughness={0.18}
            />
          </mesh>
          <mesh position={[0.56, 0, 0.12]} rotation={[0, 0.26, 0]}>
            <boxGeometry args={[0.16, 1.48, 0.32]} />
            <meshStandardMaterial
              color="#94A3B8"
              emissive={stage === 3 ? '#10B981' : '#000000'}
              emissiveIntensity={stage === 3 ? 0.65 : 0}
              metalness={0.9}
              roughness={0.18}
            />
          </mesh>
          {/* Frame Sill & Header Stops */}
          <mesh position={[0, 0.72, 0.1]}>
            <boxGeometry args={[1.25, 0.14, 0.28]} />
            <meshStandardMaterial color="#64748B" metalness={0.85} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.72, 0.1]}>
            <boxGeometry args={[1.25, 0.14, 0.28]} />
            <meshStandardMaterial color="#64748B" metalness={0.85} roughness={0.22} />
          </mesh>

          {/* Tapered Plug-Type Door Wedge (wider inner face inside cabin than outer opening) */}
          <group position={[0, 0, -0.1 + wedgeShift]}>
            <mesh>
              <boxGeometry args={[1.22, 1.32, 0.18]} />
              <meshStandardMaterial
                color="#E2E8F0"
                emissive={stage === 3 ? '#34D399' : stage === 2 ? '#0EA5E9' : '#0F172A'}
                emissiveIntensity={stage === 3 ? 0.42 : stage === 2 ? 0.32 : 0.12}
                metalness={0.84}
                roughness={0.24}
              />
            </mesh>
            {/* Outer narrower face plate */}
            <mesh position={[0, 0, 0.12]}>
              <boxGeometry args={[0.92, 1.24, 0.08]} />
              <meshStandardMaterial color="#F8FAFC" metalness={0.8} roughness={0.25} />
            </mesh>
            {/* Rotating Emergency Door Lever Handle on inner side */}
            <group position={[-0.22, 0.06, -0.14]} rotation={[0, 0, handlePull * 1.15]}>
              <mesh position={[0.18, 0, 0]}>
                <boxGeometry args={[0.42, 0.08, 0.08]} />
                <meshStandardMaterial
                  color="#EF4444"
                  emissive="#EF4444"
                  emissiveIntensity={stage === 1 ? 1.15 : 0.4}
                  metalness={0.6}
                  roughness={0.25}
                />
              </mesh>
            </group>
            {/* Door Locking Wedge Indicator Ring */}
            <mesh position={[0, 0.5, 0.18]}>
              <sphereGeometry args={[0.065, 14, 14]} />
              <meshBasicMaterial color={stage === 1 ? '#F97316' : '#10B981'} />
            </mesh>
          </group>

          {/* Stage 2 Outward 11,000 kg Cabin Air Pressure Vectors */}
          {stage >= 2 && stage <= 3 && (
            <group position={[0, 0, -0.62]}>
              {pressureGrid.map(([gx, gy], idx) => {
                const arrowPulse = 0.22 * Math.sin(globalSec * 8 + idx * 0.6);
                return (
                  <group key={idx} position={[gx * 1.35, gy * 1.3, arrowPulse]}>
                    <mesh rotation={[Math.PI / 2, 0, 0]}>
                      <cylinderGeometry args={[0.04, 0.04, 0.58, 12]} />
                      <meshStandardMaterial color="#22D3EE" emissive="#06B6D4" emissiveIntensity={1.25} />
                    </mesh>
                    <mesh position={[0, 0, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
                      <coneGeometry args={[0.09, 0.18, 12]} />
                      <meshStandardMaterial color="#38BDF8" emissive="#38BDF8" emissiveIntensity={1.35} />
                    </mesh>
                  </group>
                );
              })}
            </group>
          )}
        </group>

        {/* Illuminated Passenger Cabin Windows */}
        {[-1.55, -0.95, -0.35, 1.05, 1.65].map((wx, idx) => (
          <mesh key={idx} position={[wx, 0.25, 1.44]}>
            <boxGeometry args={[0.24, 0.36, 0.04]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={stage === 0 || stage === 4 ? 0.85 : 0.25} />
          </mesh>
        ))}
      </group>
    </>
  );
};
