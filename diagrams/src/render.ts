// Headless render entry: /render.html?scene=timeline&bg=transparent
// Renders with the Renderer API and the PNG image-sequence exporter (alpha kept when bg=transparent).
import {Renderer, Vector2} from '@motion-canvas/core';
import timeline from './timeline?project';
import chain from './chain?project';
import relations from './relations?project';
const projects: Record<string, any> = {timeline, chain, relations};
const q = new URLSearchParams(location.search);
const name = q.get('scene') ?? 'timeline';
const bg = q.get('bg') === 'navy' ? 'navy' : 'transparent';
(async () => {
  const project = projects[name];
  if (!project) throw new Error('unknown scene ' + name);
  const renderer = new Renderer(project);
  renderer.onFinished.subscribe((r) => ((window as any).__result = r));
  renderer.onFrameChanged.subscribe((f) => ((window as any).__frame = f));
  await renderer.render({
    name: `${name}-${bg}`, range: [0, Infinity], fps: 30,
    size: new Vector2(1080, 1920), resolutionScale: 1, colorSpace: 'srgb', background: null,
    exporter: {name: '@motion-canvas/core/image-sequence', options: {fileType: 'image/png', quality: 100, groupByScene: false}},
  });
  (window as any).__done = true;
})().catch((e) => ((window as any).__error = String(e?.stack ?? e)));
