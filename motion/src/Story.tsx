import React from 'react';
import {AbsoluteFill, Audio, CalculateMetadataFunction, Loop, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {getAudioDurationInSeconds, getVideoMetadata} from '@remotion/media-utils';
import {theme} from './theme';
import {HookTitle, HookTitleProps} from './components/HookTitle';
import {KaraokeCaptions, CaptionWord} from './components/KaraokeCaptions';
import {LowerThird, LowerThirdProps} from './components/LowerThird';
import {Counter, CounterProps} from './components/Counter';
import {EndCard, EndCardProps} from './components/EndCard';

export type Overlay =
  | {type: 'hook'; from: number; to: number; props: HookTitleProps}
  | {type: 'lowerThird'; from: number; to?: number; props: LowerThirdProps}
  | {type: 'counter'; from: number; to: number; props: CounterProps}
  | {type: 'endCard'; from?: number; to?: number; props?: EndCardProps};

export type StoryProps = {
  bgVideo: string;            // path inside public/ (or https URL)
  voiceover: string;
  captions: string;           // JSON: [{text,start,end}] in seconds
  music?: string;
  musicVolume?: number;
  overlays: Overlay[];        // frames at 30 fps
  showSafeZone?: boolean;
  // filled in by calculateMetadata — do not set by hand
  _words?: CaptionWord[];
  _bgFrames?: number;
};

const src = (p: string) => (/^https?:\/\//.test(p) ? p : staticFile(p));
const FPS = theme.video.fps;

export const calculateStoryMetadata: CalculateMetadataFunction<StoryProps> = async ({props}) => {
  const [words, voiceSec, bg] = await Promise.all([
    fetch(src(props.captions)).then((r) => r.json() as Promise<CaptionWord[]>),
    getAudioDurationInSeconds(src(props.voiceover)),
    getVideoMetadata(src(props.bgVideo)),
  ]);
  const lastWord = words.length ? words[words.length - 1].end : 0;
  const endCard = props.overlays.find((o) => o.type === 'endCard');
  const sec = Math.min(59.5, Math.max(voiceSec, lastWord) + (endCard && endCard.from === undefined ? 3 : 0.4));
  return {
    durationInFrames: Math.ceil(sec * FPS),
    props: {...props, _words: words, _bgFrames: Math.max(1, Math.floor(bg.durationInSeconds * FPS))},
  };
};

const Background: React.FC<{video: string; loopFrames: number; hooks: Overlay[]}> = ({video, loopFrames, hooks}) => {
  const f = useCurrentFrame();
  let scale = 1;
  for (const h of hooks) {
    const from = h.from ?? 0; const to = h.to ?? from + 75;
    scale = Math.max(scale, interpolate(f, [from, to], [1, theme.hook.pushInScale], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin)}));
  }
  return (
    <AbsoluteFill style={{transform: `scale(${scale})`, background: theme.colors.bg}}>
      <Loop durationInFrames={loopFrames}>
        <OffthreadVideo src={src(video)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      </Loop>
    </AbsoluteFill>
  );
};

const SafeZone: React.FC = () => (
  <AbsoluteFill style={{pointerEvents: 'none'}}>
    <div style={{position: 'absolute', left: theme.safe.left, right: theme.safe.right, top: theme.safe.top, bottom: theme.safe.bottom, border: '3px dashed rgba(0,255,120,0.8)'}} />
  </AbsoluteFill>
);

export const Story: React.FC<StoryProps & {durationInFrames?: number}> = (p) => {
  const total = Math.ceil(((p._words?.length ? p._words[p._words.length - 1].end : 0) + 0.4) * FPS);
  return (
    <AbsoluteFill style={{background: theme.colors.bg}}>
      <Background video={p.bgVideo} loopFrames={p._bgFrames ?? 300} hooks={p.overlays.filter((o) => o.type === 'hook')} />
      {/* soft darkening so white text always reads */}
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)'}} />
      <OverlayLayer overlays={p.overlays} fallbackEnd={total} />
      <KaraokeCaptions words={p._words ?? []} />
      <Audio src={src(p.voiceover)} />
      {p.music ? <Audio src={src(p.music)} volume={p.musicVolume ?? 0.12} loop /> : null}
      {p.showSafeZone ? <SafeZone /> : null}
    </AbsoluteFill>
  );
};

const OverlayLayer: React.FC<{overlays: Overlay[]; fallbackEnd: number}> = ({overlays}) => {
  const {durationInFrames} = useVideoConfig();
  return (
    <>
      {overlays.map((o, i) => {
        if (o.type === 'endCard') {
          const from = o.from ?? durationInFrames - 3 * FPS;
          return <Sequence key={i} from={from} durationInFrames={(o.to ?? durationInFrames) - from}><EndCard {...(o.props ?? {})} /></Sequence>;
        }
        const to = o.to ?? (o.type === 'lowerThird' ? o.from + Math.round(((o.props.holdSec ?? 3) + 0.5) * FPS) : o.from + 60);
        const d = Math.max(1, to - o.from);
        return (
          <Sequence key={i} from={o.from} durationInFrames={d}>
            {o.type === 'hook' && <HookTitle {...o.props} />}
            {o.type === 'lowerThird' && <LowerThird {...o.props} />}
            {o.type === 'counter' && <Counter {...o.props} />}
          </Sequence>
        );
      })}
    </>
  );
};
