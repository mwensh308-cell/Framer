# Factory IO + TIA Portal: renders of the four projects

Three.js scenes, rendered in headless Chromium with Playwright.

```bash
npm install three@0.170.0 @fontsource/cairo @fontsource/jetbrains-mono playwright
mkdir -p cells
node render.js 2 "scene=1" 1_production_line.png "scene=1&labels=0&desc=0" 1_production_line_clean.png
```

`scene` = 1 | 2 | 3 | 4 | all. Options: `labels=0` (no callouts), `desc=0` (short header), `head=0` (no header).
The collage needs `cells/c1..c4.png` (`scene=N&labels=0&head=0`), then
`node render.js 2 "file=collage.html&vp=1600x1016" 0_collage_4_projects.png`.
