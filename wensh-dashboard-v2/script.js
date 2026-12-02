/* ==========================================================================
   WENSH DASHBOARD v2 — decision pipeline visualisation
   Plain vanilla JS, no build step, no network. Open index.html directly.

   Rendering layers inside the graph:
     back SVG   connectors (lit with stroke-dashoffset)
     canvas     light pulses, sparks, embers, dust (additive blending)
     front SVG  nodes, classifier probability bars, readouts
   One requestAnimationFrame loop drives everything from a simulation clock,
   so pause and speed affect every animation consistently.
   ========================================================================== */
'use strict';

/* --------------------------------------------------------------------------
   1. CASE DATA — edit freely.
     title  : { en, ar }  big label in the top bar
     detail : { en, ar }  one-line sample of the incoming item
     source : short channel tag shown in the chip (kept in Latin script)
     route  : 'draft' | 'book' | 'quarantine'  branch the classifier picks
     color  : any CSS colour; the dashboard glows in it during the case
   Every 6th case (CONFIG.reviewEvery) drops to low confidence and is held
   at the Human gate, whatever its route.
   -------------------------------------------------------------------------- */
const CASES = [
  { title: { en: 'EMAIL TRIAGE',     ar: 'فرز البريد' },       detail: { en: 'Re: contract renewal, Q3 pricing',       ar: 'رد: تجديد العقد، أسعار الربع الثالث' },      source: 'gmail',    route: 'draft',      color: '#22d3ee' },
  { title: { en: 'YOUTUBE COMMENT',  ar: 'تعليق يوتيوب' },     detail: { en: '"Is there a part 2 coming?"',            ar: '«هل سيصدر جزء ثانٍ؟»' },                     source: 'youtube',  route: 'draft',      color: '#ff5ea8' },
  { title: { en: 'INBOUND LEAD',     ar: 'عميل محتمل وارد' },  detail: { en: 'Form: 40-seat team wants a demo',        ar: 'نموذج: فريق من 40 شخصًا يطلب عرضًا' },        source: 'web form', route: 'book',       color: '#4ade80' },
  { title: { en: 'BROWSER AGENT',    ar: 'وكيل المتصفح' },     detail: { en: 'Agent wants to submit a payment form',   ar: 'الوكيل يريد إرسال نموذج دفع' },              source: 'agent',    route: 'quarantine', color: '#a78bfa' },
  { title: { en: 'X FEED POST',      ar: 'منشور على X' },      detail: { en: 'Mention: "who built this pipeline?"',    ar: 'إشارة: «من بنى هذا المسار؟»' },               source: 'x.com',    route: 'draft',      color: '#60a5fa' },
  { title: { en: 'SUPPORT TICKET',   ar: 'تذكرة دعم' },        detail: { en: 'Account locked after 2FA reset',         ar: 'الحساب مقفل بعد إعادة ضبط التحقق الثنائي' },  source: 'zendesk',  route: 'draft',      color: '#fbbf24' },
  { title: { en: 'CALENDAR REQUEST', ar: 'طلب موعد' },         detail: { en: '"Can we sync Thursday at 3pm?"',         ar: '«هل نلتقي الخميس الساعة 3؟»' },               source: 'calendar', route: 'book',       color: '#2dd4bf' },
  { title: { en: 'INVOICE DISPUTE',  ar: 'نزاع فاتورة' },      detail: { en: 'Customer charged twice for March',       ar: 'العميل دفع مرتين عن شهر مارس' },             source: 'stripe',   route: 'quarantine', color: '#fb923c' },
  { title: { en: 'DISCORD DM',       ar: 'رسالة ديسكورد' },    detail: { en: 'Collab request from a creator',          ar: 'طلب تعاون من صانع محتوى' },                  source: 'discord',  route: 'draft',      color: '#818cf8' },
  { title: { en: 'PHISHING ATTEMPT', ar: 'محاولة تصيّد' },     detail: { en: '"Verify your wallet within 24h"',        ar: '«تحقق من محفظتك خلال 24 ساعة»' },            source: 'gmail',    route: 'quarantine', color: '#e879f9' },
  { title: { en: 'PARTNER INTRO',    ar: 'تعريف بشريك' },      detail: { en: 'Warm intro from an investor',            ar: 'تعريف من أحد المستثمرين' },                   source: 'linkedin', route: 'book',       color: '#34d399' },
  { title: { en: 'REFUND REQUEST',   ar: 'طلب استرداد' },      detail: { en: 'Annual plan, day 41 of a 30-day window', ar: 'خطة سنوية، اليوم 41 من مهلة 30 يومًا' },      source: 'support',  route: 'draft',      color: '#facc15' },
];

/* Node labels: [title, sub-label] per language. */
const NODE_TEXT = {
  input:      { en: ['INPUT', 'ingest · normalize'],  ar: ['المدخلات', 'استقبال · تهيئة'] },
  classifier: { en: ['CLASSIFIER', 'intent · risk'],  ar: ['المصنِّف', 'النية · المخاطر'] },
  draft:      { en: ['DRAFT REPLY', 'llm · compose'], ar: ['مسودة رد', 'صياغة الرد'] },
  book:       { en: ['BOOK CALL', 'calendar · api'],  ar: ['حجز مكالمة', 'التقويم'] },
  quarantine: { en: ['QUARANTINE', 'sandbox · hold'], ar: ['العزل', 'بيئة معزولة'] },
  gate:       { en: ['HUMAN GATE', 'standby'],        ar: ['البوابة البشرية', 'في الانتظار'] },
  output:     { en: ['OUTPUT', 'dispatch'],           ar: ['المخرجات', 'الإرسال'] },
};

/* Interface strings. Keys match data-i18n attributes in index.html. */
const UI_TEXT = {
  en: {
    appTitle: 'DECISION PIPELINE', case: 'case', loop: 'loop', total: 'total decisions', thisCase: 'this case',
    latency: 'latency', cost: 'cost / case', costSub: 'fixed · per case', confidence: 'confidence',
    pass: 'PASS', fail: 'FAIL · REVIEW', live: 'live', paused: 'paused', nominal: 'nominal', alert: 'review required',
    route: 'route', classifying: 'classifying…', play: 'play', pause: 'pause', next: 'next', speed: 'speed',
    gateAuto: 'auto-pass', gateHold: 'awaiting human', gateApproved: 'approved ✓',
    outSent: 'delivered', outEscalated: 'delivered · reviewed',
    logEmpty: '> awaiting first decision…', arrow: '→',
    model: 'MODEL', lat: 'LAT', barDraft: 'DRAFT', barBook: 'BOOK', barQuar: 'QUAR',
  },
  ar: {
    appTitle: 'مسار القرارات', case: 'حالة', loop: 'دورة', total: 'إجمالي القرارات', thisCase: 'هذه الحالة',
    latency: 'زمن الاستجابة', cost: 'التكلفة / حالة', costSub: 'ثابتة · لكل حالة', confidence: 'الثقة',
    pass: 'ناجح', fail: 'فشل · مراجعة', live: 'مباشر', paused: 'متوقف', nominal: 'سليم', alert: 'مراجعة مطلوبة',
    route: 'المسار', classifying: 'جارٍ التصنيف…', play: 'تشغيل', pause: 'إيقاف', next: 'التالي', speed: 'السرعة',
    gateAuto: 'تمرير تلقائي', gateHold: 'بانتظار المراجع', gateApproved: 'تمت الموافقة ✓',
    outSent: 'تم التسليم', outEscalated: 'سُلِّم بعد المراجعة',
    logEmpty: '> بانتظار أول قرار…', arrow: '←',
    model: 'النموذج', lat: 'الزمن', barDraft: 'رد', barBook: 'حجز', barQuar: 'عزل',
  },
};

