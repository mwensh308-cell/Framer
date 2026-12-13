import * as THREE from 'three';
import {
  H, MAT, LABELS, addLabel, at, onConv, box, beltConveyor, rollerConveyor, sensor, part, palletLoad,
  tunnelHood, meshBin, chute, controlPanel, machiningCenter, positioner, pickAndPlace, turntable,
  floorArc, floorRect, rackUnit, RACK, stackerCrane, cellPos, canvasTex,
} from './lib.js';

function binParts(bin, types, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  types.forEach((t, i) => {
    const p = part(t[0], t[1]);
    p.position.set((rnd() - 0.5) * 0.6, 0.12 + (i % 3) * 0.12 + rnd() * 0.05, (rnd() - 0.5) * 0.6);
    p.rotation.set((rnd() - 0.5) * 1.2, rnd() * 6, (rnd() - 0.5) * 1.2);
    bin.add(p);
  });
}

// ============ 1. Production line ============
function production(root) {
  const g = new THREE.Group(); root.add(g);
  const cv1 = at(beltConveyor(6), -11, 0, 0); g.add(cv1);
  const cv2 = at(beltConveyor(4, { motorAt: 'start' }), -5, 0, 0); g.add(cv2);
  const mc = machiningCenter({ part: part('raw', 'metal'), hmi: 'LID' }); g.add(mc);
  const cv3 = at(beltConveyor(2), 1.0, 0, 0); g.add(cv3);
  const cv4 = at(beltConveyor(6, { motorAt: 'start' }), 3, 0, 0); g.add(cv4);
  const em = at(tunnelHood({ text: 'EMITTER', accent: '#1f9d55', curtains: [1] }), -10.6, 0, 0); g.add(em);
  g.add(at(chute(0.55, 0.9, 0.2), 9.0, H - 0.01, 0));
  const bin = at(meshBin({ w: 1.1, hgt: 0.55, d: 1.1 }), 10.12, 0, 0); g.add(bin);
  binParts(bin, [['lid', 'blue'], ['base', 'green'], ['lid', 'metal'], ['base', 'blue'], ['lid', 'green'], ['lid', 'blue'], ['base', 'metal']], 7);
  const s1 = sensor(cv2, 3.3), s2 = sensor(cv4, 5.45);
  onConv(cv1, part('raw', 'blue'), 1.0); onConv(cv1, part('raw', 'green'), 2.8); onConv(cv1, part('raw', 'metal'), 4.6);
  onConv(cv2, part('raw', 'blue'), 1.1); onConv(cv2, part('raw', 'green'), 2.95);
  onConv(cv3, part('lid', 'blue'), 1.0);
  onConv(cv4, part('base', 'green'), 0.9); onConv(cv4, part('lid', 'metal'), 2.4); onConv(cv4, part('lid', 'blue'), 3.9); onConv(cv4, part('base', 'blue'), 5.25);
  const pan = at(controlPanel({
    displays: [{ label: 'COUNT', value: 128 }],
    lamps: [{ label: 'RUN', color: 'green', on: true }, { label: 'FAULT', color: 'red', on: false }, { label: 'BUSY', color: 'blue', on: true }],
    selector: ['LIDS', 'BASES'],
  }), -6.6, 0, 2.9, 0.3); pan.scale.setScalar(1.25); g.add(pan);
  g.add(floorRect(-11.6, -1.6, 11.0, 1.55));
  g.add(floorRect(-7.6, 2.0, -5.6, 3.9, 0.06));

  addLabel(em, { at: [0, 1.5, 0], ar: 'مُغذّي الخامات', tag: 'Emitter', kind: 'eq', dx: -10, dy: -75 });
  addLabel(cv1, { at: [3.6, H + 0.02, 0.45], ar: 'سير التغذية 1', tag: 'CV1_Feed1 · %Q0.0', kind: 'out', dx: 60, dy: -120 });
  addLabel(cv2, { at: [1.9, H + 0.02, 0.45], ar: 'سير التغذية 2', tag: 'CV2_Feed2 · %Q0.1', kind: 'out', dx: -30, dy: 150 });
  addLabel(s1, { ar: 'حساس مدخل الماكينة', tag: 'S1_MC_Entry · %I0.5', kind: 'in', dx: -170, dy: -70 });
  addLabel(mc, { at: [0, 2.85, 0], ar: 'ماكينة التشغيل (Machining Center)', tag: 'MC_Start %Q0.4 · MC_ProduceLids %Q0.7\nMC_Busy %I0.7 · MC_Error %I1.0', kind: 'eq', dx: 10, dy: -95 });
  addLabel(cv3, { at: [1.3, H + 0.02, 0.45], ar: 'سير الخروج 1', tag: 'CV3_Exit1 · %Q0.2', kind: 'out', dx: 10, dy: 120 });
  addLabel(cv4, { at: [3.0, H + 0.02, 0.45], ar: 'سير الخروج 2', tag: 'CV4_Exit2 · %Q0.3', kind: 'out', dx: 0, dy: 105 });
  addLabel(s2, { ar: 'حساس آخر الخط (العداد)', tag: 'S2_End · %I0.6', kind: 'in', dx: -70, dy: -170 });
  addLabel(bin, { at: [0, 0.7, 0], ar: 'تجميع المنتجات', tag: 'Remover', kind: 'eq', dx: -40, dy: -140 });
  addLabel(pan, { at: [0, 1.35, -0.1], ar: 'لوحة التشغيل', tag: 'Start · Stop · Reset · E-Stop  %I0.0–%I0.3\nSEL_Lids %I0.4 · Count %QW30 · Lamps %Q1.0–%Q1.5', kind: 'in', dx: -60, dy: 150 });
  return { cam: { pos: [12, 11.5, 17], target: [-1.15, 0.1, -0.7], fov: 34 }, shadow: { c: [-0.5, 0.5], half: 14 }, main: mc };
}
// ============ 2. Assembly line ============
function assembly(root) {
  const g = new THREE.Group(); root.add(g);
  const ZL = -1.9;
  const cvB = at(beltConveyor(6), -6.6, 0, 0); g.add(cvB);
  const cvO = at(beltConveyor(4, { motorAt: 'start' }), -0.6, 0, 0); g.add(cvO);
  const cvL = at(beltConveyor(4), -4.6, 0, ZL); g.add(cvL);
  const emB = at(tunnelHood({ text: 'BASES', accent: '#1f9d55', curtains: [1] }), -6.225, 0, 0); g.add(emB);
  const emL = at(tunnelHood({ text: 'LIDS', accent: '#1f9d55', curtains: [1] }), -4.225, 0, ZL); g.add(emL);
  g.add(at(chute(0.55, 0.9, 0.2), 3.4, H - 0.01, 0));
  const bin = at(meshBin({ w: 1.1, hgt: 0.55, d: 1.1 }), 4.52, 0, 0); g.add(bin);
  binParts(bin, [['assembled', 'blue'], ['assembled', 'blue'], ['assembled', 'blue'], ['assembled', 'blue']], 3);
  const posB = positioner(cvB, 5.3, { stopper: true });
  const posL = positioner(cvL, 3.3);
  const sLid = sensor(cvL, 2.85), sBase = sensor(cvB, 4.85), sLeave = sensor(cvO, 3.4);
  onConv(cvL, part('lid', 'blue'), 0.95); onConv(cvL, part('lid', 'blue'), 2.2);
  onConv(cvB, part('base', 'blue'), 1.1); onConv(cvB, part('base', 'blue'), 2.5); onConv(cvB, part('base', 'blue'), 3.9);
  onConv(cvB, part('base', 'blue'), 5.3);
  onConv(cvO, part('assembled', 'blue'), 1.2); onConv(cvO, part('assembled', 'blue'), 2.7);
  const pp = at(pickAndPlace({ z0: ZL - 0.85, z1: 0.85, carriageZ: 0, gripY: H + 0.505, holding: part('lid', 'blue') }), -1.3, 0, 0); g.add(pp);
  g.add(floorRect(-2.05, ZL - 1.2, -0.55, 1.2));
  const pan = at(controlPanel({
    displays: [{ label: 'COUNT', value: 57 }],
    lamps: [{ label: 'RUN', color: 'green', on: true }, { label: 'FAULT', color: 'red', on: false }],
  }), -4.6, 0, 2.7, 0.25); pan.scale.setScalar(1.25); g.add(pan);
  g.add(floorRect(-7.2, ZL - 1.35, 5.4, 1.45));

  addLabel(emL, { at: [0, 1.5, 0], ar: 'مُغذّي الأغطية', tag: 'Emitter (Lids)', kind: 'eq', dx: -120, dy: -45 });
  addLabel(emB, { at: [0, 1.5, 0], ar: 'مُغذّي القواعد', tag: 'Emitter (Bases)', kind: 'eq', dx: -40, dy: -70 });
  addLabel(cvL, { at: [1.6, H + 0.02, 0], ar: 'سير الأغطية', tag: 'CV_Lids · %Q0.0', kind: 'out', dx: -20, dy: -100 });
  addLabel(cvB, { at: [1.8, H + 0.02, 0.4], ar: 'سير القواعد', tag: 'CV_Bases · %Q0.1', kind: 'out', dx: -70, dy: 95 });
  addLabel(cvO, { at: [2.0, H + 0.02, 0.4], ar: 'سير الخروج', tag: 'CV_Out · %Q0.2', kind: 'out', dx: 10, dy: 100 });
  addLabel(pp, { at: [0, 2.9, -0.9], ar: 'ذراع Pick & Place (محورين)', tag: 'PP_X %Q0.3 · PP_Z %Q0.4 · PP_Grab %Q0.5', kind: 'out', dx: 60, dy: -70 });
  addLabel(posL, { at: [0, H + 0.2, -0.6], ar: 'Positioner الغطا', tag: 'POS_L_Clamp · %Q0.6', kind: 'out', dx: 150, dy: -70 });
  addLabel(posB, { at: [0.3, H + 0.2, 0.3], ar: 'Positioner القاعدة + الحاجز', tag: 'POS_B_Clamp %Q0.7 · POS_B_Raise %Q1.0', kind: 'out', dx: 120, dy: 95 });
  addLabel(sLid, { ar: 'حساس الغطا', tag: 'S_Lid · %I0.4', kind: 'in', dx: 120, dy: -40 });
  addLabel(sBase, { ar: 'حساس القاعدة', tag: 'S_Base · %I0.5', kind: 'in', dx: -30, dy: 95 });
  addLabel(sLeave, { ar: 'حساس الخروج', tag: 'S_Leave · %I0.6', kind: 'in', dx: 30, dy: -85 });
  addLabel(pan, { at: [0, 1.3, -0.1], ar: 'لوحة التشغيل + العداد', tag: 'Count · %QW30', kind: 'out', dx: -110, dy: 40 });
  return { cam: { pos: [6.4, 8.2, 11.6], target: [-0.9, 1.3, -0.8], fov: 37 }, shadow: { c: [-1, -0.5], half: 10 }, main: pp };
}

