import React from 'react';
import { ElevatorFallScene } from './ElevatorFallScene';
import { GenericCutawayScene } from './GenericCutawayScene';
import type { Scene3DProps } from './types';

export type Scene3DComponent = React.FC<Scene3DProps>;

export const SCENE_3D_REGISTRY: Record<string, Scene3DComponent> = {
  'elevator-fall': ElevatorFallScene,
  'lift-fall-physics-3d': ElevatorFallScene,
  'generic-cutaway': GenericCutawayScene,
};

export function resolveScene3D(key?: string, deckId?: string): Scene3DComponent {
  if (key && SCENE_3D_REGISTRY[key]) return SCENE_3D_REGISTRY[key];
  if (deckId && SCENE_3D_REGISTRY[deckId]) return SCENE_3D_REGISTRY[deckId];
  return GenericCutawayScene;
}

export { ElevatorFallScene } from './ElevatorFallScene';
export { GenericCutawayScene } from './GenericCutawayScene';
export type { Scene3DProps } from './types';
