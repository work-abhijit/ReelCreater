import React, { useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Easing, continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t);
export const easeOutCubic = Easing.out(Easing.cubic);
export const easeInOutCubic = Easing.inOut(Easing.cubic);

export function speedRamp01(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

/** Deterministic per-frame camera controller modeled on ThreeDocScenes CameraRig. */
export const CameraRig: React.FC<{
  position: [number, number, number];
  target?: [number, number, number];
  fov?: number;
}> = ({ position, target = [0, 0, 0], fov = 40 }) => {
  const { camera } = useThree();
  camera.position.set(position[0], position[1], position[2]);
  if ('fov' in camera && typeof fov === 'number' && Math.abs((camera as THREE.PerspectiveCamera).fov - fov) > 0.05) {
    (camera as THREE.PerspectiveCamera).fov = fov;
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
  }
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateMatrixWorld();
  return null;
};

/** Obsidian studio lighting rig with cool rim contrast and warm/danger accents. */
export const StudioLighting: React.FC<{
  rimColor?: string;
  keyColor?: string;
  accentPos?: [number, number, number];
  accentColor?: string;
  accentIntensity?: number;
}> = ({
  rimColor = '#38BDF8',
  keyColor = '#F8FAFC',
  accentPos = [0, 1.5, 4],
  accentColor = '#EF4444',
  accentIntensity = 4.5,
}) => (
  <>
    <color attach="background" args={['#080B12']} />
    <fog attach="fog" args={['#080B12', 11, 34]} />
    <ambientLight intensity={0.42} color="#CBD5E1" />
    <hemisphereLight args={['#38BDF8', '#090D16', 0.45]} />
    <directionalLight position={[7, 11, 9]} intensity={2.2} color={keyColor} />
    <directionalLight position={[-8, 5, -7]} intensity={2.4} color={rimColor} />
    <pointLight position={accentPos} color={accentColor} intensity={accentIntensity} distance={14} decay={1.6} />
  </>
);

/** Optional CC0 GLB asset loader (mounts under public/models/ via staticFile). */
export const GlbModelAsset: React.FC<{
  modelPath: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}> = ({ modelPath, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 }) => {
  const [scene, setScene] = useState<THREE.Group | null>(null);

  useEffect(() => {
    const handle = delayRender(`Loading GLB ${modelPath}`);
    let alive = true;
    const loader = new GLTFLoader();
    loader.load(
      staticFile(modelPath),
      (gltf) => {
        if (!alive) return;
        setScene(gltf.scene);
        continueRender(handle);
      },
      undefined,
      () => {
        if (!alive) return;
        continueRender(handle);
      },
    );
    return () => {
      alive = false;
    };
  }, [modelPath]);

  if (!scene) return null;
  return <primitive object={scene} position={position} rotation={rotation} scale={scale} />;
};
