import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'highway-100':
      return 0;
    case 'brake-pedal-fail':
      return 1;
    case 'handbrake-flip':
      return 2;
    case 'engine-brake-gear':
      return 3;
    case 'safe-stop-loop':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const CarBrakeFailScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const laneDashes = useMemo(() => [-12, -8, -4, 0, 4, 8, 12, 16], []);
  const wheelCoords: [number, number, boolean][] = [
    [-1.42, 0.92, false],
    [-1.42, -0.92, false],
    [1.42, 0.92, true],
    [1.42, -0.92, true],
  ];

  let camPos: [number, number, number] = [2.9, 0.35, 7.2];
  let camTarget: [number, number, number] = [0, 0, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#EF4444';
  let accentPos: [number, number, number] = [-1.5, 0.8, 3];

  if (stage === 0) {
    // 0-5s: Sedan racing down highway at 100 km/h
    const phaseA = lerpVec3([2.9, 0.35, 7.2], [2.1, 0.45, 5.2], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-2.3, 0.55, 4.9], [-1.5, 0.25, 4.3], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0, 0];
    fov = lerp(42, 45, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#F59E0B';
  } else if (stage === 1) {
    // 5-10s: Transparent brake line pressure drop + depressed pedal
    const phaseA = lerpVec3([-1.1, 0.9, 3.9], [-0.45, 0.45, 2.95], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.65, 0.15, 2.75], [-1.35, -0.25, 2.65], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = lerpVec3([-0.7, 0.1, 0], [-1.35, -0.35, 0.45], halfCut);
    fov = lerp(37, 34, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [-1.1, 0.4, 2.2];
  } else if (stage === 2) {
    // 10-16s: Rear wheel handbrake lock + crimson skid lines + yaw instability
    const phaseA = lerpVec3([2.6, 1.55, 6.2], [1.9, 1.35, 5.5], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([0.85, 1.65, 5.6], [2.95, 1.25, 5.9], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.25, -0.25, 0];
    fov = lerp(43, 45, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [1.4, 0.4, 2.6];
  } else if (stage === 3) {
    // 16-22s: Engine-brake downshift inside glowing amber gearbox slowing front axle
    const phaseA = lerpVec3([0.1, 1.25, 3.7], [-0.45, 0.7, 2.85], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.3, 0.65, 3.1], [-0.85, 0.35, 3.3], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [-0.65, -0.15, 0];
    fov = lerp(36, 35, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#F59E0B';
    accentPos = [-0.8, 0.4, 2.1];
  } else {
    // 22-28s: Controlled safe stop on shoulder + smooth loop back to stage 0 resetCam
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const stopCam = lerpVec3([-2.1, 0.65, 4.9], [2.3, 0.5, 5.9], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.9, 0.35, 7.2];
    camPos = lerpVec3(stopCam, resetCam, cutLoop);
    camTarget = [0, 0, 0];
    fov = lerp(40, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  const speed =
    stage === 3
      ? lerp(14, 5, p)
      : stage === 4
      ? lerp(5, 0.5, clamp01(p / 0.75))
      : 16;
  const roadScroll = globalSec * speed;
  const wheelSpinFront = globalSec * speed * 1.4;
  const wheelSpinRear = stage === 2 ? 0 : wheelSpinFront;
  const chassisOpacity = stage === 1 || stage === 3 ? 0.18 : stage === 2 ? 0.36 : 0.86;
  const yawSkid = stage === 2 ? Math.sin(p * Math.PI * 2.5) * 0.28 : 0;
  const rollTilt = stage === 2 ? Math.sin(p * Math.PI * 2.5) * 0.12 : 0;
  const pedalPress = stage === 1 ? Easing.out(Easing.cubic)(clamp01(p / 0.45)) : 0;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Obsidian Highway Road Deck & Scrolling Dashed Markings */}
      <group position={[0, -0.92, 0]}>
        <mesh position={[0, -0.05, 0]}>
          <boxGeometry args={[28, 0.1, 7.2]} />
          <meshStandardMaterial color="#0F172A" roughness={0.85} metalness={0.18} />
        </mesh>
        {laneDashes.map((lx, idx) => {
          const rx = ((lx + roadScroll + 14) % 28) - 14;
          return (
            <mesh key={idx} position={[rx, 0.02, 0]}>
              <boxGeometry args={[1.65, 0.02, 0.16]} />
              <meshBasicMaterial color={stage === 4 ? '#34D399' : '#38BDF8'} transparent opacity={0.68} />
            </mesh>
          );
        })}
      </group>

      {/* Main Car Chassis + Driveline Cutaway (car faces -X direction!) */}
      <group rotation={[rollTilt, yawSkid, 0]}>
        {/* Sculpted Sleek Sedan Silhouette */}
        <mesh position={[0, -0.18, 0]}>
          <boxGeometry args={[4.2, 0.68, 1.88]} />
          <meshStandardMaterial color="#1E293B" transparent opacity={chassisOpacity} metalness={0.84} roughness={0.24} />
        </mesh>
        <mesh position={[0.18, 0.36, 0]}>
          <boxGeometry args={[2.15, 0.56, 1.62]} />
          <meshStandardMaterial color="#334155" transparent opacity={chassisOpacity} metalness={0.82} roughness={0.22} />
        </mesh>

        {/* Twin Glowing Headlights (front = -X) */}
        {[-0.65, 0.65].map((hz, i) => (
          <mesh key={i} position={[-2.12, -0.14, hz]}>
            <boxGeometry args={[0.06, 0.18, 0.36]} />
            <meshStandardMaterial color="#FDE047" emissive="#FACC15" emissiveIntensity={1.1} />
          </mesh>
        ))}

        {/* 4 Wheels with Front vs Rear Brake Calipers */}
        {wheelCoords.map(([wx, wz, isRear], idx) => {
          const spin = isRear ? wheelSpinRear : wheelSpinFront;
          return (
            <group key={idx} position={[wx, -0.52, wz]}>
              {/* Rubber Tire */}
              <mesh rotation={[Math.PI / 2, spin, 0]}>
                <cylinderGeometry args={[0.38, 0.38, 0.24, 24]} />
                <meshStandardMaterial color="#090D16" roughness={0.85} metalness={0.2} />
              </mesh>
              {/* Metallic Alloy Rim */}
              <mesh rotation={[Math.PI / 2, spin, 0]}>
                <cylinderGeometry args={[0.23, 0.23, 0.26, 12]} />
                <meshStandardMaterial
                  color="#94A3B8"
                  emissive={isRear && stage === 2 ? '#EF4444' : !isRear && stage === 3 ? '#F59E0B' : '#000000'}
                  emissiveIntensity={isRear && stage === 2 ? 0.95 : !isRear && stage === 3 ? 0.7 : 0}
                  metalness={0.88}
                  roughness={0.2}
                />
              </mesh>
              {/* Red Brake Caliper Block */}
              <mesh position={[0.16, 0.08, wz > 0 ? 0.04 : -0.04]}>
                <boxGeometry args={[0.18, 0.24, 0.16]} />
                <meshStandardMaterial
                  color={stage === 1 ? '#64748B' : '#EF4444'}
                  emissive={isRear && stage === 2 ? '#EF4444' : '#991B1B'}
                  emissiveIntensity={isRear && stage === 2 ? 1.4 : stage === 1 ? 0.1 : 0.45}
                />
              </mesh>
              {/* Stage 2 Rear Locked Skid Trail */}
              {isRear && stage === 2 && (
                <mesh position={[1.15, -0.35, 0]}>
                  <boxGeometry args={[2.1, 0.03, 0.22]} />
                  <meshBasicMaterial color="#EF4444" transparent opacity={0.82} />
                </mesh>
              )}
            </group>
          );
        })}

        {/* Internal Hydraulic Brake Pedal + Line Cutaway */}
        <group position={[-0.75, -0.22, 0.25]}>
          {/* Brake Pedal Arm */}
          <mesh position={[0, 0.12 - pedalPress * 0.14, 0.18]} rotation={[0, 0, -0.45 - pedalPress * 0.55]}>
            <boxGeometry args={[0.08, 0.44, 0.14]} />
            <meshStandardMaterial color="#E2E8F0" metalness={0.85} roughness={0.25} />
          </mesh>
          {/* Ruptured Hydraulic Brake Pipe */}
          <mesh position={[-0.45, -0.18, 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.032, 0.032, 1.1, 12]} />
            <meshStandardMaterial
              color={stage === 1 ? '#EF4444' : '#38BDF8'}
              emissive={stage === 1 ? '#EF4444' : '#0284C7'}
              emissiveIntensity={stage === 1 ? 1.2 : 0.4}
            />
          </mesh>
          {stage === 1 && (
            <group position={[-0.65, -0.18, 0.28]}>
              {[0, 1, 2, 3].map((i) => {
                const sp = (globalSec * 2.2 + i * 0.25) % 1;
                return (
                  <mesh key={i} position={[Math.sin(i * 2) * 0.18 * sp, -sp * 0.42, Math.cos(i * 3) * 0.16 * sp]}>
                    <sphereGeometry args={[0.045 * (1 - sp * 0.5), 8, 8]} />
                    <meshBasicMaterial color="#FB7185" />
                  </mesh>
                );
              })}
            </group>
          )}
        </group>

        {/* Central Driveshaft & Glowing Amber Gearbox for Stage 3 Engine Braking */}
        <group position={[-0.62, -0.34, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.075, 0.075, 2.25, 16]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.22} />
          </mesh>
          {/* Downshift Interlocking Gear Rings */}
          {[-0.26, 0, 0.26].map((gx, gi) => (
            <mesh key={gi} position={[gx, 0, 0]} rotation={[0, Math.PI / 2, globalSec * speed * (1 + gi * 0.2)]}>
              <torusGeometry args={[0.18 - gi * 0.025, 0.045, 10, 16]} />
              <meshStandardMaterial
                color="#F59E0B"
                emissive={stage === 3 ? '#F59E0B' : '#92400E'}
                emissiveIntensity={stage === 3 ? 1.2 : 0.25}
                metalness={0.88}
                roughness={0.2}
              />
            </mesh>
          ))}
        </group>

        {/* Center Emergency Handbrake Lever (pulled UP in stage 2 & gentle finish in stage 4) */}
        <mesh
          position={[0.15, -0.1, 0]}
          rotation={[0, 0, stage === 2 ? -0.95 : stage === 4 && p > 0.55 ? -0.65 : -0.15]}
        >
          <boxGeometry args={[0.42, 0.08, 0.08]} />
          <meshStandardMaterial
            color="#EF4444"
            emissive="#EF4444"
            emissiveIntensity={stage === 2 ? 1.2 : 0.25}
          />
        </mesh>
      </group>
    </>
  );
};
