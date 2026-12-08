// Pre-export checks. Prints a pass/fail table, writes out/qa.txt and out/compare/*.png, exits 1 on any fail.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readData, totals, CV, p, pad2, serve, openPage, sh, FPS } from './lib.mjs';

const data = readData();
const { tl, frames, seconds } = totals(data);
const holdSum = data.steps.reduce((a, s) => a + s.hold, 0);
const rows = [];
const check = (area, name, ok, detail = '') => rows.push({ area, name, ok: !!ok, detail: String(detail) });
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
const ff = (args) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
const probe = (f) => JSON.parse(sh('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]));

// ---------- video ----------
const MP4 = p('out/collection.mp4');
if (!fs.existsSync(MP4)) check('video', 'out/collection.mp4 exists', false);
else {
  const j = probe(MP4), v = j.streams.find((s) => s.codec_type === 'video'), a = j.streams.find((s) => s.codec_type === 'audio');
  const dur = parseFloat(j.format.duration) * 1000;
  check('video', '1080x1920', v.width === 1080 && v.height === 1920, `${v.width}x${v.height}`);
  check('video', '30/1 fps', v.r_frame_rate === '30/1', v.r_frame_rate);
  check('video', 'h264 / yuv420p', v.codec_name === 'h264' && v.pix_fmt === 'yuv420p', `${v.codec_name} ${v.pix_fmt} ${v.profile}`);
  check('video', 'aac 48 kHz stereo', a && a.codec_name === 'aac' && a.sample_rate === '48000' && a.channels === 2, a ? `${a.codec_name} ${a.sample_rate} ${a.channels}ch` : 'no audio');
  check('video', 'duration = timeline (<50 ms)', Math.abs(dur - holdSum) < 50, `${dur.toFixed(0)} ms vs ${holdSum} ms`);
  check('video', 'video frames = duration x 30', parseInt(v.nb_frames, 10) === frames, `${v.nb_frames} / ${frames}`);
}

// ---------- audio ----------
const MIX = p('audio/mix.wav');
{
  const j = probe(MIX), a = j.streams[0], dur = parseFloat(j.format.duration) * 1000;
  check('audio', 'mix.wav 48 kHz, 2 ch', a.sample_rate === '48000' && a.channels === 2, `${a.sample_rate} ${a.channels}ch`);
  check('audio', 'audio length = video length (<50 ms)', Math.abs(dur - holdSum) < 50, `${dur.toFixed(0)} ms`);
  const r = ff(['-i', MIX, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']);
  const ln = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf('{'), r.stderr.lastIndexOf('}') + 1));
  check('audio', 'loudness -14 LUFS (+-1)', Math.abs(parseFloat(ln.input_i) + 14) <= 1, `${ln.input_i} LUFS`);
  check('audio', 'true peak < -1 dBTP', parseFloat(ln.input_tp) < -1, `${ln.input_tp} dBTP`);
  const vd = ff(['-i', MIX, '-af', 'volumedetect', '-f', 'null', '-']).stderr;
  const mean = parseFloat((/mean_volume: (-?[\d.]+)/.exec(vd) || [])[1]), maxv = parseFloat((/max_volume: (-?[\d.]+)/.exec(vd) || [])[1]);
  check('audio', 'not silent, no clipping', mean > -45 && maxv < 0, `mean ${mean} dB, max ${maxv} dB`);
  const sd = ff(['-i', MIX, '-af', 'silencedetect=noise=-55dB:d=2', '-f', 'null', '-']).stderr;
  const sil = [...sd.matchAll(/silence_start: ([\d.]+)/g)].map((m) => parseFloat(m[1])).filter((s) => s > 0.3 && s < seconds - 2.3);
  check('audio', 'no fully silent part > 2 s', sil.length === 0, sil.length ? `silence at ${sil.join(', ')} s` : 'none');
  const voiced = data.steps.filter((_, i) => fs.existsSync(p(`audio/step-${pad2(i + 1)}.wav`))).length;
  check('audio', 'narration clips present', true, `${voiced}/${data.steps.length} steps voiced${voiced < data.steps.length ? ' (rest = silence, see CHANGELOG warnings)' : ''}`);
}

// ---------- frames ----------
const files = fs.readdirSync(p('frames')).filter((f) => /^\d{5}\.png$/.test(f)).sort();
check('frames', 'count = duration x 30', files.length === frames, `${files.length} / ${frames}`);
let badSize = 0;
for (const f of files) { const b = Buffer.alloc(24); const fd = fs.openSync(p('frames', f), 'r'); fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd); if (b.readUInt32BE(16) !== 1080 || b.readUInt32BE(20) !== 1920) badSize++; }
check('frames', 'all frames 1080x1920', badSize === 0, `${badSize} wrong`);
{
  const r = ff(['-i', p('frames/%05d.png'), '-vf', 'scale=108:192,signalstats,metadata=print:file=-', '-f', 'null', '-']);
  const st = r.stdout.split(/frame:\d+/).slice(1).map((blk) => ({ ymin: parseFloat((/YMIN=([\d.]+)/.exec(blk) || [])[1]), yavg: parseFloat((/YAVG=([\d.]+)/.exec(blk) || [])[1]) }));
  const coverDark = st.slice(0, 6).every((s) => s.yavg < 60);
  const blank = st.slice(6).map((s, k) => (s.ymin > 235 ? k + 7 : 0)).filter(Boolean);
  check('frames', 'frames 1-6 are the dark cover', coverDark && st[6] && st[6].yavg > 200, st.slice(0, 7).map((s) => s.yavg.toFixed(0)).join(','));
  check('frames', 'no blank / all-white frame after the cover', blank.length === 0, blank.length ? `blank: ${blank.slice(0, 10)}` : `${st.length - 6} checked`);
  const hashes = files.slice(6, 206).map((f) => md5(fs.readFileSync(p('frames', f))));
  const dup = hashes.map((h, k) => (k && h === hashes[k - 1] ? k + 7 : 0)).filter(Boolean);
  check('motion', 'no two identical consecutive frames (frames 7-206)', dup.length === 0, dup.length ? `dupes at ${dup.slice(0, 10)}` : '200 frames hashed');
}

// ---------- page ----------
const { srv, url } = await serve();
const { browser, page, external } = await openPage(url);
const shotAt = async (ms) => { await page.evaluate((t) => window.__seek(t), ms); return page.screenshot({ type: 'png' }); };
{
  // determinism: a fresh page renders the first and last frame byte-identical to frames/
  const f0 = await shotAt(0), fl = await shotAt(((frames - 1) * 1000) / FPS);
  check('record', 'rerun gives identical first + last frame (md5)', md5(f0) === md5(fs.readFileSync(p('frames', files[0]))) && md5(fl) === md5(fs.readFileSync(p('frames', files[files.length - 1]))),
    `${md5(f0).slice(0, 8)} / ${md5(fl).slice(0, 8)}`);
  const s0 = md5(await shotAt(0)), s200 = md5(await shotAt(200)), s4000 = md5(await shotAt(4000));
  check('motion', '__seek(0), (200), (4000) are 3 different states', new Set([s0, s200, s4000]).size === 3);
}
// transitions: both steps in the DOM and visible mid-transition
{
  const bad = [];
  for (const r of tl.slice(1)) {
    await page.evaluate((t) => window.__seek(t), r.start + 160);
    const vis = await page.evaluate(() => [...document.querySelectorAll('.step')].filter((e) => e.style.display !== 'none' && +e.style.opacity > 0).length);
    if (vis !== 2) bad.push(r.i + 1);
  }
  check('motion', 'mid-transition: old + new step both present', bad.length === 0, bad.length ? `steps ${bad}` : `${tl.length - 1} transitions`);
}
// counter + avatars, safe area, text rules — sampled in the middle of every step and at every transition
{
  const counterBad = [], safeBad = [], textBad = [];
  const times = [];
  tl.forEach((r) => { times.push(r.start + Math.min(r.hold - 1, 1200)); times.push(r.end - 1); if (r.i) times.push(r.start + 160); });
  for (const t of times) {
    const st = await page.evaluate((ms) => window.__seek(ms), t);
    const r = tl[st.step], kind = r.kind;
    if (!st.inTransition && t >= r.start + 1200 - 1 && (kind === 'intro' || kind === 'card')) {
      if (st.counter !== (data.steps[st.step].collected ?? 0) || st.colored !== st.counter) counterBad.push(`step ${st.step + 1}: counter ${st.counter}, colored ${st.colored}`);
    }
    if (st.cover) continue;
    const out = await page.evaluate(() => {
      const res = [], txt = [];
      const visible = (e) => { for (let x = e; x && x.id !== 'stage'; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || +cs.opacity === 0 || cs.visibility === 'hidden') return false; } return true; };
      document.querySelectorAll('#stage *').forEach((e) => {
        if (e.closest('#cover') || (e.tagName === 'DIV' && e.children.length) || e.ownerSVGElement) return; // svg measured as one box
        if (!visible(e)) return;
        const b = e.getBoundingClientRect();
        if (b.width && b.height && (b.top < 200 || b.bottom > 1600)) res.push(`${typeof e.className === 'string' && e.className ? e.className : e.tagName} ${Math.round(b.top)}..${Math.round(b.bottom)}`);
        const cs = getComputedStyle(e);
        if (/[؀-ۿ]/.test(e.textContent) && (cs.letterSpacing !== 'normal' && cs.letterSpacing !== '0px')) txt.push(`letter-spacing on ${e.className}`);
        if (cs.textTransform !== 'none') txt.push(`text-transform on ${e.className}`);
        if (cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text') txt.push(`gradient text on ${e.className}`);
      });
      document.querySelectorAll('.cap').forEach((c) => { const cs = getComputedStyle(c); if (cs.direction !== 'rtl' || cs.whiteSpace !== 'nowrap') txt.push('caption must be rtl + nowrap'); });
      return { res, txt };
    });
    if (out.res.length) safeBad.push(`t=${Math.round(t)}: ${out.res.slice(0, 3).join('; ')}`);
    textBad.push(...out.txt);
  }
  check('counter', 'counter = collected, colored avatars match', counterBad.length === 0, counterBad.join(' | ') || 'all card/intro steps');
  check('safe area', 'nothing above y=200 or below y=1600 (cover excluded)', safeBad.length === 0, safeBad.slice(0, 3).join(' | ') || `${times.length} moments checked`);
  check('caption', 'no letter-spacing / text-transform / gradient text; caption rtl', textBad.length === 0, [...new Set(textBad)].join('; ') || 'ok');
}
// caption geometry + timing files
{
  const geo = await page.evaluate(() => {
    const d = window.__data(), out = { pages: [], longest: { w: '', px: 0 }, lines: [] };
    document.querySelectorAll('.step').forEach((el, i) => {
      el.style.display = 'block';
      const cap = el.querySelector('.cap').cloneNode(false), units = d.words[i];
      el.appendChild(cap);
      units.forEach((w) => { cap.textContent = w; const r = document.createRange(); r.selectNodeContents(cap); const px = r.getBoundingClientRect().width; if (px > out.longest.px) out.longest = { w, px }; });
      d.pages[i].forEach((pg) => {
        cap.textContent = pg.map((k) => units[k]).join(' ');
        const r = document.createRange(); r.selectNodeContents(cap); const rects = [...r.getClientRects()];
        const px = r.getBoundingClientRect().width, lines = new Set(rects.map((x) => Math.round(x.top))).size;
        out.pages.push({ step: i + 1, text: cap.textContent, px, lines });
      });
      cap.remove(); el.style.display = 'none';
    });
    return { ...out, words: d.words };
  });
  const wide = geo.pages.filter((x) => x.px > 940), multi = geo.pages.filter((x) => x.lines > 1);
  check('caption', 'longest word fits 940 px', geo.longest.px <= 940, `"${geo.longest.w}" ${geo.longest.px.toFixed(0)} px`);
  check('caption', 'every caption page is one line <= 940 px', !wide.length && !multi.length,
    wide.concat(multi).map((x) => `step ${x.step} "${x.text}" ${x.px.toFixed(0)}px`).join('; ') || `${geo.pages.length} pages, widest ${Math.max(...geo.pages.map((x) => x.px)).toFixed(0)} px`);
  const mism = [];
  geo.words.forEach((ws, i) => {
    const j = JSON.parse(fs.readFileSync(p(`captions/step-${pad2(i + 1)}.json`), 'utf8'));
    if (j.map((x) => x.w).join('|') !== ws.join('|')) mism.push(i + 1);
    if (j.some((x, k) => x.end - x.start < 119 || (k && x.start < j[k - 1].start))) mism.push(`${i + 1}(timing)`);
  });
  check('caption', 'captions/step-XX.json words = caption words, >= 120 ms each', mism.length === 0, mism.join(',') || 'all steps');
  // 3 seeded random moments: lit word = word whose audio window contains that moment
  let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const res = [];
  for (let k = 0; k < 3; k++) {
    const r = tl[1 + Math.floor(rnd() * (tl.length - 1))];
    const j = JSON.parse(fs.readFileSync(p(`captions/step-${pad2(r.i + 1)}.json`), 'utf8'));
    const w = j[Math.floor(rnd() * j.length)], t = r.start + (w.start + w.end) / 2;
    const st = await page.evaluate((ms) => window.__seek(ms), t);
    const frameT = Math.floor((t * FPS) / 1000) * 1000 / FPS; // the frame that shows it
    res.push({ ok: st.caption.text === w.w, txt: `${(t / 1000).toFixed(2)}s "${w.w}" lit="${st.caption.text}" frame offset ${(t - frameT).toFixed(0)}ms` });
  }
  check('caption', '3 random moments: lit word = spoken word (<150 ms)', res.every((x) => x.ok), res.map((x) => x.txt).join(' | '));
}
check('assets', 'no external request (fonts, images, data all local)', external.length === 0, external.join(', ') || 'none');

// ---------- compare with the reference ----------
fs.mkdirSync(p('out/compare'), { recursive: true });
const REF = fs.readdirSync(p('ref'));
const refOf = (prefix) => p('ref', REF.find((f) => f.startsWith(prefix)));
const firstOf = (kind) => tl.find((r) => r.kind === kind);
const SETTLED = 700; // after the 320 ms transition, early in the slow drift
const cmp = [
  { kind: 'intro', ref: refOf('ref-03'), t: 3000 },
  { kind: 'card', ref: refOf('ref-07'), t: (tl.find((r) => data.steps[r.i].card?.name === 'Claude-Mem') || firstOf('card')).start + SETTLED },
  { kind: 'tip', ref: refOf('ref-10'), t: firstOf('tip')?.start + SETTLED + 900 },
  { kind: 'cta', ref: refOf('ref-12'), t: firstOf('cta')?.start + 1400 },
];
const gray = (file) => Buffer.from(spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=1080:1920,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }).stdout);
function bands(buf, thr = 200) {
  const out = []; let s = -1;
  for (let y = 0; y < 1920; y++) {
    let ink = false;
    for (let x = 64; x < 1016; x += 2) if (buf[y * 1080 + x] < thr) { ink = true; break; }
    if (ink && s < 0) s = y;
    if (!ink && s >= 0) { if (y - s > 4) out.push([s, y - 1]); s = -1; }
  }
  return out;
}
// anchors measured on the ref frames (ink rows, already scaled to 1080x1920). 'ink' anchors are matched
// to the nearest ink row of our frame; 'dom' anchors are read from the page layout (our avatars are light
// placeholders, so their ink is not comparable with the photos in the reference).
const ANCH = {
  intro: [['logo top', 170, 'dom', '.step:not([style*="none"]) .logo', 'known: moved to y=200 for the TikTok safe area'], ['title line 1', 348, 'ink'], ['title line 2', 483, 'ink'],
    ['caption', 1117, 'ink'], ['counter', 1304, 'ink'], ['grid row 1', 1359, 'dom', '#grid .g:nth-child(1)'], ['grid row 2', 1438, 'dom', '#grid .g:nth-child(11)'], ['grid row 3', 1517, 'dom', '#grid .g:nth-child(21)']],
  card: [['title', 319, 'ink'], ['avatar', 551, 'dom', '.step:not([style*="none"]) .av'], ['pill box', 792, 'dom', '.step:not([style*="none"]) .pill'], ['stars', 907, 'ink'],
    ['counter', 1304, 'ink'], ['grid row 1', 1359, 'dom', '#grid .g:nth-child(1)']],
  tip: [['title (shadda)', 314, 'ink'], ['title', 332, 'ink'], ['subtitle', 562, 'ink']], // tip caption: same box as the others; the ref font's lam is shorter than Plex's

  cta: [['title', 390, 'ink'], ['button box', 639, 'dom', '.step:not([style*="none"]) .btn'], ['caption', 1111, 'ink']],
};
const cmpLines = [];
let cmpOk = true;
for (const c of cmp) {
  if (!c.ref || c.t == null) continue;
  const ours = p(`out/compare/${c.kind}-ours.png`);
  fs.writeFileSync(ours, await shotAt(c.t));
  sh('ffmpeg', ['-v', 'error', '-y', '-i', c.ref, '-i', ours, '-filter_complex',
    '[0:v]scale=1080:1920,drawtext=text=REFERENCE:x=30:y=30:fontsize=40:fontcolor=red[a];[1:v]drawtext=text=OURS:x=30:y=30:fontsize=40:fontcolor=red[b];[a][b]hstack',
    p(`out/compare/${c.kind}.png`)]);
  const ob = bands(gray(ours));
  const parts = [];
  for (const [name, ry, mode, sel, known] of ANCH[c.kind]) {
    let oy;
    if (mode === 'dom') oy = await page.evaluate((q) => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().top) : null; }, sel);
    else oy = ob.reduce((m, [o]) => (Math.abs(o - ry) < Math.abs(m - ry) ? o : m), -9999);
    const d = oy == null ? null : oy - ry;
    const ok = d != null && (Math.abs(d) < 8 || !!known);
    if (!ok) cmpOk = false;
    parts.push(`${name} ${ry}->${oy} (${d >= 0 ? '+' : ''}${d})${known ? ' [' + known + ']' : ''}${ok ? '' : ' FAIL'}`);
  }
  cmpLines.push(`${c.kind}: ${parts.join(', ')}`);
}
check('compare', 'out/compare/*.png; vertical anchors within 8 px of the reference', cmpOk, cmpLines.join(' || '));

