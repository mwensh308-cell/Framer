import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const H = 0.85; // conveyor top height (m)
export const LABELS = [];
export function addLabel(obj, o) {
  LABELS.push({
    obj, offset: new THREE.Vector3(...(o.at || [0, 0, 0])),
    ar: o.ar, tag: o.tag || '', kind: o.kind || 'eq', dx: o.dx ?? 0, dy: o.dy ?? -70,
  });
}

// ---------- materials ----------
const std = (color, roughness = 0.5, metalness = 0, o = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
const glow = (color, i = 2.2) => std(color, 0.3, 0, { emissive: color, emissiveIntensity: i });
const ns = (m) => { m.userData.noShadow = true; return m; };

export const MAT = {
  alu: std(0xd3d8de, 0.3, 0.85),
  aluDark: std(0x9aa1ab, 0.36, 0.8),
  steel: std(0x575d66, 0.45, 0.7),
  galv: std(0xaab0b8, 0.4, 0.85),
  dark: std(0x2a2e34, 0.55, 0.35),
  black: std(0x141618, 0.45, 0.2),
  rubber: std(0x1e2023, 0.9, 0),
  roller: std(0xe2e6ea, 0.2, 0.95),
  panel: std(0xdcdfdb, 0.55, 0.05),
  panelDark: std(0x3c424a, 0.5, 0.3),
  rackBlue: std(0x1c58b5, 0.42, 0.3),
  orange: std(0xf2761d, 0.42, 0.15),
  yellow: std(0xf5b316, 0.4, 0.2),
  motor: std(0x2f63a3, 0.38, 0.5),
  wood: std(0xd2a76d, 0.82, 0),
  cardboard: std(0xc39b69, 0.88, 0),
  tape: std(0xe5cfa8, 0.35, 0),
  sensorBody: std(0x33373d, 0.4, 0.3),
  lens: std(0x0b0c0e, 0.08, 0.6),
  reflector: std(0xd11f1f, 0.25, 0.3),
  glass: ns(new THREE.MeshPhysicalMaterial({ color: 0xbcd8ea, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.2, envMapIntensity: 1.6, depthWrite: false })),
  curtain: ns(std(0x3a4048, 0.35, 0, { transparent: true, opacity: 0.45, depthWrite: false })),
  partBlue: std(0x1f6fe0, 0.32, 0.08),
  partGreen: std(0x22a34a, 0.32, 0.08),
  partMetal: std(0xc3c8ce, 0.22, 0.95),
  beam: ns(new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending })),
  ledOn: glow(0xffa21a, 3),
  green: glow(0x1fe35a, 2.4), red: glow(0xff2b1f, 2.4), blue: glow(0x2f8bff, 2.6), amber: glow(0xffb000, 2.4),
  greenOff: std(0x0f5a26, 0.3, 0), redOff: std(0x5f1210, 0.3, 0), blueOff: std(0x13305e, 0.3, 0), amberOff: std(0x6a4a08, 0.3, 0),
  btnGreen: std(0x18b24b, 0.35, 0, { emissive: 0x18b24b, emissiveIntensity: 0.6 }),
  btnRed: std(0xd8231b, 0.35, 0), btnYellow: std(0xf2c21b, 0.35, 0), btnBlue: std(0x1e66d0, 0.35, 0),
  white: std(0xf3f4f5, 0.4, 0.05),
  floorTape: std(0xf3c316, 0.6, 0),
};
export const lampMat = (c, on) => MAT[on ? c : c + 'Off'];

// ---------- textures ----------
export function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

let _beltTex;
function beltTex() {
  if (_beltTex) return _beltTex;
  _beltTex = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#25272b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 8) { g.fillStyle = (i / 8) % 2 ? '#2c2f34' : '#202226'; g.fillRect(i, 0, 5, h); }
  }, { repeat: [1, 1] });
  return _beltTex;
}

let _meshTex;
function meshTex() {
  if (_meshTex) return _meshTex;
  _meshTex = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff';
    for (let i = 0; i < w; i += 32) { g.fillRect(i, 0, 5, h); g.fillRect(0, i, w, 5); }
  }, { repeat: [5, 4] });
  return _meshTex;
}

// 7-segment display texture
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function draw7(g, x, y, w, h, ch, on, off) {
  const t = w * 0.2, gap = t * 0.18, hh = h / 2;
  const segs = {
    a: [x + t / 2 + gap, y, w - t - 2 * gap, t, 'h'], d: [x + t / 2 + gap, y + h - t, w - t - 2 * gap, t, 'h'],
    g: [x + t / 2 + gap, y + hh - t / 2, w - t - 2 * gap, t, 'h'],
    f: [x, y + t / 2 + gap, t, hh - t - gap, 'v'], b: [x + w - t, y + t / 2 + gap, t, hh - t - gap, 'v'],
    e: [x, y + hh + gap, t, hh - t - gap, 'v'], c: [x + w - t, y + hh + gap, t, hh - t - gap, 'v'],
  };
  const lit = ch === ' ' ? '' : SEG[ch];
  for (const [k, [sx, sy, sw, sh, o]] of Object.entries(segs)) {
    const isOn = lit.includes(k);
    g.fillStyle = isOn ? on : off; g.shadowColor = isOn ? on : 'transparent'; g.shadowBlur = isOn ? 18 : 0;
    g.beginPath();
    if (o === 'h') {
      g.moveTo(sx, sy + sh / 2); g.lineTo(sx + sh / 2, sy); g.lineTo(sx + sw - sh / 2, sy); g.lineTo(sx + sw, sy + sh / 2);
      g.lineTo(sx + sw - sh / 2, sy + sh); g.lineTo(sx + sh / 2, sy + sh);
    } else {
      g.moveTo(sx + sw / 2, sy); g.lineTo(sx + sw, sy + sw / 2); g.lineTo(sx + sw, sy + sh - sw / 2); g.lineTo(sx + sw / 2, sy + sh);
      g.lineTo(sx, sy + sh - sw / 2); g.lineTo(sx, sy + sw / 2);
    }
    g.closePath(); g.fill();
  }
  g.shadowBlur = 0;
}
export function segTex(value, digits = 4, color = '#ff3b2a') {
  return canvasTex(512, 170, (g, w, h) => {
    g.fillStyle = '#160706'; g.fillRect(0, 0, w, h);
    const s = String(value).padStart(digits, ' ');
    const dw = 92, dh = 128, sp = 116, x0 = w - 30 - digits * sp + (sp - dw);
    for (let i = 0; i < digits; i++) {
      g.save(); g.transform(1, 0, -0.08, 1, 8, 0);
      draw7(g, x0 + i * sp, 21, dw, dh, s[i], color, '#3a0f0c');
      g.restore();
    }
  });
}

