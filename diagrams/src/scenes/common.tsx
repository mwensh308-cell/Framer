import {Rect, Txt, View2D} from '@motion-canvas/2d';
import {createRef} from '@motion-canvas/core';
import {theme, background} from '../theme';

/** Full-frame navy plate when ?bg=navy, nothing when transparent. */
export function addBackground(view: View2D) {
  if (background() === 'navy') view.add(<Rect width={1080} height={1920} fill={theme.navy} />);
}

/** Title at the top of the safe zone. */
export function addTitle(view: View2D, text: string | undefined) {
  const ref = createRef<Txt>();
  if (text) {
    view.add(
      <Txt ref={ref} text={wrapPx(text, 900, 84, 880)} fontFamily={theme.font} fontWeight={900} fontSize={84} lineHeight={100} fill={theme.text}
        textDirection={'rtl'} textAlign={'center'} offsetY={-1} y={theme.safe.top + 10} opacity={0}
        stroke={'#000'} lineWidth={8} strokeFirst />,
    );
  }
  return ref;
}

/** Common RTL text props. */
export const rtl = {fontFamily: theme.font, textDirection: 'rtl' as const};

/** RTL-safe text: Motion Canvas draws each line with an LTR base direction, so bracket each line with
 *  RLM marks; leading/trailing « » ؟ ! . then stay on the correct (left/right) side. */
export function ar(text: string): string {
  return text.split('\n').map((l) => '\u200F' + l + '\u200F').join('\n');
}

/** Manual word wrap (Motion Canvas misplaces RTL text when given a fixed width). Keeps «…» phrases on
 *  one line when they fit. Returns RLM-bracketed lines joined by \n. */
export function wrap(text: string, maxChars: number): string {
  const tokens: string[] = [];
  for (const m of text.match(/«[^»]*»\S*|\S+/g) ?? []) {
    if (m.length > maxChars && m.startsWith('«')) tokens.push(...m.split(/\s+/)); else tokens.push(m);
  }
  const lines: string[] = []; let cur = '';
  for (const w of tokens) {
    if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) lines.push(cur);
  return ar(lines.join('\n'));
}

/** Wrap by real pixel width (canvas measureText with the actual font), keeping «…» together when it fits.
 *  maxW should leave room for the text outline. Returns RLM-bracketed lines joined by \n. */
const measureCtx = document.createElement('canvas').getContext('2d')!;
export function measureWidth(text: string, weight: number, size: number): number {
  measureCtx.font = `${weight} ${size}px ${theme.font}`;
  return measureCtx.measureText(text).width;
}
export function wrapPx(text: string, weight: number, size: number, maxW: number): string {
  measureCtx.font = `${weight} ${size}px ${theme.font}`;
  const width = (t: string) => measureCtx.measureText(t).width;
  const tokens = text.match(/«[^»]*»\S*|\S+/g) ?? [];
  const flat = tokens.flatMap((t) => (width(t) > maxW && t.startsWith('«') ? t.split(/\s+/) : [t]));
  const lines: string[] = []; let cur = '';
  for (const w of flat) {
    const cand = cur ? cur + ' ' + w : w;
    if (cur && width(cand) > maxW) { lines.push(cur); cur = w; } else cur = cand;
  }
  if (cur) lines.push(cur);
  return ar(lines.join('\n'));
}
