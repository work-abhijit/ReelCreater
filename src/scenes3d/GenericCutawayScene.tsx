import React from 'react';
import { CameraRig, GlbModelAsset, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

const ACCENT_HEX: Record<string, string> = {
  amber: '#FACC15',
  coral: '#FB7185',
  blue: '#38BDF8',
  emerald: '#34D399',
  violet: '#A78BFA',
};

/**
 * Procedural React Three Fiber cutaway diorama for any generated topic deck.
 * Supports optional CC0 .glb models (`beat.modelPath`) plus mechanical rotating rotor,
 * translucent housing cutaway, energy pulse rings, and 2.0-2.5s speed-ramped camera cuts.
 */
export const GenericCutawayScene: React.FC<Scene3DProps> = ({
  deck,
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const accent = ACCENT_HEX[deck.accent || 'amber'] || '#38BDF8';
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const cutMix = speedRamp01((p - 0.45) / 0.14);

  const presets: Array<[number, number, number]> = [
    [2.8, 1.1, 6.2],
    [-2.4, 2.2, 5.4],
    [0.8, -0.4, 4.4],
    [2.5, -1.3, 5.6],
    [0.2, 1.6, 5.9],
  ];
  const a = presets[beatIndex % presets.length];
  const b = presets[(beatIndex + 2) % presets.length];
  const camPos = lerpVec3(lerpVec3(a, [a[0] * 0.82, a[1] + 0.35, a[2] - 0.9], p), b, cutMix);
  const rotY = globalSec * 0.85 + beatIndex * 0.7;

  return (
    <>
      <CameraRig position={camPos} target={[0, 0, 0]} fov={lerp(42, 37, cutMix)} />
      <StudioLighting rimColor={accent} accentColor={accent} accentPos={[0, 1.2, 2.8]} accentIntensity={4.8} />

      {/* Precision wireframe grid stage */}
      <mesh position={[0, -2.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.4, 3.8, 48]} />
        <meshBasicMaterial color={accent} transparent opacity={0.18} />
      </mesh>

      {beat.modelPath ? (
        <GlbModelAsset modelPath={beat.modelPath} position={[0, -0.5, 0]} rotation={[0, rotY, 0]} scale={1.3} />
      ) : (
        <group rotation={[0.18, rotY, 0]}>
          {/* Translucent outer cutaway casing */}
          <mesh>
            <boxGeometry args={[2.6, 3.2, 2.2]} />
            <meshStandardMaterial color="#1E293B" transparent opacity={0.28} metalness={0.65} roughness={0.18} wireframe={beatIndex % 2 === 1} />
          </mesh>
          {/* Glowing internal physics/mechanism core */}
          <mesh rotation={[globalSec * 1.6, globalSec * 1.1, 0]}>
            <torusKnotGeometry args={[0.72, 0.2, 96, 16]} />
            <meshStandardMaterial color="#E2E8F0" emissive={accent} emissiveIntensity={0.85} metalness={0.85} roughness={0.18} />
          </mesh>
          {/* Orbital force vectors */}
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation={[i * 0.9, globalSec * (1.2 + i * 0.4), i * 0.5]}>
              <torusGeometry args={[1.35 + i * 0.2, 0.03, 10, 48]} />
              <meshBasicMaterial color={accent} transparent opacity={0.58 - i * 0.12} />
            </mesh>
          ))}
        </group>
      )}
    </>
  );
};