// ---------- mesh helpers ----------
export function box(w, h, d, mat, x = 0, y = 0, z = 0, parent = null, round = 0) {
  const geo = round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (parent) parent.add(m); return m;
}
export function cyl(r, len, mat, x = 0, y = 0, z = 0, parent = null, axis = 'y', seg = 32, rTop = null) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop ?? r, r, len, seg), mat);
  if (axis === 'x') m.rotation.z = Math.PI / 2; else if (axis === 'z') m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z); if (parent) parent.add(m); return m;
}
function plane(w, h, mat, x, y, z, parent, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry;
  if (parent) parent.add(m); return m;
}
export function at(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; return obj; }
export function onConv(conv, obj, x, z = 0, ry = 0) { obj.position.set(x, H, z); obj.rotation.y = ry; conv.add(obj); return obj; }

// ---------- conveyors ----------
function convFrame(g, L, W, { legs = true, frameTop = H + 0.03, motorAt = 'end' } = {}) {
  const fh = 0.17, ft = 0.045;
  for (const s of [-1, 1]) {
    box(L, fh, ft, MAT.alu, L / 2, frameTop - fh / 2, s * (W / 2 + ft / 2), g);
    box(L, 0.012, 0.006, MAT.dark, L / 2, frameTop - fh / 2, s * (W / 2 + ft + 0.002), g);
  }
  if (legs) {
    const n = Math.max(2, Math.round(L / 1.6) + 1);
    for (let i = 0; i < n; i++) {
      const x = 0.14 + (L - 0.28) * i / (n - 1);
      const legH = frameTop - fh;
      for (const s of [-1, 1]) {
        box(0.055, legH, 0.055, MAT.aluDark, x, legH / 2, s * (W / 2 + ft / 2), g);
        box(0.13, 0.015, 0.13, MAT.steel, x, 0.0075, s * (W / 2 + ft / 2), g);
      }
      box(0.04, 0.04, W + ft, MAT.aluDark, x, 0.26, 0, g);
    }
  }
  if (motorAt) {
    const x = motorAt === 'end' ? L - 0.16 : 0.16;
    const zM = -(W / 2 + ft + 0.1);
    box(0.17, 0.17, 0.12, MAT.motor, x, H - 0.08, zM + 0.02, g, 0.015);
    cyl(0.068, 0.26, MAT.motor, x, H - 0.08, zM - 0.17, g, 'z');
    cyl(0.07, 0.02, MAT.dark, x, H - 0.08, zM - 0.305, g, 'z');
  }
}

export function beltConveyor(L, { W = 1.0, legs = true, motorAt = 'end' } = {}) {
  const g = new THREE.Group(); g.userData = { L, W };
  convFrame(g, L, W, { legs, motorAt });
  const t = beltTex().clone(); t.needsUpdate = true; t.repeat.set(L * 3, 1);
  box(L - 0.1, 0.03, W - 0.01, std(0xffffff, 0.85, 0, { map: t }), L / 2, H - 0.015, 0, g);
  for (const x of [0.06, L - 0.06]) cyl(0.055, W - 0.01, MAT.rubber, x, H - 0.058, 0, g, 'z', 24);
  box(L - 0.12, 0.01, W - 0.04, MAT.rubber, L / 2, H - 0.11, 0, g);
  return g;
}

export function rollerConveyor(L, { W = 1.12, legs = true, motorAt = 'end', pitch = 0.12 } = {}) {
  const g = new THREE.Group(); g.userData = { L, W };
  convFrame(g, L, W, { legs, motorAt, frameTop: H + 0.004 });
  const n = Math.floor((L - 0.1) / pitch) + 1;
  const geo = new THREE.CylinderGeometry(0.034, 0.034, W - 0.01, 20); geo.rotateX(Math.PI / 2);
  const im = new THREE.InstancedMesh(geo, MAT.roller, n);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { m4.makeTranslation(0.06 + i * pitch, H - 0.034, 0); im.setMatrixAt(i, m4); }
  g.add(im);
  // drive chain cover
  box(L - 0.1, 0.09, 0.03, MAT.panelDark, L / 2, H - 0.07, -(W / 2 + 0.065), g);
  return g;
}