// ============ 3. Material handling (turntable) ============
function material(root) {
  const g = new THREE.Group(); root.add(g);
  const cvI1 = at(rollerConveyor(4), -7.8, 0, 0); g.add(cvI1);
  const cvI2 = at(rollerConveyor(2), -3.8, 0, 0); g.add(cvI2);
  const tt = turntable({ angle: 0.85, load: palletLoad('large') }); at(tt.group, -1.0, 0, 0); g.add(tt.group);
  const cvA1 = at(rollerConveyor(2), -0.2, 0, 0); g.add(cvA1);
  const cvA2 = at(rollerConveyor(2, { motorAt: 'start' }), 1.8, 0, 0); g.add(cvA2);
  const cvB1 = at(rollerConveyor(2), -1.0, 0, -0.8, Math.PI / 2); g.add(cvB1);
  const cvB2 = at(rollerConveyor(2, { motorAt: 'start' }), -1.0, 0, -2.8, Math.PI / 2); g.add(cvB2);
  const em = at(tunnelHood({ W: 1.12, text: 'EMITTER', accent: '#1f9d55', curtains: [1] }), -7.42, 0, 0); g.add(em);
  const rA = at(tunnelHood({ W: 1.12, text: 'LINE A', accent: '#d9482b', curtains: [-1] }), 3.42, 0, 0); g.add(rA);
  const rB = at(tunnelHood({ W: 1.12, text: 'LINE B', accent: '#d9482b', curtains: [-1] }), -1.0, 0, -4.42, Math.PI / 2); g.add(rB);
  g.add(at(floorArc(1.12, 1.22, 0.3, 0.95), -1.0, 0, 0));
  const sIn = sensor(cvI2, 1.6, { h: 0.2 }), sH = sensor(cvI2, 1.1, { h: 0.72 });
  const sA = sensor(cvA2, 1.2), sB = sensor(cvB2, 1.2);
  onConv(cvI1, palletLoad('small'), 1.0); onConv(cvI1, palletLoad('large'), 2.9);
  onConv(cvI2, palletLoad('small'), 1.15);
  onConv(cvA1, palletLoad('small'), 1.1); onConv(cvA2, palletLoad('small'), 1.0);
  onConv(cvB1, palletLoad('large'), 1.15);
  const pan = at(controlPanel({
    width: 1.1,
    displays: [{ label: 'COUNT A', value: 34 }, { label: 'COUNT B', value: 21 }],
    lamps: [{ label: 'RUN', color: 'green', on: true }, { label: 'FAULT', color: 'red', on: false }],
    selector: ['SIZE', 'ALT'],
  }), -6.2, 0, 2.7, 0.25); pan.scale.setScalar(1.25); g.add(pan);
  g.add(floorRect(-8.4, -5.2, 4.2, 1.6));

  addLabel(em, { at: [0, 1.5, 0], ar: 'مُغذّي البالتات', tag: 'Emitter', kind: 'eq', dx: -20, dy: -60 });
  addLabel(cvI1, { at: [2.0, H, 0.45], ar: 'سير الدخول 1', tag: 'CV_IN1 · %Q0.0', kind: 'out', dx: -40, dy: 100 });
  addLabel(cvI2, { at: [0.5, H, 0.45], ar: 'سير الدخول 2', tag: 'CV_IN2 · %Q0.1', kind: 'out', dx: -60, dy: 110 });
  addLabel(sIn, { ar: 'حساس مدخل الطاولة', tag: 'S_IN · %I0.5', kind: 'in', dx: 70, dy: 95 });
  addLabel(sH, { ar: 'حساس عالي (كرتونة كبيرة)', tag: 'S_H · %I0.6', kind: 'in', dx: -60, dy: -90 });
  addLabel(tt.group, { at: [0.3, 0.4, 0.6], ar: 'الطاولة الدوّارة (Turntable)', tag: 'TT_Turn %Q0.7 · TT_RollP %Q0.6 · Limit0/90 %I1.1/%I1.2', kind: 'out', dx: -170, dy: 125 });
  addLabel(cvA1, { at: [1.6, H, 0.45], ar: 'خط A', tag: 'CV_A1 / CV_A2 · %Q0.2 / %Q0.3', kind: 'out', dx: 40, dy: 105 });
  addLabel(sA, { ar: 'حساس خط A', tag: 'S_AX · %I0.7', kind: 'in', dx: 50, dy: -85 });
  addLabel(cvB1, { at: [1.0, H, 0.6], ar: 'خط B', tag: 'CV_B1 / CV_B2 · %Q0.4 / %Q0.5', kind: 'out', dx: 150, dy: -40 });
  addLabel(sB, { ar: 'حساس خط B', tag: 'S_BX · %I1.0', kind: 'in', dx: -110, dy: -60 });
  addLabel(pan, { at: [0, 1.32, -0.1], ar: 'لوحة التشغيل + عدادين', tag: 'Count_A %QW30 · Count_B %QW32 · SEL_Size %I0.4', kind: 'out', dx: -20, dy: 150 });
  return { cam: { pos: [6.0, 9.2, 11.6], target: [-1.3, 1.1, -1.2], fov: 38 }, shadow: { c: [-2, -1.5], half: 10 }, main: tt.group };
}