/* --------------------------------------------------------------------------
   2. CONFIG — timing and number ranges.
   -------------------------------------------------------------------------- */
const CONFIG = {
  caseDuration: 3.0,           // seconds per case at 1× (review cases add the extra hold)
  reviewEvery: 6,              // every Nth case goes to the Human gate
  passRange: [0.80, 0.99],
  reviewRange: [0.70, 0.72],   // ≈ 0.71
  latencyBase: 256,
  latencyJitter: 6,
  costPerCase: 0.42,
  startTotal: 184320,
  deltaRange: [38, 164],       // decisions added per case
  speeds: [1, 2, 0.5],
  timing: {
    depart: 0.25,              // pulse leaves Input
    travel: 0.42,              // per edge
    classify: 0.42,            // classifier "thinking" time
    branch: 0.16,              // work inside the branch node
    gate: 0.08,                // auto-pass through the gate
    reviewHold: 0.9,           // gate hold on review cases
  },
  packets: 3,                  // light pulses per case
  packetGap: 0.085,            // seconds between pulses
  logSize: 3,
  bootDelay: 1.1,              // seconds of boot sequence before case 1 starts
  model: 'wensh-intent-v2',
};

/* --------------------------------------------------------------------------
   3. GRAPH LAYOUT (both SVG layers use viewBox 0 0 600 440)
   -------------------------------------------------------------------------- */
const VB = { w: 600, h: 440 };
const NODE_W = 164;
const NODE_H = 50;
const CHAMFER = 9;
const LAYOUT = {
  input:      { x: 300, y: 32 },
  classifier: { x: 300, y: 122 },
  draft:      { x: 98,  y: 222 },
  book:       { x: 300, y: 222 },
  quarantine: { x: 502, y: 222 },
  gate:       { x: 300, y: 318 },
  output:     { x: 300, y: 408 },
};
const EDGES = [
  ['input', 'classifier'],
  ['classifier', 'draft'], ['classifier', 'book'], ['classifier', 'quarantine'],
  ['draft', 'gate'], ['book', 'gate'], ['quarantine', 'gate'],
  ['gate', 'output'],
];
const BRANCHES = ['draft', 'book', 'quarantine'];
const BAR_KEYS = { draft: 'barDraft', book: 'barBook', quarantine: 'barQuar' };

/* 14×14 line icons, centred on 0,0 */
const NODE_ICONS = {
  input:      'M-6 1H-3L-1.5 3.5H1.5L3 1H6V6H-6Z M0 -6.5V-0.5 M-2.6 -3L0 -0.5L2.6 -3',
  classifier: 'M-6 0H-1 M-1 0L5 -5 M-1 0H5 M-1 0L5 5',
  draft:      'M-5.5 5.5V2.5L3 -6L6 -3L-2.5 5.5Z M0.5 -3.5L3.5 -0.5',
  book:       'M-6 -4.5H6V6H-6Z M-6 -1H6 M-3 -6.5V-2.5 M3 -6.5V-2.5 M-2 2.5H0',
  quarantine: 'M0 -6.5L5.5 -4.2V0.5C5.5 3.8 3 5.8 0 6.8C-3 5.8 -5.5 3.8 -5.5 0.5V-4.2Z M-2.3 0.4L-0.5 2.2L2.6 -1.2',
  gate:       'M0 -1A2.6 2.6 0 1 0 0 -6.2A2.6 2.6 0 1 0 0 -1Z M-5.2 6.2C-5.2 1.6 5.2 1.6 5.2 6.2',
  output:     'M-6 -0.5L6 -6L1 6L-0.5 1Z M-0.5 1L6 -6',
};

/* --------------------------------------------------------------------------
   4. HELPERS
   -------------------------------------------------------------------------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const FAIL_COLOR = '#ff3b5c';
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, p) => a + (b - a) * p;
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pad2 = (n) => String(n).padStart(2, '0');
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function svgEl(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(node);
  return node;
}

/* Chamfered rectangle (top-left and bottom-right corners cut), centred on 0,0. */
function chamferD(w, h, c) {
  const x = w / 2, y = h / 2;
  return `M${-x + c} ${-y}H${x}V${y - c}L${x - c} ${y}H${-x}V${-y + c}Z`;
}

/* Normalise any CSS colour to [r, g, b] using the canvas parser. */
const colorProbe = document.createElement('canvas').getContext('2d');
function toRGB(color) {
  colorProbe.fillStyle = '#000';
  colorProbe.fillStyle = color;
  const v = colorProbe.fillStyle;
  if (v[0] === '#') {
    const n = parseInt(v.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = v.match(/[\d.]+/g);
  return m ? [+m[0], +m[1], +m[2]] : [34, 211, 238];
}

/* localStorage can throw (private mode, blocked storage), so guard it. */
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } },
};

const tr = (key) => UI_TEXT[state.lang][key] ?? UI_TEXT.en[key] ?? key;

/* --------------------------------------------------------------------------
   5. STATE
   -------------------------------------------------------------------------- */
const state = {
  lang: 'en',
  playing: true,
  speedIdx: 0,
  index: 0,
  loop: 1,
  t: -CONFIG.bootDelay,    // simulation seconds into the current case (negative = boot)
  route: null,
  reached: -1,             // last route node reached by the lead pulse
  locked: false,           // classifier decision made
  approved: false,         // human gate released (review cases)
  conf: 0, review: false, latency: 0, delta: 0,
  probs: {},               // classifier probabilities per branch
  totalFrom: CONFIG.startTotal,
  totalTo: CONFIG.startTotal,
  totalShown: -1, totalInt: -1, deltaShown: -1, confShown: '', gaugeShown: -1,
  latencyHist: [], deltaHist: [],
  log: [],
  scramble: null,          // { text, start } for the title decode effect
  dirty: true,
};

const graph = { nodes: {}, edges: {}, bars: {}, readouts: {} };
const html = document.documentElement;
const ui = {};

/* --------------------------------------------------------------------------
   6. BUILD THE GRAPH
   -------------------------------------------------------------------------- */