// retro-reflective photo sensor across a conveyor (returns sensor body)
export function sensor(conv, x, { h = 0.12, side = 1 } = {}) {
  const W = conv.userData.W;
  const g = new THREE.Group(); g.position.set(x, 0, 0); conv.add(g);
  const zo = W / 2 + 0.1, yb = H + h, pb = H - 0.12;
  for (const s of [1, -1]) {
    const z = s * side * zo;
    box(0.03, yb - pb + 0.06, 0.03, MAT.aluDark, 0, (yb + 0.06 + pb) / 2, z, g);
    box(0.03, 0.03, 0.08, MAT.aluDark, 0, H - 0.1, s * side * (W / 2 + 0.07), g);
  }
  const body = box(0.055, 0.09, 0.07, MAT.sensorBody, 0, yb, side * zo, g, 0.01);
  box(0.058, 0.025, 0.073, MAT.orange, 0, yb + 0.036, side * zo, g, 0.006);
  cyl(0.017, 0.01, MAT.lens, 0, yb - 0.008, side * (zo - 0.036), g, 'z');
  box(0.012, 0.008, 0.012, MAT.ledOn, 0.016, yb + 0.052, side * zo, g);
  box(0.05, 0.05, 0.008, MAT.reflector, 0, yb - 0.008, -side * (zo - 0.02), g);
  cyl(0.0045, 2 * zo - 0.06, MAT.beam, 0, yb - 0.008, 0, g, 'z', 8);
  return body;
}

// ---------- parts ----------
const P = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
const GEO = {};
function geo() {
  if (GEO.lid) return GEO;
  GEO.lid = new THREE.LatheGeometry(P([[0, 0], [0.196, 0], [0.2, 0.004], [0.2, 0.03], [0.236, 0.03], [0.24, 0.034], [0.24, 0.07], [0.234, 0.078], [0.07, 0.078], [0.07, 0.092], [0.064, 0.096], [0, 0.096]]), 56);
  GEO.base = new THREE.LatheGeometry(P([[0, 0], [0.234, 0], [0.24, 0.006], [0.24, 0.234], [0.234, 0.24], [0.206, 0.24], [0.2, 0.234], [0.2, 0.21], [0, 0.21]]), 56);
  GEO.raw = new RoundedBoxGeometry(0.36, 0.36, 0.36, 3, 0.02);
  const gs = [];
  const add = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); gs.push(b); };
  for (const z of [-0.43, 0, 0.43]) add(1.0, 0.022, 0.13, 0, 0.011, z);
  for (const x of [-0.43, 0, 0.43]) for (const z of [-0.43, 0, 0.43]) add(0.13, 0.078, 0.13, x, 0.061, z);
  for (const x of [-0.43, 0, 0.43]) add(0.13, 0.022, 1.0, x, 0.111, 0);
  for (let i = 0; i < 7; i++) add(1.0, 0.022, 0.115, 0, 0.133, -0.4425 + i * 0.1475);
  GEO.pallet = mergeGeometries(gs);
  return GEO;
}
const partMat = (c) => ({ blue: MAT.partBlue, green: MAT.partGreen, metal: MAT.partMetal }[c]);
export function part(type, color = 'blue') {
  geo();
  const g = new THREE.Group(); const mat = partMat(color);
  if (type === 'raw') { const m = new THREE.Mesh(GEO.raw, mat); m.position.y = 0.18; g.add(m); }
  if (type === 'lid') g.add(new THREE.Mesh(GEO.lid, mat));
  if (type === 'base' || type === 'assembled') g.add(new THREE.Mesh(GEO.base, mat));
  if (type === 'assembled') { const l = new THREE.Mesh(GEO.lid, mat); l.position.y = 0.21; g.add(l); }
  return g;
}

let _labelTex;
export function cardboardBox(w, h, d) {
  const g = new THREE.Group();
  box(w, h, d, MAT.cardboard, 0, h / 2, 0, g, 0.012);
  box(w + 0.004, 0.004, 0.075, MAT.tape, 0, h + 0.001, 0, g);
  for (const s of [-1, 1]) box(0.004, 0.14, 0.075, MAT.tape, s * (w / 2 + 0.001), h - 0.07, 0, g);
  _labelTex ??= canvasTex(256, 160, (c, W, Hh) => {
    c.fillStyle = '#f6f4ee'; c.fillRect(0, 0, W, Hh);
    c.fillStyle = '#111'; let x = 18;
    while (x < 238) { const bw = [3, 5, 2, 7][(x * 7) % 4]; c.fillRect(x, 70, bw, 70); x += bw + 3; }
    c.font = '700 30px Cairo, sans-serif'; c.fillText('PKG-0' + 42, 18, 48);
  });
  const lm = std(0xffffff, 0.6, 0, { map: _labelTex });
  plane(Math.min(0.2, w * 0.4), Math.min(0.125, h * 0.3), lm, w * 0.18, h * 0.55, d / 2 + 0.002, g);
  return g;
}

