import type { BreakoutBeat, BreakoutShortDeck } from '../deck';

export interface Scene3DProps {
  deck: BreakoutShortDeck;
  beatIndex: number;
  beat: BreakoutBeat;
  localSec: number;
  beatDur: number;
  globalSec: number;
  totalSec: number;
  subCutIdx: number;
  subCutProgress: number;
}
