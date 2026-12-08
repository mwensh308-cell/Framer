// 16:9 episode (1920x1080/30): background video (photos + diagrams, built by ffmpeg) + voice-over +
// karaoke captions + cards (chapter, title, quote, statement, stat, compare, tag, cast, portrait, tally) + camera shake,
// white flashes and sound effects at given times. Times in the props are SECONDS.
import React from 'react';
import {
  AbsoluteFill, Audio, CalculateMetadataFunction, Easing, interpolate, Loop, OffthreadVideo, Sequence, spring,
  staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion';
import {getAudioDurationInSeconds} from '@remotion/media-utils';
import {theme} from './theme';
import {fontFamily} from './fonts';
import {Rtl} from './components/Rtl';
import {CaptionWord, KaraokeCaptions} from './components/KaraokeCaptions';
import {EndCard} from './components/EndCard';

const FPS = 30;
const C = theme.colors;
const src = (p: string) => (/^https?:\/\//.test(p) ? p : staticFile(p));
const stroke = (px: number) => ({WebkitTextStroke: `${px}px ${C.outline}`, paintOrder: 'stroke fill' as const});

type Card = {type: 'chapter' | 'title' | 'quote' | 'statement' | 'stat' | 'compare' | 'tag' | 'cast' | 'portrait' | 'tally';
  from: number; to: number; props: Record<string, any>};
type Sfx = {src: string; at: number; volume?: number};
export type WideProps = {
  bgVideo: string; voiceover: string; captions: string; music?: string; musicVolume?: number;
  cards: Card[]; sfx: Sfx[]; shakes: number[]; flashes: number[]; endCardSec?: number;
  endCard?: {text?: string; buttonText?: string};
  film?: boolean;              // grain + vignette over everything (archive look)
  _words?: CaptionWord[];
};

export const calculateWideMetadata: CalculateMetadataFunction<WideProps> = async ({props}) => {
  const [words, voiceSec] = await Promise.all([
    fetch(src(props.captions)).then((r) => r.json() as Promise<CaptionWord[]>),
    getAudioDurationInSeconds(src(props.voiceover)),
  ]);
  const sec = Math.max(voiceSec, words.length ? words[words.length - 1].end : 0) + (props.endCardSec ?? 4);
  return {durationInFrames: Math.ceil(sec * FPS), props: {...props, _words: words}};
};

// ---------------------------------------------------------------- cards
const useIn = (delay = 0) => {
  const f = useCurrentFrame();
  return spring({frame: f - delay, fps: FPS, config: {damping: 15, stiffness: 160}});
};
const useOut = () => {
  const f = useCurrentFrame();
  const {durationInFrames: d} = useVideoConfig();
  return interpolate(f, [d - 8, d], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
};

// chapter tag, top right: red number block + title
const Chapter: React.FC<{n: string; title: string}> = ({n, title}) => {
  const p = useIn(); const o = useOut();
  return (
    <Rtl style={{position: 'absolute', top: 64, right: 96, display: 'flex', alignItems: 'stretch', opacity: o,
      transform: `translateX(${(1 - p) * -60}px)`, filter: `drop-shadow(0 8px 24px rgba(0,0,0,.6))`}}>
      <div style={{background: C.accent, color: '#fff', fontFamily, fontWeight: 900, fontSize: 40, padding: '8px 26px 14px', borderRadius: '0 14px 14px 0'}}>{n}</div>
      <div style={{background: C.panel, color: C.text, fontFamily, fontWeight: 900, fontSize: 40, padding: '8px 30px 14px', borderRadius: '14px 0 0 14px',
        clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`}}>{title}</div>
    </Rtl>
  );
};

// big centre title, word by word; highlight words in yellow
const Title: React.FC<{text: string; highlight?: string[]; size?: number}> = ({text, highlight = [], size = 120}) => {
  const f = useCurrentFrame(); const o = useOut();
  const words = text.split(' ');
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', background: `rgba(0,0,0,${0.35 * o})`}}>
      <Rtl style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 30px', maxWidth: 1500, opacity: o, textAlign: 'center'}}>
        {words.map((w, i) => {
          const p = spring({frame: f - i * 4, fps: FPS, config: {damping: 12, stiffness: 170}});
          return <span key={i} style={{fontFamily, fontWeight: 900, fontSize: size, lineHeight: 1.35, display: 'inline-block',
            color: highlight.includes(w) ? C.highlight : C.text, ...stroke(12), transform: `translateY(${(1 - p) * 60}px) scale(${0.7 + 0.3 * p})`, opacity: p}}>{w}</span>;
        })}
      </Rtl>
    </AbsoluteFill>
  );
};

// quote card: big quote, words appear one by one, attribution under it
const Quote: React.FC<{text: string; by: string}> = ({text, by}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  const words = text.split(' ');
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', background: `rgba(0,0,0,${0.45 * o})`}}>
      <Rtl style={{background: C.panel, borderRight: `14px solid ${C.highlight}`, borderRadius: 24, padding: '40px 70px 50px', maxWidth: 1300,
        opacity: o, transform: `scale(${0.85 + 0.15 * p})`, boxShadow: '0 30px 80px rgba(0,0,0,.6)'}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 200, lineHeight: 0.6, color: C.highlight, height: 90}}>”</div>
        <div style={{display: 'flex', flexWrap: 'wrap', gap: '0 26px'}}>
          {words.map((w, i) => (
            <span key={i} style={{fontFamily, fontWeight: 900, fontSize: 110, lineHeight: 1.35, color: C.text,
              opacity: interpolate(f, [6 + i * 5, 10 + i * 5], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>{w}</span>
          ))}
        </div>
        <div style={{fontFamily, fontWeight: 700, fontSize: 40, color: C.muted, marginTop: 18}}>— {by}</div>
      </Rtl>
    </AbsoluteFill>
  );
};

// statement: a plain paper sheet (no logos), lines type in, then a red stamp slams down
const Statement: React.FC<{head: string; lines: string[]; date: string; stamp: string; stampAt?: number}> = ({head, lines, date, stamp, stampAt = 1.4}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  const sp = spring({frame: f - stampAt * FPS, fps: FPS, config: {damping: 9, stiffness: 220}});
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', background: `rgba(0,0,0,${0.5 * o})`}}>
      <Rtl style={{width: 980, background: '#F3EEE4', borderRadius: 10, padding: '54px 70px 60px', position: 'relative', opacity: o,
        transform: `translateY(${(1 - p) * 300}px) rotate(${(1 - p) * -4 - 1}deg)`, boxShadow: '0 40px 90px rgba(0,0,0,.7)'}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 64, color: '#1B1B1B', textAlign: 'center', borderBottom: '3px solid #1B1B1B', paddingBottom: 14}}>{head}</div>
        {lines.map((l, i) => (
          <div key={i} style={{fontFamily, fontWeight: 700, fontSize: 44, color: '#2A2A2A', lineHeight: 1.6, marginTop: i ? 0 : 24,
            clipPath: `inset(0 0 0 ${interpolate(f, [8 + i * 12, 22 + i * 12], [100, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}%)`}}>{l}</div>
        ))}
        <div style={{fontFamily, fontWeight: 700, fontSize: 36, color: '#555', marginTop: 20, height: 150}}>{date}</div>
        <div style={{position: 'absolute', left: 70, bottom: 46, border: `8px solid ${C.accent}`, color: C.accent, borderRadius: 14,
          fontFamily, fontWeight: 900, fontSize: 76, padding: '0 26px 10px', transform: `rotate(-12deg) scale(${2.2 - 1.2 * sp})`, opacity: sp > 0.02 ? Math.min(1, sp * 1.4) : 0}}>{stamp}</div>
      </Rtl>
    </AbsoluteFill>
  );
};

// big number that counts, with a label; side = 'left' | 'center'
const Stat: React.FC<{from?: number; to: number; label: string; prefix?: string; side?: string}> = ({from = 0, to, label, prefix = '', side = 'left'}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  const v = Math.round(interpolate(f, [0, 36], [from, to], {extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)}));
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: side === 'center' ? 'center' : 'flex-start', paddingLeft: 140}}>
      <Rtl style={{textAlign: 'center', opacity: o, transform: `scale(${0.8 + 0.2 * p})`}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 260, lineHeight: 1.05, color: C.highlight, ...stroke(14)}}>{prefix}{v}</div>
        <div style={{fontFamily, fontWeight: 900, fontSize: 56, color: C.text, ...stroke(9)}}>{label}</div>
      </Rtl>
    </AbsoluteFill>
  );
};

// two panels: right = before, left = after (reading order RTL)
const Compare: React.FC<{right: {title: string; lines: string[]}; left: {title: string; lines: string[]}}> = ({right, left}) => {
  const f = useCurrentFrame(); const o = useOut();
  const panel = (d: {title: string; lines: string[]}, delay: number, bad: boolean) => {
    const p = spring({frame: f - delay, fps: FPS, config: {damping: 15, stiffness: 150}});
    return (
      <Rtl style={{flex: 1, background: C.panel, borderRadius: 22, padding: '34px 44px', borderTop: `12px solid ${bad ? C.accent : C.highlight}`,
        transform: `translateY(${(1 - p) * 120}px)`, opacity: p}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 64, color: bad ? C.accent : C.highlight}}>{d.title}</div>
        {d.lines.map((l, i) => <div key={i} style={{fontFamily, fontWeight: 700, fontSize: 46, color: C.text, lineHeight: 1.55}}>• {l}</div>)}
      </Rtl>
    );
  };
  return (
    <AbsoluteFill style={{flexDirection: 'row-reverse', gap: 40, padding: '170px 120px 260px', background: `rgba(0,0,0,${0.45 * o})`, opacity: o}}>
      {panel(right, 0, false)}
      {panel(left, 12, true)}
    </AbsoluteFill>
  );
};

// tag: a pill at the top centre (e.g. "الأزمة 3 من 5")
const Tag: React.FC<{text: string; sub?: string}> = ({text, sub}) => {
  const p = useIn(); const o = useOut();
  return (
    <AbsoluteFill style={{alignItems: 'center', paddingTop: 90}}>
      <Rtl style={{textAlign: 'center', opacity: o, transform: `translateY(${(1 - p) * -80}px)`}}>
        {sub && <div style={{display: 'inline-block', background: C.accent, color: '#fff', fontFamily, fontWeight: 900, fontSize: 38, padding: '4px 24px 10px', borderRadius: 12}}>{sub}</div>}
        <div style={{fontFamily, fontWeight: 900, fontSize: 96, color: C.text, ...stroke(11), marginTop: 6}}>{text}</div>
      </Rtl>
    </AbsoluteFill>
  );
};


// cast: the story's people as a row of circles that fills up ("N / total"); not-yet = grey, faded.
// The newest one (index `at`) pops in colour and its name shows under it. Images: public paths.
type Person = {img: string; name: string};
const Cast: React.FC<{people: Person[]; at: number; title?: string; role?: string}> = ({people, at, title = 'شخصيات الحكاية', role}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  const pop = spring({frame: f - 8, fps: FPS, config: {damping: 10, stiffness: 180}});
  const D = people.length > 12 ? 78 : 96;
  return (
    <AbsoluteFill style={{alignItems: 'center', paddingTop: 56, opacity: o}}>
      <Rtl style={{background: 'rgba(10,10,11,.78)', borderRadius: 28, padding: '20px 34px 26px', transform: `translateY(${(1 - p) * -60}px)`,
        boxShadow: '0 24px 60px rgba(0,0,0,.55)', textAlign: 'center'}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 34, color: C.muted, marginBottom: 12}}>
          {title} · <span style={{color: C.highlight}}>{at + 1}</span> / {people.length}
        </div>
        <div style={{display: 'flex', gap: 14, justifyContent: 'center'}}>
          {people.map((q, i) => {
            const done = i < at, now = i === at;
            const s = now ? 0.6 + 0.4 * pop + 0.18 * Math.sin(Math.min(1, pop) * Math.PI) : 1;
            return (
              <div key={i} style={{width: D, height: D, borderRadius: '50%', overflow: 'hidden', flex: 'none',
                border: `4px solid ${now ? C.highlight : done ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.15)'}`,
                transform: `scale(${s})`, boxShadow: now ? `0 0 30px ${C.highlight}` : 'none'}}>
                <img src={src(q.img)} style={{width: '100%', height: '100%', objectFit: 'cover',
                  filter: done || now ? 'none' : 'grayscale(1) brightness(.55)', opacity: done || now ? 1 : 0.45}} />
              </div>
            );
          })}
        </div>
        <div style={{marginTop: 16, height: 56, opacity: pop}}>
          <span style={{fontFamily, fontWeight: 900, fontSize: 44, color: C.text}}>{people[at]?.name}</span>
          {role && <span style={{fontFamily, fontWeight: 700, fontSize: 34, color: C.highlight, marginRight: 18}}>{role}</span>}
        </div>
      </Rtl>
    </AbsoluteFill>
  );
};

// portrait: a light card at the side with a round photo, a name pill and one line under it
const Portrait: React.FC<{img: string; name: string; sub?: string; side?: string}> = ({img, name, sub, side = 'left'}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  const blur = interpolate(f, [0, 10], [14, 0], {extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: side === 'left' ? 'flex-start' : 'flex-end', padding: '0 120px 120px'}}>
      <Rtl style={{width: 460, background: '#F7F7F5', borderRadius: 30, padding: '34px 30px 30px', textAlign: 'center', opacity: o * Math.min(1, p * 1.3),
        transform: `translateY(${(1 - p) * 60}px) scale(${0.92 + 0.08 * p})`, filter: `blur(${blur}px)`, boxShadow: '0 30px 80px rgba(0,0,0,.55)'}}>
        <div style={{width: 250, height: 250, borderRadius: '50%', overflow: 'hidden', margin: '0 auto', border: '6px solid #fff', boxShadow: '0 10px 30px rgba(0,0,0,.25)'}}>
          <img src={src(img)} style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${1.08 - 0.08 * p})`}} />
        </div>
        <div style={{display: 'inline-block', marginTop: 22, border: '2px solid #CFD3D9', background: '#fff', borderRadius: 12,
          padding: '2px 22px 8px', fontFamily, fontWeight: 900, fontSize: 46, color: '#111'}}>{name}</div>
        {sub && <div style={{fontFamily, fontWeight: 700, fontSize: 34, color: C.accent, marginTop: 12}}>{sub}</div>}
      </Rtl>
    </AbsoluteFill>
  );
};

// tally: a titled list of attempts / items; `upto` rows are shown, the last one lands with a mark (✗ red, ✓ yellow)
const Tally: React.FC<{title: string; items: {text: string; mark?: string}[]; upto: number}> = ({title, items, upto}) => {
  const f = useCurrentFrame(); const p = useIn(); const o = useOut();
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'flex-end', paddingRight: 120}}>
      <Rtl style={{width: 720, background: C.panel, borderRadius: 26, padding: '30px 40px 34px', opacity: o,
        transform: `translateX(${(1 - p) * 120}px)`, boxShadow: '0 30px 80px rgba(0,0,0,.6)'}}>
        <div style={{fontFamily, fontWeight: 900, fontSize: 48, color: C.highlight, marginBottom: 12}}>{title}</div>
        {items.slice(0, upto).map((it, i) => {
          const last = i === upto - 1;
          const s = last ? spring({frame: f - 10, fps: FPS, config: {damping: 9, stiffness: 220}}) : 1;
          const bad = (it.mark ?? '✗') === '✗';
          return (
            <div key={i} style={{display: 'flex', alignItems: 'center', gap: 22, fontFamily, fontWeight: 900, fontSize: 50, color: C.text, lineHeight: 1.6,
              opacity: last ? Math.min(1, p * 1.5) : 0.75}}>
              <span style={{color: C.muted, fontSize: 40, width: 40}}>{i + 1}</span>
              <span style={{flex: 1}}>{it.text}</span>
              <span style={{color: bad ? C.accent : C.highlight, fontSize: 64, transform: `scale(${last ? 2 - s : 1})`, opacity: last ? Math.min(1, s * 1.4) : 1}}>{it.mark ?? '✗'}</span>
            </div>
          );
        })}
      </Rtl>
    </AbsoluteFill>
  );
};

// grain + vignette (archive look), cheap: SVG noise with a new seed each frame
const Film: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <svg width="1920" height="1080" style={{position: 'absolute', opacity: 0.10, mixBlendMode: 'overlay'}}>
        <filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={f % 97} /></filter>
        <rect width="100%" height="100%" filter="url(#g)" />
      </svg>
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,.55) 100%)'}} />
    </AbsoluteFill>
  );
};

const CardView: React.FC<{c: Card}> = ({c}) => {
  const P = c.props as any;
  switch (c.type) {
    case 'chapter': return <Chapter {...P} />;
    case 'title': return <Title {...P} />;
    case 'quote': return <Quote {...P} />;
    case 'statement': return <Statement {...P} />;
    case 'stat': return <Stat {...P} />;
    case 'compare': return <Compare {...P} />;
    case 'tag': return <Tag {...P} />;
    case 'cast': return <Cast {...P} />;
    case 'portrait': return <Portrait {...P} />;
    case 'tally': return <Tally {...P} />;
  }
  return null;
};

// ---------------------------------------------------------------- camera
const shakeAt = (f: number, shakes: number[]) => {
  let x = 0, y = 0, r = 0;
  for (const s of shakes) {
    const d = f - s * FPS;
    if (d < 0 || d > 14) continue;
    const a = 18 * Math.exp(-d / 4);
    x += a * Math.sin(d * 2.9); y += a * 0.7 * Math.cos(d * 3.7); r += a * 0.03 * Math.sin(d * 2.3);
  }
  return `translate(${x}px, ${y}px) rotate(${r}deg) scale(${1 + Math.min(0.04, Math.abs(x) / 900)})`;
};

export const Wide: React.FC<WideProps> = (p) => {
  const f = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const endFrom = durationInFrames - Math.round((p.endCardSec ?? 4) * FPS);
  const flash = Math.max(0, ...p.flashes.map((s) => interpolate(f - s * FPS, [0, 2, 7], [0, 0.85, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})));
  return (
    <AbsoluteFill style={{background: C.bg}}>
      <AbsoluteFill style={{transform: shakeAt(f, p.shakes)}}>
        <OffthreadVideo src={src(p.bgVideo)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        {p.film && <Film />}
        {p.cards.map((c, i) => (
          <Sequence key={i} from={Math.round(c.from * FPS)} durationInFrames={Math.max(1, Math.round((c.to - c.from) * FPS))}>
            <CardView c={c} />
          </Sequence>
        ))}
      </AbsoluteFill>
      <AbsoluteFill style={{background: '#fff', opacity: flash, pointerEvents: 'none'}} />
      {f < endFrom && <KaraokeCaptions words={p._words ?? []} layout={{left: 160, right: 160, bottom: 70, fontSize: 64, minFontSize: 50, maxChars: 44, outlinePx: 9}} />}
      <Sequence from={endFrom}><EndCard {...(p.endCard ?? {})} /></Sequence>
      <Audio src={src(p.voiceover)} />
      {p.music && <Loop durationInFrames={durationInFrames}><Audio src={src(p.music)} volume={p.musicVolume ?? 0.12} /></Loop>}
      {p.sfx.map((s, i) => (
        <Sequence key={i} from={Math.max(0, Math.round(s.at * FPS))}><Audio src={src(s.src)} volume={s.volume ?? 0.5} /></Sequence>
      ))}
    </AbsoluteFill>
  );
};
