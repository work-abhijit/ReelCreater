import React from 'react';

export type WukongPose = {
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  lean?: number; // body tilt degrees (+ forward, - backward)
  crouch?: number; // 0 = standing, 1 = deep crouch
  stride?: number; // phase for walking/running/swimming leg & arm swing
  strideAmp?: number; // 0 = still, 1 = full run/swim
  leftArm?: number; // degrees
  rightArm?: number; // degrees
  headTilt?: number; // degrees
  eyeScale?: number; // 1 = normal, 1.5 = wide, 0.4 = squint/smirk
  capeFlutter?: number;
  crownGlow?: number;
  aura?: number;
  t?: number;
};

/**
 * Fully articulated, poseable Sun Wukong rig with stride cycle, crouch/squash-stretch,
 * two-jointed limbs, facial expressions, and flowing cape/feathers.
 */
export const WukongCharacter: React.FC<WukongPose> = ({
  x = 540,
  y = 1180,
  scale = 1,
  scaleX = 1,
  scaleY = 1,
  lean = 0,
  crouch = 0,
  stride = 0,
  strideAmp = 0,
  leftArm = -25,
  rightArm = -55,
  headTilt = 0,
  eyeScale = 1,
  capeFlutter = 1,
  crownGlow = 0.6,
  aura = 0,
  t = 0,
}) => {
  const breathe = Math.sin(t * 3.5) * 3;
  const wave1 = Math.sin(t * 8.5) * 28 * capeFlutter;
  const wave2 = Math.cos(t * 6.8) * 20 * capeFlutter;

  // Crouch lowers torso and bends knees outward
  const dropY = crouch * 46;
  const kneeOut = crouch * 26;
  const legSwing = Math.sin(stride) * 38 * strideAmp;
  const oppLegSwing = -legSwing;

  const lArmRot = leftArm + Math.sin(stride + Math.PI) * 28 * strideAmp;
  const rArmRot = rightArm + Math.sin(stride) * 28 * strideAmp;

  return (
    <g transform={`translate(${x}, ${y + breathe + dropY}) scale(${scale * scaleX}, ${scale * scaleY}) rotate(${lean})`}>
      {/* Golden aura */}
      {aura > 0.05 && (
        <ellipse
          cx={0}
          cy={-95}
          rx={125 + Math.sin(t * 9) * 12}
          ry={175 + Math.cos(t * 7) * 14}
          fill="url(#auraGrad)"
          opacity={aura * 0.6}
        />
      )}

      {/* Flowing red warrior cape / sash */}
      <path
        d={`M -18,-132 Q ${-115 + wave1 * 0.6 - lean * 2},-92 ${-170 + wave1 - lean * 3},-8 Q ${-120 + wave2},42 ${-55 + wave1 * 0.3},26 L -15,-70 Z`}
        fill="#DC2626"
        stroke="#7F1D1D"
        strokeWidth={3}
      />
      <path
        d={`M 18,-136 Q ${95 - wave2 * 0.5 - lean * 1.5},-105 ${145 - wave2 - lean * 2},-28 Q ${100 - wave1 * 0.3},18 ${45},6 L 15,-75 Z`}
        fill="#B91C1C"
        stroke="#7F1D1D"
        strokeWidth={3}
      />

      {/* Left Leg (articulated hip -> knee -> foot) */}
      <g transform={`translate(-18, -28) rotate(${legSwing})`}>
        <path
          d={`M 0,0 L ${-18 - kneeOut},${45 - crouch * 18} L ${-34 - kneeOut * 0.5},${96 - crouch * 34}`}
          stroke="#1E293B"
          strokeWidth={24}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <ellipse cx={-38 - kneeOut * 0.5} cy={100 - crouch * 34} rx={15} ry={8} fill="#0F172A" />
      </g>

      {/* Right Leg */}
      <g transform={`translate(18, -28) rotate(${oppLegSwing})`}>
        <path
          d={`M 0,0 L ${20 + kneeOut},${45 - crouch * 18} L ${38 + kneeOut * 0.5},${96 - crouch * 34}`}
          stroke="#0F172A"
          strokeWidth={24}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <ellipse cx={42 + kneeOut * 0.5} cy={100 - crouch * 34} rx={15} ry={8} fill="#020617" />
      </g>

      {/* Tiger-pelt waistcloth */}
      <path d="M -38,-40 L 38,-40 L 48,12 L -48,12 Z" fill="#F59E0B" stroke="#78350F" strokeWidth={3} />
      <path d="M -22,-32 L -10,-12 M 4,-34 L 14,-8 M 24,-28 L 32,-12" stroke="#451A03" strokeWidth={5} strokeLinecap="round" />

      {/* Torso */}
      <path d="M -34,-135 L 34,-135 L 26,-38 L -26,-38 Z" fill="#1E293B" stroke="#0F172A" strokeWidth={3} />
      <path d="M -32,-128 L 28,-48" stroke="#FACC15" strokeWidth={9} strokeLinecap="round" />

      {/* Back Arm */}
      <g transform={`translate(-28, -122) rotate(${lArmRot})`}>
        <path d="M 0,0 L -32,42 L -12,76" stroke="#334155" strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx={-10} cy={78} r={10} fill="#B45309" stroke="#78350F" strokeWidth={2} />
      </g>

      {/* Front Weapon Arm */}
      <g transform={`translate(28, -122) rotate(${rArmRot})`}>
        <path d="M 0,0 L 42,26 L 72,-8" stroke="#1E293B" strokeWidth={19} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx={74} cy={-10} r={11} fill="#D97706" stroke="#78350F" strokeWidth={2} />
      </g>

      {/* Head Group with tilt & expressive eyes */}
      <g transform={`translate(0, -142) rotate(${headTilt})`}>
        <circle cx={-28} cy={-24} r={10} fill="#B45309" stroke="#451A03" strokeWidth={2} />
        <circle cx={28} cy={-24} r={10} fill="#B45309" stroke="#451A03" strokeWidth={2} />
        <circle cx={0} cy={-26} r={27} fill="#D97706" stroke="#451A03" strokeWidth={3} />
        {/* Expressive Eyes */}
        <ellipse cx={-9} cy={-26} rx={5.5} ry={3.8 * eyeScale} fill="#FEF08A" />
        <ellipse cx={9} cy={-26} rx={5.5} ry={3.8 * eyeScale} fill="#FEF08A" />

        {/* Golden Headband Circlet + twin phoenix feathers */}
        <rect x={-28} y={-44} width={56} height={10} rx={5} fill="#FACC15" stroke="#92400E" strokeWidth={2} />
        {crownGlow > 0.1 && <circle cx={0} cy={-39} r={28 * crownGlow} fill="#FACC15" opacity={crownGlow * 0.35} />}
        <path
          d={`M -6,-48 Q ${-45 + wave2 * 0.4},-115 ${-95 + wave1 * 0.5},-135`}
          stroke="#FACC15"
          strokeWidth={6}
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={`M 6,-48 Q ${45 - wave1 * 0.4},-115 ${95 - wave2 * 0.5},-130`}
          stroke="#FDE047"
          strokeWidth={6}
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </g>
  );
};
