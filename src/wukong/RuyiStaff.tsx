import React from 'react';

type StaffProps = {
  length?: number;
  thickness?: number;
  angle?: number;
  glow?: number;
  spinBlur?: number;
  x?: number;
  y?: number;
  opacity?: number;
};

/**
 * Animated Ruyi Jingu Bang (gold-banded iron pillar / staff / needle).
 * Scales smoothly from a 6-meter 8-ton pillar to a handheld staff to a tiny ear needle.
 */
export const RuyiStaff: React.FC<StaffProps> = ({
  length = 420,
  thickness = 22,
  angle = 0,
  glow = 0.6,
  spinBlur = 0,
  x = 0,
  y = 0,
  opacity = 1,
}) => {
  const half = length / 2;
  const bandH = Math.max(10, length * 0.11);
  const r = thickness / 2;

  return (
    <g transform={`translate(${x}, ${y}) rotate(${angle})`} opacity={opacity}>
      {spinBlur > 0.05 && (
        <g opacity={spinBlur * 0.45}>
          <circle cx={0} cy={0} r={half * 0.92} fill="none" stroke="#FACC15" strokeWidth={Math.max(4, thickness * 0.4)} strokeDasharray="90 55" />
          <circle cx={0} cy={0} r={half * 0.68} fill="none" stroke="#FEF08A" strokeWidth={Math.max(2, thickness * 0.25)} strokeDasharray="60 40" />
        </g>
      )}
      {glow > 0.05 && (
        <rect
          x={-r - 8}
          y={-half - 8}
          width={thickness + 16}
          height={length + 16}
          rx={r + 8}
          fill="#FACC15"
          opacity={glow * 0.25}
        />
      )}
      {/* Dark iron core */}
      <rect x={-r} y={-half} width={thickness} height={length} rx={r * 0.6} fill="url(#ironGrad)" stroke="#0F172A" strokeWidth={Math.max(2, thickness * 0.08)} />
      {/* Center metallic highlight */}
      <rect x={-r * 0.35} y={-half + 4} width={thickness * 0.28} height={Math.max(4, length - 8)} rx={2} fill="rgba(255,255,255,0.22)" />
      {/* Top & bottom gold bands */}
      <rect x={-r - 2} y={-half} width={thickness + 4} height={bandH} rx={3} fill="url(#goldGrad)" stroke="#78350F" strokeWidth={2} />
      <rect x={-r - 2} y={half - bandH} width={thickness + 4} height={bandH} rx={3} fill="url(#goldGrad)" stroke="#78350F" strokeWidth={2} />
      {/* Decorative center ring */}
      <rect x={-r - 1} y={-bandH * 0.35} width={thickness + 2} height={bandH * 0.7} rx={2} fill="url(#goldGrad)" opacity={0.9} />
    </g>
  );
};

/**
 * Ordinary wooden toothpick-like staff that snaps into two flying halves on impact.
 */
export const SnappingWoodStaff: React.FC<{
  x: number;
  y: number;
  splitProgress: number; // 0 = intact, 0..1 = snapping & flying apart
}> = ({ x, y, splitProgress }) => {
  const gap = splitProgress * 110;
  const rotL = -splitProgress * 38;
  const rotR = splitProgress * 44;
  const drop = splitProgress * splitProgress * 140;

  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Left half */}
      <g transform={`translate(${-gap}, ${drop}) rotate(${rotL})`}>
        <rect x={-160} y={-8} width={158} height={16} rx={5} fill="#A16207" stroke="#451A03" strokeWidth={3} />
        <polygon points="-2,-8 12,-2 -2,4 8,8 -2,8" fill="#FDE68A" />
      </g>
      {/* Right half */}
      <g transform={`translate(${gap}, ${drop * 0.9}) rotate(${rotR})`}>
        <rect x={2} y={-8} width={158} height={16} rx={5} fill="#A16207" stroke="#451A03" strokeWidth={3} />
        <polygon points="2,-8 -10,-3 2,2 -8,8 2,8" fill="#FDE68A" />
      </g>
      {/* Wood splinters flying */}
      {splitProgress > 0.05 && (
        <g opacity={Math.max(0, 1 - splitProgress * 1.1)}>
          <polygon points="0,0 18,-6 12,4" fill="#FDE68A" transform={`translate(${-splitProgress * 90}, ${-splitProgress * 130}) rotate(${splitProgress * 180})`} />
          <polygon points="0,0 16,5 6,12" fill="#D97706" transform={`translate(${splitProgress * 110}, ${-splitProgress * 100}) rotate(${-splitProgress * 220})`} />
          <polygon points="0,0 14,-8 18,2" fill="#FEF3C7" transform={`translate(${splitProgress * 40}, ${-splitProgress * 160}) rotate(${splitProgress * 140})`} />
        </g>
      )}
    </g>
  );
};
