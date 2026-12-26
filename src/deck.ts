// Loose TypeScript view of v1 (7-beat outage) and v2 (dynamic visual story) decks.
export type Tone = 'red' | 'green' | 'amber';
export type Accent = 'blue' | 'emerald' | 'coral' | 'amber' | 'violet';

export interface BeatBase {
  duration: number;
  badge: { label: string; tone: Tone | string };
  title: string;
  subs: string[];
  [k: string]: unknown;
}

export interface Deck {
  schemaVersion?: 1 | number;
  id: string;
  topic?: string;
  hud: { series: string; tag: string };
  beats: Record<'hook' | 'stack' | 'grid' | 'cascade' | 'impact' | 'fix' | 'close', BeatBase>;
  [k: string]: unknown;
}

export type StoryVisualKind = 'hero' | 'split' | 'flow' | 'meter' | 'queue' | 'cards' | 'alert' | 'verdict';

export interface StoryVisualItem {
  tag: string;
  title: string;
  detail: string;
  tone?: 'blue' | 'emerald' | 'coral' | 'amber' | 'neutral';
}

export interface StoryVisual {
  kind: StoryVisualKind;
  emoji: string;
  label: string;
  sub?: string;
  leftEmoji?: string;
  leftLabel?: string;
  leftSub?: string;
  rightEmoji?: string;
  rightLabel?: string;
  rightSub?: string;
  metricFrom?: number;
  metricTo?: number;
  metricPrefix?: string;
  metricUnit?: string;
  pct?: number;
  timerSec?: number;
  items?: StoryVisualItem[];
}

export interface StoryBeat {
  duration: number;
  accent: Accent;
  badge: string;
  headlineTop: string;
  headlineBottom: string;
  hi?: string;
  subHi?: string;
  subs: string[];
  voiceSubs: string[];
  scenePrompt?: string;
  sceneImage?: string;
  visual: StoryVisual;
  voice?: { lines: number[][] };
}

export interface StoryThumbnail {
  kicker: string;
  headline: string;
  highlight: string;
  stat: string;
  emoji: string;
  accent: Accent;
  sceneImage?: string;
}

export interface StoryDeck {
  schemaVersion: 2;
  id: string;
  theme?: 'sky-grid' | 'midnight-pro' | 'cream-grid' | 'mint-grid';
  channelHandle?: string;
  hud?: { series: string; tag: string };
  thumbnail: StoryThumbnail;
  beats: StoryBeat[];
  [k: string]: unknown;
}

export type LongFormSceneKind = 'chapter' | 'diagram' | 'comparison' | 'chart' | 'timeline' | 'checklist';

export interface LongFormPoint {
  tag: string;
  title: string;
  detail: string;
  value?: number;
}

export interface LongFormBeat {
  duration: number;
  chapterNo: number;
  chapterTitle: string;
  sceneKind: LongFormSceneKind;
  accent: Accent;
  headline: string;
  subheadline?: string;
  hi?: string;
  emoji?: string;
  points?: LongFormPoint[];
  left?: { label: string; emoji: string; detail: string };
  right?: { label: string; emoji: string; detail: string };
  subs: string[];
  voiceSubs: string[];
  voice?: { lines: number[][] };
}

export interface LongFormDeck {
  schemaVersion: 3;
  id: string;
  title: string;
  channelHandle?: string;
  theme?: 'obsidian-doc' | 'slate-studio' | 'amber-archive';
  thumbnail: StoryThumbnail;
  beats: LongFormBeat[];
  [k: string]: unknown;
}

export type AnyDeck = Deck | StoryDeck | LongFormDeck;