// ============ 4. Storage (stacker crane) ============
function storage(root) {
  const g = new THREE.Group(); root.add(g);
  const units = [0.4, 4.1, 7.8];
  const RZ = -0.85; // rack front
  units.forEach((x) => g.add(at(rackUnit(3), x, 0, RZ)));
  // top guide rail + brackets
  box(12.6, 0.1, 0.12, MAT.steel, 5.4, 6.32, 0, g);
  units.forEach((x) => [0, 3.6].forEach((dx) => { box(0.06, 0.06, 0.9, MAT.rackBlue, x + dx, 6.28, -0.42, g); box(0.06, 0.55, 0.06, MAT.rackBlue, x + dx, 6.05, RZ, g); }));
  // floor rail + buffers
  box(12.8, 0.08, 0.14, MAT.steel, 5.2, 0.04, 0, g);
  for (const x of [-1.15, 11.55]) box(0.2, 0.35, 0.3, MAT.yellow, x, 0.175, 0, g, 0.02);
  g.add(floorRect(-1.4, -0.55, 11.8, 0.55, 0.06));
  // stored pallets: cells 1..23 (row by row, bottom first)
  const loads = ['raw', 'crate', 'rawA', 'small', 'rawB', 'crate', 'raw', 'large', 'rawA'];
  for (let n = 1; n <= 23; n++) {
    const c = (n - 1) % 9, l = Math.floor((n - 1) / 9), u = Math.floor(c / 3), b = c % 3;
    const [x, y, z] = cellPos(units[u], b, l);
    const kind = loads[(n * 5) % loads.length];
    g.add(at(palletLoad(kind === 'large' ? 'crate' : kind), x, y + 0.002, RZ + z));
  }
  // crane storing into cell 24 (col 5, level 2)
  const [cx, cy] = cellPos(units[1], 2, 2);
  const crane = stackerCrane({ liftY: cy + 0.05 - 0.285, forkExt: 1.25, load: palletLoad('rawA'), mastH: 5.62 });
  at(crane.group, cx, 0, 0); g.add(crane.group);
  // infeed: conveyors flow toward -Z into the aisle at home position x=-0.25
  const HX = -0.25;
  const cvLoad = at(rollerConveyor(1.7, { motorAt: 'start' }), HX, 0, 2.65, Math.PI / 2); g.add(cvLoad);
  const cvEntry = at(rollerConveyor(2), HX, 0, 4.7, Math.PI / 2); g.add(cvEntry);
  const cvFeed = at(rollerConveyor(4), HX, 0, 8.75, Math.PI / 2); g.add(cvFeed);
  const em = at(tunnelHood({ W: 1.12, text: 'EMITTER', accent: '#1f9d55', curtains: [1] }), HX, 0, 8.37, Math.PI / 2); g.add(em);
  const sLoad = sensor(cvLoad, 1.35, { h: 0.2 });
  onConv(cvLoad, palletLoad('raw'), 1.15); onConv(cvEntry, palletLoad('crate'), 1.0);
  onConv(cvFeed, palletLoad('rawB'), 1.1); onConv(cvFeed, palletLoad('raw'), 2.9);
  const pan = at(controlPanel({
    width: 1.1,
    displays: [{ label: 'STORED', value: 23 }, { label: 'CELL', value: 24 }],
    lamps: [{ label: 'RUN', color: 'green', on: true }, { label: 'FULL', color: 'red', on: false }],
  }), 1.6, 0, 3.6, -0.35); g.add(pan);
  g.add(floorRect(-1.0, 0.75, 0.5, 9.3, 0.06));

  addLabel(em, { at: [0, 1.5, 0], ar: 'مُغذّي البالتات', tag: 'Emitter', kind: 'eq', dx: 150, dy: 70 });
  addLabel(cvFeed, { at: [2.3, H, 0.5], ar: 'سير التغذية', tag: 'CV_Feed · %Q0.0', kind: 'out', dx: -170, dy: -20 });
  addLabel(cvEntry, { at: [1.0, H, 0.5], ar: 'سير الدخول', tag: 'CV_Entry · %Q0.1', kind: 'out', dx: -205, dy: -10 });
  addLabel(cvLoad, { at: [0.6, H, 0.5], ar: 'سير التحميل', tag: 'CV_Load · %Q0.2', kind: 'out', dx: -205, dy: -35 });
  addLabel(sLoad, { ar: 'حساس محطة التحميل', tag: 'S_Load · %I0.4', kind: 'in', dx: -150, dy: -60 });
  addLabel(crane.group, { at: [0, 6.4, 0], ar: 'الكرين (Stacker Crane)', tag: 'SC_Target · %QW30 · MovingX/Z %I0.5/%I0.6', kind: 'out', dx: -250, dy: -15 });
  addLabel(crane.carriage, { at: [0, 0.25, -0.9], ar: 'الشوكة', tag: 'ForksLeft %Q0.3 · ForksRight %Q0.4 · Lift %Q0.5', kind: 'out', dx: 190, dy: -90 });
  addLabel(g, { at: [...(() => { const p = cellPos(units[0], 0, 0); return [p[0], p[1] + 0.4, RZ + p[2] + 0.5]; })()], ar: 'خانة 1', tag: 'Cell 1', kind: 'eq', dx: -60, dy: 70 });
  addLabel(g, { at: [...(() => { const p = cellPos(units[2], 2, 5); return [p[0], p[1] + 0.4, RZ + p[2] + 0.5]; })()], ar: 'الرفوف: 54 خانة', tag: 'Cell 54 · Home = 55', kind: 'eq', dx: 30, dy: -60 });
  addLabel(pan, { at: [0, 1.32, -0.1], ar: 'لوحة التشغيل', tag: 'Stored %QW32 · Cell %QW34', kind: 'out', dx: 120, dy: 60 });
  return { cam: { pos: [14.0, 10.5, 15.0], target: [5.0, 2.9, 1.2], fov: 40 }, shadow: { c: [4.5, 3], half: 12 }, main: crane.group };
}

