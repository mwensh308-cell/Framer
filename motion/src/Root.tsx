import React from 'react';
import {Composition} from 'remotion';
import {Story, StoryProps, calculateStoryMetadata} from './Story';
import {theme} from './theme';
import './fonts';

const defaults: StoryProps = {
  bgVideo: 'demo/bg.mp4', voiceover: 'demo/voice.wav', captions: 'demo/captions.json',
  overlays: [{type: 'hook', from: 0, to: 75, props: {text: 'واحد سمع «لأ».. وواحد قالها'}}, {type: 'endCard', props: {}}],
};

export const Root: React.FC = () => (
  <Composition
    id="Story" component={Story as unknown as React.FC<Record<string, unknown>>}
    width={theme.video.width} height={theme.video.height} fps={theme.video.fps} durationInFrames={300}
    defaultProps={defaults as unknown as Record<string, unknown>}
    calculateMetadata={calculateStoryMetadata as never}
  />
);
