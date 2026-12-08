// Node helpers shared by the tools.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FPS = 30;
export const p = (...a) => path.join(ROOT, ...a);
new Function(fs.readFileSync(p('lib/words.js'), 'utf8'))();
export const CV = globalThis.CV;
export const readData = () => JSON.parse(fs.readFileSync(p('data.json'), 'utf8'));
export const pad2 = (n) => String(n).padStart(2, '0');

// Total length rounded up to whole frames, so frames, audio and video all agree.
export function totals(data) {
  const tl = CV.timeline(data);
  const ms = tl.length ? tl[tl.length - 1].end : 0;
  const frames = Math.ceil((ms * FPS) / 1000 - 1e-6);
  return { tl, ms, frames, seconds: frames / FPS };
}
export function probeDuration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
  return parseFloat(out);
}
export function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opts }).toString();
}

// Tiny static server for the page (localhost only, no network access needed).
import http from 'node:http';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.css': 'text/css' };
export function serve(port = 0) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const f = path.join(ROOT, u === '/' ? 'index.html' : u);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}/` }));
  });
}

// Open the page in Chromium and fail on any request that leaves localhost.
export async function openPage(url, { width = 1080, height = 1920 } = {}) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const external = [];
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1|data:|blob:|about:)/.test(r.url())) external.push(r.url()); });
  await page.route('**/*', (route) => (/^http:\/\/127\.0\.0\.1/.test(route.request().url()) ? route.continue() : route.abort()));
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => window.__ready);
  return { browser, page, external };
}
