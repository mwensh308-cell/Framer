// usage: node render.js <dsf> <query> <out.png> [<query> <out.png> ...]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'page.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const [dsf, ...rest] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (let i = 0; i < rest.length; i += 2) {
    const [query, out] = [rest[i], rest[i + 1]];
    const [vw, vh] = (new URLSearchParams(query).get('vp') || '1600x900').split('x').map(Number);
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: Number(dsf) });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    const t0 = Date.now();
    const target = query.startsWith('file=') ? `http://localhost:${port}/${new URLSearchParams(query).get('file')}` : `http://localhost:${port}/page.html?${query}`;
    await page.goto(target);
    await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 600000 });
    const err = await page.evaluate(() => window.__error);
    if (err) { console.log('ERROR', query, err); await ctx.close(); continue; }
    await page.screenshot({ path: out });
    console.log('ok', out, ((Date.now() - t0) / 1000).toFixed(1) + 's');
    await ctx.close();
  }
  await browser.close();
  server.close();
})();