export function pallet() { geo(); const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.pallet, MAT.wood)); return g; }
export function palletLoad(kind = 'small') {
  const g = pallet();
  if (kind === 'small') g.add(at(cardboardBox(0.62, 0.42, 0.52), 0, 0.144, 0));
  if (kind === 'large') g.add(at(cardboardBox(0.9, 0.78, 0.86), 0, 0.144, 0));
  if (kind === 'raw') {
    const cols = ['blue', 'green', 'metal', 'blue'];
    [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(([x, z], i) => g.add(at(part('raw', cols[i]), x, 0.144, z)));
  }
  if (kind === 'rawA') ['green', 'green', 'green', 'green'].forEach((c, i) => g.add(at(part('raw', c), (i % 2 - 0.5) * 0.44, 0.144, (Math.floor(i / 2) - 0.5) * 0.44)));
  if (kind === 'rawB') ['metal', 'metal', 'metal', 'metal'].forEach((c, i) => g.add(at(part('raw', c), (i % 2 - 0.5) * 0.44, 0.144, (Math.floor(i / 2) - 0.5) * 0.44)));
  if (kind === 'crate') g.add(at(cardboardBox(0.8, 0.55, 0.8), 0, 0.144, 0));
  return g;
}

// ---------- line ends ----------
function signTex(text, accent) {
  return canvasTex(640, 120, (g, w, h) => {
    g.fillStyle = accent; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = -h; i < w; i += 40) { g.beginPath(); g.moveTo(i, h); g.lineTo(i + 20, h); g.lineTo(i + 20 + h, 0); g.lineTo(i + h, 0); g.fill(); }
    g.fillStyle = '#fff'; g.font = '800 62px Cairo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}
// tunnel hood over a conveyor end; spans x in [-depth/2, depth/2]
export function tunnelHood({ W = 1.0, depth = 0.75, h = 1.45, text = 'EMITTER', accent = '#1f9d55', curtains = [-1, 1] } = {}) {
  const g = new THREE.Group();
  const iw = W + 0.3;
  for (const s of [-1, 1]) box(depth, h, 0.05, MAT.panel, 0, h / 2, s * (iw / 2 + 0.025), g);
  box(depth + 0.06, 0.06, iw + 0.16, MAT.panel, 0, h + 0.03, 0, g);
  box(depth + 0.07, 0.07, iw + 0.17, std(new THREE.Color(accent).getHex(), 0.45, 0.1), 0, h - 0.03, 0, g);
  const sm = std(0xffffff, 0.5, 0, { map: signTex(text, accent) });
  plane(depth - 0.06, 0.19, sm, 0, h - 0.2, iw / 2 + 0.052, g);
  for (const e of curtains) {
    const len = h - H - 0.05;
    for (let z = -iw / 2 + 0.07; z < iw / 2 - 0.02; z += 0.125) box(0.006, len, 0.115, MAT.curtain, e * (depth / 2 - 0.02), h - len / 2, z, g);
  }
  return g;
}

export function meshBin({ w = 1.1, hgt = 0.62, d = 1.1 } = {}) {
  const g = new THREE.Group();
  box(w, 0.1, d, MAT.steel, 0, 0.05, 0, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, hgt, 0.05, MAT.galv, sx * (w / 2 - 0.025), 0.1 + hgt / 2, sz * (d / 2 - 0.025), g);
  for (const sz of [-1, 1]) box(w, 0.035, 0.035, MAT.galv, 0, 0.1 + hgt, sz * (d / 2 - 0.02), g);
  for (const sx of [-1, 1]) box(0.035, 0.035, d, MAT.galv, sx * (w / 2 - 0.02), 0.1 + hgt, 0, g);
  const mm = ns(std(0xbfc5cc, 0.4, 0.85, { map: meshTex(), alphaTest: 0.5, side: THREE.DoubleSide }));
  plane(w - 0.05, hgt, mm, 0, 0.1 + hgt / 2, d / 2 - 0.025, g);
  plane(w - 0.05, hgt, mm, 0, 0.1 + hgt / 2, -d / 2 + 0.025, g);
  plane(d - 0.05, hgt, mm, w / 2 - 0.025, 0.1 + hgt / 2, 0, g, Math.PI / 2);
  plane(d - 0.05, hgt, mm, -w / 2 + 0.025, 0.1 + hgt / 2, 0, g, Math.PI / 2);
  return g;
}
export function chute(len = 0.7, W = 0.9, drop = 0.3) {
  const g = new THREE.Group();
  const a = Math.atan2(drop, len), L = Math.hypot(len, drop);
  const s = new THREE.Group(); s.rotation.z = -a; s.position.set(len / 2, -drop / 2, 0); g.add(s);
  box(L, 0.02, W, MAT.galv, 0, 0, 0, s);
  for (const z of [-1, 1]) box(L, 0.12, 0.02, MAT.galv, 0, 0.05, z * W / 2, s);
  return g;
}

// ---------- operator panel ----------
export function controlPanel({ width = 1.0, displays = [], lamps = [], buttons = ['start', 'stop', 'reset', 'estop'], selector = null, title = 'OPERATOR PANEL' } = {}) {
  const g = new THREE.Group();
  box(0.5, 0.03, 0.45, MAT.steel, 0, 0.015, 0, g);
  box(0.14, 0.84, 0.14, MAT.panelDark, 0, 0.45, -0.05, g);
  // wedge housing
  const sh = new THREE.Shape();
  sh.moveTo(0.3, 0); sh.lineTo(-0.3, 0); sh.lineTo(-0.3, 0.49); sh.lineTo(0.3, 0.1); sh.closePath();
  const hg = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  hg.rotateY(-Math.PI / 2); hg.translate(width / 2, 0, 0);
  const housing = new THREE.Mesh(hg, MAT.panel); housing.position.y = 0.86; g.add(housing);
  const ang = Math.atan2(0.39, 0.6), FL = Math.hypot(0.6, 0.39);
  const face = new THREE.Group(); face.position.set(0, 0.86 + 0.295, 0.0); face.rotation.x = -(Math.PI / 2 - ang);
  face.translateZ(0.0135); g.add(face);
  const pxm = 1000, cw = Math.round(width * pxm), chh = Math.round(FL * pxm);
  const U = (u) => (u + width / 2) * pxm, V = (v) => (FL / 2 - v) * pxm;
  const items = [];
  const rowY = { disp: 0.2, lamp: 0.035, btn: -0.17 };
  const spread = (n, i, margin = 0.13) => -width / 2 + margin + (width - 2 * margin) * (n === 1 ? 0.5 : i / (n - 1));
  displays.forEach((d, i) => items.push({ t: 'disp', u: displays.length === 1 ? 0.08 : spread(displays.length, i, 0.2), v: rowY.disp, ...d }));
  lamps.forEach((l, i) => items.push({ t: 'lamp', u: spread(lamps.length + 0, i, 0.2), v: rowY.lamp, ...l }));
  const btns = [...buttons]; if (selector) btns.splice(btns.length - 1, 0, 'selector');
  btns.forEach((b, i) => items.push({ t: b, u: spread(btns.length, i, 0.1), v: rowY.btn }));
  const tex = canvasTex(cw, chh, (c) => {
    c.fillStyle = '#d6d9d4'; c.fillRect(0, 0, cw, chh);
    c.strokeStyle = '#b9bdb7'; c.lineWidth = 6; c.strokeRect(14, 14, cw - 28, chh - 28);
    c.fillStyle = '#3c424a'; c.fillRect(14, 14, cw - 28, 62);
    c.fillStyle = '#fff'; c.font = '700 34px Cairo, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(title, cw / 2, 47);
    c.fillStyle = '#2b2f35'; c.font = '700 27px Cairo, sans-serif';
    for (const it of items) {
      const x = U(it.u), y = V(it.v);
      if (it.t === 'disp') c.fillText(it.label, x, y - 82);
      if (it.t === 'lamp') c.fillText(it.label, x, y + 52);
      if (it.t === 'estop') {
        c.fillStyle = '#f2c21b'; c.beginPath(); c.arc(x, y, 72, 0, 7); c.fill(); c.fillStyle = '#2b2f35';
        c.font = '700 22px Cairo, sans-serif'; c.fillText('EMERGENCY', x, y + 96); c.font = '700 27px Cairo, sans-serif';
      } else if (it.t === 'selector') {
        c.fillText(selector[0], x - 52, y - 52); c.fillText(selector[1], x + 52, y - 52); c.fillText('SELECT', x, y + 64);
      } else if (['start', 'stop', 'reset'].includes(it.t)) c.fillText(it.t.toUpperCase(), x, y + 64);
    }
  });
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(width, FL), std(0xffffff, 0.6, 0.05, { map: tex }));
  face.add(fm);
  for (const it of items) {
    const x = it.u, y = it.v;
    if (it.t === 'disp') {
      box(0.27, 0.105, 0.02, MAT.black, x, y, 0.01, face, 0.004);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.083), new THREE.MeshBasicMaterial({ map: segTex(it.value, it.digits || 4) }));
      p.position.set(x, y, 0.0205); face.add(p);
    } else if (it.t === 'lamp') {
      cyl(0.03, 0.016, MAT.galv, x, y, 0.008, face, 'z');
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.024, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lampMat(it.color, it.on));
      s.rotation.x = Math.PI / 2; s.position.set(x, y, 0.016); face.add(s);
    } else if (it.t === 'estop') {
      cyl(0.04, 0.035, MAT.black, x, y, 0.0175, face, 'z');
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.056, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), MAT.btnRed);
      s.rotation.x = Math.PI / 2; s.scale.set(1, 0.55, 1); s.position.set(x, y, 0.035); face.add(s);
    } else if (it.t === 'selector') {
      cyl(0.04, 0.012, MAT.black, x, y, 0.006, face, 'z');
      const k = box(0.022, 0.08, 0.03, MAT.black, x, y, 0.026, face, 0.006); k.rotation.z = -0.6;
      const ln = box(0.006, 0.05, 0.002, MAT.white, 0, 0.0, 0.0155, k); ln.position.y = 0.008;
    } else {
      const cm = { start: MAT.btnGreen, stop: MAT.btnRed, reset: MAT.btnYellow }[it.t];
      cyl(0.034, 0.016, MAT.galv, x, y, 0.008, face, 'z');
      cyl(0.027, 0.024, cm, x, y, 0.02, face, 'z');
    }
  }
  return g;
}

