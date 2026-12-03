import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {theme} from '../theme';
import {fontFamily} from '../fonts';
import {Rtl} from './Rtl';

export type CounterProps = {from?: number; to: number; label?: string; prefix?: string; suffix?: string; durationSec?: number; separator?: boolean};
// Number/year counting up (Western digits). Years: set separator=false.
export const Counter: React.FC<CounterProps> = ({from = 0, to, label, prefix = '', suffix = '', durationSec = 1.4, separator = true}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = interpolate(f, [0, durationSec * fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  const v = Math.round(from + (to - from) * p);
  const shown = separator ? v.toLocaleString('en-US') : String(v);
  const pop = spring({frame: f, fps, config: {damping: 12, stiffness: 170}});
  const land = f >= durationSec * fps ? spring({frame: f - durationSec * fps, fps, config: {damping: 8, stiffness: 220}}) : 0;
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', paddingBottom: 200, pointerEvents: 'none'}}>
      <Rtl style={{textAlign: 'center', transform: `scale(${(0.7 + 0.3 * pop) * (1 + 0.06 * Math.sin(land * Math.PI))})`, opacity: pop}}>
        <div style={{direction: 'ltr', unicodeBidi: 'isolate', fontFamily, fontWeight: 900, fontSize: 220, lineHeight: 1.1, color: theme.colors.highlight, WebkitTextStroke: `12px ${theme.colors.outline}`, paintOrder: 'stroke fill'}}>
          {prefix}{shown}{suffix}
        </div>
        {label ? <div style={{fontFamily, fontWeight: 900, fontSize: 60, lineHeight: 1.35, color: theme.colors.text, WebkitTextStroke: `8px ${theme.colors.outline}`, paintOrder: 'stroke fill', maxWidth: 860, margin: '0 auto'}}>{label}</div> : null}
      </Rtl>
    </AbsoluteFill>
  );
};
