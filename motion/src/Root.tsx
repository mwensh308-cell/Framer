import React from 'react';
import {Composition} from 'remotion';
import {Story, StoryProps, calculateStoryMetadata} from './Story';
import {theme} from './theme';
import {Wide, WideProps, calculateWideMetadata} from './Wide';
import {Thumb, ThumbProps} from './Thumb';
import './fonts';

const defaults: StoryProps = {
  bgVideo: 'demo/bg.mp4', voiceover: 'demo/voice.wav', captions: 'demo/captions.json',
  overlays: [{type: 'hook', from: 0, to: 75, props: {text: 'واحد سمع «لأ».. وواحد قالها'}}, {type: 'endCard', props: {}}],
};

const wideDefaults: WideProps = {bgVideo: 'demo/bg.mp4', voiceover: 'demo/voice.wav', captions: 'demo/captions.json', cards: [], sfx: [], shakes: [], flashes: []};

export const Root: React.FC = () => (
  <>
  <Composition
    id="Story" component={Story as unknown as React.FC<Record<string, unknown>>}
    width={theme.video.width} height={theme.video.height} fps={theme.video.fps} durationInFrames={300}
    defaultProps={defaults as unknown as Record<string, unknown>}
    calculateMetadata={calculateStoryMetadata as never}
  />
  <Composition
    id="Wide" component={Wide as unknown as React.FC<Record<string, unknown>>}
    width={1920} height={1080} fps={30} durationInFrames={300}
    defaultProps={wideDefaults as unknown as Record<string, unknown>}
    calculateMetadata={calculateWideMetadata as never}
  />
  <Composition
    id="Thumb" component={Thumb as unknown as React.FC<Record<string, unknown>>}
    width={1280} height={720} fps={30} durationInFrames={1}
    defaultProps={{image: 'thumb/mach.jpg', tag: 'ميكافيلي', line1: 'علّم الحكام', line2: 'الشر؟'} as ThumbProps as unknown as Record<string, unknown>}
  />
  </>
);
