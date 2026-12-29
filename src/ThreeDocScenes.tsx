import React, { useMemo } from 'react';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// R3F ignores dynamic camera={{ position }} prop updates after mount; CameraRig updates position & lookAt every frame deterministically.
const CameraRig: React.FC<{
  position: [number, number, number];
  target?: [number, number, number];
}> = ({ position, target = [0, 0, 0] }) => {
  const { camera } = useThree();
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateMatrixWorld();
  return null;
};

const CanyonTerrainMesh: React.FC = () => {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(46, 36, 56, 44);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Deep V-shaped Chenab canyon centered around x = 0 with meandering curve
      const riverCenter = Math.sin(z * 0.14) * 1.4;
      const dist = Math.abs(x - riverCenter);
      const canyonWall = Math.pow(Math.max(0, dist - 1.3), 1.32) * 0.95;
      const ridgeNoise =
        Math.sin(x * 0.55 + z * 0.3) * 0.45 +
        Math.cos(x * 0.28 - z * 0.48) * 0.65 +
        Math.sin(x * 1.15 + z * 0.9) * 0.18;
      const y = dist < 1.25 ? -4.25 : Math.min(4.6, -4.1 + canyonWall + Math.max(0, dist - 1.6) * 0.12 * ridgeNoise);
      pos.setY(i, y);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <group>
      <mesh geometry={geo} receiveShadow>
        <meshStandardMaterial color="#273957" roughness={0.86} metalness={0.12} flatShading />
      </mesh>
      <mesh geometry={geo} position={[0, 0.025, 0]}>
        <meshBasicMaterial color="#22D3EE" wireframe transparent opacity={0.22} />
      </mesh>
    </group>
  );
};