function buildEdges() {
  const layer = $('edges');
  EDGES.forEach(([from, to], i) => {
    const a = LAYOUT[from], b = LAYOUT[to];
    const x1 = a.x, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y - NODE_H / 2;
    const c = (y2 - y1) * 0.62;
    const d = `M${x1} ${y1} C${x1} ${y1 + c} ${x2} ${y2 - c} ${x2} ${y2}`;

    const g = svgEl('g', { class: 'edge', style: `--i:${i}` }, layer);
    svgEl('path', { d, class: 'edge-base', pathLength: 1 }, g);
    svgEl('path', { d, class: 'edge-flow' }, g);
    const glow = svgEl('path', { d, class: 'edge-glow' }, g);
    const core = svgEl('path', { d, class: 'edge-active' }, g);
    svgEl('path', { d, class: 'edge-current' }, g);

    const len = core.getTotalLength();
    const dash = len + 1;
    [glow, core].forEach((p) => {
      p.style.strokeDasharray = `${dash} ${dash}`;
      p.style.strokeDashoffset = dash;
    });

    // Sample the curve once so per-frame lookups are cheap (no getPointAtLength in the loop).
    const n = Math.max(2, Math.ceil(len / 2));
    const xs = new Float32Array(n + 1), ys = new Float32Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const p = core.getPointAtLength((len * k) / n);
      xs[k] = p.x; ys[k] = p.y;
    }
    graph.edges[`${from}>${to}`] = { g, glow, core, len, dash, offset: dash, on: false, full: false, xs, ys, n };
  });
}

function buildNodes() {
  const layer = $('nodes');
  const w = NODE_W, h = NODE_H;
  const shape = chamferD(w, h, CHAMFER);
  $('gateClipPath').setAttribute('d', shape);

  Object.keys(LAYOUT).forEach((id, i) => {
    const { x, y } = LAYOUT[id];
    // Outer group positions; inner group is free for CSS boot animation.
    const outer = svgEl('g', { transform: `translate(${x} ${y})` }, layer);
    const g = svgEl('g', { class: 'node', style: `--i:${i}` }, outer);
    svgEl('path', { class: 'node-halo', d: chamferD(w + 8, h + 8, CHAMFER + 2), filter: 'url(#bloom)' }, g);
    svgEl('path', { class: 'node-body', d: shape }, g);
    svgEl('path', { class: 'node-sheen', d: shape }, g);
    const beam = id === 'gate'
      ? svgEl('rect', { class: 'node-beam', x: -w / 2 - 40, y: -h / 2, width: 40, height: h, 'clip-path': 'url(#gateClip)' }, g)
      : null;
    const prog = svgEl('rect', { class: 'node-prog', x: -w / 2 + 12, y: h / 2 - 5, width: 0, height: 1.5, rx: 0.75 }, g);
    const icon = svgEl('path', { class: 'node-icon', d: NODE_ICONS[id] }, g);
    const label = svgEl('text', { class: 'node-label', y: -2 }, g);
    const sub = svgEl('text', { class: 'node-sub', y: 12 }, g);
    const idx = svgEl('text', { class: 'node-idx', y: -h / 2 + 11 }, g);
    idx.textContent = `N${pad2(i + 1)}`;
    const led = svgEl('circle', { class: 'node-led', r: 2.2 }, g);
    graph.nodes[id] = { g, icon, label, sub, idx, led, prog, beam, subKey: null, progW: -1 };
  });
}

/* Position node text/icon for the current direction (mirrored in Arabic). */
function layoutNodeText() {
  const rtl = state.lang === 'ar';
  const s = rtl ? -1 : 1;
  const w = NODE_W, h = NODE_H;
  Object.values(graph.nodes).forEach((n) => {
    n.icon.setAttribute('transform', `translate(${s * (-w / 2 + 21)} 0)`);
    [n.label, n.sub].forEach((t) => {
      t.setAttribute('x', s * (-w / 2 + 37));
      t.setAttribute('text-anchor', rtl ? 'end' : 'start');
    });
    n.idx.setAttribute('x', s * (w / 2 - 9));
    n.idx.setAttribute('text-anchor', rtl ? 'start' : 'end');
    n.led.setAttribute('cx', s * (w / 2 - 10));
    n.led.setAttribute('cy', h / 2 - 11);
  });
}

/* Probability bars right of the classifier, model/latency readouts on its left. */
function buildReadouts() {
  const layer = $('readouts');
  const cl = LAYOUT.classifier;
  const bx = cl.x + NODE_W / 2 + 16;
  BRANCHES.forEach((id, r) => {
    const y = cl.y - 14 + r * 14;
    const g = svgEl('g', { class: 'cbar' }, layer);
    const label = svgEl('text', { class: 'cbar-label', x: bx, y: y + 3 }, g);
    svgEl('rect', { class: 'cbar-track', x: bx + 40, y: y - 2, width: 96, height: 4, rx: 2 }, g);
    const fill = svgEl('rect', { class: 'cbar-fill', x: bx + 40, y: y - 2, width: 0, height: 4, rx: 2 }, g);
    const val = svgEl('text', { class: 'cbar-val', x: bx + 142, y: y + 3 }, g);
    val.textContent = '0.00';
    graph.bars[id] = { g, label, fill, val, w: -1, txt: '' };
  });

  const lx = cl.x - NODE_W / 2 - 16;
  const mk = (y) => {
    const t = svgEl('text', { class: 'readout', x: lx, y, 'text-anchor': 'end' }, layer);
    const k = svgEl('tspan', {}, t);
    const v = svgEl('tspan', { class: 'v', dx: 5 }, t);
    return { t, k, v };
  };
  graph.readouts.model = mk(cl.y - 3);
  graph.readouts.lat = mk(cl.y + 11);
}

/* Odometer: 7 digit reels with thousands separators. */
function buildOdometer() {
  const box = $('odometer');
  ui.reels = [];
  ui.commas = [];
  // One spare reel above the starting value; leading reels collapse to zero width.
  const places = Math.max(4, String(CONFIG.startTotal).length + 1);
  for (let place = places - 1; place >= 0; place--) {
    const digit = document.createElement('span');
    digit.className = 'digit';
    const reel = document.createElement('span');
    reel.className = 'reel';
    for (let k = 0; k <= 10; k++) {
      const cell = document.createElement('span');
      cell.textContent = String(k % 10);
      reel.appendChild(cell);
    }
    digit.appendChild(reel);
    box.appendChild(digit);
    ui.reels[place] = { digit, reel, pos: -1, lead: null };
    if (place > 0 && place % 3 === 0) {
      const comma = document.createElement('span');
      comma.className = 'comma';
      comma.textContent = ',';
      box.appendChild(comma);
      ui.commas.push({ el: comma, place });   // separator after this place
    }
  }
}

