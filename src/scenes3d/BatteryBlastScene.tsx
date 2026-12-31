import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'phone-100-glow':
      return 0;
    case 'battery-xray':
      return 1;
    case 'dendrite-growth':
      return 2;
    case 'thermal-runaway':
      return 3;
    case 'safe-80-shield':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const BatteryBlastScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const ions = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        x: -0.95 + (i % 6) * 0.38,
        z: -0.45 + Math.floor(i / 6) * 0.45,
        phase: i * 0.42,
      })),
    [],
  );

  const dendrites = useMemo(
    () => [
      { x: -0.62, z: -0.22, h: 0.72, tilt: 0.12 },
      { x: -0.22, z: 0.18, h: 0.88, tilt: -0.09 },
      { x: 0.14, z: -0.1, h: 0.96, tilt: 0.08 },
      { x: 0.52, z: 0.24, h: 0.78, tilt: -0.14 },
      { x: -0.04, z: 0.32, h: 0.82, tilt: 0.05 },
    ],
    [],
  );

  // Camera choreography (stage 4 smoothly returns to exact stage 0 start)
  let camPos: [number, number, number] = [2.5, -0.3, 6.8];
  let camTarget: [number, number, number] = [0, 0.1, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#10B981';
  let accentPos: [number, number, number] = [0, -1.2, 3.2];

  if (stage === 0) {
    // 0-5s: Sleek smartphone charging at 100% overnight with current pulses up cord
    const phaseA = lerpVec3([2.5, -0.3, 6.8], [1.65, 0.45, 5.1], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.4, 0.8, 4.4], [0.95, 0.1, 4.1], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.1, 0];
    fov = lerp(42, 40, halfCut);
    rimColor = '#10B981';
    accentColor = '#34D399';
    accentPos = [0, -0.6, 2.5];
  } else if (stage === 1) {
    // 5-10s: Translucent phone shell X-ray revealing layered Li-ion pouch plates
    const phaseA = lerpVec3([2.4, 1.25, 4.9], [2.15, 0.75, 4.1], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-2.0, 0.75, 4.0], [1.9, 0.25, 3.8], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.08, 0];
    fov = lerp(40, 38, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#38BDF8';
    accentPos = [0, 1.6, 2.4];
  } else if (stage === 2) {
    // 10-16s: Edge cutaway of metallic silver lithium dendrites piercing white separator
    const phaseA = lerpVec3([2.15, 0.55, 3.45], [1.95, 0.3, 2.9], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([-1.85, 0.38, 2.95], [1.8, 0.2, 2.85], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.05, 0];
    fov = lerp(38, 36, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#FB923C';
    accentPos = [1.4, 0.5, 2.4];
  } else if (stage === 3) {
    // 16-22s: Swelling Li-ion pouch + 80°C red thermal runaway warning
    const phaseA = lerpVec3([1.65, 0.8, 4.35], [-1.35, 0.95, 3.9], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.6, 1.4, 3.6], [1.9, 0.35, 4.5], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.1, 0];
    fov = lerp(39, 41, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [0, 0.9, 2.4];
  } else {
    // 22-28s: 80% Limit Shield cooling battery down, smooth return to stage 0 resetCam
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const shieldCam = lerpVec3([-1.5, 1.0, 4.6], [1.4, 0.45, 4.9], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.5, -0.3, 6.8];
    camPos = lerpVec3(shieldCam, resetCam, cutLoop);
    camTarget = lerpVec3([0, 0.1, 0], [0, 0.1, 0], cutLoop);
    fov = lerp(39, 42, cutLoop);
    rimColor = '#22D3EE';
    accentColor = '#06B6D4';
    accentPos = [0, 1.2, 2.8];
  }

  const phoneShellOpacity = stage === 0 ? 0.92 : stage === 4 ? lerp(0.24, 0.85, clamp01(p / 0.8)) : 0.14;
  const swellBulge =
    stage === 3
      ? 1 + Easing.out(Easing.cubic)(p) * 1.35 + Math.sin(globalSec * 22) * 0.06
      : stage === 4
      ? lerp(2.15, 1.0, Easing.out(Easing.cubic)(clamp01(p / 0.6)))
      : 1;
  const heatGlow = stage === 3 ? 0.8 + Math.sin(globalSec * 16) * 0.35 : stage === 2 ? 0.45 : 0.08;
  const dendriteProgress = stage === 2 ? Easing.out(Easing.cubic)(clamp01(p / 0.72)) : stage === 3 ? 1 : 0;
  const layerSpreadZ = stage >= 1 && stage <= 3 ? 0.36 : 0.09;
  const vibX = stage === 3 ? Math.sin(globalSec * 42) * 0.03 : 0;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Subtle night obsidian tabletop ring */}
      <mesh position={[0, -1.9, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.65, 2.45, 48]} />
        <meshBasicMaterial color={rimColor} transparent opacity={0.14} />
      </mesh>

      <group position={[vibX, 0.12, 0]} rotation={[stage === 0 ? 0.12 : 0.04, Math.sin(globalSec * 0.7) * 0.06, 0]}>
        {/* Outer Smartphone Glass/Titanium Frame */}
        <mesh position={[0, 0, 0]} scale={[1, 1, 1 + (swellBulge - 1) * 0.18]}>
          <boxGeometry args={[2.18, 3.85, 0.36]} />
          <meshStandardMaterial
            color="#0F172A"
            transparent
            opacity={phoneShellOpacity}
            metalness={0.85}
            roughness={0.22}
          />
        </mesh>

        {/* Glass Screen Overlay with 100% / Thermal / 80% Glow Border */}
        <mesh position={[0, 0, 0.19]}>
          <planeGeometry args={[1.98, 3.62]} />
          <meshStandardMaterial
            color={stage === 3 ? '#7F1D1D' : stage === 4 ? '#083344' : '#064E3B'}
            emissive={stage === 3 ? '#EF4444' : stage === 4 ? '#22D3EE' : '#10B981'}
            emissiveIntensity={stage === 0 ? 0.65 + Math.sin(globalSec * 6) * 0.2 : stage === 4 ? 0.75 : 0.18}
            transparent
            opacity={stage === 0 ? 0.52 : 0.12}
          />
        </mesh>

        {/* Stage 0 Overnight Charging Ring & USB Cable Pulse */}
        {(stage === 0 || stage === 4) && (
          <group position={[0, 0.2, 0.21]}>
            <mesh>
              <torusGeometry args={[0.56, 0.055, 14, 42]} />
              <meshStandardMaterial
                color={stage === 4 ? '#22D3EE' : '#34D399'}
                emissive={stage === 4 ? '#06B6D4' : '#10B981'}
                emissiveIntensity={1.1}
              />
            </mesh>
            <mesh position={[0, -0.02, 0]}>
              <cylinderGeometry args={[0.24, 0.24, 0.04, 24]} />
              <meshStandardMaterial
                color={stage === 4 ? '#38BDF8' : '#34D399'}
                emissive={stage === 4 ? '#0EA5E9' : '#059669'}
                emissiveIntensity={0.9}
              />
            </mesh>
          </group>
        )}

        {/* Braided Charging Cable + Current Pulses at Bottom Port */}
        <group position={[0, -2.5, 0]}>
          <mesh position={[0, 0.42, 0]}>
            <boxGeometry args={[0.36, 0.34, 0.18]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.45, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 1.5, 16]} />
            <meshStandardMaterial color="#1E293B" metalness={0.4} roughness={0.5} />
          </mesh>
          {[0, 1, 2].map((idx) => {
            const pulseY = -1.1 + ((globalSec * 1.9 + idx * 0.33) % 1) * 1.5;
            return (
              <mesh key={idx} position={[0, pulseY, 0]}>
                <torusGeometry args={[0.1, 0.032, 10, 20]} />
                <meshBasicMaterial color={stage === 3 ? '#EF4444' : stage === 4 ? '#22D3EE' : '#34D399'} />
              </mesh>
            );
          })}
        </group>

        {/* Internal Layered Lithium-Ion Pouch Battery Cutaway */}
        <group position={[0, -0.1, 0]} scale={[1, 1, swellBulge]}>
          {/* Pouch Cell Thermal Wrapper */}
          <mesh position={[0, 0, -0.05]}>
            <boxGeometry args={[1.65, 2.55, 0.24]} />
            <meshStandardMaterial
              color={stage === 3 ? '#991B1B' : '#334155'}
              emissive={stage === 3 ? '#EF4444' : stage === 4 ? '#0891B2' : '#0F172A'}
              emissiveIntensity={heatGlow}
              transparent
              opacity={stage === 1 || stage === 2 ? 0.2 : 0.78}
              metalness={0.65}
              roughness={0.25}
            />
          </mesh>

          {/* Graphite Cathode Slab (back Z layer) */}
          <mesh position={[0, 0, -layerSpreadZ]}>
            <boxGeometry args={[1.38, 1.95, 0.06]} />
            <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.5} metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Microporous Polymer Separator Film (middle) */}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[1.42, 2.02, 0.035]} />
            <meshStandardMaterial
              color={stage === 2 ? '#FDE047' : '#E2E8F0'}
              emissive={stage === 2 ? '#F59E0B' : '#94A3B8'}
              emissiveIntensity={stage === 2 ? 0.48 : 0.15}
              transparent
              opacity={0.78}
            />
          </mesh>

          {/* Copper Anode Foil Layer (front Z layer, translucent in stage 2 so dendrites show cleanly) */}
          <mesh position={[0, 0, layerSpreadZ]}>
            <boxGeometry args={[1.38, 1.95, 0.06]} />
            <meshStandardMaterial
              color="#F59E0B"
              emissive="#D97706"
              emissiveIntensity={0.48}
              transparent
              opacity={stage === 2 ? 0.55 : 0.96}
              metalness={0.85}
              roughness={0.22}
            />
          </mesh>

          {/* Migrating Lithium Ions */}
          {ions.map((ion, idx) => {
            const calmOsc = Math.sin(globalSec * 3.2 + ion.phase);
            const yPos = stage === 4 ? -0.5 + (idx % 3) * 0.5 : calmOsc * (stage === 0 ? 0.82 : 0.36);
            return (
              <mesh key={idx} position={[ion.x * 0.65, yPos, ion.z * 0.45]}>
                <sphereGeometry args={[0.048, 10, 10]} />
                <meshStandardMaterial
                  color={stage === 3 ? '#FCA5A5' : '#38BDF8'}
                  emissive={stage === 3 ? '#EF4444' : '#38BDF8'}
                  emissiveIntensity={stage === 4 ? 0.95 : 1.1}
                />
              </mesh>
            );
          })}

          {/* Stage 2-3 Metallic Dendrite Needles Piercing Horizontally Across Z Gap + Sparks */}
          {dendriteProgress > 0.02 && (
            <group position={[0, 0, layerSpreadZ]}>
              {dendrites.map((d, idx) => {
                const reach = d.h * 0.92 * dendriteProgress;
                return (
                  <group key={idx} position={[d.x, d.z * 1.4, 0]} rotation={[-Math.PI / 2, 0, d.tilt]}>
                    <mesh position={[0, reach / 2, 0]} scale={[1, dendriteProgress, 1]}>
                      <coneGeometry args={[0.065, d.h * 0.92, 8]} />
                      <meshStandardMaterial color="#E2E8F0" emissive="#F59E0B" emissiveIntensity={1.1} metalness={0.95} roughness={0.12} />
                    </mesh>
                    {dendriteProgress > 0.58 && (
                      <mesh position={[0, reach, 0]}>
                        <sphereGeometry args={[0.085 + Math.sin(globalSec * 28 + idx) * 0.03, 10, 10]} />
                        <meshBasicMaterial color={idx % 2 === 0 ? '#FACC15' : '#FB923C'} />
                      </mesh>
                    )}
                  </group>
                );
              })}
              {stage === 2 && <pointLight position={[0, 0, -layerSpreadZ]} color="#F97316" intensity={7} distance={5} />}
            </group>
          )}
        </group>

        {/* Stage 3 Rising Thermal Runaway Waves */}
        {stage === 3 && (
          <group position={[0, 0.2, 0]}>
            {[0, 1, 2].map((i) => {
              const rP = (globalSec * 1.1 + i * 0.33) % 1;
              return (
                <mesh key={i} position={[0, rP * 1.4 - 0.3, 0.32]} scale={[0.8 + rP * 0.9, 0.8 + rP * 0.9, 1]}>
                  <torusGeometry args={[0.75, 0.035, 10, 32]} />
                  <meshBasicMaterial color="#EF4444" transparent opacity={(1 - rP) * 0.85} />
                </mesh>
              );
            })}
          </group>
        )}

        {/* Stage 4 Cool 80% Limit Shield Aura */}
        {stage === 4 && (
          <group position={[0, 0, 0]}>
            <mesh rotation={[0, globalSec * 0.9, 0]}>
              <torusGeometry args={[1.55, 0.04, 12, 48]} />
              <meshStandardMaterial color="#22D3EE" emissive="#06B6D4" emissiveIntensity={1.2} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, -globalSec * 0.7]}>
              <torusGeometry args={[1.42, 0.03, 12, 48]} />
              <meshStandardMaterial color="#34D399" emissive="#10B981" emissiveIntensity={1.0} />
            </mesh>
          </group>
        )}
      </group>
    </>
  );
};