// ============ Overview: all four in one hall ============
function floorNumber(n) {
  const t = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#17202b'; c.beginPath(); c.arc(w / 2, h / 2, 118, 0, 7); c.fill();
    c.strokeStyle = '#f3c316'; c.lineWidth = 12; c.beginPath(); c.arc(w / 2, h / 2, 106, 0, 7); c.stroke();
    c.fillStyle = '#ffffff'; c.font = '800 150px Cairo, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), w / 2, h / 2 + 10);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.006; return m;
}
function overview(root) {
  const zones = [
    { fn: production, x: -6.0, z: 3.0, num: [-14.2, 6.6] },
    { fn: assembly, x: 15.8, z: 3.6, num: [8.0, 6.6] },
    { fn: material, x: 6.8, z: -8.2, num: [-0.6, -5.6] },
    { fn: storage, x: -16.5, z: -14.2, num: [-19.6, -6.0] },
  ];
  const mains = [];
  zones.forEach((zn, i) => {
    const holder = new THREE.Group(); at(holder, zn.x, 0, zn.z); root.add(holder);
    mains.push(zn.fn(holder).main);
  });
  // central walkway (painted) between the two rows
  const wk = new THREE.Mesh(new THREE.PlaneGeometry(47, 2.6), new THREE.MeshStandardMaterial({ color: 0xa9b8b3, roughness: 0.85 }));
  wk.rotation.x = -Math.PI / 2; wk.position.set(1.0, 0.002, -2.2); root.add(wk);
  root.add(floorRect(-22.5, -3.5, 24.5, -0.9, 0.1));
  // hall: back wall + left wall (cut-away) with columns
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xcdd4dc, roughness: 0.75 });
  const colMat = new THREE.MeshStandardMaterial({ color: 0x5d6b7a, roughness: 0.5, metalness: 0.5 });
  const stripe = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#f2c21b'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1d20'; for (let i = -h; i < w; i += 64) { c.beginPath(); c.moveTo(i, h); c.lineTo(i + 32, h); c.lineTo(i + 32 + h, 0); c.lineTo(i + h, 0); c.fill(); } }, { repeat: [30, 1] });
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.6 });
  const wallH = 4.2;
  box(54, wallH, 0.3, wallMat, 1.0, wallH / 2, -20.0, root);
  box(54, 0.5, 0.32, stripeMat, 1.0, 0.25, -19.99, root);
  box(0.3, wallH, 30, wallMat, -26.0, wallH / 2, -5.0, root);
  box(0.32, 0.5, 30, stripeMat, -25.99, 0.25, -5.0, root);
  for (let x = -26; x <= 28; x += 9) { box(0.5, wallH + 0.6, 0.6, colMat, x, (wallH + 0.6) / 2, -19.75, root); }
  for (let z = -20; z <= 10; z += 10) { box(0.6, wallH + 0.6, 0.5, colMat, -25.75, (wallH + 0.6) / 2, z, root); }
  for (let i = 0; i < 6; i++) box(54, 0.04, 0.02, new THREE.MeshStandardMaterial({ color: 0xb3bcc6 }), 1.0, 0.9 + i * 0.6, -19.84, root);
  LABELS.length = 0;
  const t = [
    ['1 · خط إنتاج بماكينة تشغيل', 'Production Line', [0, 3.0, 0], -40, -95],
    ['2 · خط تجميع غطا على قاعدة', 'Assembly Line', [0, 3.0, 0], 30, -105],
    ['3 · فرز البالتات بالـ Turntable', 'Material Handling', [0, 1.8, 0], 40, -150],
    ['4 · مخزن آلي بـ Stacker Crane', 'Automated Storage', [0, 6.6, 0], -60, -60],
  ];
  t.forEach(([ar, tag, a, dx, dy], i) => addLabel(mains[i], { at: a, ar, tag, kind: 'zone', dx, dy }));
  return { cam: { pos: [19.5, 27, 31], target: [-0.6, 0.0, -4.6], fov: 35 }, shadow: { c: [0, -5], half: 28 } };
}

