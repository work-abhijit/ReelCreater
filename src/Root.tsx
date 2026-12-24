import React from 'react';
import { Composition, Still } from 'remotion';
import { Reel, FPS, type ReelProps } from './Reel';
import { StoryThumbnail, type ThumbnailProps } from './Thumbnail';
import { totalDuration } from './timing.mjs';
import defaultDeck from './sample-story-deck.json';
import type { StoryDeck } from './deck';

const sampleStory = defaultDeck as StoryDeck;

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
  </>
);