function buildGaugeTicks() {
  const g = $('gaugeTicks');
  for (let k = 0; k <= 10; k++) {
    const a = Math.PI - (k / 10) * Math.PI;
    const r1 = k % 2 ? 40 : 38, r2 = 43;
    svgEl('line', {
      class: 'gauge-tick',
      x1: (60 + r1 * Math.cos(a)).toFixed(2), y1: (60 - r1 * Math.sin(a)).toFixed(2),
      x2: (60 + r2 * Math.cos(a)).toFixed(2), y2: (60 - r2 * Math.sin(a)).toFixed(2),
    }, g);
  }
}

function buildTimeline() {
  const box = $('timeline');
  ui.segs = CASES.map((c, i) => {
    const seg = document.createElement('button');
    seg.type = 'button';
    seg.className = 'seg';
    if ((i + 1) % CONFIG.reviewEvery === 0) seg.classList.add('review');
    seg.style.setProperty('--seg-color', (i + 1) % CONFIG.reviewEvery === 0 ? FAIL_COLOR : c.color);
    const fill = document.createElement('i');
    fill.className = 'seg-fill';
    seg.appendChild(fill);
    seg.addEventListener('click', () => startCase(i));
    box.appendChild(seg);
    return { seg, fill };
  });
}

/* --------------------------------------------------------------------------
   7. ROUTE + TIMELINE FOR ONE CASE
   -------------------------------------------------------------------------- */
function buildRoute(branch, review) {
  const seq = ['input', 'classifier', branch, 'gate', 'output'];
  const segs = [];
  const nodeD = [0];
  let acc = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const edge = graph.edges[`${seq[i]}>${seq[i + 1]}`];
    segs.push({ edge, start: acc, len: edge.len });
    acc += edge.len;
    nodeD.push(acc);
  }

  const T = CONFIG.timing;
  const dwellFor = [null, T.classify, T.branch, review ? T.reviewHold : T.gate];
  const keys = [{ t: 0, d: 0 }, { t: T.depart, d: 0 }];
  const dwells = [[0, T.depart]];          // [start, end] per node index
  let t = T.depart;
  for (let i = 1; i < seq.length; i++) {
    t += T.travel;
    keys.push({ t, d: nodeD[i] });
    if (i < seq.length - 1) {
      dwells[i] = [t, t + dwellFor[i]];
      t += dwellFor[i];
      keys.push({ t, d: nodeD[i] });
    }
  }
  return {
    seq, segs, nodeD, keys, dwells, review,
    departT: T.depart,
    arriveT: t,
    duration: CONFIG.caseDuration + (review ? T.reviewHold - T.gate : 0),
  };
}

function distAt(route, t) {
  const k = route.keys;
  if (t <= k[0].t) return 0;
  for (let i = 1; i < k.length; i++) {
    if (t < k[i].t) {
      const a = k[i - 1], b = k[i];
      if (a.d === b.d) return a.d;
      return a.d + (b.d - a.d) * easeInOut((t - a.t) / (b.t - a.t));
    }
  }
  return k[k.length - 1].d;
}

/* Point at distance d along the route, written into `out`. */
function sampleRoute(route, d, out) {
  const segs = route.segs;
  let s = segs[segs.length - 1];
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i].start + segs[i].len) { s = segs[i]; break; }
  }
  const e = s.edge;
  out.seg = s;
  const f = clamp((d - s.start) / s.len, 0, 1) * e.n;
  const k = Math.min(e.n - 1, Math.floor(f));
  const r = f - k;
  out.x = e.xs[k] + (e.xs[k + 1] - e.xs[k]) * r;
  out.y = e.ys[k] + (e.ys[k + 1] - e.ys[k]) * r;
  return out;
}

/* --------------------------------------------------------------------------
   8. FX CANVAS — pulses, sparks, embers, dust (additive light)
   -------------------------------------------------------------------------- */
const fx = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0, s: 1, ox: 0, oy: 0,
  sparks: [], rings: [], motes: [], sprites: new Map(), clock: 0,
  P0: { x: 0, y: 0, seg: null }, P1: { x: 0, y: 0, seg: null },
};

function initFx() {
  fx.canvas = $('fx');
  fx.ctx = fx.canvas.getContext('2d');
  for (let i = 0; i < (reducedMotion ? 0 : 42); i++) {
    fx.motes.push({ x: rand(-20, VB.w + 20), y: rand(-20, VB.h + 20), vx: rand(-2, 2), vy: rand(-7, -2), a: rand(0.06, 0.28), ph: rand(0, TAU) });
  }
  const stage = $('stage');
  if (window.ResizeObserver) new ResizeObserver(resizeFx).observe(stage);
  else window.addEventListener('resize', resizeFx);
  resizeFx();
}

/* Match the canvas to the stage and to the SVG viewBox "meet" mapping. */
function resizeFx() {
  const stage = $('stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  fx.dpr = Math.min(2, window.devicePixelRatio || 1);
  fx.w = w; fx.h = h;
  fx.canvas.width = Math.round(w * fx.dpr);
  fx.canvas.height = Math.round(h * fx.dpr);
  fx.s = Math.min(w / VB.w, h / VB.h);
  fx.ox = (w - VB.w * fx.s) / 2;
  fx.oy = (h - VB.h * fx.s) / 2;
  state.dirty = true;
}

/* Soft round glow sprite per colour, cached. */
function glowSprite(color) {
  let spr = fx.sprites.get(color);
  if (spr) return spr;
  const [r, g, b] = toRGB(color);
  spr = document.createElement('canvas');
  spr.width = spr.height = 64;
  const c = spr.getContext('2d');
  const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.18, `rgba(${r},${g},${b},0.55)`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},0.14)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = grad;
  c.fillRect(0, 0, 64, 64);
  fx.sprites.set(color, spr);
  return spr;
}

/* Sparks shooting out of a node's border, plus an expanding outline ring. */
function burst(id, color, count, power) {
  if (reducedMotion) return;
  const { x, y } = LAYOUT[id];
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU);
    const ca = Math.cos(a), sa = Math.sin(a);
    const r = Math.min((NODE_W / 2) / (Math.abs(ca) || 1e-6), (NODE_H / 2) / (Math.abs(sa) || 1e-6));
    const v = power * rand(40, 150);
    const life = rand(0.35, 0.8);
    fx.sparks.push({ x: x + ca * r, y: y + sa * r, vx: ca * v, vy: sa * v, life, max: life, color, ember: false });
  }
  fx.rings.push({ x, y, life: 0.6, max: 0.6, color });
}

function chamferPath(ctx, cx, cy, w, h, c) {
  const x = w / 2, y = h / 2;
  ctx.beginPath();
  ctx.moveTo(cx - x + c, cy - y);
  ctx.lineTo(cx + x, cy - y);
  ctx.lineTo(cx + x, cy + y - c);
  ctx.lineTo(cx + x - c, cy + y);
  ctx.lineTo(cx - x, cy + y);
  ctx.lineTo(cx - x, cy - y + c);
  ctx.closePath();
}