// ---------- stack light ----------
export function stackLight(states = { green: true, amber: false, red: false }) {
  const g = new THREE.Group();
  cyl(0.018, 0.22, MAT.galv, 0, 0.11, 0, g);
  cyl(0.05, 0.03, MAT.black, 0, 0.235, 0, g);
  ['green', 'amber', 'red'].forEach((c, i) => cyl(0.045, 0.085, lampMat(c, states[c]), 0, 0.3 + i * 0.09, 0, g, 'y', 28));
  cyl(0.047, 0.03, MAT.black, 0, 0.58, 0, g);
  return g;
}

// ---------- machining center ----------
export function machiningCenter({ part: inside = null, hmi = 'LID' } = {}) {
  const g = new THREE.Group();
  const P = MAT.panel, A = std(0x2b5fa8, 0.45, 0.25);
  box(2.56, 0.1, 2.36, MAT.dark, 0, 0.05, 0, g);
  // back + roof
  box(2.5, 2.3, 0.06, P, 0, 1.25, -1.12, g);
  box(2.56, 0.07, 2.36, P, 0, 2.435, 0, g);
  // side walls with opening (y .72..1.45, z -.62..+.62)
  for (const s of [-1, 1]) {
    const x = s * 1.22;
    box(0.06, 0.62, 2.3, P, x, 0.41, 0, g);
    box(0.06, 0.95, 2.3, P, x, 1.925, 0, g);
    box(0.06, 0.73, 0.53, P, x, 1.085, 0.885, g);
    box(0.06, 0.73, 0.53, P, x, 1.085, -0.885, g);
    box(0.065, 0.12, 2.3, A, x, 2.2, 0, g);
    for (let i = 0; i < 6; i++) box(0.064, 0.025, 0.5, MAT.dark, x, 1.62 + i * 0.06, -0.55, g);
    // dark curtains in the opening
    for (let z = -0.56; z < 0.6; z += 0.125) box(0.006, 0.5, 0.115, MAT.curtain, x + s * 0.035, 1.2, z, g);
  }
  // front
  box(2.5, 0.85, 0.06, P, 0, 0.525, 1.12, g);
  box(2.5, 0.12, 0.065, MAT.dark, 0, 0.16, 1.125, g);
  box(2.5, 0.38, 0.07, A, 0, 2.21, 1.125, g);
  const lt = canvasTex(1024, 156, (c, w, h) => {
    c.fillStyle = '#2b5fa8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.font = '800 70px Cairo, sans-serif'; c.textBaseline = 'middle'; c.fillText('MACHINING CENTER', 40, h / 2 + 4);
    c.font = '700 54px Cairo, sans-serif'; c.textAlign = 'right'; c.fillStyle = '#cfe0ff'; c.fillText('MC-01', w - 40, h / 2 + 4);
  });
  plane(2.3, 0.35, std(0xffffff, 0.5, 0.05, { map: lt }), 0, 2.21, 1.161, g);
  box(0.3, 1.1, 0.06, P, -1.1, 1.5, 1.12, g);
  // door with window
  const dg = new THREE.Group(); dg.position.set(-0.22, 1.5, 1.17); g.add(dg);
  const DF = std(0x4a515b, 0.45, 0.4);
  box(1.5, 0.08, 0.05, DF, 0, 0.53, 0, dg); box(1.5, 0.08, 0.05, DF, 0, -0.53, 0, dg);
  box(0.08, 1.14, 0.05, DF, -0.71, 0, 0, dg); box(0.08, 1.14, 0.05, DF, 0.71, 0, 0, dg);
  plane(1.36, 0.98, MAT.glass, 0, 0, 0.0, dg);
  box(0.035, 0.5, 0.05, MAT.galv, 0.6, 0, 0.06, dg, 0.012);
  // right control section with HMI
  box(0.65, 1.1, 0.06, P, 0.93, 1.5, 1.12, g);
  const ht = canvasTex(440, 320, (c, w, h) => {
    c.fillStyle = '#0d1a2b'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d4f91'; c.fillRect(0, 0, w, 52);
    c.fillStyle = '#fff'; c.font = '700 30px Cairo, sans-serif'; c.textBaseline = 'middle'; c.fillText('MC-01   AUTO', 16, 27);
    c.fillStyle = '#22d36b'; c.fillRect(16, 74, 150, 44); c.fillStyle = '#04210f'; c.font = '800 26px Cairo'; c.fillText('RUNNING', 30, 97);
    c.fillStyle = '#9fb3cc'; c.font = '600 26px Cairo'; c.fillText('PART: ' + hmi, 16, 152); c.fillText('CYCLE  00:42', 16, 192);
    c.fillStyle = '#23344d'; c.fillRect(16, 232, w - 32, 26); c.fillStyle = '#2f8bff'; c.fillRect(16, 232, (w - 32) * 0.64, 26);
    c.fillStyle = '#9fb3cc'; c.fillText('64%', 16, 290);
  });
  box(0.46, 0.34, 0.03, MAT.black, 0.93, 1.72, 1.16, g, 0.01);
  plane(0.42, 0.3, new THREE.MeshBasicMaterial({ map: ht }), 0.93, 1.72, 1.177, g);
  [[0.8, MAT.btnGreen], [0.93, MAT.btnRed], [1.06, MAT.btnYellow]].forEach(([x, m]) => { cyl(0.025, 0.02, MAT.galv, x, 1.38, 1.16, g, 'z'); cyl(0.019, 0.03, m, x, 1.38, 1.17, g, 'z'); });
  cyl(0.045, 0.02, MAT.yellow, 0.93, 1.18, 1.155, g, 'z');
  const es = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 12, 0, 6.3, 0, 1.6), MAT.btnRed); es.rotation.x = Math.PI / 2; es.scale.set(1, 0.6, 1); es.position.set(0.93, 1.18, 1.165); g.add(es);
  // roof unit + stack light
  box(0.9, 0.34, 0.9, P, -0.1, 2.64, -0.3, g, 0.02);
  box(0.92, 0.06, 0.92, A, -0.1, 2.78, -0.3, g);
  for (let i = 0; i < 5; i++) box(0.5, 0.02, 0.005, MAT.dark, -0.1, 2.55 + i * 0.045, 0.152, g);
  g.add(at(stackLight({ green: true, amber: false, red: false }), 1.05, 2.47, 0.95));
  // interior
  box(2.35, 0.012, 2.2, MAT.dark, 0, 0.75, 0, g);
  const spindleCol = box(0.4, 0.62, 0.4, std(0x6b727c, 0.4, 0.6), -0.1, 2.1, -0.15, g);
  cyl(0.11, 0.3, std(0x8d949e, 0.35, 0.8), -0.1, 1.64, -0.0, g);
  cyl(0.07, 0.06, MAT.dark, -0.1, 1.47, 0, g);
  cyl(0.022, 0.16, MAT.galv, -0.1, 1.36, 0, g);
  box(1.2, 0.5, 0.04, std(0x6b727c, 0.4, 0.6), -0.1, 2.15, 0.06, g);
  // coolant nozzle
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.15, 1.62, 0.05), new THREE.Vector3(0.12, 1.45, 0.12), new THREE.Vector3(0.0, 1.33, 0.08)]), 16, 0.012, 8), MAT.orange);
  g.add(tube);
  const inner = beltConveyor(1.96, { legs: false, motorAt: null }); inner.position.set(-0.98, 0, 0); g.add(inner);
  // vise
  box(0.5, 0.06, 0.12, MAT.steel, -0.1, H + 0.03, -0.27, g);
  box(0.5, 0.06, 0.12, MAT.steel, -0.1, H + 0.03, 0.27, g);
  if (inside) onConv(inner, inside, 0.88);
  // interior light
  box(1.6, 0.03, 0.06, ns(new THREE.MeshBasicMaterial({ color: 0xfff7e0 })), -0.2, 2.36, 0.9, g);
  const pl = new THREE.PointLight(0xfff2dc, 6, 4, 1.5); pl.position.set(-0.2, 2.1, 0.6); g.add(pl);
  return g;
}

