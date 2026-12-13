import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LABELS, canvasTex } from './lib.js';
import { SCENES } from './scenes.js';

window.onerror = (m) => { window.__error = String(m); };
try {
  const q = new URLSearchParams(location.search);
  const id = q.get('scene') || '1';
  const showLabels = q.get('labels') !== '0';
  const useAO = q.get('ao') !== '0';
  const def = SCENES[id];

  for (const f of ['400 16px Cairo', '600 16px Cairo', '700 16px Cairo', '800 16px Cairo']) { await document.fonts.load(f, 'abc مرحبا'); }
  for (const f of ['500 12px "JetBrains Mono"', '700 12px "JetBrains Mono"']) await document.fonts.load(f, 'abc%0.1');
  await document.fonts.ready;

  const W = innerWidth, Hh = innerHeight, dpr = devicePixelRatio;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(dpr); renderer.setSize(W, Hh);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = Number(q.get('exp') || 1.0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('stage').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const BG = 0xd9dee4;
  scene.background = new THREE.Color(BG);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const info = def.build(scene);

  // floor
  const ft = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#c2c7cd'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    let s = 12345; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(105,113,123,0.32)'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [60, 60] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.8, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.userData.isFloor = true; scene.add(floor);

  scene.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) {
      if (o.userData.isFloor) return;
      const ns = o.material && o.material.userData && o.material.userData.noShadow;
      o.castShadow = !ns; o.receiveShadow = !ns;
    }
  });

  // lights
  scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x8e887d, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2e0, 3.1);
  const [cx, cz] = info.shadow.c, half = info.shadow.half;
  sun.position.set(cx - 11, 24, cz + 15); sun.target.position.set(cx, 0, cz);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  const ms = id === 'all' ? 8192 : 4096;
  sun.shadow.mapSize.set(ms, ms);
  const sc = sun.shadow.camera; sc.left = -half * 1.35; sc.right = half * 1.35; sc.top = half * 1.35; sc.bottom = -half * 1.35; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.025;
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(cx + 14, 10, cz - 6); scene.add(fill);

  // camera
  if (q.get('cam')) { const c = q.get('cam').split(',').map(Number); info.cam = { pos: c.slice(0, 3), target: c.slice(3, 6), fov: c[6] || info.cam.fov }; }
  const cam = new THREE.PerspectiveCamera(info.cam.fov, W / Hh, 0.1, 400);
  cam.position.set(...info.cam.pos); cam.lookAt(new THREE.Vector3(...info.cam.target));
  const dist = cam.position.distanceTo(new THREE.Vector3(...info.cam.target));
  scene.fog = new THREE.Fog(BG, dist * 1.5, dist * 3.4);

  // render
  const rt = new THREE.WebGLRenderTarget(W * dpr, Hh * dpr, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr); composer.setSize(W, Hh);
  composer.addPass(new RenderPass(scene, cam));
  if (useAO) {
    const ao = new GTAOPass(scene, cam, W * dpr, Hh * dpr);
    ao.updateGtaoMaterial({ radius: id === 'all' ? 0.9 : 0.55, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 16, distanceFallOff: 1.0 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
    ao.blendIntensity = 0.8;
    composer.addPass(ao);
  }
  composer.addPass(new OutputPass());
  composer.render();

  // overlay
  const ov = document.getElementById('ov');
  if (!showLabels) ov.classList.add('clean');
  const KC = { in: '#0c9a6a', out: '#e8650f', eq: '#2563eb', zone: '#17202b' };
  const svg = document.getElementById('lines');
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('width', W); svg.setAttribute('height', Hh);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let svgHtml = '';
  for (const L of LABELS) {
    L.obj.updateWorldMatrix(true, false);
    const p = L.offset.clone().applyMatrix4(L.obj.matrixWorld).project(cam);
    const sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * Hh;
    const lx = sx + L.dx, ly = sy + L.dy, k = KC[L.kind];
    svgHtml += `<line x1="${sx}" y1="${sy}" x2="${lx}" y2="${ly}" stroke="${k}" stroke-width="1.8" stroke-opacity="0.9"/>` +
      `<circle cx="${sx}" cy="${sy}" r="4.2" fill="#fff" stroke="${k}" stroke-width="2.4"/>`;
    const d = document.createElement('div');
    d.className = 'lbl' + (L.kind === 'zone' ? ' zone' : '');
    d.style.left = lx + 'px'; d.style.top = ly + 'px'; d.style.setProperty('--k', k);
    const tag = esc(L.tag).replace(/(%[IQ]W?\d+(?:\.\d)?(?:\s*[–\/-]\s*%?[IQ]?W?\d+(?:\.\d)?)?)/g, '<b>$1</b>').replace(/\n/g, '<br>');
    d.innerHTML = `<div class="ar">${esc(L.ar)}</div>` + (L.tag ? `<div class="tg">${tag}</div>` : '');
    ov.appendChild(d);
  }
  svg.innerHTML = svgHtml;

  if (q.get('head') !== '0') {
    const h = document.createElement('div'); h.className = 'head';
    h.innerHTML = (def.num ? `<span class="num">المشروع ${def.num}</span>` : '') + `<h1>${def.ar}</h1>` +
      `<div class="en">${def.en}</div>` + (q.get('desc') === '0' ? '' : `<p>${def.desc}</p>`) +
      `<div class="chips">${def.chips.map((c) => `<span>${c}</span>`).join('')}</div>`;
    ov.appendChild(h);
    if (id !== 'all') {
      const lg = document.createElement('div'); lg.className = 'legend';
      lg.innerHTML = `<span><i style="background:${KC.in}"></i>مدخل PLC (حساس / زرار)</span><span><i style="background:${KC.out}"></i>مخرج PLC (موتور / مشغّل / شاشة)</span><span><i style="background:${KC.eq}"></i>معدّة في المشهد</span>`;
      ov.appendChild(lg);
    }
    const ft2 = document.createElement('div'); ft2.className = 'foot';
    ft2.textContent = 'Factory IO + TIA Portal V16 · S7-PLCSIM — illustrative render';
    ov.appendChild(ft2);
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.__ready = true;
} catch (e) {
  window.__error = (e && e.stack) || String(e);
}