const BridgeArchAndDeck: React.FC<{
  xrayMix?: number;
  showConcreteCore?: boolean;
  trainU?: number;
  yOffset?: number;
}> = ({ xrayMix = 0, showConcreteCore = false, trainU = 0.5, yOffset = 0 }) => {
  // Parabolic arch segments across x in [-5.8, 5.8], peak y = 1.9, springs at y = -2.4
  const archSegments = useMemo(() => {
    const segs: Array<{ pos: [number, number, number]; rot: number; len: number; xMid: number }> = [];
    const N = 22;
    const halfW = 5.8;
    const archY = (x: number) => 1.95 - 4.35 * (x / halfW) * (x / halfW);
    for (let i = 0; i < N; i++) {
      const x0 = -halfW + (2 * halfW * i) / N;
      const x1 = -halfW + (2 * halfW * (i + 1)) / N;
      const y0 = archY(x0);
      const y1 = archY(x1);
      const dx = x1 - x0;
      const dy = y1 - y0;
      segs.push({
        pos: [(x0 + x1) / 2, (y0 + y1) / 2, 0],
        rot: Math.atan2(dy, dx),
        len: Math.hypot(dx, dy) + 0.04,
        xMid: (x0 + x1) / 2,
      });
    }
    return segs;
  }, []);

  const spandrelColumns = useMemo(() => {
    const cols: Array<{ x: number; yBottom: number; h: number }> = [];
    const halfW = 5.8;
    const archY = (x: number) => 1.95 - 4.35 * (x / halfW) * (x / halfW);
    const deckY = 2.65;
    for (let k = -7; k <= 7; k++) {
      const x = k * 1.1;
      const yb = Math.abs(x) <= halfW ? archY(x) : -2.6;
      const h = Math.max(0.35, deckY - yb);
      cols.push({ x, yBottom: yb, h });
    }
    return cols;
  }, []);

  const kBracingStruts = useMemo(() => {
    const struts: Array<{ x: number; y: number; rot: number; len: number }> = [];
    const deckY = 2.55;
    for (let i = 0; i < spandrelColumns.length - 1; i++) {
      const c0 = spandrelColumns[i];
      const c1 = spandrelColumns[i + 1];
      if (Math.max(c0.h, c1.h) < 0.72) continue;
      // Alternating Warren diagonal truss struts between spandrel piers
      const pairs: Array<[number, number, number, number]> =
        i % 2 === 0
          ? [[c0.x, c0.yBottom + 0.12, c1.x, deckY]]
          : [[c0.x, deckY, c1.x, c1.yBottom + 0.12]];
      // Double K-brace on tallest canyon-wall approach bays
      if (Math.min(c0.h, c1.h) > 1.8) {
        pairs.push(
          i % 2 === 0
            ? [c0.x, deckY, c1.x, c1.yBottom + 0.12]
            : [c0.x, c0.yBottom + 0.12, c1.x, deckY],
        );
      }
      for (const [x0, y0, x1, y1] of pairs) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        struts.push({
          x: (x0 + x1) / 2,
          y: (y0 + y1) / 2,
          rot: Math.atan2(dy, dx),
          len: Math.hypot(dx, dy),
        });
      }
    }
    return struts;
  }, [spandrelColumns]);

  const oheMasts = useMemo(() => [-7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2], []);

  const wireMode = xrayMix > 0.45;
  const solidOpacity = clamp01(1 - xrayMix * 0.72);
  const trainX = interpolate(clamp01(trainU), [0, 1], [-6.8, 6.8]);

  return (
    <group position={[0, yOffset, 0]}>
      {/* Twin parabolic steel arch ribs (front & rear z = +-0.58) */}
      {[-0.58, 0.58].map((zOff, ribIdx) => (
        <group key={ribIdx} position={[0, 0, zOff]}>
          {archSegments.map((s, idx) => {
            const segMix = clamp01(xrayMix * 1.6 - (idx / archSegments.length) * 0.6);
            const useWire = segMix > 0.35;
            return (
              <group key={idx} position={[s.pos[0], s.pos[1], 0]} rotation={[0, 0, s.rot]}>
                {/* Outer steel box chord */}
                <mesh>
                  <boxGeometry args={[s.len, 0.42, 0.38]} />
                  <meshStandardMaterial
                    color={useWire ? '#22D3EE' : '#64748B'}
                    emissive={useWire ? '#0891B2' : '#1E293B'}
                    emissiveIntensity={useWire ? 1.15 : 0.25}
                    wireframe={useWire}
                    metalness={0.75}
                    roughness={0.3}
                  />
                </mesh>
                {/* Internal concrete-filled core revealed inside cyan X-ray */}
                {showConcreteCore && useWire && (
                  <mesh>
                    <boxGeometry args={[s.len * 0.96, 0.26, 0.26]} />
                    <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={1.85} roughness={0.3} />
                  </mesh>
                )}
              </group>
            );
          })}
        </group>
      ))}

      {/* Lateral cross-bracing frames linking twin arch ribs */}
      {archSegments.map((s, idx) =>
        idx % 2 === 0 ? (
          <mesh key={`tie-${idx}`} position={[s.pos[0], s.pos[1], 0]}>
            <boxGeometry args={[0.1, 0.14, 1.16]} />
            <meshStandardMaterial
              color={wireMode ? '#38BDF8' : '#475569'}
              emissive={wireMode ? '#0284C7' : '#000000'}
              emissiveIntensity={wireMode ? 0.85 : 0}
              wireframe={wireMode}
              metalness={0.72}
              roughness={0.35}
            />
          </mesh>
        ) : null,
      )}

      {/* Vertical viaduct & spandrel piers */}
      {spandrelColumns.map((c, idx) => (
        <group key={idx}>
          {[-0.54, 0.54].map((zOff, j) => (
            <mesh key={j} position={[c.x, c.yBottom + c.h / 2, zOff]}>
              <boxGeometry args={[0.14, c.h, 0.14]} />
              <meshStandardMaterial
                color={wireMode ? '#38BDF8' : '#475569'}
                emissive={wireMode ? '#0284C7' : '#000000'}
                emissiveIntensity={wireMode ? 0.85 : 0}
                wireframe={wireMode}
                metalness={0.68}
                roughness={0.35}
                transparent
                opacity={solidOpacity}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Diagonal steel truss K-bracing struts across spandrel bays */}
      {kBracingStruts.map((b, idx) => (
        <group key={`kb-${idx}`}>
          {[-0.54, 0.54].map((zOff, j) => (
            <mesh key={j} position={[b.x, b.y, zOff]} rotation={[0, 0, b.rot]}>
              <boxGeometry args={[b.len, 0.065, 0.065]} />
              <meshStandardMaterial
                color={wireMode ? '#22D3EE' : '#64748B'}
                emissive={wireMode ? '#0891B2' : '#0F172A'}
                emissiveIntensity={wireMode ? 0.85 : 0.15}
                wireframe={wireMode}
                metalness={0.72}
                roughness={0.35}
                transparent
                opacity={solidOpacity}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Deck roadway & twin railway girders */}
      <mesh position={[0, 2.72, 0]}>
        <boxGeometry args={[18.2, 0.28, 1.55]} />
        <meshStandardMaterial
          color={wireMode ? '#22D3EE' : '#334155'}
          emissive={wireMode ? '#0E7490' : '#0F172A'}
          emissiveIntensity={wireMode ? 0.75 : 0.25}
          wireframe={wireMode}
          metalness={0.65}
          roughness={0.35}
        />
      </mesh>
      {[-0.74, 0.74].map((rz, rIdx) => (
        <mesh key={`guard-${rIdx}`} position={[0, 2.91, rz]}>
          <boxGeometry args={[18.2, 0.1, 0.05]} />
          <meshStandardMaterial color={wireMode ? '#38BDF8' : '#64748B'} metalness={0.75} roughness={0.3} />
        </mesh>
      ))}

      {/* Overhead Railway Electrification (OHE) catenary masts & 25kV contact wire */}
      {oheMasts.map((mx, mi) => (
        <group key={`ohe-${mi}`} position={[mx, 3.25, 0]}>
          {[-0.66, 0.66].map((mz, mzi) => (
            <mesh key={mzi} position={[0, 0, mz]}>
              <boxGeometry args={[0.06, 0.92, 0.06]} />
              <meshStandardMaterial color={wireMode ? '#38BDF8' : '#94A3B8'} metalness={0.8} roughness={0.25} />
            </mesh>
          ))}
          <mesh position={[0, 0.46, 0]}>
            <boxGeometry args={[0.06, 0.06, 1.38]} />
            <meshStandardMaterial color={wireMode ? '#38BDF8' : '#94A3B8'} metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.55, 0]}>
        <boxGeometry args={[17.8, 0.025, 0.025]} />
        <meshBasicMaterial color={wireMode ? '#67E8F9' : '#38BDF8'} transparent opacity={0.82} />
      </mesh>

      {/* Stylized Orange/White Express Train moving across deck */}
      {xrayMix < 0.25 && (
        <group position={[trainX, 3.04, 0]}>
          {[-1.55, -0.52, 0.52, 1.55].map((cx, ci) => (
            <mesh key={ci} position={[cx, 0, 0]}>
              <boxGeometry args={[0.92, 0.36, 0.42]} />
              <meshStandardMaterial
                color={ci === 0 || ci === 3 ? '#F97316' : '#F8FAFC'}
                emissive={ci === 0 || ci === 3 ? '#EA580C' : '#94A3B8'}
                emissiveIntensity={0.45}
                metalness={0.4}
                roughness={0.28}
              />
            </mesh>
          ))}
          <pointLight position={[2.1, 0.1, 0]} color="#FDE68A" intensity={2.4} distance={4.5} />
        </group>
      )}
    </group>
  );
};

/* ---------- Mode 1: 3D Himalayan Gorge + Eiffel Tower Scale Comparison ---------- */
export const ThreeGorgeScene: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = clamp01(frame / Math.max(1, durationInFrames - 1));
  const e = Easing.inOut(Easing.cubic)(p);

  const camX = interpolate(e, [0, 0.55, 1], [-4.8, 0.4, 3.4]);
  const camY = interpolate(e, [0, 0.55, 1], [0.55, 2.05, 3.05]);
  const camZ = interpolate(e, [0, 0.55, 1], [16.4, 13.8, 14.8]);

  // Early reveal (p = 0.08 -> 0.34) so mobile viewers see scale punch right inside the hook!
  const eiffelReveal = clamp01((p - 0.08) / 0.26);
  const eiffelY = interpolate(Easing.out(Easing.back(1.15))(eiffelReveal), [0, 1], [-9.2, -1.15]);

  // 36 diagonal 266 km/h gorge wind streaks active from frame 0
  const windStreaks = useMemo(() => {
    const items: Array<{ x0: number; y0: number; z: number; len: number; speed: number; thick: number }> = [];
    for (let i = 0; i < 36; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin((i + 17) * 78.233) * 19341.123;
      const r2 = s2 - Math.floor(s2);
      items.push({
        x0: r1 * 22 - 11,
        y0: -1.8 + r2 * 6.4,
        z: -3.4 + ((i * 1.13) % 7.2),
        len: 0.95 + (i % 4) * 0.48,
        speed: 0.95 + (i % 5) * 0.28,
        thick: i % 3 === 0 ? 0.045 : 0.026,
      });
    }
    return items;
  }, []);

  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [camX, camY, camZ], fov: 48, near: 0.1, far: 100 }}
      style={{ width: '100%', height: '100%' }}
    >
      <CameraRig position={[camX, camY, camZ]} target={[0, -0.35, 0]} />
      <color attach="background" args={['#081022']} />
      <fog attach="fog" args={['#081022', 14, 42]} />
      <ambientLight intensity={1.08} color="#93C5FD" />
      <directionalLight position={[10, 16, 12]} intensity={2.65} color="#F8FAFC" />
      <directionalLight position={[-10, 8, -6]} intensity={1.4} color="#38BDF8" />

      <CanyonTerrainMesh />

      {/* Winding river surface */}
      <mesh position={[0, -4.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.4, 36]} />
        <meshStandardMaterial color="#0EA5E9" emissive="#0284C7" emissiveIntensity={0.65} roughness={0.2} metalness={0.6} />
      </mesh>

      <BridgeArchAndDeck trainU={p} yOffset={0.1} />

      {/* 36 fast 266 km/h diagonal gorge wind tracer streaks */}
      {windStreaks.map((ws, idx) => {
        const span = 22;
        const travel = (ws.x0 + 11 + p * ws.speed * 26) % span;
        const x = travel - 11;
        const y = ws.y0 + Math.sin(p * Math.PI * 4 + idx) * 0.14;
        const edgeFade = Math.sin(clamp01(travel / span) * Math.PI);
        return (
          <mesh key={`gw-${idx}`} position={[x, y, ws.z]} rotation={[0, 0, -0.14]}>
            <boxGeometry args={[ws.len, ws.thick, ws.thick]} />
            <meshBasicMaterial
              color={idx % 4 === 0 ? '#67E8F9' : '#BAE6FD'}
              transparent
              opacity={0.78 * edgeFade}
            />
          </mesh>
        );
      })}

      {/* 4-tier translucent cyan CAD Eiffel Tower (324 m vs 359 m) + peak datum ring */}
      {eiffelReveal > 0.02 && (
        <group position={[2.25, eiffelY, 1.35]}>
          {/* Tier 1: Wide splayed base legs */}
          <mesh position={[0, -2.15, 0]} rotation={[0, Math.PI / 4, 0]}>
            <cylinderGeometry args={[0.92, 1.62, 1.25, 4, 1, true]} />
            <meshBasicMaterial color="#06B6D4" wireframe transparent opacity={0.8 * eiffelReveal} />
          </mesh>
          {/* Tier 2: Lower-mid lattice */}
          <mesh position={[0, -0.92, 0]} rotation={[0, Math.PI / 4, 0]}>
            <cylinderGeometry args={[0.52, 0.92, 1.25, 4, 2, true]} />
            <meshBasicMaterial color="#22D3EE" wireframe transparent opacity={0.88 * eiffelReveal} />
          </mesh>
          {/* Tier 3: Upper tapered lattice */}
          <mesh position={[0, 0.52, 0]} rotation={[0, Math.PI / 4, 0]}>
            <cylinderGeometry args={[0.2, 0.52, 1.65, 4, 2, true]} />
            <meshBasicMaterial color="#22D3EE" wireframe transparent opacity={0.94 * eiffelReveal} />
          </mesh>
          {/* Tier 4: Broadcast spire mast */}
          <mesh position={[0, 2.0, 0]} rotation={[0, Math.PI / 4, 0]}>
            <cylinderGeometry args={[0.03, 0.2, 1.38, 4, 1, true]} />
            <meshBasicMaterial color="#A5F3FC" wireframe transparent opacity={0.98 * eiffelReveal} />
          </mesh>
          {/* 324 m observation datum marker ring around spire tip */}
          <mesh position={[0, 2.55, 0]} rotation={[Math.PI / 2, 0, p * Math.PI * 2]}>
            <torusGeometry args={[0.55, 0.035, 8, 28]} />
            <meshBasicMaterial color="#FACC15" transparent opacity={0.92 * eiffelReveal} />
          </mesh>
        </group>
      )}
    </ThreeCanvas>
  );
};

/* ---------- Mode 2: Solid Steel Arch -> Glowing Cyan X-Ray & Concrete Core ---------- */
export const ThreeXrayScene: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = clamp01(frame / Math.max(1, durationInFrames - 1));

  // Snappy 5%->58% laser X-ray sweep exposing thick orange concrete core inside steel tubes
  const xrayMix = clamp01((p - 0.05) / 0.53);
  const scanX = interpolate(xrayMix, [0, 1], [-5.6, 5.6]);

  const camX = interpolate(p, [0, 1], [-4.8, 3.8]);
  const camY = interpolate(p, [0, 1], [-0.3, 1.05]);
  const camZ = interpolate(p, [0, 0.45, 1], [14.0, 11.4, 12.4]);

  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [camX, camY, camZ], fov: 46, near: 0.1, far: 80 }}
      style={{ width: '100%', height: '100%' }}
    >
      <CameraRig position={[camX, camY, camZ]} target={[0, -0.15, 0]} />
      <color attach="background" args={['#050A15']} />
      <fog attach="fog" args={['#050A15', 12, 34]} />
      <ambientLight intensity={0.92} color="#7DD3FC" />
      <directionalLight position={[6, 10, 8]} intensity={2.45} color="#F8FAFC" />
      <pointLight position={[scanX, 0.6, 2.5]} color="#22D3EE" intensity={xrayMix > 0.04 && xrayMix < 0.96 ? 10.5 : 3.5} distance={11} />

      <group rotation={[0, 0.22 - p * 0.35, 0]}>
        <BridgeArchAndDeck xrayMix={xrayMix} showConcreteCore yOffset={-0.35} />
        {/* Dual-layer glowing cyan laser scan sheet sweeping through the arch */}
        {xrayMix > 0.02 && xrayMix < 0.98 && (
          <group position={[scanX, 0.0, 0]}>
            <mesh>
              <planeGeometry args={[0.07, 7.6]} />
              <meshBasicMaterial color="#E0F2FE" side={THREE.DoubleSide} transparent opacity={0.96} />
            </mesh>
            <mesh>
              <planeGeometry args={[0.42, 7.8]} />
              <meshBasicMaterial color="#22D3EE" side={THREE.DoubleSide} transparent opacity={0.34} />
            </mesh>
          </group>
        )}
      </group>

      {/* Subtle architectural reference floor grid */}
      <gridHelper args={[24, 24, '#0E7490', '#0F172A']} position={[0, -3.5, 0]} />
    </ThreeCanvas>
  );
};

/* ---------- Mode 3: 3D Twin-Deck Aerodynamic Wind Tunnel Cross-Section ---------- */
export const ThreeWindScene: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = clamp01(frame / Math.max(1, durationInFrames - 1));

  // 6 CFD aerodynamic streamline ribbons (2 upper laminar, 2 central vent-slot jets, 2 bottom chamfered)
  const curves = useMemo(() => {
    const specs = [
      // Upper laminar flow accelerating smoothly over deck fairing
      [[-8.2, 1.48, -0.75], [-2.8, 1.56, -0.45], [0, 1.92, -0.2], [2.8, 1.52, 0.1], [8.2, 1.42, 0.4]],
      [[-8.2, 0.72, 0.85], [-2.8, 0.84, 0.65], [0, 1.18, 0.35], [2.8, 0.8, 0.1], [8.2, 0.72, -0.2]],
      // Vent gap high-velocity jets passing right through central 1.2m slot between twin girders!
      [[-8.2, -0.04, 0.18], [-2.6, 0.02, 0.1], [0, 0.08, 0.0], [2.6, 0.02, -0.08], [8.2, -0.06, -0.15]],
      [[-8.2, -0.18, -0.16], [-2.6, -0.08, -0.08], [0, -0.02, 0.02], [2.6, -0.06, 0.08], [8.2, -0.16, 0.14]],
      // Lower chamfered under-deck flow
      [[-8.2, -0.96, 0.45], [-2.6, -1.16, 0.25], [0, -1.36, 0.05], [2.6, -1.14, -0.1], [8.2, -0.98, -0.3]],
      [[-8.2, -1.45, -0.55], [-2.6, -1.56, -0.35], [0, -1.72, -0.15], [2.6, -1.52, 0.1], [8.2, -1.42, 0.3]],
    ];
    return specs.map((pts) => new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))));
  }, []);

  // 40 fast CFD wind streak tracers rushing past the cross-section
  const windParticles = useMemo(() => {
    const arr: Array<{ x0: number; y: number; z: number; len: number; speed: number; isCore: boolean }> = [];
    for (let i = 0; i < 40; i++) {
      const h1 = Math.sin(i * 41.23 + 3.1) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 19.77 + 7.4) * 19341.123;
      const r2 = h2 - Math.floor(h2);
      const y = -1.6 + r2 * 3.4;
      const isCore = Math.abs(y) < 0.24;
      arr.push({
        x0: r1 * 16 - 8,
        y,
        z: isCore ? (r1 - 0.5) * 0.45 : -2.2 + ((i * 0.37) % 4.4),
        len: isCore ? 0.85 : 0.45 + (i % 3) * 0.22,
        speed: isCore ? 2.4 : 1.45 + (i % 4) * 0.22,
        isCore,
      });
    }
    return arr;
  }, []);

  const camAngle = interpolate(p, [0, 1], [-0.45, 0.48]);
  const camPos: [number, number, number] = [Math.sin(camAngle) * 7.6, 2.2, Math.cos(camAngle) * 7.6];
  // Subtle micro harmonic deck damping motion under 266 km/h gust load
  const deckMicroY = Math.sin(p * Math.PI * 10) * 0.028;

  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: camPos, fov: 44 }}
      style={{ width: '100%', height: '100%' }}
    >
      <CameraRig position={camPos} target={[0, -0.1, 0]} />
      <color attach="background" args={['#060A14']} />
      <ambientLight intensity={0.95} color="#BAE6FD" />
      <directionalLight position={[5, 8, 6]} intensity={2.25} color="#FFFFFF" />
      <directionalLight position={[-6, -3, -4]} intensity={1.3} color="#38BDF8" />

      {/* Twin separated aerodynamic deck girders + chamfered wind fairings leaving central 1.2m relief gap */}
      <group rotation={[0, 0.28, 0]} position={[0, -0.1, 0]}>
        <group position={[0, deckMicroY, 0]}>
          {[-0.95, 0.95].map((zPos, i) => (
            <group key={i} position={[0, 0, zPos]}>
              <mesh>
                <boxGeometry args={[5.8, 0.46, 0.92]} />
                <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.26} />
              </mesh>
              {/* Angled aerodynamic edge fairing nose cones */}
              <mesh position={[0, 0, i === 0 ? -0.58 : 0.58]} rotation={[Math.PI / 4, 0, 0]}>
                <boxGeometry args={[5.8, 0.32, 0.32]} />
                <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.45} metalness={0.75} roughness={0.25} />
              </mesh>
              {/* Rail track rails on deck */}
              {[-0.22, 0.22].map((rz, rIdx) => (
                <mesh key={rIdx} position={[0, 0.27, rz]}>
                  <boxGeometry args={[5.8, 0.08, 0.07]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        {/* 6 Streamline CFD ribbons + animated dual tracer spheres */}
        {curves.map((curve, idx) => {
          const isGap = idx === 2 || idx === 3;
          const phase = (p * (isGap ? 4.4 : 3.2) + idx * 0.19) % 1;
          const pt = curve.getPointAt(phase);
          const pt2 = curve.getPointAt((phase + 0.5) % 1);
          return (
            <group key={idx}>
              <mesh>
                <tubeGeometry args={[curve, 48, isGap ? 0.044 : 0.03, 8, false]} />
                <meshStandardMaterial
                  color={isGap ? '#FB923C' : '#22D3EE'}
                  emissive={isGap ? '#EA580C' : '#0284C7'}
                  emissiveIntensity={1.35}
                  transparent
                  opacity={isGap ? 0.9 : 0.72}
                />
              </mesh>
              <mesh position={[pt.x, pt.y, pt.z]}>
                <sphereGeometry args={[isGap ? 0.115 : 0.085, 10, 10]} />
                <meshBasicMaterial color={isGap ? '#FDBA74' : '#A5F3FC'} />
              </mesh>
              <mesh position={[pt2.x, pt2.y, pt2.z]}>
                <sphereGeometry args={[isGap ? 0.095 : 0.075, 10, 10]} />
                <meshBasicMaterial color={isGap ? '#FDBA74' : '#A5F3FC'} />
              </mesh>
            </group>
          );
        })}

        {/* 40 fast horizontal CFD streak tracers */}
        {windParticles.map((wp, idx) => {
          const travel = (wp.x0 + 8 + p * wp.speed * 16) % 16;
          const x = travel - 8;
          const fade = Math.sin(clamp01(travel / 16) * Math.PI);
          return (
            <mesh key={`wp-${idx}`} position={[x, wp.y, wp.z]}>
              <boxGeometry args={[wp.len, wp.isCore ? 0.035 : 0.022, 0.022]} />
              <meshBasicMaterial color={wp.isCore ? '#FDBA74' : '#7DD3FC'} transparent opacity={0.76 * fade} />
            </mesh>
          );
        })}
      </group>
      <gridHelper args={[22, 22, '#0284C7', '#0F172A']} position={[0, -2.5, 0]} />
    </ThreeCanvas>
  );
};

/* ---------- Mode 4: 3D Macro Seismic Isolation Bearing & Blast Anchor ---------- */
export const ThreeDamperScene: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = clamp01(frame / Math.max(1, durationInFrames - 1));

  // Brisk 22-half-cycle Zone V seismic wave shaking lower rock pier while top girder isolates cleanly!
  const quakeEnvelope = p > 0.1 && p < 0.9 ? Math.sin(((p - 0.1) / 0.8) * Math.PI) : 0;
  const quakeActive = Math.sin(p * Math.PI * 22) * 0.28 * quakeEnvelope;
  const orbitY = interpolate(p, [0, 1], [-0.38, 0.56]);
  const camPos: [number, number, number] = [Math.sin(orbitY) * 8.2, 2.15, Math.cos(orbitY) * 8.2];

  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: camPos, fov: 42 }}
      style={{ width: '100%', height: '100%' }}
    >
      <CameraRig position={camPos} target={[0, -0.1, 0]} />
      <color attach="background" args={['#060913']} />
      <ambientLight intensity={0.95} color="#CBD5E1" />
      <directionalLight position={[6, 8, 6]} intensity={2.25} color="#F8FAFC" />
      <pointLight position={[0, 0.2, 2.5]} color="#F59E0B" intensity={5.2} distance={8} />

      <group position={[0, -0.2, 0]}>
        {/* Moving lower rock foundation + concrete pier cap under earthquake load */}
        <group position={[quakeActive, -1.35, 0]}>
          <mesh>
            <boxGeometry args={[4.4, 1.5, 2.8]} />
            <meshStandardMaterial color="#334155" roughness={0.85} metalness={0.18} />
          </mesh>
          {/* Triple concentric expanding crimson seismic shockwave rings on bedrock */}
          {[0, 0.33, 0.66].map((offset, rIdx) => {
            const rp = (p * 3.4 + offset) % 1;
            const innerR = 1.6 + rp * 2.8;
            return (
              <mesh key={`sw-${rIdx}`} position={[0, -0.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[innerR, innerR + 0.26, 36]} />
                <meshBasicMaterial
                  color="#FB7185"
                  transparent
                  opacity={clamp01((1 - rp) * (0.35 + quakeEnvelope * 0.65))}
                  side={THREE.DoubleSide}
                />
              </mesh>
            );
          })}
        </group>

        {/* Center Elastomeric Steel-Lead Isolation Pad + Telescoping Hydraulic Dampers */}
        <group position={[quakeActive * 0.38, -0.05, 0]}>
          {[-0.36, 0, 0.36].map((yy, i) => (
            <mesh key={i} position={[0, yy, 0]}>
              <cylinderGeometry args={[1.1, 1.1, 0.22, 28]} />
              <meshStandardMaterial
                color={i === 1 ? '#F59E0B' : '#94A3B8'}
                emissive={i === 1 ? '#B45309' : '#000000'}
                emissiveIntensity={i === 1 ? 0.72 : 0}
                metalness={i === 1 ? 0.3 : 0.85}
                roughness={0.28}
              />
            </mesh>
          ))}
          {/* Dual cyan hydraulic damper housings with telescoping chrome piston rods */}
          {[-1.55, 1.55].map((dx, j) => {
            const tilt = (j === 0 ? 0.32 : -0.32) - quakeActive * 0.42;
            const pistonSlide = (j === 0 ? 1 : -1) * quakeActive * 0.75;
            return (
              <group key={j} position={[dx, 0, 0]} rotation={[0, 0, tilt]}>
                {/* Cyan fluid barrel */}
                <mesh position={[0, -0.18, 0]}>
                  <cylinderGeometry args={[0.17, 0.17, 1.05, 16]} />
                  <meshStandardMaterial color="#22D3EE" emissive="#0284C7" emissiveIntensity={0.95} metalness={0.72} roughness={0.2} />
                </mesh>
                {/* Telescoping bright chrome piston shaft */}
                <mesh position={[0, 0.46 + pistonSlide * 0.25, 0]}>
                  <cylinderGeometry args={[0.085, 0.085, 0.95, 14]} />
                  <meshStandardMaterial color="#F1F5F9" emissive="#94A3B8" emissiveIntensity={0.25} metalness={0.92} roughness={0.14} />
                </mesh>
              </group>
            );
          })}
        </group>

        {/* Steady isolated upper bridge girder holding rock-solid */}
        <group position={[0, 1.18, 0]}>
          <mesh>
            <boxGeometry args={[6.4, 0.88, 2.2]} />
            <meshStandardMaterial color="#1E293B" metalness={0.78} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[6.4, 0.12, 1.5]} />
            <meshStandardMaterial color="#E2E8F0" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      </group>
    </ThreeCanvas>
  );
};