function drawFx(dt) {
  const ctx = fx.ctx;
  if (!fx.w) return;
  fx.clock += dt;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
  ctx.setTransform(fx.dpr * fx.s, 0, 0, fx.dpr * fx.s, fx.dpr * fx.ox, fx.dpr * fx.oy);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Dust motes drifting upward
  ctx.fillStyle = '#9fc2ff';
  fx.motes.forEach((m) => {
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.y < -20) { m.y = VB.h + 20; m.x = rand(-20, VB.w + 20); }
    if (m.x < -20) m.x = VB.w + 20; else if (m.x > VB.w + 20) m.x = -20;
    ctx.globalAlpha = m.a * (0.55 + 0.45 * Math.sin(fx.clock * 1.3 + m.ph));
    ctx.fillRect(m.x, m.y, 1.3, 1.3);
  });

  drawPulses(ctx);

  // Embers rising off the gate while a case waits for review
  const gate = graph.nodes.gate;
  if (gate.g.classList.contains('holding') && !reducedMotion && Math.random() < dt * 36) {
    const life = rand(0.6, 1.1);
    fx.sparks.push({
      x: LAYOUT.gate.x + rand(-NODE_W / 2 + 6, NODE_W / 2 - 6), y: LAYOUT.gate.y - NODE_H / 2,
      vx: rand(-8, 8), vy: -rand(18, 45), life, max: life, color: FAIL_COLOR, ember: true,
    });
  }

  // Sparks
  const drag = Math.pow(0.03, dt);
  for (let i = fx.sparks.length - 1; i >= 0; i--) {
    const p = fx.sparks[i];
    p.life -= dt;
    if (p.life <= 0) { fx.sparks.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (!p.ember) { p.vx *= drag; p.vy *= drag; }
    const a = p.life / p.max;
    ctx.globalAlpha = a;
    if (p.ember) {
      ctx.drawImage(glowSprite(p.color), p.x - 4, p.y - 4, 8, 8);
    } else {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
      ctx.stroke();
    }
  }

  // Expanding outline rings around nodes that were just hit
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.life -= dt;
    if (r.life <= 0) { fx.rings.splice(i, 1); continue; }
    const q = 1 - r.life / r.max;
    ctx.globalAlpha = Math.pow(1 - q, 2) * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 1.4;
    chamferPath(ctx, r.x, r.y, NODE_W + q * 26, NODE_H + q * 22, CHAMFER + q * 3);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* Comet-like light packets. Their tail length follows speed, so they stretch
   while travelling and shrink into the node while it processes. */
const PACKET_ALPHA = [1, 0.55, 0.3];
function drawPulses(ctx) {
  const route = state.route;
  if (!route) return;
  const color = CASES[state.index].color;
  const P0 = fx.P0, P1 = fx.P1;

  for (let k = 0; k < CONFIG.packets; k++) {
    const tk = state.t - k * CONFIG.packetGap;
    if (tk < route.departT) continue;
    const since = tk - route.arriveT;
    let a = (since > 0 ? clamp(1 - since / 0.3, 0, 1) : 1) * (PACKET_ALPHA[k] ?? 0.25);
    if (a <= 0) continue;

    const d = distAt(route, tk);
    const vel = (d - distAt(route, tk - 0.05)) / 0.05;
    if (vel < 6 && since <= 0) a *= 0.35;               // resting inside a node
    const L = clamp(vel * 0.2, 3, 80);
    const col = route.review && d >= route.nodeD[3] + 0.5 ? FAIL_COLOR : color;

    // Tail: short segments getting thicker and brighter toward the head
    ctx.strokeStyle = col;
    const steps = 14;
    sampleRoute(route, Math.max(0, d - L), P0);
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      sampleRoute(route, Math.max(0, d - L + L * f), P1);
      if (P0.seg === P1.seg) {              // never draw across a node (edges are not joined)
        ctx.globalAlpha = a * f * f * 0.9;
        ctx.lineWidth = 0.4 + 2.6 * f;
        ctx.beginPath();
        ctx.moveTo(P0.x, P0.y);
        ctx.lineTo(P1.x, P1.y);
        ctx.stroke();
      }
      P0.x = P1.x; P0.y = P1.y; P0.seg = P1.seg;
    }

    // Head: coloured bloom + white-hot core
    sampleRoute(route, d, P1);
    const size = k === 0 ? 36 : 26;
    ctx.globalAlpha = a;
    ctx.drawImage(glowSprite(col), P1.x - size / 2, P1.y - size / 2, size, size);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(P1.x, P1.y, k === 0 ? 2.2 : 1.5, 0, TAU);
    ctx.fill();
  }
}

/* --------------------------------------------------------------------------
   9. CASE LIFECYCLE
   -------------------------------------------------------------------------- */
function startCase(index, opts = {}) {
  if (opts.auto && index === 0) state.loop += 1;

  state.index = index;
  state.t = opts.boot ? -CONFIG.bootDelay : 0;
  state.reached = -1;
  state.locked = false;
  state.approved = false;

  const c = CASES[index];
  state.review = (index + 1) % CONFIG.reviewEvery === 0;
  state.conf = state.review ? rand(...CONFIG.reviewRange) : rand(...CONFIG.passRange);
  state.latency = Math.round(CONFIG.latencyBase + rand(-CONFIG.latencyJitter, CONFIG.latencyJitter));
  state.delta = Math.round(rand(...CONFIG.deltaRange));

  // Classifier probabilities: winner = confidence, the rest split the remainder.
  const rest = BRANCHES.filter((b) => b !== c.route);
  const split = rand(0.35, 0.65);
  state.probs = { [c.route]: state.conf, [rest[0]]: (1 - state.conf) * split, [rest[1]]: (1 - state.conf) * (1 - split) };

  // Counter continues from whatever is on screen.
  state.totalFrom = state.totalShown >= 0 ? state.totalShown : state.totalTo;
  state.totalTo = Math.round(state.totalFrom) + state.delta;

  html.style.setProperty('--accent', c.color);
  ui.app.classList.remove('alert');
  ui.sys.classList.remove('alert');
  ui.sysLabel.dataset.key = 'nominal';
  ui.sysLabel.textContent = tr('nominal');

  // Graph reset (lit edges fade out through CSS)
  Object.values(graph.edges).forEach((e) => {
    e.on = false; e.full = false;
    e.g.classList.remove('on', 'full', 'review');
  });
  Object.entries(graph.nodes).forEach(([id, n]) => {
    n.g.classList.remove('lit', 'auto', 'review', 'approved', 'busy', 'holding', 'prog-done');
    n.prog.setAttribute('width', 0);
    n.progW = 0;
    setSub(id, null);
  });
  Object.values(graph.bars).forEach((b) => {
    b.g.classList.remove('win', 'fail', 'active');
    b.fill.setAttribute('width', 0); b.w = 0;
    b.val.textContent = '0.00'; b.txt = '0.00';
  });
  graph.readouts.model.t.classList.remove('show');
  graph.readouts.lat.t.classList.remove('show');

  // Stats
  ui.tag.className = 'tag';
  ui.tag.dataset.key = '';
  ui.conf.textContent = '—';
  state.confShown = '';
  state.gaugeShown = -1;
  setGauge(0.5);
  ui.gauge.classList.toggle('fail', state.review);
  ui.latency.textContent = String(CONFIG.latencyBase);

  state.route = buildRoute(c.route, state.review);

  // Hero
  ui.caseNum.textContent = pad2(index + 1);
  ui.loopNum.textContent = String(state.loop);
  ui.source.textContent = c.source;
  renderCaseText(true);
  ui.routeLabel.dataset.key = 'classifying';
  ui.routeLabel.textContent = tr('classifying');

  // Timeline: earlier cases of this loop read as done
  ui.segs.forEach((s, i) => {
    s.seg.classList.toggle('done', i < index);
    s.seg.classList.toggle('current', i === index);
    s.seg.title = `${pad2(i + 1)} · ${CASES[i].title[state.lang] || CASES[i].title.en}`;
    s.fill.style.transform = '';
  });

  state.dirty = true;
}

