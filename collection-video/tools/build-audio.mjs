// Builds the audio timeline and the final mix.
//  1. reads each narration clip audio/step-XX.wav (missing -> silence of the expected length + warning)
//  2. writes captions/step-XX.json word timings ([{w,start,end}] in ms from the step start), spreading
//     the clip length over the caption words by letter count (no tashkeel), min 120 ms per word.
//     A captions file that came from outside (not listed in captions/.manifest.json) is used as is.
//  3. narration track: every clip starts at its step start, silence until the end of its hold
//  4. music bed at -20 dB, side-chain ducked under the voice, 400 ms fade out
//  5. loudnorm (two pass) -> audio/mix.wav, 48 kHz stereo, -14 LUFS, true peak <= -1 dBTP
import fs from 'node:fs';
import { readData, totals, CV, p, pad2, probeDuration, sh } from './lib.mjs';

const data = readData();
const { tl, frames, seconds } = totals(data);
const MANIFEST = p('captions/.manifest.json');
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
const warnings = fs.existsSync(p('build/tts-warnings.json')) ? JSON.parse(fs.readFileSync(p('build/tts-warnings.json'), 'utf8')) : [];
for (const d of ['build', 'audio', 'captions', 'out']) fs.mkdirSync(p(d), { recursive: true });
const MIN_WORD = 120;

function spread(units, dur) {
  const w = units.map((u) => Math.max(1, CV.letterCount(u.text)));
  let len = w.map(() => 0), fixed = new Set();
  for (let pass = 0; pass < units.length; pass++) {
    const free = dur - fixed.size * MIN_WORD, sw = w.reduce((a, x, k) => a + (fixed.has(k) ? 0 : x), 0);
    let changed = false;
    len = w.map((x, k) => (fixed.has(k) ? MIN_WORD : (free * x) / sw));
    len.forEach((l, k) => { if (!fixed.has(k) && l < MIN_WORD) { fixed.add(k); changed = true; } });
    if (!changed) break;
  }
  let t = 0;
  return units.map((u, k) => { const s = t; t += len[k]; return { w: u.text, start: Math.round(s), end: Math.round(t) }; });
}

