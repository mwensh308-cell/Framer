// Prints the step table from data.json and validates it. Exits 1 on any error.
//   node tools/check-timeline.mjs [--video out/collection.mp4]
import fs from 'node:fs';
import { readData, totals, CV, FPS, p, probeDuration } from './lib.mjs';

const data = readData();
const { tl, ms, frames } = totals(data);
const errors = [];
const KINDS = ['intro', 'card', 'tip', 'cta'];

let last = 0;
data.steps.forEach((s, i) => {
  const n = i + 1;
  if (!KINDS.includes(s.kind)) errors.push(`step ${n}: unknown kind "${s.kind}"`);
  if (!(s.hold > 0)) errors.push(`step ${n}: hold must be > 0`);
  if (i > 0 && typeof s.collected !== 'number') errors.push(`step ${n}: "collected" is missing`);
  if (typeof s.collected === 'number') {
    if (s.collected < last) errors.push(`step ${n}: collected ${s.collected} is lower than the step before (${last}); it must be cumulative`);
    if (s.collected > data.series.total) errors.push(`step ${n}: collected ${s.collected} > total ${data.series.total}`);
    last = s.collected;
  }
  if (s.kind === 'card' && !(s.card && s.card.avatar && s.card.name)) errors.push(`step ${n}: card needs avatar + name`);
  if (s.kind === 'cta' && !(s.button && s.button.tapAt < s.hold)) errors.push(`step ${n}: button.tapAt must be inside the step`);
  if (s.card && !fs.existsSync(p(s.card.avatar))) errors.push(`step ${n}: missing ${s.card.avatar}`);
});

const fmt = (v) => (v / 1000).toFixed(3).padStart(7);
console.log(' #  kind    start     end    hold  counter  words');
console.log('--  -----  -------  -------  -----  -------  -----');
tl.forEach((r) => {
  const words = CV.splitWords(data.steps[r.i].caption).length;
  console.log(`${String(r.i + 1).padStart(2)}  ${r.kind.padEnd(5)}  ${fmt(r.start)}  ${fmt(r.end)}  ${String(r.hold).padStart(5)}  ${String(r.collected).padStart(3)}/${data.series.total}  ${String(words).padStart(5)}`);
});
const sum = data.steps.reduce((a, s) => a + s.hold, 0);
console.log(`\nsum of holds = ${sum} ms | timeline end = ${ms} ms | frames @${FPS} = ${frames} | video = ${(frames * 1000 / FPS).toFixed(1)} ms`);
if (Math.abs(frames * 1000 / FPS - sum) >= 50) errors.push(`frame-rounded length differs from sum of holds by >= 50 ms`);

const vi = process.argv.indexOf('--video');
const video = vi > 0 ? process.argv[vi + 1] : (fs.existsSync(p('out/collection.mp4')) ? p('out/collection.mp4') : null);
if (video) {
  const d = probeDuration(video) * 1000;
  const diff = Math.abs(d - sum);
  console.log(`final video ${video.replace(p(''), '')}: ${d.toFixed(1)} ms, diff vs holds ${diff.toFixed(1)} ms ${diff < 50 ? 'OK' : 'FAIL'}`);
  if (diff >= 50) errors.push(`video duration differs from the timeline by ${diff.toFixed(1)} ms`);
}
if (errors.length) { console.error('\nERROR\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('timeline OK');