/* Fires once when the lead pulse reaches route node i. */
function onReach(i) {
  const route = state.route;
  const id = route.seq[i];
  const node = graph.nodes[id];
  const color = CASES[state.index].color;

  if (id === 'gate') {
    if (route.review) {
      node.g.classList.add('review', 'holding');
      setSub('gate', 'gateHold');
      ui.app.classList.add('alert');
      ui.sys.classList.add('alert');
      ui.sysLabel.dataset.key = 'alert';
      ui.sysLabel.textContent = tr('alert');
      glitchTitle();
      burst('gate', FAIL_COLOR, 26, 1.2);
    } else {
      node.g.classList.add('auto');
      setSub('gate', 'gateAuto');
      burst('gate', color, 8, 0.6);
    }
  } else {
    node.g.classList.add('lit');
    burst(id, color, id === 'output' ? 30 : 16, id === 'output' ? 1.3 : 0.9);
  }

  if (id === 'classifier') {
    ui.latency.textContent = String(state.latency);
    graph.readouts.model.v.textContent = CONFIG.model;
    graph.readouts.lat.v.textContent = `${state.latency}ms`;
    graph.readouts.model.t.classList.add('show');
    graph.readouts.lat.t.classList.add('show');
    Object.values(graph.bars).forEach((b) => b.g.classList.add('active'));
    pushHistory(state.latencyHist, state.latency);
    drawSpark(ui.sparkLatency, state.latencyHist);
  }

  if (id === 'output') {
    setSub('output', route.review ? 'outEscalated' : 'outSent');
    ui.segs[state.index].seg.classList.add('done');
    ui.segs[state.index].fill.style.transform = '';
    pushHistory(state.deltaHist, state.delta);
    drawSpark(ui.sparkDelta, state.deltaHist);
    state.log.unshift({ n: state.index + 1, index: state.index, review: route.review, conf: state.conf, latency: state.latency, time: new Date() });
    state.log.length = Math.min(state.log.length, CONFIG.logSize);
    renderLog(true);
  }
}

/* The classifier commits to a branch at the end of its "thinking" window. */
function onLock() {
  const route = state.route;
  const winner = route.seq[2];
  const bar = graph.bars[winner];
  bar.g.classList.add('win');
  bar.g.classList.toggle('fail', route.review);

  ui.tag.dataset.key = route.review ? 'fail' : 'pass';
  ui.tag.textContent = tr(ui.tag.dataset.key);
  ui.tag.className = `tag show ${route.review ? 'fail' : 'pass'}`;
  ui.routeLabel.dataset.key = '';
  renderRouteLabel();
}

function onApprove() {
  const gate = graph.nodes.gate;
  gate.g.classList.remove('holding');
  gate.g.classList.add('approved');
  setSub('gate', 'gateApproved');
  graph.edges['gate>output'].g.classList.add('review');
  burst('gate', '#ffffff', 10, 0.7);
}

function pushHistory(arr, v) {
  arr.push(v);
  if (arr.length > 14) arr.shift();
}

/* --------------------------------------------------------------------------
   10. PER-FRAME UPDATE
   -------------------------------------------------------------------------- */
let lastNow = performance.now();

function frame(now) {
  const realDt = Math.min(0.1, (now - lastNow) / 1000);   // clamp: no jump after a background tab
  lastNow = now;

  renderScramble(now);

  if (state.playing) {
    const dt = realDt * CONFIG.speeds[state.speedIdx];
    state.t += dt;
    if (state.t >= state.route.duration) startCase((state.index + 1) % CASES.length, { auto: true });
    render(dt);
  } else if (state.dirty) {
    render(0);
  }
  state.dirty = false;
  requestAnimationFrame(frame);
}

function render(dt) {
  const route = state.route;
  const t = state.t;
  const head = distAt(route, t);

  // Nodes reached by the lead pulse
  while (state.reached < route.seq.length - 1) {
    const next = state.reached + 1;
    const hit = next === 0 ? t >= 0.02 : t >= route.departT && head >= route.nodeD[next] - 0.5;
    if (!hit) break;
    state.reached = next;
    onReach(next);
  }
  if (!state.locked && t >= route.dwells[1][1]) { state.locked = true; onLock(); }
  if (route.review && !state.approved && t >= route.dwells[3][1]) { state.approved = true; onApprove(); }

  renderNodeWork(t);
  renderEdges(head);
  renderClassifier(t);
  renderCounters(t);
  drawFx(dt);
}

/* Processing bar, blinking LED and the gate's scan beam. */
function renderNodeWork(t) {
  const route = state.route;
  const full = NODE_W - 24;
  for (let i = 0; i <= 3; i++) {
    if (state.reached < i) break;
    const n = graph.nodes[route.seq[i]];
    const [t0, t1] = route.dwells[i];
    const p = clamp((t - t0) / (t1 - t0), 0, 1);
    const w = Math.round(full * p * 10) / 10;
    if (w !== n.progW) { n.progW = w; n.prog.setAttribute('width', w); }
    const busy = t >= t0 && t < t1;
    if (busy !== n.g.classList.contains('busy')) n.g.classList.toggle('busy', busy);
    if (p >= 1 && !n.g.classList.contains('prog-done')) n.g.classList.add('prog-done');

    if (n.beam && route.review && busy) {
      const sweep = ((t - t0) / 0.45) % 1;                  // two sweeps over the hold
      n.beam.setAttribute('x', -NODE_W / 2 - 40 + sweep * (NODE_W + 40));
    }
  }
}

