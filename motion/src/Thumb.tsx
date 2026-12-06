import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {fontFamily} from './fonts';
import {theme} from './theme';

export type ThumbProps = {image: string; tag: string; line1: string; line2: string};

// YouTube thumbnail 1280x720: face on the left, big Arabic text on the right.
export const Thumb: React.FC<ThumbProps> = ({image, tag, line1, line2}) => (
  <AbsoluteFill style={{background: theme.colors.bg, fontFamily, direction: 'rtl'}}>
    <Img src={staticFile(image)} style={{position: 'absolute', left: -40, top: -60, height: 900, filter: 'contrast(1.15) saturate(1.1)'}} />
    <AbsoluteFill style={{background: 'linear-gradient(90deg, rgba(10,10,11,0) 25%, rgba(10,10,11,0.92) 52%, #0A0A0B 70%)'}} />
    <AbsoluteFill style={{background: 'radial-gradient(circle at 22% 45%, rgba(229,55,42,0.25), rgba(0,0,0,0) 45%)'}} />
    <div style={{position: 'absolute', right: 60, top: 90, width: 640, textAlign: 'right'}}>
      <div style={{display: 'inline-block', background: theme.colors.accent, color: '#fff', fontWeight: 900, fontSize: 54, padding: '2px 26px', borderRadius: 10}}>{tag}</div>
      <div style={{color: '#fff', fontWeight: 900, fontSize: 118, lineHeight: 1.15, marginTop: 26, textShadow: '0 6px 0 #000'}}>{line1}</div>
      <div style={{color: theme.colors.highlight, fontWeight: 900, fontSize: 190, lineHeight: 1.05, textShadow: '0 8px 0 #000'}}>{line2}</div>
    </div>
  </AbsoluteFill>
);
