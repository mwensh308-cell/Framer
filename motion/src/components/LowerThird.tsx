import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {theme} from '../theme';
import {fontFamily} from '../fonts';
import {Rtl} from './Rtl';

export type LowerThirdProps = {title: string; subtitle?: string; holdSec?: number};
// Slides in from the right, holds, slides back out after holdSec (default 3 s).
export const LowerThird: React.FC<LowerThirdProps> = ({title, subtitle, holdSec = 3}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inP = spring({frame: f, fps, config: {damping: 16, stiffness: 160}});
  const outStart = Math.round(holdSec * fps);
  const outP = interpolate(f, [outStart, outStart + 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic)});
  const x = (1 - inP) * 700 + outP * 700;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <Rtl style={{position: 'absolute', right: theme.safe.right, top: theme.safe.top + 520, transform: `translateX(${x}px)`, opacity: 1 - outP * 0.6, display: 'flex', alignItems: 'stretch'}}>
        <div style={{width: 12, background: theme.colors.accent}} />
        <div style={{background: theme.colors.panel, padding: '10px 30px 16px', maxWidth: theme.video.width - theme.safe.left - theme.safe.right - 12}}>
          <div style={{fontFamily, fontWeight: 900, fontSize: 64, lineHeight: 1.3, color: theme.colors.text}}>{title}</div>
          {subtitle ? <div style={{fontFamily, fontWeight: 700, fontSize: 36, lineHeight: 1.3, color: theme.colors.muted}}>{subtitle}</div> : null}
        </div>
      </Rtl>
    </AbsoluteFill>
  );
};