/* Draw the lit part of each edge on the route up to the lead pulse. */
function renderEdges(head) {
  state.route.segs.forEach((s) => {
    const p = clamp((head - s.start) / s.len, 0, 1);
    const e = s.edge;
    if (p === 0 && !e.on) return;            // leave last case's line fading out
    const offset = (1 - p) * e.dash;
    if (Math.abs(offset - e.offset) > 0.05) {
      e.offset = offset;
      e.glow.style.strokeDashoffset = offset;
      e.core.style.strokeDashoffset = offset;
    }
    if (p > 0 && !e.on) { e.on = true; e.g.classList.add('on'); }
    if (p >= 1 && !e.full) { e.full = true; e.g.classList.add('full'); }
  });
}

/* Probability bars "argue" while the classifier thinks, then settle. */
function renderClassifier(t) {
  const route = state.route;
  if (state.reached < 1) return;
  const [t0, t1] = route.dwells[1];
  const q = easeOut(clamp((t - t0) / (t1 - t0), 0, 1));
  BRANCHES.forEach((id, r) => {
    const b = graph.bars[id];
    const noise = 0.33 + 0.26 * Math.sin(t * 21 + r * 2.1) * Math.cos(t * 13 + r);
    const v = clamp(lerp(noise, state.probs[id], q), 0, 1);
    const w = Math.round(96 * v * 10) / 10;
    if (w !== b.w) { b.w = w; b.fill.setAttribute('width', w); }
    const txt = v.toFixed(2);
    if (txt !== b.txt) { b.txt = txt; b.val.textContent = txt; }
  });

  // Confidence count-up + gauge follow the same window.
  const conf = 0.5 + (state.conf - 0.5) * q;
  setGauge(conf);
  const shown = conf.toFixed(2);
  if (shown !== state.confShown) { state.confShown = shown; ui.conf.textContent = shown; }
}

function setGauge(v) {
  const f = clamp((v - 0.5) / 0.5, 0, 1);
  const key = Math.round(f * 1000);
  if (key === state.gaugeShown) return;
  state.gaugeShown = key;
  ui.gaugeFill.style.strokeDasharray = `${(f * 100).toFixed(2)} 100`;
  ui.gaugeNeedle.setAttribute('transform', `rotate(${(-90 + f * 180).toFixed(2)} 60 60)`);
}

/* Odometer, delta, timeline progress. */
function renderCounters(t) {
  const route = state.route;
  const p = easeOut(clamp((t - 0.25) / 2.3, 0, 1));
  const v = state.totalFrom + (state.totalTo - state.totalFrom) * p;
  if (v !== state.totalShown) {
    state.totalShown = v;
    setOdometer(v);
    const vi = Math.round(v);
    if (vi !== state.totalInt) { state.totalInt = vi; ui.totalText.textContent = fmtInt(vi); }
  }
  const delta = Math.round(state.delta * p);
  if (delta !== state.deltaShown) { state.deltaShown = delta; ui.delta.textContent = `+${delta}`; }

  const seg = ui.segs[state.index];
  if (!seg.seg.classList.contains('done')) {
    seg.fill.style.transform = `scaleX(${clamp(t / route.arriveT, 0, 1).toFixed(4)})`;
  }
}

/* Mechanical odometer: the units reel turns continuously; higher reels only
   roll while the reel below them passes from 9 to 0. */
function setOdometer(v) {
  const iv = Math.floor(v);
  for (let place = 0; place < ui.reels.length; place++) {
    const r = ui.reels[place];
    const pow = Math.pow(10, place);
    let pos;
    if (place === 0) pos = v % 10;
    else {
      const base = Math.floor(v / pow) % 10;
      const frac = clamp((v % pow) - (pow - 1), 0, 1);
      pos = base + frac;
    }
    pos = Math.round(pos * 1000) / 1000;
    if (pos !== r.pos) {
      r.pos = pos;
      r.reel.style.transform = `translate3d(0, ${-pos * 1.08}em, 0)`;
    }
    const lead = place > 0 && iv < pow;
    if (lead !== r.lead) { r.lead = lead; r.digit.classList.toggle('lead', lead); }
  }
  ui.commas.forEach((c) => c.el.classList.toggle('lead', iv < Math.pow(10, c.place)));
}

/* Sparkline path from a list of values. */
function drawSpark(svg, values) {
  const line = svg.querySelector('.spark-line');
  const area = svg.querySelector('.spark-area');
  const dot = svg.querySelector('.spark-dot');
  if (values.length < 2) {
    line.setAttribute('d', ''); area.setAttribute('d', '');
    dot.setAttribute('cx', 96); dot.setAttribute('cy', 11);
    return;
  }
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const step = 96 / (14 - 1);
  const x0 = 96 - step * (values.length - 1);
  const pts = values.map((val, i) => [x0 + i * step, 19 - ((val - lo) / span) * 16]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  line.setAttribute('d', d);
  area.setAttribute('d', `${d}L96 22L${x0.toFixed(1)} 22Z`);
  const last = pts[pts.length - 1];
  dot.setAttribute('cx', last[0].toFixed(1));
  dot.setAttribute('cy', last[1].toFixed(1));
}

/* --------------------------------------------------------------------------
   11. TEXT (language aware)
   -------------------------------------------------------------------------- */
function setSub(id, key) {
  const n = graph.nodes[id];
  n.subKey = key;
  n.sub.textContent = key ? tr(key) : NODE_TEXT[id][state.lang][1];
}

const nodeName = (id) => NODE_TEXT[id][state.lang][0];

/* Title: decode/scramble in English, blur-in in Arabic (scrambling would break letter joining). */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%/<>_';
function renderCaseText(animate) {
  const c = CASES[state.index];
  const title = c.title[state.lang] || c.title.en;
  ui.caseDetail.textContent = c.detail[state.lang] || c.detail.en;
  ui.caseTitle.classList.remove('fade', 'glitch');
  if (animate && state.lang === 'en' && !reducedMotion) {
    state.scramble = { text: title, start: performance.now(), dur: 520 };
  } else {
    state.scramble = null;
    ui.caseTitle.textContent = title;
    if (animate) { void ui.caseTitle.offsetWidth; ui.caseTitle.classList.add('fade'); }
  }
}

function renderScramble(now) {
  const s = state.scramble;
  if (!s) return;
  const p = (now - s.start) / s.dur;
  if (p >= 1) { ui.caseTitle.textContent = s.text; state.scramble = null; return; }
  let out = '';
  for (let i = 0; i < s.text.length; i++) {
    const ch = s.text[i];
    out += ch === ' ' || i / s.text.length < p ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
  }
  ui.caseTitle.textContent = out;
}

function glitchTitle() {
  if (reducedMotion) return;
  ui.caseTitle.classList.remove('fade', 'glitch');
  void ui.caseTitle.offsetWidth;
  ui.caseTitle.classList.add('glitch');
}

function renderRouteLabel() {
  if (ui.routeLabel.dataset.key) { ui.routeLabel.textContent = tr(ui.routeLabel.dataset.key); return; }
  const route = state.route;
  const arrow = ` ${tr('arrow')} `;
  ui.routeLabel.textContent = nodeName(route.seq[2]) + (route.review ? arrow + nodeName('gate') : '');
}

function renderLog(animateFirst) {
  const box = ui.log;
  box.textContent = '';
  if (!state.log.length) {
    const empty = document.createElement('div');
    empty.className = 'log-line log-empty';
    empty.textContent = tr('logEmpty');
    box.appendChild(empty);
    return;
  }
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  state.log.forEach((entry, i) => {
    const c = CASES[entry.index];
    const line = el('div', 'log-line' + (animateFirst && i === 0 ? ' new' : ''));
    const swatch = el('i', 'log-swatch');
    swatch.style.background = c.color;
    swatch.style.boxShadow = `0 0 6px ${c.color}`;
    const target = nodeName(c.route) + (entry.review ? ` ${tr('arrow')} ${nodeName('gate')}` : '');
    const res = el('span', `log-res ${entry.review ? 'fail' : 'pass'}`);
    res.append(el('span', null, `${tr(entry.review ? 'fail' : 'pass')} `), el('span', 'num', entry.conf.toFixed(2)));
    line.append(
      el('span', 'log-time num', entry.time.toTimeString().slice(0, 8)),
      el('span', 'log-num num', `#${pad2(entry.n)}`),
      swatch,
      el('span', 'log-text', `${c.title[state.lang] || c.title.en} ${tr('arrow')} ${target}`),
      el('span', 'log-lat num', `${entry.latency}ms`),
      res
    );
    box.appendChild(line);
  });
}

function renderPlayState() {
  html.classList.toggle('paused', !state.playing);
  ui.playLabel.textContent = tr(state.playing ? 'pause' : 'play');
  ui.liveLabel.textContent = tr(state.playing ? 'live' : 'paused');
}

function applyLang(lang) {
  state.lang = UI_TEXT[lang] ? lang : 'en';
  html.lang = state.lang;
  html.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  store.set('wensh-lang', state.lang);

  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = tr(el.dataset.i18n); });
  document.querySelectorAll('[data-lang]').forEach((el) => el.classList.toggle('active', el.dataset.lang === state.lang));

  layoutNodeText();
  Object.entries(graph.nodes).forEach(([id, n]) => {
    n.label.textContent = nodeName(id);
    setSub(id, n.subKey);
  });
  BRANCHES.forEach((id) => { graph.bars[id].label.textContent = tr(BAR_KEYS[id]); });
  graph.readouts.model.k.textContent = tr('model');
  graph.readouts.lat.k.textContent = tr('lat');
  ui.sysLabel.textContent = tr(ui.sysLabel.dataset.key || 'nominal');
  if (ui.tag.dataset.key) ui.tag.textContent = tr(ui.tag.dataset.key);
  ui.segs.forEach((s, i) => { s.seg.title = `${pad2(i + 1)} · ${CASES[i].title[state.lang] || CASES[i].title.en}`; });

  renderCaseText(false);
  renderRouteLabel();
  renderLog(false);
  renderPlayState();
}

