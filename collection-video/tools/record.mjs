// Records the page frame by frame: for n = 0 .. frames-1 -> __seek(n*1000/30) -> frames/NNNNN.png
// No browser video recording: the screenshots are the source. Runs a few pages in parallel;
// every frame is set fully by __seek, so the order does not matter and runs are identical.
import fs from 'node:fs';
import os from 'node:os';
import { readData, totals, p, serve, openPage, FPS } from './lib.mjs';

const { frames } = totals(readData());
fs.rmSync(p('frames'), { recursive: true, force: true });
fs.mkdirSync(p('frames'), { recursive: true });
const { srv, url } = await serve();
const W = Math.max(1, Math.min(6, Number(process.env.WORKERS) || os.cpus().length - 1 || 1));
let next = 0, done = 0;
const ext = [];
const t0 = Date.now();
await Promise.all(Array.from({ length: W }, async () => {
  const { browser, page, external } = await openPage(url);
  while (true) {
    const n = next++;
    if (n >= frames) break;
    await page.evaluate((ms) => window.__seek(ms), (n * 1000) / FPS);
    await page.screenshot({ path: p('frames', `${String(n + 1).padStart(5, '0')}.png`), type: 'png' });
    if (++done % 120 === 0) console.log(`  ${done}/${frames}`);
  }
  ext.push(...external);
  await browser.close();
}));
srv.close();
if (ext.length) { console.error('external requests during recording:', ext); process.exit(1); }
const n = fs.readdirSync(p('frames')).filter((f) => f.endsWith('.png')).length;
console.log(`recorded ${n} frames (expected ${frames}) in ${((Date.now() - t0) / 1000).toFixed(1)} s with ${W} page(s)`);
if (n !== frames) process.exit(1);
