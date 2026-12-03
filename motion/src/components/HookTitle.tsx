import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {theme} from '../theme';
import {fontFamily} from '../fonts';
import {Rtl} from './Rtl';

export type HookTitleProps = {text: string; highlightWords?: string[]};
// Words pop in one by one with a spring. The background push-in is applied by Story while a hook is on screen.
export const HookTitle: React.FC<HookTitleProps> = ({text, highlightWords = []}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <AbsoluteFill style={{paddingLeft: theme.safe.left, paddingRight: theme.safe.right, paddingTop: theme.safe.top + 140, justifyContent: 'flex-start', alignItems: 'center'}}>
      <Rtl style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 26px', maxWidth: theme.video.width - theme.safe.left - theme.safe.right}}>
        {words.map((w, i) => {
          const s = spring({frame: f - i * theme.hook.wordStaggerFrames, fps, config: {damping: 11, stiffness: 180, mass: 0.6}});
          const hl = highlightWords.includes(w);
          return (
            <span key={i} style={{
              display: 'inline-block', fontFamily, fontWeight: theme.hook.weight, fontSize: theme.hook.fontSize, lineHeight: 1.35,
              color: hl ? theme.colors.highlight : theme.colors.text, opacity: Math.min(1, s * 1.5),
              transform: `translateY(${(1 - s) * 60}px) scale(${0.6 + 0.4 * s})`,
              WebkitTextStroke: `${theme.captions.outlinePx}px ${theme.colors.outline}`, paintOrder: 'stroke fill',
              textShadow: '0 8px 30px rgba(0,0,0,0.6)',
            }}>{w}</span>
          );
        })}
      </Rtl>
    </AbsoluteFill>
  );
};