/* --------------------------------------------------------------------------
   12. CONTROLS
   -------------------------------------------------------------------------- */
function togglePlay() { state.playing = !state.playing; renderPlayState(); }
function nextCase() { startCase((state.index + 1) % CASES.length, { auto: true }); }
function prevCase() { startCase((state.index - 1 + CASES.length) % CASES.length); }
function cycleSpeed() {
  state.speedIdx = (state.speedIdx + 1) % CONFIG.speeds.length;
  ui.speedLabel.textContent = `${CONFIG.speeds[state.speedIdx]}×`;
}
function toggleLang() { applyLang(state.lang === 'en' ? 'ar' : 'en'); }

function bindControls() {
  $('playBtn').addEventListener('click', togglePlay);
  $('nextBtn').addEventListener('click', nextCase);
  $('speedBtn').addEventListener('click', cycleSpeed);
  $('langBtn').addEventListener('click', toggleLang);

  // Space always means pause/play, even when a button has focus
  // (a button "clicks" on Space keyup, so cancel that).
  document.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowRight': case 'n': case 'N': nextCase(); break;
      case 'ArrowLeft': case 'p': case 'P': prevCase(); break;
      case 's': case 'S': cycleSpeed(); break;
      case 'l': case 'L': toggleLang(); break;
      default: break;
    }
  });

  // Gentle parallax of the background grid (mouse/pen only).
  if (!reducedMotion && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    let pending = false, px = 0, py = 0;
    window.addEventListener('pointermove', (e) => {
      px = (e.clientX / window.innerWidth) * 2 - 1;
      py = (e.clientY / window.innerHeight) * 2 - 1;
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        html.style.setProperty('--px', px.toFixed(3));
        html.style.setProperty('--py', py.toFixed(3));
      });
    }, { passive: true });
  }
}

/* --------------------------------------------------------------------------
   13. INIT
   -------------------------------------------------------------------------- */
function init() {
  Object.assign(ui, {
    app: $('app'),
    caseNum: $('caseNum'), loopNum: $('loopNum'), caseTitle: $('caseTitle'), caseDetail: $('caseDetail'), source: $('source'),
    totalText: $('totalText'), delta: $('delta'),
    latency: $('latency'), conf: $('conf'), tag: $('tag'),
    gauge: $('gauge'), gaugeFill: $('gaugeFill'), gaugeNeedle: $('gaugeNeedle'),
    sparkLatency: $('sparkLatency'), sparkDelta: $('sparkDelta'),
    routeLabel: $('routeLabel'), liveLabel: $('liveLabel'), sys: $('sys'), sysLabel: $('sysLabel'),
    log: $('log'), playLabel: $('playLabel'), speedLabel: $('speedLabel'),
  });

  $('caseTotal').textContent = pad2(CASES.length);
  $('cost').textContent = `$${CONFIG.costPerCase.toFixed(2)}`;

  buildEdges();
  buildNodes();
  buildReadouts();
  buildOdometer();
  buildGaugeTicks();
  buildTimeline();
  initFx();
  bindControls();

  state.lang = store.get('wensh-lang') === 'ar' ? 'ar' : 'en';
  // Warm start: give the sparklines some history so they read as live immediately.
  for (let i = 0; i < 9; i++) {
    pushHistory(state.latencyHist, Math.round(CONFIG.latencyBase + rand(-CONFIG.latencyJitter, CONFIG.latencyJitter)));
    pushHistory(state.deltaHist, Math.round(rand(...CONFIG.deltaRange)));
  }

  startCase(0, { boot: true });
  applyLang(state.lang);
  renderCaseText(true);                 // applyLang set the title directly; replay the intro effect
  drawSpark(ui.sparkLatency, state.latencyHist);
  drawSpark(ui.sparkDelta, state.deltaHist);

  // End the boot sequence once the intro animations are done.
  setTimeout(() => html.classList.remove('boot'), 1900);

  requestAnimationFrame((now) => { lastNow = now; requestAnimationFrame(frame); });
}

init();