const segs = [];
const table = [];
for (const r of tl) {
  const s = data.steps[r.i], n = pad2(r.i + 1), units = CV.splitWords(s.caption);
  const wav = p(`audio/step-${n}.wav`), seg = p(`build/seg-${n}.wav`);
  let clipMs, src;
  if (fs.existsSync(wav)) {
    clipMs = probeDuration(wav) * 1000; src = 'clip';
    if (clipMs > s.hold) throw new Error(`step ${n}: narration is ${Math.round(clipMs)} ms but hold is ${s.hold} ms. Raise "hold" in data.json.`);
    sh('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-af', `aresample=48000,pan=stereo|c0=c0|c1=c0,apad=whole_len=${Math.round(s.hold * 48)},atrim=end_sample=${Math.round(s.hold * 48)}`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', seg]);
  } else {
    // expected spoken length: ~85 ms per letter + 300 ms, never longer than the hold minus 250 ms
    const letters = units.reduce((a, u) => a + CV.letterCount(u.text), 0);
    clipMs = Math.min(s.hold - 250, letters * 85 + 300); src = 'silence';
    warnings.push(`step ${n}: audio/step-${n}.wav missing, used ${Math.round(clipMs)} ms of silence (captions timed on that length)`);
    sh('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo`, '-t', String(s.hold / 1000), '-c:a', 'pcm_s16le', seg]);
  }
  const capFile = p(`captions/step-${n}.json`), key = `step-${n}.json`;
  const text = units.map((u) => u.text).join(' ');
  let capSrc;
  if (fs.existsSync(capFile) && !manifest[key]) capSrc = 'external';
  else if (fs.existsSync(capFile) && manifest[key]?.source === 'tts' && manifest[key].text === text && src === 'clip') capSrc = 'tts';
  else {
    fs.writeFileSync(capFile, JSON.stringify(spread(units, clipMs), null, 1));
    manifest[key] = { source: 'auto', text }; capSrc = 'auto';
  }
  const cap = JSON.parse(fs.readFileSync(capFile, 'utf8'));
  if (cap.length !== units.length) warnings.push(`step ${n}: captions file has ${cap.length} words, caption has ${units.length}`);
  segs.push(seg);
  table.push({ step: n, kind: s.kind, hold: s.hold, voice: src, voiceMs: Math.round(clipMs), captions: capSrc, words: units.length });
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
console.table(table);

// narration track, padded to the frame-rounded video length
const narr = p('build/narration.wav');
const list = p('build/concat.txt');
fs.writeFileSync(list, segs.map((f) => `file '${f}'`).join('\n'));
sh('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-af', `apad=whole_len=${Math.round(seconds * 48000)},atrim=end_sample=${Math.round(seconds * 48000)}`, '-c:a', 'pcm_s16le', narr]);

// optional counter tick (off by default: SFX.enabled=false)
const ticks = data.SFX?.enabled ? tl.filter((r) => r.i > 0 && r.collected !== r.prevCollected).map((r) => r.start) : [];

const T = seconds.toFixed(4), fadeAt = (seconds - 0.4).toFixed(4);
const inputs = ['-i', narr, '-stream_loop', '-1', '-i', p('assets/music/bed.mp3')];
let fc = `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${T},asetpts=N/SR/TB,volume=-20dB[m];` +
  `[0:a]asplit=2[v][key];[m][key]sidechaincompress=threshold=0.015:ratio=6:attack=15:release=350:makeup=1[duck];` +
  `[duck]afade=t=out:st=${fadeAt}:d=0.4[bed];`;
let mixIn = '[v][bed]', nIn = 2;
if (ticks.length) {
  inputs.push('-f', 'lavfi', '-i', `sine=f=1800:d=0.04,afade=t=out:d=0.04,aformat=channel_layouts=stereo,volume=-18dB`);
  fc += `[2:a]asplit=${ticks.length}${ticks.map((_, k) => `[t${k}]`).join('')};` +
    ticks.map((ms, k) => `[t${k}]adelay=${ms}|${ms}[d${k}]`).join(';') + ';';
  mixIn += ticks.map((_, k) => `[d${k}]`).join(''); nIn += ticks.length;
}
fc += `${mixIn}amix=inputs=${nIn}:normalize=0:duration=first,atrim=0:${T}[pre]`;
const pre = p('build/premix.wav');
sh('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', fc, '-map', '[pre]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_f32le', pre]);

// loudnorm pass 1 (measure) + pass 2 (linear)
const LN = 'I=-14:TP=-1.5:LRA=11';
const { spawnSync } = await import('node:child_process');
const r1 = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', pre, '-af', `loudnorm=${LN}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
const j1 = JSON.parse(r1.stderr.slice(r1.stderr.lastIndexOf('{'), r1.stderr.lastIndexOf('}') + 1));
const ln2 = `loudnorm=${LN}:measured_I=${j1.input_i}:measured_TP=${j1.input_tp}:measured_LRA=${j1.input_lra}:measured_thresh=${j1.input_thresh}:offset=${j1.target_offset}:linear=true`;
sh('ffmpeg', ['-v', 'error', '-y', '-i', pre, '-af', `${ln2},aresample=48000,alimiter=limit=0.85:level=false,atrim=0:${T}`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', p('audio/mix.wav')]);
console.log(`audio/mix.wav: ${probeDuration(p('audio/mix.wav')).toFixed(3)} s (video ${seconds.toFixed(3)} s, ${frames} frames)`);

// warnings -> CHANGELOG.md (one block, replaced on every build)
const CL = p('CHANGELOG.md');
let cl = fs.existsSync(CL) ? fs.readFileSync(CL, 'utf8') : '# CHANGELOG\n';
const B0 = '<!-- build-warnings:start -->', B1 = '<!-- build-warnings:end -->';
const block = `${B0}\n## تحذيرات آخر build (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC)\n` +
  (warnings.length ? warnings.map((w) => `- ⚠️ ${w}`).join('\n') : '- مفيش تحذيرات.') + `\n${B1}`;
cl = cl.includes(B0) ? cl.replace(new RegExp(`${B0}[\\s\\S]*?${B1}`), block) : cl.trimEnd() + '\n\n' + block + '\n';
fs.writeFileSync(CL, cl);
if (warnings.length) console.warn(`${warnings.length} warning(s) written to CHANGELOG.md`);
