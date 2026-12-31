import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'boiler-base':
      return 0;
    case 'whistle-jam':
      return 1;
    case 'lid-heatmap':
      return 2;
    case 'safety-plug-melt':
      return 3;
    case 'cooker-loop-reset':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const PressureCookerScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const steamBalls = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: ((i % 5) - 2) * 0.34,
        z: ((Math.floor(i / 5) % 3) - 1) * 0.34,
        phase: i * 0.55,
      })),
    [],
  );

  let camPos: [number, number, number] = [2.5, 0.25, 6.6];
  let camTarget: [number, number, number] = [0, 0.15, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#F97316';
  let accentPos: [number, number, number] = [0, -1.2, 2.5];

  if (stage === 0) {
    // Stainless steel pressure cooker cutaway boiling water over heat
    const phaseA = lerpVec3([2.5, 0.25, 6.6], [1.9, 0.75, 5.0], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.7, 0.55, 4.5], [1.35, 0.45, 4.4], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.15, 0];
    fov = lerp(42, 39, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#F97316';
  } else if (stage === 1) {
    // Jammed whistle weight & rising trapped red pressure steam
    const phaseA = lerpVec3([1.5, 1.3, 4.1], [1.1, 1.45, 3.0], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.15, 1.3, 2.9], [0.85, 1.1, 3.1], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.85, 0];
    fov = lerp(37, 34, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [0, 1.3, 2.0];
  } else if (stage === 2) {
    // Glowing red lid structural stress heatmap
    const phaseA = lerpVec3([1.65, 1.2, 4.2], [-1.45, 1.05, 3.7], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([0.4, 1.65, 3.4], [1.85, 0.9, 4.1], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.55, 0];
    fov = lerp(38, 37, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [0, 0.9, 2.2];
  } else if (stage === 3) {
    // 120°C lead safety plug melting and venting high-pressure cyan steam safely
    const phaseA = lerpVec3([1.5, 1.5, 3.5], [1.2, 1.35, 2.7], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([0.2, 1.8, 3.1], [1.7, 1.45, 3.65], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.45, 1.15, 0];
    fov = lerp(36, 35, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#38BDF8';
    accentPos = [0.65, 1.6, 1.9];
  } else {
    // Cooled safe cooker returning cleanly back to stage 0
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const coolCam = lerpVec3([-1.9, 0.65, 5.2], [2.1, 0.35, 6.0], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.5, 0.25, 6.6];
    camPos = lerpVec3(coolCam, resetCam, cutLoop);
    camTarget = [0, 0.15, 0];
    fov = lerp(40, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  const dangerHeat = stage === 2 ? 0.95 : stage === 1 ? 0.55 : stage === 3 ? lerp(0.85, 0.15, p) : 0.08;
  const vibX = (stage === 1 || stage === 2) ? Math.sin(globalSec * 45) * 0.028 : 0;
  const plugBurstP = stage === 3 ? Easing.out(Easing.cubic)(clamp01((p - 0.22) / 0.5)) : stage === 4 ? 1 : 0;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Induction Stove Ring Beneath Pot */}
      <group position={[0, -1.35, 0]}>
        <mesh>
          <cylinderGeometry args={[1.6, 1.7, 0.18, 32]} />
          <meshStandardMaterial color="#0F172A" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.15, 0.06, 12, 42]} />
          <meshStandardMaterial
            color={stage === 4 ? '#34D399' : '#F97316'}
            emissive={stage === 4 ? '#10B981' : '#EA580C'}
            emissiveIntensity={stage === 4 ? 0.45 : 1.1}
          />
        </mesh>
      </group>

      {/* Main Stainless Pressure Cooker Vessel (Cutaway Translucent Body) */}
      <group position={[vibX, -0.05, 0]}>
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[1.25, 1.18, 1.85, 32]} />
          <meshStandardMaterial
            color="#94A3B8"
            emissive="#EF4444"
            emissiveIntensity={dangerHeat * 0.55}
            transparent
            opacity={stage <= 2 ? 0.28 : 0.68}
            metalness={0.9}
            roughness={0.2}
          />
        </mesh>

        {/* Boiling Liquid Inside Cooker */}
        <mesh position={[0, -0.58, 0]}>
          <cylinderGeometry args={[1.14, 1.1, 0.72, 28]} />
          <meshStandardMaterial color="#0EA5E9" emissive="#0284C7" emissiveIntensity={0.65} transparent opacity={0.72} />
        </mesh>

        {/* Side Cool-Touch Handle */}
        <mesh position={[-1.65, 0.45, 0]} rotation={[0, 0, -0.12]}>
          <boxGeometry args={[0.95, 0.16, 0.28]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </mesh>

        {/* Heavy Domed Lid & Stress Gasket Ring */}
        <mesh position={[0, 0.84, 0]}>
          <cylinderGeometry args={[1.18, 1.29, 0.24, 32]} />
          <meshStandardMaterial
            color="#CBD5E1"
            emissive="#EF4444"
            emissiveIntensity={dangerHeat}
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>

        {/* Center Whistle Weight Valve + Jam Ring */}
        <group position={[0, 1.12, 0]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.2, 0.34, 18]} />
            <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.14} />
          </mesh>
          {(stage === 1 || stage === 2) && (
            <mesh position={[0, -0.08, 0]}>
              <torusGeometry args={[0.19, 0.045, 10, 20]} />
              <meshStandardMaterial color="#EF4444" emissive="#F97316" emissiveIntensity={1.25} />
            </mesh>
          )}
        </group>

        {/* Secondary Lead Safety Fusible Valve Plug (Right Lid Shoulder, x = +0.58) */}
        <group position={[0.58, 1.0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.11, 0.13, 0.16, 16]} />
            <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.22} />
          </mesh>
          {plugBurstP < 0.3 && (
            <mesh position={[0, 0.06, 0]}>
              <cylinderGeometry args={[0.08, 0.08, 0.1, 16]} />
              <meshStandardMaterial
                color="#FACC15"
                emissive={stage === 3 ? '#EF4444' : '#D97706'}
                emissiveIntensity={stage === 3 ? 1.3 : 0.45}
              />
            </mesh>
          )}
          {/* Vertical Cyan Safety Steam Jet Column */}
          {stage === 3 && plugBurstP > 0.18 && (
            <group position={[0, 0.15, 0]}>
              {[0, 1, 2, 3, 4, 5].map((si) => {
                const jetP = (globalSec * 2.4 + si * 0.18) % 1;
                return (
                  <mesh key={si} position={[Math.sin(si * 2.3) * 0.12 * jetP, jetP * 1.95, Math.cos(si * 1.8) * 0.12 * jetP]}>
                    <sphereGeometry args={[0.09 + jetP * 0.16, 10, 10]} />
                    <meshBasicMaterial color="#38BDF8" transparent opacity={(1 - jetP) * 0.85} />
                  </mesh>
                );
              })}
            </group>
          )}
        </group>

        {/* Internal Rising Red Steam Pressure Spheres */}
        {stage <= 2 &&
          steamBalls.map((sb, idx) => {
            const sy = lerp(-0.2, 0.65, (globalSec * 1.2 + sb.phase) % 1);
            return (
              <mesh key={idx} position={[sb.x, sy, sb.z]}>
                <sphereGeometry args={[0.075, 10, 10]} />
                <meshBasicMaterial color={stage === 0 ? '#38BDF8' : '#EF4444'} transparent opacity={0.78} />
              </mesh>
            );
          })}
      </group>
    </>
  );
};