export const SCENES = {
  1: { build: production, num: '1', ar: 'خط إنتاج بماكينة تشغيل', en: 'Production Line · Machining Center',
    desc: 'خامات بألوان مختلفة بتنزل على سير التغذية وتدخل الماكينة تطلع غطا (Lid) أو قاعدة (Base) حسب السليكتور، وبعدين تكمل على سير الخروج والحساس في الآخر بيعد المنتجات.',
    chips: ['Inputs %I0.0 – %I1.0', 'Outputs %Q0.0 – %Q1.5', 'Count %QW30'] },
  2: { build: assembly, num: '2', ar: 'خط تجميع غطا على قاعدة', en: 'Assembly Line · 2-Axis Pick & Place',
    desc: 'سيرين جنب بعض: واحد للأغطية والتاني للقواعد. الـ Positioner يمسك كل قطعة، والذراع ياخد الغطا ويركّبه على القاعدة، والقطعة المتجمّعة تطلع على سير الخروج والعداد يزيد.',
    chips: ['Inputs %I0.0 – %I1.3', 'Outputs %Q0.0 – %Q1.5', 'Count %QW30'] },
  3: { build: material, num: '3', ar: 'فرز ونقل البالتات بالـ Turntable', en: 'Material Handling · Turntable Sorting',
    desc: 'بالتات عليها كراتين صغيرة وكبيرة. الطاولة الدوّارة تسحب البالتة وتقرر: تكمل على خط A، أو تلف 90° وتطلعها على خط B — بالحجم (حساس S_H) أو بالتبادل.',
    chips: ['Inputs %I0.0 – %I1.3', 'Outputs %Q0.0 – %Q1.4', 'Count_A %QW30 · Count_B %QW32'] },
  4: { build: storage, num: '4', ar: 'مخزن آلي بـ Stacker Crane', en: 'Automated Storage · Stacker Crane',
    desc: 'البالتات بتوصل لمحطة التحميل، والكرين ياخد كل بالتة ويخزنها في أول خانة فاضية في الرفوف (1 لحد 54) ويرجع للـ Home (55). الشاشات بتعرض عدد المتخزن ورقم الخانة.',
    chips: ['Inputs %I0.0 – %I1.1', 'Outputs %Q0.0 – %Q1.2', 'SC_Target %QW30 · Stored %QW32 · Cell %QW34'] },
  all: { build: overview, num: '', ar: 'مشاريع Factory IO + TIA Portal', en: 'Four automation projects · one factory floor',
    desc: 'المشاريع الأربعة في مصنع واحد تخيّلي: خط إنتاج، خط تجميع، فرز بالـ Turntable، ومخزن آلي — كل مشروع متبرمج بـ SCL على TIA Portal V16 وشغال مع S7-PLCSIM.',
    chips: ['TIA Portal V16', 'S7-PLCSIM', 'Factory IO 2.4.3', 'SCL'] },
};
