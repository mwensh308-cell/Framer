// Generates the placeholder assets by code: 30 avatars, the logo and the music bed.
// Everything is original and deterministic (seeded). Existing files are kept unless --force.
import fs from 'node:fs';
import { p, sh } from './lib.mjs';

const force = process.argv.includes('--force');
const need = (f) => force || !fs.existsSync(p(f));

// ---------- seeded random ----------
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// ---------- logo: original 8-ray rounded asterisk ----------
if (need('assets/logo.svg')) {
  const rays = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * 45 * Math.PI) / 180, r1 = 10, r2 = k % 2 ? 50 : 58;
    rays.push(`<line x1="${(64 + r1 * Math.cos(a)).toFixed(2)}" y1="${(64 + r1 * Math.sin(a)).toFixed(2)}" x2="${(64 + r2 * Math.cos(a)).toFixed(2)}" y2="${(64 + r2 * Math.sin(a)).toFixed(2)}"/>`);
  }
  fs.writeFileSync(p('assets/logo.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><g stroke="#FF7846" stroke-width="13" stroke-linecap="round">${rays.join('')}</g><circle cx="64" cy="64" r="15" fill="#FF7846"/></svg>\n`);
  console.log('logo.svg');
}

// ---------- avatars: abstract geometric badges ----------
const PAL = [['#1E293B', '#F8FAFC'], ['#0B63F6', '#DBEAFE'], ['#FF7846', '#FFF1EB'], ['#10B981', '#ECFDF5'], ['#7C3AED', '#EDE9FE'],
  ['#E11D48', '#FFE4E6'], ['#0EA5E9', '#E0F2FE'], ['#F59E0B', '#FEF3C7'], ['#111827', '#FDE68A'], ['#14B8A6', '#CCFBF1']];
function avatarSVG(n) {
  const [fg, bg] = PAL[(n * 7) % PAL.length];
  const kind = n % 6, S = 256;
  let shape = '';
  if (kind === 0) shape = `<circle cx="128" cy="128" r="62" fill="${fg}"/><circle cx="128" cy="128" r="26" fill="${bg}"/>`;
  else if (kind === 1) shape = `<path d="M128 56 L200 184 L56 184Z" fill="${fg}"/>`;
  else if (kind === 2) for (let k = 0; k < 5; k++) shape += `<rect x="${44 + k * 36}" y="${70 + (k % 2) * 20}" width="20" height="${116 - (k % 2) * 40}" rx="10" fill="${fg}"/>`;
  else if (kind === 3) shape = `<rect x="66" y="66" width="124" height="124" rx="30" fill="${fg}" transform="rotate(${Math.round(rnd() * 40)} 128 128)"/>`;
  else if (kind === 4) for (let k = 0; k < 12; k++) { const a = k * 30 * Math.PI / 180; shape += `<line x1="128" y1="128" x2="${(128 + 70 * Math.cos(a)).toFixed(1)}" y2="${(128 + 70 * Math.sin(a)).toFixed(1)}" stroke="${fg}" stroke-width="16" stroke-linecap="round"/>`; }
  else shape = `<circle cx="96" cy="110" r="38" fill="${fg}"/><circle cx="162" cy="150" r="46" fill="${fg}" opacity=".7"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><rect width="${S}" height="${S}" fill="${bg}"/>${shape}</svg>`;
}
const missing = [];
for (let n = 1; n <= 30; n++) { const f = `assets/avatars/${String(n).padStart(2, '0')}.jpg`; if (need(f)) missing.push([n, f]); }
if (missing.length) {
  const { chromium } = await import('playwright');
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
  for (const [n, f] of missing) {
    await pg.setContent(`<html><body style="margin:0">${avatarSVG(n)}</body></html>`);
    await pg.screenshot({ path: p(f), type: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 256, height: 256 } });
  }
  await b.close();
  console.log(`avatars: ${missing.length}`);
}

// ---------- music bed: soft pad + pluck arpeggio, 64 s, synthesized ----------
if (need('assets/music/bed.mp3')) {
  const SR = 48000, SEC = 64, N = SR * SEC, L = new Float32Array(N), R = new Float32Array(N);
  const BPM = 96, beat = 60 / BPM, bar = beat * 4;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]]; // Am7 Fmaj7 Cmaj7 G7
  for (let i = 0; i < N; i++) {
    const t = i / SR, c = chords[Math.floor(t / bar) % 4], inBar = t % bar;
    const env = Math.min(1, inBar / 0.6) * Math.min(1, (bar - inBar) / 0.4);
    let s = 0;
    for (const m of c) { const f = mtof(m); s += Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 1.003 * t) * 0.35 + Math.sin(4 * Math.PI * f * t) * 0.08; }
    s *= 0.05 * env * (0.85 + 0.15 * Math.sin(2 * Math.PI * 0.25 * t));
    // pluck arpeggio on 8ths
    const e8 = beat / 2, k = Math.floor(t / e8), te = t - k * e8, note = c[[0, 2, 1, 3, 2, 1, 3, 2][k % 8]] + 12;
    const pl = Math.sin(2 * Math.PI * mtof(note) * te) * Math.exp(-te * 9) * 0.12;
    // soft kick on beats 1 and 3
    const tb = t % (beat * 2), kick = Math.sin(2 * Math.PI * (50 + 70 * Math.exp(-tb * 30)) * tb) * Math.exp(-tb * 12) * 0.25;
    const pan = (k % 2 ? 0.35 : -0.35);
    L[i] = s + pl * (1 - pan) + kick; R[i] = s + pl * (1 + pan) + kick;
  }
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  const tmp = p('assets/music/.bed.wav');
  fs.writeFileSync(tmp, buf);
  sh('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '192k', p('assets/music/bed.mp3')]);
  fs.unlinkSync(tmp);
  console.log('bed.mp3');
}