// ---------- positioner (clamps + optional stopper) over a belt conveyor ----------
export function positioner(conv, x, { stopper = false, clampZ = 0.255 } = {}) {
  const W = conv.userData.W;
  const g = new THREE.Group(); g.position.set(x, 0, 0); conv.add(g);
  const zp = W / 2 + 0.13, top = H + 0.62;
  for (const s of [-1, 1]) {
    box(0.07, top - (H - 0.15), 0.07, MAT.aluDark, 0, (top + H - 0.15) / 2, s * zp, g);
    box(0.07, 0.04, 0.12, MAT.aluDark, 0, H - 0.1, s * (W / 2 + 0.08), g);
    // pneumatic clamp cylinder
    box(0.12, 0.11, 0.24, MAT.galv, 0, H + 0.13, s * (zp - 0.15), g, 0.02);
    cyl(0.015, 0.2, MAT.roller, 0, H + 0.13, s * (zp - 0.34), g, 'z');
    box(0.2, 0.1, 0.035, MAT.orange, 0, H + 0.13, s * (clampZ + 0.0175), g, 0.008);
  }
  box(0.08, 0.07, 2 * zp + 0.07, MAT.aluDark, 0, top, 0, g);
  if (stopper) {
    box(0.1, 0.16, 0.1, MAT.galv, 0.3, top - 0.12, 0, g, 0.015);
    cyl(0.014, 0.25, MAT.roller, 0.3, top - 0.32, 0, g);
    box(0.025, 0.2, W - 0.2, MAT.yellow, 0.3, H + 0.13, 0, g);
    box(0.08, 0.07, 2 * zp + 0.07, MAT.aluDark, 0.3, top, 0, g);
    for (const s of [-1, 1]) box(0.38, 0.05, 0.05, MAT.aluDark, 0.15, top, s * zp, g);
  }
  return g;
}

