import React from 'react';
import { Composition } from 'remotion';
import { Reel, FPS, type ReelProps } from './Reel';
import { SkyCdnDemo, SKY_DEMO_DURATION } from './SkyCdnDemo';
import { EduSkySample, type EduSkyProps } from './EduSkySample';
import { totalDuration } from './timing.mjs';
import defaultDeck from '../decks/tls-cert-expiry.json';
import type { Deck } from './deck';

// 1080x1920 output; the stage is designed at 540x960 and scaled 2x, so text stays vector-sharp.
// The deck arrives as input props: `--props=props.json` ({"deck": {...}}) or renderMedia({ inputProps }).
export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Reel"
      component={Reel}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={Math.round(totalDuration(defaultDeck) * FPS)}
      defaultProps={{ deck: defaultDeck as Deck, voice: null } satisfies ReelProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round(totalDuration(props.deck) * FPS) })}
    />
    <Composition
      id="SkyCdnDemo"
      component={SkyCdnDemo}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={SKY_DEMO_DURATION * FPS}
    />
    <Composition
      id="EduSkySample"
      component={EduSkySample}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={20 * FPS}
      defaultProps={{ scene: 'upi', durationSec: 20 } satisfies EduSkyProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(90, Math.round((props.durationSec || 20) * FPS)) })}
    />
  </>
);
