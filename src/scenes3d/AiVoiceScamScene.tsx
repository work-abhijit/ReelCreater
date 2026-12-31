import React, { useMemo } from 'react';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'reel-3sec-sample':
      return 0;
    case 'neural-voice-cube':
      return 1;
    case 'spoof-call-pulse':
      return 2;
    case 'upi-trap-lock':
      return 3;
    case 'safe-word-shield':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const AiVoiceScamScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const waveBars = useMemo(() => [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6], []);

  let camPos: [number, number, number] = [2.5, -0.2, 6.6];
  let camTarget: [number, number, number] = [0, 0.1, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#38BDF8';
  let accentPos: [number, number, number] = [0, 0.8, 3.0];

  if (stage === 0) {
    // 3D glowing phone playing a 3-second social reel with waveform equalizer
    const phaseA = lerpVec3([2.5, -0.2, 6.6], [1.65, 0.3, 4.9], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.4, 0.55, 4.4], [1.0, 0.15, 4.1], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [-0.6, 0.1, 0];
    fov = lerp(42, 40, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#22D3EE';
  } else if (stage === 1) {
    // Cyan voice waves extracted into spinning AI neural wireframe cube
    const phaseA = lerpVec3([1.4, 0.6, 4.6], [0.55, 0.35, 3.55], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-0.75, 0.7, 3.45], [0.9, 0.2, 3.7], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.25, 0.2, 0];
    fov = lerp(38, 36, halfCut);
    rimColor = '#A78BFA';
    accentColor = '#EF4444';
    accentPos = [0.3, 0.8, 2.2];
  } else if (stage === 2) {
    // Cloned crimson waveform pulsing straight into ringing family phone
    const phaseA = lerpVec3([1.9, 0.3, 4.7], [1.5, 0.15, 3.8], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([0.65, 0.55, 3.8], [2.1, -0.05, 4.2], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.95, 0.05, 0];
    fov = lerp(40, 38, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
    accentPos = [1.4, 0.4, 2.3];
  } else if (stage === 3) {
    // UPI warning lock & red urgent alarm ring around spoofed call
    const phaseA = lerpVec3([2.05, 0.35, 4.9], [1.65, 0.25, 4.35], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.75, 0.65, 4.4], [2.1, 0.35, 4.65], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.85, 0.08, 0];
    fov = lerp(41, 39, halfCut);
    rimColor = '#EF4444';
    accentColor = '#F97316';
    accentPos = [1.25, 0.5, 2.1];
  } else {
    // Emerald Family Safe Word hexagonal shield blocking cloned audio, resetting to stage 0
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const shieldCam = lerpVec3([0.85, 0.45, 4.4], [1.95, 0.1, 5.6], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.5, -0.2, 6.6];
    camPos = lerpVec3(shieldCam, resetCam, cutLoop);
    camTarget = lerpVec3([0.55, 0.1, 0], [0, 0.1, 0], cutLoop);
    fov = lerp(39, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#10B981';
  }

  const ringVibX = (stage === 2 || stage === 3) ? Math.sin(globalSec * 40) * 0.045 : 0;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Left Smartphone: Source 3-Second Public Social Reel */}
      <group position={[-1.45, 0.08, 0]} rotation={[0.05, 0.28, 0]}>
        <mesh>
          <boxGeometry args={[1.45, 2.65, 0.2]} />
          <meshStandardMaterial color="#0F172A" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0, 0.11]}>
          <planeGeometry args={[1.28, 2.42]} />
          <meshStandardMaterial color="#082F49" emissive="#0284C7" emissiveIntensity={0.45} />
        </mesh>
        {/* Live Reel Waveform Equalizer Bars */}
        {waveBars.map((wx, idx) => {
          const h = 0.28 + Math.abs(Math.sin(globalSec * 9.5 + idx * 0.8)) * 0.82;
          return (
            <mesh key={idx} position={[wx * 0.8, 0, 0.14]} scale={[1, h, 1]}>
              <boxGeometry args={[0.08, 0.8, 0.04]} />
              <meshStandardMaterial color="#38BDF8" emissive="#22D3EE" emissiveIntensity={1.1} />
            </mesh>
          );
        })}
      </group>

      {/* Center Neural AI Cloning Mesh Cube */}
      <group position={[0, 0.22, 0.15]} rotation={[globalSec * 0.8, globalSec * 1.15, 0]}>
        <mesh>
          <boxGeometry args={[0.88, 0.88, 0.88]} />
          <meshBasicMaterial color={stage >= 1 && stage <= 3 ? '#EF4444' : '#38BDF8'} wireframe />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[0.38, 1]} />
          <meshStandardMaterial
            color={stage >= 1 && stage <= 3 ? '#EF4444' : '#38BDF8'}
            emissive={stage >= 1 && stage <= 3 ? '#DC2626' : '#0EA5E9'}
            emissiveIntensity={1.15}
            metalness={0.6}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* Connecting Voice Waveform Pulses (Cyan Source -> AI -> Red Cloned Stream) */}
      {[-0.85, -0.55].map((px, i) => {
        const shift = ((globalSec * 1.8 + i * 0.4) % 1) * 0.55;
        return (
          <mesh key={`src-${i}`} position={[px + shift, 0.15, 0.1]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.16, 0.028, 8, 22]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.85} />
          </mesh>
        );
      })}
      {(stage >= 2 && stage <= 4) &&
        [0.45, 0.78].map((px, i) => {
          const shift = ((globalSec * 2.2 + i * 0.45) % 1) * 0.5;
          return (
            <mesh key={`atk-${i}`} position={[px + shift, 0.15, 0.1]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.19, 0.032, 8, 22]} />
              <meshBasicMaterial color="#EF4444" transparent opacity={stage === 4 ? 0.35 : 0.9} />
            </mesh>
          );
        })}

      {/* Right Smartphone: Ringing Family Victim Phone + UPI Trap Lock + Emerald Safe Word Shield */}
      <group position={[1.45 + ringVibX, 0.08, 0]} rotation={[0.05, -0.28, ringVibX * 0.8]}>
        <mesh>
          <boxGeometry args={[1.45, 2.65, 0.2]} />
          <meshStandardMaterial color="#0F172A" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0, 0.11]}>
          <planeGeometry args={[1.28, 2.42]} />
          <meshStandardMaterial
            color={stage === 4 ? '#064E3B' : stage >= 2 ? '#7F1D1D' : '#1E293B'}
            emissive={stage === 4 ? '#10B981' : stage >= 2 ? '#EF4444' : '#334155'}
            emissiveIntensity={stage === 4 ? 0.6 : stage >= 2 ? 0.75 : 0.25}
          />
        </mesh>

        {/* Stage 3 Red UPI Lock Warning Ring + 3D Padlock */}
        {stage === 3 && (
          <group position={[0, 0.15, 0.22]}>
            <mesh>
              <torusGeometry args={[0.45, 0.055, 12, 32]} />
              <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={1.3} />
            </mesh>
            <mesh position={[0, -0.1, 0]}>
              <boxGeometry args={[0.38, 0.32, 0.14]} />
              <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={0.85} />
            </mesh>
            <mesh position={[0, 0.08, 0]}>
              <torusGeometry args={[0.12, 0.036, 10, 20, Math.PI]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
            </mesh>
          </group>
        )}

        {/* Stage 4 Glowing Emerald Family Safe Word Shield Barrier */}
        {stage === 4 && (
          <group position={[-0.25, 0.05, 0.35]}>
            <mesh rotation={[0, -Math.PI / 6, 0]}>
              <cylinderGeometry args={[0.85, 0.85, 0.09, 6]} />
              <meshStandardMaterial
                color="#34D399"
                emissive="#10B981"
                emissiveIntensity={1.05}
                transparent
                opacity={0.78}
              />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <torusGeometry args={[0.92, 0.04, 10, 28]} />
              <meshBasicMaterial color="#22D3EE" />
            </mesh>
          </group>
        )}
      </group>
    </>
  );
};
