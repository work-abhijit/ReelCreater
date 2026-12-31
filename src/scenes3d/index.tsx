import React from 'react';
import { AirplaneDoorScene } from './AirplaneDoorScene';
import { BatteryBlastScene } from './BatteryBlastScene';
import { CarBrakeFailScene } from './CarBrakeFailScene';
import { ElevatorFallScene } from './ElevatorFallScene';
import { GenericCutawayScene } from './GenericCutawayScene';
import { TrainCoinScene } from './TrainCoinScene';
import type { Scene3DProps } from './types';

export type Scene3DComponent = React.FC<Scene3DProps>;

export const SCENE_3D_REGISTRY: Record<string, Scene3DComponent> = {
  'elevator-fall': ElevatorFallScene,
  'lift-fall-physics-3d': ElevatorFallScene,
  'battery-blast': BatteryBlastScene,
  'phone-battery-blast-3d': BatteryBlastScene,
  'airplane-door': AirplaneDoorScene,
  'airplane-door-midflight-3d': AirplaneDoorScene,
  'car-brake-fail': CarBrakeFailScene,
  'car-brake-fail-survival-3d': CarBrakeFailScene,
  'train-coin': TrainCoinScene,
  'train-track-coin-3d': TrainCoinScene,
  'generic-cutaway': GenericCutawayScene,
};

export function resolveScene3D(key?: string, deckId?: string): Scene3DComponent {
  if (key && SCENE_3D_REGISTRY[key]) return SCENE_3D_REGISTRY[key];
  if (deckId && SCENE_3D_REGISTRY[deckId]) return SCENE_3D_REGISTRY[deckId];
  return GenericCutawayScene;
}

export { AirplaneDoorScene } from './AirplaneDoorScene';
export { BatteryBlastScene } from './BatteryBlastScene';
export { CarBrakeFailScene } from './CarBrakeFailScene';
export { ElevatorFallScene } from './ElevatorFallScene';
export { GenericCutawayScene } from './GenericCutawayScene';
export { TrainCoinScene } from './TrainCoinScene';
export type { Scene3DProps } from './types';
