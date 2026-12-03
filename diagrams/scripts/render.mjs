// npm run render -- <timeline|chain|relations|all> [--bg transparent|navy] [--no-webm]
// -> output/<scene>-<bg>/NNNNNN.png (RGBA) and output/<scene>-<bg>.webm (VP9 with alpha) or .mp4 (navy)
import {createServer} from 'vite';
import {createRequire} from 'module';
import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');

const args = process.argv.slice(2);
const sceneArg = args.find((a) => !a.startsWith('--')) ?? 'all';
const bg = args.includes('--bg') ? args[args.indexOf('--bg') + 1] : 'transparent';
const scenes = sceneArg === 'all' ? ['timeline', 'chain', 'relations'] : [sceneArg];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const server = await createServer({root, logLevel: 'error', server: {port: 9123}});
await server.listen();
const port = server.config.server.port;
const exe = process.env.CHROME_PATH; // optional override
const browser = await chromium.launch(exe ? {executablePath: exe} : {});
try {
  for (const scene of scenes) {
    const name = `${scene}-${bg}`;
    const dir = path.join(root, 'output', name);
    fs.rmSync(dir, {recursive: true, force: true});
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('[page]', e.message));
    await page.goto(`http://localhost:${port}/render.html?scene=${scene}&bg=${bg}`);
    const t0 = Date.now();
    while (true) {
      const s = await page.evaluate(() => ({done: window.__done, err: window.__error, frame: window.__frame}));
      if (s.err) throw new Error(s.err);
      if (s.done) break;
      if (Date.now() - t0 > 10 * 60_000) throw new Error('render timeout');
      await new Promise((r) => setTimeout(r, 500));
    }
    await page.close();
    const frames = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
    console.log(`${scene}: ${frames.length} PNG frames -> ${path.relative(root, dir)}/`);
    if (!args.includes('--no-webm') && frames.length) {
      const pattern = path.join(dir, `%0${path.parse(frames[0]).name.length}d.png`);
      const out = path.join(root, 'output', bg === 'navy' ? `${name}.mp4` : `${name}.webm`);
      const enc = bg === 'navy'
        ? ['-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-auto-alt-ref', '0'];
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', '30', '-i', pattern, ...enc, out]);
      console.log(`${scene}: ${path.relative(root, out)}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