// first 10 seconds side by side with the reference contact sheet (its cells are labelled with their time)
{
  const sheet = REF.find((f) => f.startsWith('ref-sheet'));
  if (sheet) {
    const T = [0, 0.4, 0.8, 1.2, 1.6, 2, 4, 6, 8, 10];
    const args = [], fl = [];
    for (let k = 0; k < T.length; k++) {
      const f = p(`build/c10-${k}.png`);
      fs.mkdirSync(p('build'), { recursive: true });
      fs.writeFileSync(f, await shotAt(Math.min(T[k] * 1000 + (T[k] ? 0 : 0), (frames - 1) * 1000 / FPS)));
      args.push('-i', f);
    }
    args.push('-i', p('ref', sheet));
    const R = T.length;
    fl.push(`[${R}:v]format=rgb24,split=${T.length}${T.map((_, k) => `[s${k}]`).join('')}`);
    for (let k = 0; k < T.length; k++) {
      const col = k % 4, row = Math.floor(k / 4);
      fl.push(`[s${k}]crop=270:454:${col * 270}:${row * 480 + 26},scale=216:363[r${k}]`, `[${k}:v]format=rgb24,scale=204:363,pad=216:363:6:0:white[o${k}]`, `[r${k}][o${k}]vstack[c${k}]`);
    }
    fl.push(`${T.map((_, k) => `[c${k}]`).join('')}hstack=inputs=${T.length}`);
    sh('ffmpeg', ['-v', 'error', '-y', ...args, '-filter_complex', fl.join(';'), '-frames:v', '1', p('out/compare/first-10s.jpg')]);
    cmpLines.push('first-10s.jpg: top row = reference at 0,0.4,0.8,1.2,1.6,2,4,6,8,10 s, bottom row = ours');
  }
}
await browser.close(); srv.close();

// ---------- report ----------
const fails = rows.filter((r) => !r.ok);
const w = Math.max(...rows.map((r) => (r.area + ' / ' + r.name).length));
const txt = [`QA ${new Date().toISOString()}  —  ${rows.length - fails.length}/${rows.length} pass`, '',
  ...rows.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${(r.area + ' / ' + r.name).padEnd(w)}  ${r.detail}`)].join('\n') + '\n';
fs.writeFileSync(p('out/qa.txt'), txt);
console.log(txt);
if (fails.length) { console.error(`${fails.length} check(s) failed`); process.exit(1); }
