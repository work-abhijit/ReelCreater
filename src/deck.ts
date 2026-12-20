// Loose TypeScript view of a deck. The source of truth is schema/reel-deck.schema.json (validated before render).
export type Tone = 'red' | 'green' | 'amber';
export interface BeatBase {
  duration: number;
  badge: { label: string; tone: Tone | string };
  title: string;
  subs: string[];
  [k: string]: unknown;
}
export interface Deck {
  schemaVersion?: number;
  id: string;
  topic?: string;
  hud: { series: string; tag: string };
  beats: Record<'hook' | 'stack' | 'grid' | 'cascade' | 'impact' | 'fix' | 'close', BeatBase>;
  [k: string]: unknown;
}
