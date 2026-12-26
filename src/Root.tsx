import React from 'react';
import { Composition, Still } from 'remotion';
import { Reel, FPS, type ReelProps } from './Reel';
import { StoryThumbnail, type ThumbnailProps } from './Thumbnail';
import { LongFormReel, LongFormThumbnail, type LongFormReelProps, type LongFormThumbnailProps } from './LongFormReel';
import { WukongStory, type WukongStoryProps } from './WukongStory';
import { ViralShort, type ViralShortProps } from './ViralShort';
import { totalDuration } from './timing.mjs';
import defaultDeck from './sample-story-deck.json';
import defaultLongFormDeck from './sample-longform-deck.json';
import wukongDeck from './wukong-hindi-deck.json';
import type { LongFormDeck, StoryDeck } from './deck';

const sampleStory = defaultDeck as StoryDeck;
const sampleLongForm = defaultLongFormDeck as LongFormDeck;
const sampleWukong = wukongDeck as StoryDeck;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Reel"
      component={Reel}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={Math.round(totalDuration(sampleStory) * FPS)}
      defaultProps={{ deck: sampleStory, voice: null } satisfies ReelProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round(totalDuration(props.deck) * FPS) })}
    />
    <Still
      id="StoryThumbnail"
      component={StoryThumbnail}
      width={1080}
      height={1920}
      defaultProps={
        {
          kicker: sampleStory.thumbnail.kicker,
          headline: sampleStory.thumbnail.headline,
          highlight: sampleStory.thumbnail.highlight,
          stat: sampleStory.thumbnail.stat,
          emoji: sampleStory.thumbnail.emoji,
          accent: sampleStory.thumbnail.accent,
          handle: sampleStory.channelHandle || '@TechDecoded30s',
        } satisfies ThumbnailProps
      }
    />
    <Composition
      id="LongFormReel"
      component={LongFormReel}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={Math.round(totalDuration(sampleLongForm) * FPS)}
      defaultProps={{ deck: sampleLongForm, voice: null } satisfies LongFormReelProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round(totalDuration(props.deck) * FPS) })}
    />
    <Still
      id="LongFormThumbnail"
      component={LongFormThumbnail}
      width={1280}
      height={720}
      defaultProps={
        {
          kicker: sampleLongForm.thumbnail.kicker,
          headline: sampleLongForm.thumbnail.headline,
          highlight: sampleLongForm.thumbnail.highlight,
          stat: sampleLongForm.thumbnail.stat,
          emoji: sampleLongForm.thumbnail.emoji,
          accent: sampleLongForm.thumbnail.accent,
          handle: sampleLongForm.channelHandle || '@TechDecoded30s',
        } satisfies LongFormThumbnailProps
      }
    />
    <Composition
      id="WukongStory"
      component={WukongStory}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={Math.round(totalDuration(sampleWukong) * FPS)}
      defaultProps={{ deck: sampleWukong, voice: null } satisfies WukongStoryProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round(totalDuration(props.deck) * FPS) })}
    />
    <Composition
      id="ViralShort"
      component={ViralShort}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={Math.round(totalDuration(sampleStory) * FPS)}
      defaultProps={{ deck: sampleStory, voice: null, broll: null } satisfies ViralShortProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round(totalDuration(props.deck) * FPS) })}
    />
  </>
);
