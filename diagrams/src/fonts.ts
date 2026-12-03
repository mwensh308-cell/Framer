// Load Cairo before any scene draws text (top-level await).
const faces = [
  new FontFace('Cairo', 'url(/fonts/Cairo-Bold.ttf)', {weight: '700'}),
  new FontFace('Cairo', 'url(/fonts/Cairo-Black.ttf)', {weight: '900'}),
];
await Promise.all(faces.map(async (f) => document.fonts.add(await f.load())));
export {};
