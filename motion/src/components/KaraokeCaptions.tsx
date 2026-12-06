import React, {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {theme} from '../theme';
import {fontFamily} from '../fonts';
import {Rtl} from './Rtl';

export type CaptionWord = {text: string; start: number; end: number};

// Group words: first cut into phrases (punctuation or a pause), then split each phrase into
// balanced chunks of minWords..maxWords that fit maxChars, so no word is left alone (e.g. "سنة" | "2016!").
export const groupWords = (words: CaptionWord[], maxChars: number = theme.captions.maxChars) => {
  const c = {...theme.captions, maxChars};
  const chars = (arr: CaptionWord[]) => arr.reduce((n, w) => n + w.text.length + 1, 0);
  const phrases: CaptionWord[][] = [];
  let ph: CaptionWord[] = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (ph.length && prev && w.start - prev.end > c.breakOnGapSec) {phrases.push(ph); ph = [];}
    ph.push(w);
    if (/[.!?؟،…:»]$/.test(w.text) && ph.length >= c.minWords) {phrases.push(ph); ph = [];}
  });
  if (ph.length) phrases.push(ph);
  const groups: CaptionWord[][] = [];
  for (const p of phrases) {
    let k = Math.ceil(p.length / c.maxWords);
    while (k < p.length) {
      const size = Math.ceil(p.length / k);
      let ok = true;
      for (let i = 0; i < p.length; i += size) if (chars(p.slice(i, i + size)) > c.maxChars) ok = false;
      if (ok) break;
      k++;
    }
    const size = Math.ceil(p.length / k);
    for (let i = 0; i < p.length; i += size) groups.push(p.slice(i, i + size));
  }
  return groups;
};

// layout: optional override for other frame sizes (the 16:9 episode); defaults are the 9:16 Short.
export type CaptionLayout = {left: number; right: number; bottom: number; fontSize: number; minFontSize: number; maxChars: number; outlinePx?: number};
export const KaraokeCaptions: React.FC<{words: CaptionWord[]; layout?: CaptionLayout}> = ({words, layout}) => {
  const f = useCurrentFrame();
  const {fps, height} = useVideoConfig();
  const t = f / fps;
  const groups = useMemo(() => groupWords(words, layout?.maxChars), [words, layout?.maxChars]);
  const gi = groups.findIndex((g, i) => t >= g[0].start - 0.05 && t < (groups[i + 1]?.[0].start ?? g[g.length - 1].end + 0.4));
  if (gi < 0) return null;
  const g = groups[gi];
  const c = {...theme.captions, ...(layout ? {fontSize: layout.fontSize, minFontSize: layout.minFontSize, outlinePx: layout.outlinePx ?? theme.captions.outlinePx} : {})};
  const box = layout ?? {left: theme.safe.left, right: theme.safe.right, bottom: theme.safe.bottom + theme.captions.bottomOffset};
  const len = g.reduce((n, w) => n + w.text.length + 1, 0);
  const fontSize = Math.max(c.minFontSize, Math.min(c.fontSize, Math.round(c.fontSize * (layout ? 34 : 22) / Math.max(layout ? 34 : 22, len))));
  const lineH = fontSize * 1.45;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <Rtl style={{
        position: 'absolute', left: box.left, right: box.right,
        bottom: box.bottom, maxHeight: lineH * c.maxLines, overflow: 'hidden',
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'flex-end', gap: `0 ${Math.round(fontSize * 0.28)}px`,
        fontFamily, fontWeight: c.weight, fontSize, lineHeight: `${lineH}px`, textAlign: 'center',
      }}>
        {g.map((w, i) => {
          const active = t >= w.start && t < w.end + 0.03;
          const spoken = t >= w.start;
          return (
            <span key={i} style={{
              color: active ? theme.colors.highlight : theme.colors.text, opacity: spoken || active ? 1 : 0.85,
              WebkitTextStroke: `${c.outlinePx}px ${theme.colors.outline}`, paintOrder: 'stroke fill',
              transform: active ? 'scale(1.06)' : 'none', display: 'inline-block',
            }}>{w.text}</span>
          );
        })}
      </Rtl>
    </AbsoluteFill>
  );
};