// ---------- two-axis pick & place gantry (spans along Z) ----------
export function pickAndPlace({ z0 = -2.75, z1 = 0.85, height = 2.55, carriageZ = 0, gripY = 1.2, holding = null } = {}) {
  const g = new THREE.Group();
  for (const z of [z0, z1]) {
    box(0.4, 0.02, 0.4, MAT.steel, 0, 0.01, z, g);
    box(0.15, height, 0.15, MAT.alu, 0, height / 2, z, g);
    box(0.17, 0.2, 0.17, MAT.dark, 0, height + 0.08, z, g);
  }
  const span = z1 - z0;
  box(0.18, 0.22, span + 0.3, MAT.alu, 0, height + 0.12, (z0 + z1) / 2, g);
  box(0.006, 0.02, span, MAT.dark, 0.093, height + 0.12, (z0 + z1) / 2, g);
  // energy chain: fixed end mid-beam (lower run), U-bend, upper run back to the carriage
  {
    const F = (z0 + z1) / 2 - 0.6, yl = height + 0.265, R = 0.1, B = Math.min(F, carriageZ) - 0.75;
    const pts = [];
    for (let z = F; z >= B; z -= 0.05) pts.push(new THREE.Vector3(0, yl, z));
    for (let i = 1; i < 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12; pts.push(new THREE.Vector3(0, yl + R + R * Math.sin(a), B - R * Math.cos(a))); }
    for (let z = B; z <= carriageZ - 0.12; z += 0.05) pts.push(new THREE.Vector3(0, yl + 2 * R, z));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.032, 8), MAT.black));
    box(0.1, 0.03, Math.abs(F - B) + 0.2, MAT.aluDark, 0, height + 0.245, (F + B) / 2, g);
  }
  // carriage
  box(0.34, 0.34, 0.36, MAT.orange, 0, height + 0.12, carriageZ, g, 0.03);
  box(0.12, 0.12, 0.12, MAT.motor, 0.0, height + 0.37, carriageZ, g, 0.01);
  // vertical axis
  const rodLen = 1.55;
  box(0.09, rodLen, 0.09, MAT.alu, 0, gripY + rodLen / 2, carriageZ, g);
  // gripper
  box(0.24, 0.1, 0.14, MAT.dark, 0, gripY - 0.02, carriageZ, g, 0.02);
  box(0.56, 0.035, 0.07, MAT.steel, 0, gripY - 0.085, carriageZ, g);
  for (const s of [-1, 1]) box(0.03, 0.14, 0.07, MAT.galv, s * 0.255, gripY - 0.16, carriageZ, g);
  if (holding) { holding.position.set(0, gripY - 0.205, carriageZ); g.add(holding); }
  return g;
}

