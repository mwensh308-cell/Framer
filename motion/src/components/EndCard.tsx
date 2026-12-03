import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {theme} from '../theme';
import {fontFamily} from '../fonts';
import {Rtl} from './Rtl';

export type EndCardProps = {text?: string; buttonText?: string};
export const EndCard: React.FC<EndCardProps> = ({text = 'اشترك عشان تلحق الحلقة الجاية', buttonText = 'اشترك'}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inP = spring({frame: f, fps, config: {damping: 14, stiffness: 150}});
  const pulse = 1 + 0.07 * Math.sin((f / fps) * Math.PI * 2 * 1.3);
  return (
    <AbsoluteFill style={{background: `rgba(10,10,11,${0.55 * inP})`, justifyContent: 'center', alignItems: 'center', paddingLeft: theme.safe.left, paddingRight: theme.safe.right}}>
      <Rtl style={{textAlign: 'center', transform: `translateY(${(1 - inP) * 80}px)`, opacity: inP}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 84, lineHeight: 1.4, color: theme.colors.text, WebkitTextStroke: `9px ${theme.colors.outline}`, paintOrder: 'stroke fill'}}>{text}</div>
        <div style={{marginTop: 60, display: 'inline-flex', alignItems: 'center', gap: 26, background: theme.colors.accent, borderRadius: 26, padding: '18px 46px 26px', transform: `scale(${pulse})`, boxShadow: `0 0 ${40 * pulse}px rgba(229,55,42,0.7)`}}>
          <svg width="74" height="52" viewBox="0 0 74 52"><rect width="74" height="52" rx="14" fill="#fff" /><polygon points="29,14 29,38 50,26" fill={theme.colors.accent} /></svg>
          <span style={{fontFamily, fontWeight: 900, fontSize: 70, color: '#fff', lineHeight: 1}}>{buttonText}</span>
        </div>
      </Rtl>
    </AbsoluteFill>
  );
};