/* ---------- Mode 5: Branded 3D Isometric 3x3 Cube Logo End-Card ---------- */
export const ThreeCtaCube: React.FC<{ durationInFrames: number }> = ({ durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = clamp01(frame / Math.max(1, durationInFrames - 1));

  const voxels = useMemo(() => {
    const items: Array<{ pos: [number, number, number]; white: boolean }> = [];
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          const isCornerWhite = (x === 1 && y === 1 && z === 1) || (x === 0 && y === 1 && z === 1) || (x === 1 && y === 0 && z === 1);
          items.push({ pos: [x * 0.68, y * 0.68, z * 0.68], white: isCornerWhite });
        }
      }
    }
    return items;
  }, []);

  const popScale = interpolate(Easing.out(Easing.back(1.25))(clamp01(p / 0.24)), [0, 1], [0.72, 1]);
  const rotY = Math.PI * 0.25 + p * Math.PI * 0.95;
  const floatY = Math.sin(p * Math.PI * 4) * 0.14;

  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [0, 0.5, 8.2], fov: 36 }}
      style={{ width: '100%', height: '100%' }}
    >
      <CameraRig position={[0, 0.5, 8.2]} target={[0, 0.35, 0]} />
      <color attach="background" args={['#060913']} />
      <ambientLight intensity={0.78} color="#FEF3C7" />
      <directionalLight position={[5, 8, 6]} intensity={2.25} color="#FFFFFF" />
      <pointLight position={[0, 1.5, 3]} color="#F59E0B" intensity={6.5} distance={10} />

      <group position={[0, 1.25 + floatY, 0]} rotation={[0.56, rotY, 0]} scale={[popScale, popScale, popScale]}>
        {voxels.map((v, i) => (
          <mesh key={i} position={v.pos}>
            <boxGeometry args={[0.56, 0.56, 0.56]} />
            <meshStandardMaterial
              color={v.white ? '#F8FAFC' : '#F59E0B'}
              emissive={v.white ? '#E2E8F0' : '#D97706'}
              emissiveIntensity={v.white ? 0.52 : 0.72}
              roughness={0.22}
              metalness={0.25}
            />
          </mesh>
        ))}
      </group>
    </ThreeCanvas>
  );
};
