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

export type EditorialDocMode =
  | 'three-gorge'
  | 'three-xray'
  | 'three-wind'
  | 'three-damper'
  | 'map-dem'
  | 'media-ui'
  | 'cta-cube';

export interface EditorialDocCallout {
  label: string;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  tone?: 'dark' | 'accent';
}

export interface EditorialDocBeat {
  duration: number;
  mode: EditorialDocMode;
  accent: Accent;
  headline: string;
  highlight?: string;
  subBadge?: string;
  media?: string;
  mediaCrop?: 'center' | 'top-clean';
  uiVariant?: 'none' | 'wind-cutoff' | 'cyclone-1964' | 'anemometer' | 'specs-compare';
  sfx?: 'whoosh' | 'thud' | 'scan' | 'alert' | 'chime' | 'click';
  source?: { label: string; detail?: string };
  quote?: { text: string; author: string; meta?: string };
  mapBar?: { left: string; right: string; statLeft: string; statRight: string };
  callouts?: EditorialDocCallout[];
  subs: string[];
  voiceSubs: string[];
  voice?: { lines: number[][] };
}

export interface EditorialDocDeck {
  schemaVersion: 4;
  id: string;
  title: string;
  channelHandle?: string;
  brandTitle?: string;
  ctaKeyword?: string;
  ctaPrompt?: string;
  showCaptions?: boolean;
  thumbnail: StoryThumbnail;
  beats: EditorialDocBeat[];
  [k: string]: unknown;
}

export interface PodcastClipWord {
  w: string;
  s: number;
  e: number;
  hi?: boolean;
}

export interface PodcastClipSegment {
  from: number;
  to: number;
  mode: 'solo' | 'split-2' | 'evidence' | 'wide';
  speaker: string;
  label?: string;
}

export interface PodcastClipCallout {
  from: number;
  to: number;
  kicker: string;
  quote: string;
  highlight?: string;
  source?: string;
}

export interface PodcastClipDeck {
  schemaVersion: 5;
  id: string;
  title: string;
  channelHandle?: string;
  showTitle: string;
  episodeLabel?: string;
  sourceUrl: string;
  license?: string;
  accent?: Accent;
  clipVideo: string;
  clipDuration?: number;
  duration: number;
  lastFrameImage?: string;
  hookTop: string;
  hookHeadline: string;
  hookHighlight?: string;
  hookDuration?: number;
  ctaQuestion?: string;
  ctaPrompt?: string;
  thumbnail: StoryThumbnail;
  segments?: PodcastClipSegment[];
  callouts?: PodcastClipCallout[];
  words: PodcastClipWord[];
  [k: string]: unknown;
}

export interface BreakoutTimelineStep {
  timeLabel: string;
  text: string;
  danger?: boolean;
}

export interface BreakoutVsBar {
  name: string;
  value: number;
  display: string;
  winner?: boolean;
}

export interface BreakoutSplit {
  leftTag: string;
  leftText: string;
  rightTag: string;
  rightText: string;
}

export type BreakoutSceneType =
  | 'editorial-card'
  | 'full-zoom'
  | 'stat-slam'
  | 'vs-battle'
  | 'timeline-alert'
  | 'split-reveal'
  | 'three-diorama';

export interface BreakoutBeat {
  id: string;
  from: number;
  to: number;
  line: string;
  ttsLine?: string;
  powerWords?: string[];
  sceneType: BreakoutSceneType;
  scene3d?: string;
  sceneKind3d?: string;
  modelPath?: string;
  callout?: string;
  sfxCue?: 'whoosh' | 'cable-hum' | 'brake-clamp' | 'thud' | 'slam' | 'scan';
  media?: string;
  mediaSource?: string;
  mediaQuery?: string;
  kicker?: string;
  headline?: string;
  highlight?: string;
  sourceLabel?: string;
  statValue?: string;
  statLabel?: string;
  steps?: BreakoutTimelineStep[];
  bars?: BreakoutVsBar[];
  split?: BreakoutSplit;
}

export interface BreakoutShortDeck {
  schemaVersion: 6;
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  channelHandle?: string;
  accent: Accent;
  voice?: string;
  duration: number;
  audioFile: string;
  inspirationChannel?: string;
  inspirationUrl?: string;
  archetype?:
    | 'editorial-highlight'
    | 'timeline-alert'
    | 'vs-arena'
    | 'paradox-reveal'
    | 'mechanism-zoom'
    | 'breaking-spike'
    | '3d-cutaway';
  scene3d?: string;
  thumbnail: StoryThumbnail;
  beats: BreakoutBeat[];
  words: PodcastClipWord[];
  [k: string]: unknown;
}

export type AnyDeck = Deck | StoryDeck | LongFormDeck | EditorialDocDeck | PodcastClipDeck | BreakoutShortDeck;