// ---------- turntable with roller conveyor top ----------
export function turntable({ angle = 0, load = null } = {}) {
  const g = new THREE.Group();
  box(1.4, H - 0.2, 1.4, MAT.panel, 0, (H - 0.2) / 2, 0, g, 0.03);
  box(1.42, 0.08, 1.42, MAT.panelDark, 0, 0.04, 0, g, 0.01);
  cyl(0.78, 0.05, MAT.yellow, 0, H - 0.175, 0, g, 'y', 64);
  cyl(0.72, 0.03, MAT.steel, 0, H - 0.135, 0, g, 'y', 64);
  const top = new THREE.Group(); top.rotation.y = angle; g.add(top);
  const rc = rollerConveyor(1.5, { W: 1.12, legs: false, motorAt: null, pitch: 0.12 }); rc.position.x = -0.75; top.add(rc);
  for (const s of [-1, 1]) box(1.5, 0.08, 0.04, MAT.yellow, 0, H - 0.16, s * 0.62, top);
  if (load) onConv(rc, load, 0.75);
  return { group: g, top, conv: rc };
}
export function floorArc(r0, r1, start, len, color = MAT.floorTape) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64, 1, start, len), color);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; g.add(ring);
  const a = start + len, rm = (r0 + r1) / 2;
  const tri = new THREE.Shape(); const w = (r1 - r0) * 1.8;
  tri.moveTo(-w, 0); tri.lineTo(w, 0); tri.lineTo(0, w * 1.6); tri.closePath();
  const tm = new THREE.Mesh(new THREE.ShapeGeometry(tri), color);
  tm.rotation.x = -Math.PI / 2; tm.position.set(rm * Math.cos(a), 0.005, -rm * Math.sin(a));
  tm.rotation.z = a; g.add(tm);
  return g;
}
export function floorRect(x0, z0, x1, z1, w = 0.08, mat = MAT.floorTape) {
  const g = new THREE.Group();
  const seg = (cx, cz, sx, sz) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat); m.rotation.x = -Math.PI / 2; m.position.set(cx, 0.003, cz); g.add(m); };
  seg((x0 + x1) / 2, z0, x1 - x0 + w, w); seg((x0 + x1) / 2, z1, x1 - x0 + w, w);
  seg(x0, (z0 + z1) / 2, w, z1 - z0); seg(x1, (z0 + z1) / 2, w, z1 - z0);
  return g;
}

// ---------- storage: rack unit (3 bays x 6 levels) ----------
export const RACK = { bay: 1.2, depth: 1.1, levels: [0.25, 1.2, 2.15, 3.1, 4.05, 5.0], height: 5.8 };
export function rackUnit(bays = 3) {
  const g = new THREE.Group();
  const { bay, depth, levels, height } = RACK;
  for (let i = 0; i <= bays; i++) {
    const x = i * bay;
    for (const z of [0, -depth]) {
      box(0.08, height, 0.08, MAT.rackBlue, x, height / 2, z, g);
      box(0.18, 0.012, 0.16, MAT.steel, x, 0.006, z, g);
    }
    for (let y = 0.3; y < height - 0.2; y += 0.9) {
      box(0.03, 0.03, depth, MAT.rackBlue, x, y, -depth / 2, g);
      const d = box(0.025, Math.hypot(0.9, depth), 0.025, MAT.rackBlue, x, y + 0.45, -depth / 2, g);
      d.rotation.x = Math.atan2(depth, 0.9) * ((Math.round(y / 0.9) % 2) ? 1 : -1);
    }
  }
  for (let b = 0; b < bays; b++) for (const y of levels) for (const z of [0, -depth]) {
    box(bay - 0.08, 0.11, 0.05, MAT.orange, b * bay + bay / 2, y - 0.055, z + (z === 0 ? -0.02 : 0.02), g);
  }
  return g;
}
export function cellPos(unitX, b, lvl) { return [unitX + b * RACK.bay + RACK.bay / 2, RACK.levels[lvl], -RACK.depth / 2]; }

// ---------- stacker crane ----------
export function stackerCrane({ liftY = 2.0, forkExt = 0, load = null, mastH = 6.2 } = {}) {
  const g = new THREE.Group();
  box(1.7, 0.32, 0.46, MAT.yellow, 0, 0.26, 0, g, 0.03);
  for (const x of [-0.62, 0.62]) cyl(0.12, 0.1, MAT.black, x, 0.13, 0, g, 'z');
  box(0.38, 0.3, 0.34, MAT.motor, 0.62, 0.56, 0.0, g, 0.02);
  box(0.42, 1.0, 0.34, MAT.panel, -0.62, 0.92, 0.0, g, 0.02);
  box(0.3, 0.2, 0.01, std(0x101418, 0.3, 0.2), -0.62, 1.15, 0.175, g);
  for (const x of [-0.4, 0.4]) box(0.16, mastH, 0.28, MAT.yellow, x, 0.42 + mastH / 2, 0, g, 0.01);
  box(1.2, 0.22, 0.4, MAT.yellow, 0, 0.42 + mastH + 0.11, 0, g, 0.02);
  for (let y = 0.8; y < mastH; y += 0.3) box(0.03, 0.025, 0.2, MAT.galv, -0.52, y, 0, g);
  for (const z of [-0.1, 0.1]) box(0.025, mastH - 0.5, 0.025, MAT.galv, -0.52, 0.42 + mastH / 2, z, g);
  // lift carriage
  const c = new THREE.Group(); c.position.y = liftY; g.add(c);
  box(0.62, 0.3, 1.05, MAT.panelDark, 0, 0.0, 0, c, 0.02);
  box(0.66, 0.04, 1.08, MAT.yellow, 0, 0.17, 0, c);
  for (const x of [-0.24, 0.24]) {
    box(0.13, 0.035, 1.0, MAT.steel, x, 0.21, 0, c);
    box(0.12, 0.03, 1.0, MAT.galv, x, 0.24, -forkExt * 0.5, c);
    box(0.11, 0.03, 1.0, MAT.roller, x, 0.27, -forkExt, c);
  }
  if (load) { load.position.set(0, 0.285, -forkExt); c.add(load); }
  return { group: g, carriage: c };
}
