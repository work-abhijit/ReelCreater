import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'stomach-cutaway':
      return 0;
    case 'acid-drop':
      return 1;
    case 'polymer-shield':
      return 2;
    case 'peristalsis-48h':
      return 3;
    case 'gut-clear-loop':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const ChewingGumScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const enzymes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        ang: (i / 12) * Math.PI * 2,
        r: 0.56 + (i % 3) * 0.14,
        yOff: ((i % 4) - 1.5) * 0.16,
      })),
    [],
  );

  let camPos: [number, number, number] = [2.4, 0.25, 6.8];
  let camTarget: [number, number, number] = [0, 0.05, 0];
  let fov = 42;
  let rimColor = '#F472B6';
  let accentColor = '#34D399';
  let accentPos: [number, number, number] = [0, -0.2, 3.0];

  if (stage === 0) {
    // Translucent 3D esophagus & J-shaped stomach cutaway
    const phaseA = lerpVec3([2.4, 0.25, 6.8], [1.6, 0.85, 5.2], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.4, 0.55, 4.7], [1.1, 0.2, 4.5], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.2, 0];
    fov = lerp(42, 40, halfCut);
    rimColor = '#F472B6';
    accentColor = '#34D399';
  } else if (stage === 1) {
    // Pink gum dropping down esophagus into glowing green HCl acid pool
    const phaseA = lerpVec3([1.4, 1.35, 4.4], [1.2, 0.15, 3.8], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.1, -0.1, 3.45], [0.95, -0.25, 3.2], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -0.05, 0];
    fov = lerp(39, 36, halfCut);
    rimColor = '#10B981';
    accentColor = '#34D399';
    accentPos = [0, -0.3, 2.2];
  } else if (stage === 2) {
    // Macro enzyme bounce off synthetic butyl polymer shield inside stomach acid
    const phaseA = lerpVec3([1.55, 0.05, 4.0], [1.2, -0.1, 3.45], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.2, 0.0, 3.5], [1.1, -0.15, 3.65], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.05, -0.22, 0.1];
    fov = lerp(38, 36, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#EC4899';
    accentPos = [0.2, 0.1, 1.9];
  } else if (stage === 3) {
    // Intestinal peristalsis waves squeezing unbroken gum over 48 hours
    const phaseA = lerpVec3([1.3, -0.95, 4.4], [-1.35, -1.25, 3.9], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.8, -1.45, 3.8], [1.65, -1.2, 4.5], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -1.35, 0];
    fov = lerp(39, 41, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#FB7185';
    accentPos = [0, -1.3, 2.4];
  } else {
    // Exit clear cutaway smoothly looping back to stage 0
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const clearCam = lerpVec3([-1.4, -0.4, 5.4], [1.9, 0.1, 6.1], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.4, 0.25, 6.8];
    camPos = lerpVec3(clearCam, resetCam, cutLoop);
    camTarget = lerpVec3([0, -0.35, 0], [0, 0.05, 0], cutLoop);
    fov = lerp(40, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  // Pink chewing gum trajectory across beats
  let gumPos: [number, number, number] = [0.05, 1.85, 0.05];
  if (stage === 0) gumPos = [0.05, lerp(2.1, 1.45, p), 0.05];
  else if (stage === 1) gumPos = [0.05, lerp(1.45, -0.24, Easing.in(Easing.quad)(clamp01(p / 0.65))), 0.08];
  else if (stage === 2) gumPos = [0.05 + Math.sin(globalSec * 3) * 0.04, -0.22 + Math.cos(globalSec * 4) * 0.03, 0.1];
  else if (stage === 3) gumPos = [lerp(-0.95, 1.15, p), -1.35 + Math.sin(p * Math.PI * 3) * 0.18, 0.12];
  else gumPos = [lerp(1.15, 2.4, clamp01(p / 0.55)), -1.55 - clamp01(p / 0.55) * 0.7, 0.1];

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Translucent Vertical Esophagus Tube */}
      <mesh position={[0, 1.45, 0]}>
        <cylinderGeometry args={[0.26, 0.28, 2.0, 24]} />
        <meshStandardMaterial color="#FB7185" transparent opacity={0.26} roughness={0.25} side={2} />
      </mesh>

      {/* Stylized Translucent J-Shaped Stomach Chamber */}
      <group position={[0.12, -0.1, 0]}>
        <mesh rotation={[0, 0, -0.28]}>
          <capsuleGeometry args={[0.72, 1.05, 16, 28]} />
          <meshStandardMaterial color="#F472B6" transparent opacity={0.22} roughness={0.25} side={2} />
        </mesh>
        {/* Glowing Neon Green Hydrochloric Stomach Acid Pool */}
        <mesh position={[0.04, -0.34, 0]}>
          <cylinderGeometry args={[0.65, 0.58, 0.42 + Math.sin(globalSec * 4) * 0.03, 24]} />
          <meshStandardMaterial
            color="#10B981"
            emissive="#059669"
            emissiveIntensity={0.95}
            transparent
            opacity={0.72}
          />
        </mesh>
      </group>

      {/* Coiled Lower Intestinal Tract (Stages 0, 3, 4) */}
      <group position={[0, -1.35, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.35, 0.48, 0.7]}>
          <torusGeometry args={[1.05, 0.24, 14, 36]} />
          <meshStandardMaterial color="#FB7185" transparent opacity={0.28} roughness={0.3} side={2} />
        </mesh>
        {/* Muscular Peristalsis Wave Rings squeezing along intestine */}
        {stage === 3 &&
          [0, 1, 2].map((wi) => {
            const wx = -1.1 + ((p * 1.4 + wi * 0.32) % 1) * 2.2;
            const wy = Math.sin(wx * 2.4) * 0.14;
            return (
              <mesh key={wi} position={[wx, wy, 0.08]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.3, 0.045, 10, 24]} />
                <meshStandardMaterial color="#F59E0B" emissive="#F59E0B" emissiveIntensity={1.3} />
              </mesh>
            );
          })}
      </group>

      {/* Acid Enzyme Spheres Bouncing Off Gum Shield in Stage 1-2 */}
      {(stage === 1 || stage === 2) &&
        enzymes.map((e, idx) => {
          const bounce = 0.28 + Math.abs(Math.sin(globalSec * 5.2 + idx * 0.7)) * 0.35;
          const ang = e.ang + globalSec * 1.4;
          return (
            <mesh
              key={idx}
              position={[
                gumPos[0] + Math.cos(ang) * bounce,
                gumPos[1] + e.yOff,
                gumPos[2] + Math.sin(ang) * bounce,
              ]}
            >
              <sphereGeometry args={[0.048, 10, 10]} />
              <meshStandardMaterial color="#34D399" emissive="#10B981" emissiveIntensity={1.2} />
            </mesh>
          );
        })}

      {/* Intact Glowing Pink Synthetic Chewing Gum Sphere + Butyl Shield */}
      {(stage < 4 || p < 0.72) && (
        <group position={gumPos}>
          <mesh>
            <sphereGeometry args={[0.19, 24, 24]} />
            <meshStandardMaterial
              color="#EC4899"
              emissive="#F472B6"
              emissiveIntensity={0.65}
              roughness={0.28}
              metalness={0.12}
            />
          </mesh>
          {stage === 2 && (
            <mesh rotation={[globalSec * 1.6, globalSec * 1.2, 0]}>
              <icosahedronGeometry args={[0.29, 1]} />
              <meshBasicMaterial color="#38BDF8" wireframe transparent opacity={0.78} />
            </mesh>
          )}
        </group>
      )}
    </>
  );
};
