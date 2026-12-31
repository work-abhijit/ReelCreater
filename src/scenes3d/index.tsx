import React from 'react';
import { AiVoiceScamScene } from './AiVoiceScamScene';
import { AirplaneDoorScene } from './AirplaneDoorScene';
import { BatteryBlastScene } from './BatteryBlastScene';
import { CarBrakeFailScene } from './CarBrakeFailScene';
import { CeilingFanScene } from './CeilingFanScene';
import { ChewingGumScene } from './ChewingGumScene';
import { ElevatorFallScene } from './ElevatorFallScene';
import { GenericCutawayScene } from './GenericCutawayScene';
import { LightningCarScene } from './LightningCarScene';
import { PressureCookerScene } from './PressureCookerScene';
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
  'ceiling-fan': CeilingFanScene,
  'ceiling-fan-airflow-3d': CeilingFanScene,
  'chewing-gum': ChewingGumScene,
  'chewing-gum-stomach-3d': ChewingGumScene,
  'pressure-cooker': PressureCookerScene,
  'pressure-cooker-valve-3d': PressureCookerScene,
  'lightning-car': LightningCarScene,
  'lightning-car-faraday-3d': LightningCarScene,
  'ai-voice-scam': AiVoiceScamScene,
  'ai-voice-scam-trap-3d': AiVoiceScamScene,
  'generic-cutaway': GenericCutawayScene,
};

export function resolveScene3D(key?: string, deckId?: string): Scene3DComponent {
  if (key && SCENE_3D_REGISTRY[key]) return SCENE_3D_REGISTRY[key];
  if (deckId && SCENE_3D_REGISTRY[deckId]) return SCENE_3D_REGISTRY[deckId];
  return GenericCutawayScene;
}

export { AiVoiceScamScene } from './AiVoiceScamScene';
export { AirplaneDoorScene } from './AirplaneDoorScene';
export { BatteryBlastScene } from './BatteryBlastScene';
export { CarBrakeFailScene } from './CarBrakeFailScene';
export { CeilingFanScene } from './CeilingFanScene';
export { ChewingGumScene } from './ChewingGumScene';
export { ElevatorFallScene } from './ElevatorFallScene';
export { GenericCutawayScene } from './GenericCutawayScene';
export { LightningCarScene } from './LightningCarScene';
export { PressureCookerScene } from './PressureCookerScene';
export { TrainCoinScene } from './TrainCoinScene';
export type { Scene3DProps } from './types';
