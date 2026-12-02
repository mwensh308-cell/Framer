/* ==========================================================================
   WENSH DASHBOARD v2.1 — decision pipeline visualisation
   Plain vanilla JS, no build step, no network. Open index.html directly.

   Rendering layers inside the graph (all sized 1:1 to the panel in CSS px,
   so text sizes are real pixels and the graph always fills its panel):
     back SVG   connectors
     canvas     node bloom, light pulses, sparks, embers, dust (additive)
     front SVG  edge labels, nodes, classifier probability bars, readouts
   One requestAnimationFrame loop drives everything from a simulation clock,
   so pause and speed affect every animation consistently.
   ========================================================================== */
'use strict';

/* --------------------------------------------------------------------------
   1. CASE DATA — edit freely.
     title  : { en, ar }  big label in the case card
     detail : { en, ar }  one-line sample of the incoming item
     source : short channel tag (kept in Latin script)
     color  : any CSS colour; the dashboard glows in it during the case
     path   : the nodes this case travels through, in order. Node ids:
              input, classifier, policy, crm, draft, book, quarantine,
              notify, gate, output. Connectors are created automatically
              for every step used here.
   Confidence decides the outcome: below CONFIG.passThreshold (0.75) the case
   is tagged FAIL · REVIEW and rerouted through the Human gate. Every 6th
   case (CONFIG.reviewEvery) is scored low on purpose.
   -------------------------------------------------------------------------- */
const CASES = [
  { title: { en: 'EMAIL TRIAGE',     ar: 'فرز البريد' },      detail: { en: 'Re: contract renewal, Q3 pricing',       ar: 'رد: تجديد العقد، أسعار الربع الثالث' },     source: 'gmail',    color: '#22d3ee', path: ['input', 'classifier', 'crm', 'draft', 'notify', 'output'] },
  { title: { en: 'YOUTUBE COMMENT',  ar: 'تعليق يوتيوب' },    detail: { en: '"Is there a part 2 coming?"',            ar: '«هل سيصدر جزء ثانٍ؟»' },                    source: 'youtube',  color: '#ff5ea8', path: ['input', 'classifier', 'policy', 'draft', 'notify', 'output'] },
  { title: { en: 'INBOUND LEAD',     ar: 'عميل محتمل وارد' }, detail: { en: 'Form: 40-seat team wants a demo',        ar: 'نموذج: فريق من 40 شخصًا يطلب عرضًا' },       source: 'web form', color: '#4ade80', path: ['input', 'classifier', 'crm', 'book', 'output'] },
  { title: { en: 'BROWSER AGENT',    ar: 'وكيل المتصفح' },    detail: { en: 'Agent wants to submit a payment form',   ar: 'الوكيل يريد إرسال نموذج دفع' },             source: 'agent',    color: '#a78bfa', path: ['input', 'classifier', 'policy', 'quarantine', 'notify', 'output'] },
  { title: { en: 'X FEED POST',      ar: 'منشور على X' },     detail: { en: 'Reply: "can we hop on a call?"',         ar: 'رد: «ممكن نعمل مكالمة؟»' },                  source: 'x.com',    color: '#60a5fa', path: ['input', 'classifier', 'book', 'notify', 'output'] },
  { title: { en: 'SUPPORT TICKET',   ar: 'تذكرة دعم' },       detail: { en: 'Account locked after 2FA reset',         ar: 'الحساب مقفل بعد إعادة ضبط التحقق الثنائي' }, source: 'zendesk',  color: '#fbbf24', path: ['input', 'classifier', 'crm', 'draft', 'gate', 'output'] },
  { title: { en: 'CALENDAR REQUEST', ar: 'طلب موعد' },        detail: { en: '"Can we sync Thursday at 3pm?"',         ar: '«هل نلتقي الخميس الساعة 3؟»' },              source: 'calendar', color: '#2dd4bf', path: ['input', 'classifier', 'book', 'output'] },
  { title: { en: 'INVOICE DISPUTE',  ar: 'نزاع فاتورة' },     detail: { en: 'Customer charged twice for March',       ar: 'العميل دفع مرتين عن شهر مارس' },            source: 'stripe',   color: '#fb923c', path: ['input', 'classifier', 'policy', 'book', 'notify', 'output'] },
  { title: { en: 'DISCORD DM',       ar: 'رسالة ديسكورد' },   detail: { en: 'Collab request from a creator',          ar: 'طلب تعاون من صانع محتوى' },                 source: 'discord',  color: '#818cf8', path: ['input', 'classifier', 'crm', 'book', 'notify', 'output'] },
  { title: { en: 'PHISHING ATTEMPT', ar: 'محاولة تصيّد' },    detail: { en: '"Verify your wallet within 24h"',        ar: '«تحقق من محفظتك خلال 24 ساعة»' },           source: 'gmail',    color: '#e879f9', path: ['input', 'classifier', 'crm', 'quarantine', 'notify', 'output'] },
  { title: { en: 'PARTNER INTRO',    ar: 'تعريف بشريك' },     detail: { en: 'Warm intro from an investor',            ar: 'تعريف من أحد المستثمرين' },                  source: 'linkedin', color: '#34d399', path: ['input', 'classifier', 'policy', 'book', 'output'] },
  { title: { en: 'REFUND REQUEST',   ar: 'طلب استرداد' },     detail: { en: 'Annual plan, day 41 of a 30-day window', ar: 'خطة سنوية، اليوم 41 من مهلة 30 يومًا' },     source: 'support',  color: '#facc15', path: ['input', 'classifier', 'policy', 'draft', 'gate', 'output'] },
];

/* Node labels: [title, sub-label] per language. */
const NODE_TEXT = {
  input:      { en: ['INPUT', 'ingest'],                 ar: ['المدخلات', 'استقبال'] },
  classifier: { en: ['CLASSIFIER', 'intent · risk'],     ar: ['المصنِّف', 'النية · المخاطر'] },
  policy:     { en: ['POLICY CHECK', 'rules · safety'],  ar: ['فحص السياسة', 'القواعد · الأمان'] },
  crm:        { en: ['CRM LOOKUP', 'contact history'],   ar: ['بحث CRM', 'سجل العميل'] },
  draft:      { en: ['DRAFT REPLY', 'llm compose'],      ar: ['مسودة رد', 'صياغة الرد'] },
  book:       { en: ['BOOK CALL', 'calendar'],           ar: ['حجز مكالمة', 'التقويم'] },
  quarantine: { en: ['QUARANTINE', 'sandbox'],           ar: ['العزل', 'بيئة معزولة'] },
  notify:     { en: ['NOTIFY', 'slack · email'],         ar: ['إشعار', 'سلاك · بريد'] },
  gate:       { en: ['HUMAN GATE', 'standby'],           ar: ['البوابة البشرية', 'في الانتظار'] },
  output:     { en: ['OUTPUT', 'dispatch'],              ar: ['المخرجات', 'الإرسال'] },
};

/* Short label on each connector ("from>to"). "*>gate" covers every route into the gate. */
const EDGE_LABELS = {
  'input>classifier':  { en: 'parse',        ar: 'تحليل' },
  'classifier>policy': { en: 'risk check',   ar: 'فحص المخاطر' },
  'classifier>crm':    { en: 'known sender', ar: 'مرسل معروف' },
  'classifier>book':   { en: 'meeting',      ar: 'موعد' },
  'policy>draft':      { en: 'safe',         ar: 'آمن' },
  'policy>book':       { en: 'cleared',      ar: 'مسموح' },
  'policy>quarantine': { en: 'blocked',      ar: 'محظور' },
  'crm>draft':         { en: 'customer',     ar: 'عميل' },
  'crm>book':          { en: 'qualified',    ar: 'مؤهَّل' },
  'crm>quarantine':    { en: 'flagged',      ar: 'مُعلَّم' },
  'draft>notify':      { en: 'auto-send',    ar: 'إرسال آلي' },
  'book>notify':       { en: 'invite',       ar: 'دعوة' },
  'quarantine>notify': { en: 'alert sec',    ar: 'تنبيه أمني' },
  'book>output':       { en: 'confirmed',    ar: 'مؤكَّد' },
  'notify>output':     { en: 'sent',         ar: 'أُرسل' },
  'gate>output':       { en: 'approved',     ar: 'موافَق' },
  '*>gate':            { en: 'conf < 0.75',  ar: 'ثقة < 0.75' },
};

/* Interface strings. Keys match data-i18n attributes in index.html. */
const UI_TEXT = {
  en: {
    appTitle: 'DECISION PIPELINE', case: 'case', loop: 'loop', total: 'total decisions', thisCase: 'this case',
    latency: 'latency', cost: 'cost / case', avg: 'avg', confidence: 'confidence', last12: 'last 12',
    pass: 'PASS', fail: 'FAIL · REVIEW', scoring: 'SCORING…', live: 'live', paused: 'paused',
    nominal: 'nominal', alert: 'review required',
    route: 'route', classifying: 'classifying…', play: 'play', pause: 'pause', next: 'next', speed: 'speed',
    gateAuto: 'auto-pass', gateHold: 'awaiting human', gateApproved: 'approved ✓',
    outSent: 'delivered', outEscalated: 'reviewed · sent',
    logEmpty: '> awaiting first decision…', arrow: '→', chain: '›',
    model: 'MODEL', lat: 'LAT', barDraft: 'DRAFT', barBook: 'BOOK', barQuar: 'QUAR',
  },
  ar: {
    appTitle: 'مسار القرارات', case: 'حالة', loop: 'دورة', total: 'إجمالي القرارات', thisCase: 'هذه الحالة',
    latency: 'زمن الاستجابة', cost: 'التكلفة / حالة', avg: 'المتوسط', confidence: 'الثقة', last12: 'آخر 12',
    pass: 'ناجح', fail: 'فشل · مراجعة', scoring: 'جارٍ التقييم…', live: 'مباشر', paused: 'متوقف',
    nominal: 'سليم', alert: 'مراجعة مطلوبة',
    route: 'المسار', classifying: 'جارٍ التصنيف…', play: 'تشغيل', pause: 'إيقاف', next: 'التالي', speed: 'السرعة',
    gateAuto: 'تمرير تلقائي', gateHold: 'بانتظار المراجع', gateApproved: 'تمت الموافقة ✓',
    outSent: 'تم التسليم', outEscalated: 'رُوجع وأُرسل',
    logEmpty: '> بانتظار أول قرار…', arrow: '←', chain: '‹',
    model: 'النموذج', lat: 'الزمن', barDraft: 'رد', barBook: 'حجز', barQuar: 'عزل',
  },
};

/* --------------------------------------------------------------------------
   2. CONFIG — timing and number ranges.
   -------------------------------------------------------------------------- */
const CONFIG = {
  minCaseDuration: 3.0,        // seconds per case at 1× (longer paths and reviews take a bit more)
  reviewEvery: 6,              // every Nth case is scored low on purpose
  passThreshold: 0.75,         // below this: FAIL · REVIEW + Human gate
  passRange: [0.80, 0.99],
  reviewRange: [0.70, 0.72],   // ≈ 0.71
  latencyRange: [180, 320],    // ms, random per case
  costBase: 0.42,              // $ per case; varies with path length and a little noise
  startTotal: 184320,          // the counter ramps up to this from 0 on load
  deltaRange: [38, 164],       // decisions added per case
  speeds: [1, 2, 0.5],
  timing: {
    depart: 0.25,              // pulse leaves Input
    travel: 0.34,              // per connector
    classify: 0.42,            // classifier "thinking" time
    work: 0.14,                // time inside other nodes
    gateAuto: 0.08,            // gate passed automatically
    reviewHold: 0.9,           // gate hold on review cases
    tail: 0.35,                // glow time after reaching Output
  },
  packets: 3,                  // light pulses per case
  packetGap: 0.085,            // seconds between pulses
  logSize: 6,
  historySize: 12,
  bootDelay: 1.1,              // seconds of boot sequence before case 1 starts
  model: 'intent-v2',
};

/* --------------------------------------------------------------------------
   3. GRAPH LAYOUT — positions as [column 0..1, row 0..5]; pixels come later.
   -------------------------------------------------------------------------- */
const NODE_POS = {
  input:      [0.5, 0],
  classifier: [0.5, 1],
  policy:     [0.2, 2],
  crm:        [0.8, 2],
  draft:      [0,   3],
  book:       [0.5, 3],
  quarantine: [1,   3],
  notify:     [0.2, 4],
  gate:       [0.8, 4],
  output:     [0.5, 5],
};
const LAST_ROW = 5;
const BRANCHES = ['draft', 'book', 'quarantine'];
const BAR_KEYS = { draft: 'barDraft', book: 'barBook', quarantine: 'barQuar' };

/* 14×14 line icons, centred on 0,0 */
const NODE_ICONS = {
  input:      'M-6 1H-3L-1.5 3.5H1.5L3 1H6V6H-6Z M0 -6.5V-0.5 M-2.6 -3L0 -0.5L2.6 -3',
  classifier: 'M-6 0H-1 M-1 0L5 -5 M-1 0H5 M-1 0L5 5',
  policy:     'M-4.5 -5H4.5V6.5H-4.5Z M-2 -6.5H2V-4H-2Z M-2.3 1.2L-0.6 2.9L2.6 -0.6',
  crm:        'M-5.5 -4A5.5 2 0 1 0 5.5 -4A5.5 2 0 1 0 -5.5 -4Z M-5.5 -4V4A5.5 2 0 0 0 5.5 4V-4 M-5.5 0A5.5 2 0 0 0 5.5 0',
  draft:      'M-5.5 5.5V2.5L3 -6L6 -3L-2.5 5.5Z M0.5 -3.5L3.5 -0.5',
  book:       'M-6 -4.5H6V6H-6Z M-6 -1H6 M-3 -6.5V-2.5 M3 -6.5V-2.5 M-2 2.5H0',
  quarantine: 'M0 -6.5L5.5 -4.2V0.5C5.5 3.8 3 5.8 0 6.8C-3 5.8 -5.5 3.8 -5.5 0.5V-4.2Z M-2.3 0.4L-0.5 2.2L2.6 -1.2',
  notify:     'M-4.5 3.5V-0.5A4.5 4.5 0 0 1 4.5 -0.5V3.5L5.8 5H-5.8Z M-1.5 6.2A1.5 1.5 0 0 0 1.5 6.2',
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
const money = (v) => `$${v.toFixed(2)}`;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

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
const nodeName = (id) => NODE_TEXT[id][state.lang][0];
const isReviewCase = (index) => (index + 1) % CONFIG.reviewEvery === 0;

/* The route a case takes when it fails: through the Human gate instead of Notify. */
function reviewPath(path) {
  if (path.includes('gate')) return path.slice();
  const p = path.slice();
  const ni = p.indexOf('notify');
  if (ni >= 0) { p[ni] = 'gate'; return p; }
  const oi = p.indexOf('output');
  p.splice(oi < 0 ? p.length : oi, 0, 'gate');
  return p;
}

function edgeLabel(from, to) {
  const l = EDGE_LABELS[`${from}>${to}`] || (to === 'gate' ? EDGE_LABELS['*>gate'] : null);
  return l ? (l[state.lang] || l.en) : '';
}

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
  conf: 0, review: false, latency: 0, prevLatency: 0, cost: 0, delta: 0,
  probs: {},
  ramp: { from: 0, to: 0, start: 0, dur: 1 },
  totalTo: 0,
  totalShown: -1, totalInt: -1, deltaShown: -1, confShown: '', gaugeShown: -1, latShown: -1,
  latencyHist: [], deltaHist: [], confHist: [], costHist: [],
  log: [],
  scramble: null,
  dirty: true,
};

const graph = { nodes: {}, edges: new Map(), bars: {}, readouts: {}, M: null, P: {} };
const html = document.documentElement;
const ui = {};

/* --------------------------------------------------------------------------
   6. BUILD THE GRAPH (DOM only; geometry is computed in layoutGraph)
   -------------------------------------------------------------------------- */
function collectEdges() {
  const map = new Map();
  CASES.forEach((c) => {
    [c.path, reviewPath(c.path)].forEach((p) => {
      for (let i = 0; i < p.length - 1; i++) map.set(`${p[i]}>${p[i + 1]}`, [p[i], p[i + 1]]);
    });
  });
  // Draw upper connectors first so lower ones sit on top where they cross.
  return [...map.values()].sort((a, b) => NODE_POS[a[0]][1] - NODE_POS[b[0]][1]);
}

function buildEdges() {
  const layer = $('edges');
  const labels = $('labels');
  collectEdges().forEach(([from, to], i) => {
    const g = svgEl('g', { class: 'edge', style: `--i:${i}` }, layer);
    const paths = {
      base: svgEl('path', { class: 'edge-base', pathLength: 1 }, g),
      flow: svgEl('path', { class: 'edge-flow' }, g),
      glow: svgEl('path', { class: 'edge-glow' }, g),
      core: svgEl('path', { class: 'edge-active' }, g),
      current: svgEl('path', { class: 'edge-current' }, g),
    };
    const lg = svgEl('g', { class: 'elabel' }, labels);
    const lrect = svgEl('rect', { rx: 4 }, lg);
    const ltext = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, lg);
    graph.edges.set(`${from}>${to}`, {
      from, to, g, paths, lg, lrect, ltext,
      len: 1, dash: 2, offset: -1, on: false, full: false, xs: null, ys: null, n: 1,
    });
  });
}

function buildNodes() {
  const layer = $('nodes');
  Object.keys(NODE_POS).forEach((id, i) => {
    // Outer group positions; inner group is free for CSS boot animation and flicker.
    const outer = svgEl('g', {}, layer);
    const g = svgEl('g', { class: 'node', style: `--i:${i}` }, outer);
    const body = svgEl('path', { class: 'node-body' }, g);
    const sheen = svgEl('path', { class: 'node-sheen' }, g);
    const beam = id === 'gate' ? svgEl('rect', { class: 'node-beam', 'clip-path': 'url(#gateClip)' }, g) : null;
    const prog = svgEl('rect', { class: 'node-prog', height: 1.5, rx: 0.75 }, g);
    const icon = svgEl('path', { class: 'node-icon', d: NODE_ICONS[id] }, g);
    const label = svgEl('text', { class: 'node-label' }, g);
    const sub = svgEl('text', { class: 'node-sub' }, g);
    const idx = svgEl('text', { class: 'node-idx' }, g);
    idx.textContent = `N${pad2(i + 1)}`;
    const led = svgEl('circle', { class: 'node-led', r: 2.2 }, g);
    graph.nodes[id] = {
      id, outer, g, body, sheen, beam, prog, icon, label, sub, idx, led,
      subKey: null, progW: -1, glow: 0, glowTarget: 0, glowRed: false, flickT: 9,
    };
  });
}

/* Probability bars right of the classifier, model/latency readouts on its left. */
function buildReadouts() {
  const layer = $('readouts');
  BRANCHES.forEach((id) => {
    const g = svgEl('g', { class: 'cbar' }, layer);
    const label = svgEl('text', { class: 'cbar-label' }, g);
    const track = svgEl('rect', { class: 'cbar-track', height: 4, rx: 2 }, g);
    const fill = svgEl('rect', { class: 'cbar-fill', height: 4, rx: 2, width: 0 }, g);
    const val = svgEl('text', { class: 'cbar-val', 'text-anchor': 'end' }, g);
    val.textContent = '0.00';
    graph.bars[id] = { g, label, track, fill, val, w: -1, txt: '', trackW: 50 };
  });
  const mk = () => {
    const t = svgEl('text', { class: 'readout', 'text-anchor': 'end' }, layer);
    const k = svgEl('tspan', {}, t);
    const v = svgEl('tspan', { class: 'v' }, t);
    return { t, k, v };
  };
  graph.readouts.model = mk();
  graph.readouts.lat = mk();
}

/* --------------------------------------------------------------------------
   7. LAYOUT — pixel geometry for the current panel size (runs on resize)
   -------------------------------------------------------------------------- */
function metrics(w, h) {
  const narrow = w < 560;
  const padX = narrow ? 6 : 20;
  const nodeW = narrow ? clamp((w - 2 * padX - 14) / 3, 96, 130) : clamp(w * 0.25, 140, 184);
  const nodeH = narrow ? 44 : 52;
  return {
    w, h, narrow, padX, nodeW, nodeH,
    padY: narrow ? 8 : 14,
    chamfer: narrow ? 7 : 9,
    label: narrow ? 11 : (w > 680 ? 13 : 12),     // node titles never go below 11px
    sub: narrow ? 10 : 10.5,
    small: narrow ? 10 : 10.5,                    // edge labels, bars, readouts
  };
}

function layoutGraph() {
  const stage = $('stage');
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  const M = metrics(w, h);
  graph.M = M;
  const vb = `0 0 ${w} ${h}`;
  $('graphBack').setAttribute('viewBox', vb);
  $('graphFront').setAttribute('viewBox', vb);

  // Node centres
  const span = w - 2 * M.padX - M.nodeW;
  const top = M.padY + M.nodeH / 2;
  const step = (h - 2 * M.padY - M.nodeH) / LAST_ROW;
  for (const id in NODE_POS) {
    const [cx, row] = NODE_POS[id];
    graph.P[id] = { x: M.padX + M.nodeW / 2 + cx * span, y: top + row * step, row };
  }
  M.step = step;

  layoutNodes();
  layoutEdges();
  layoutReadouts();
  resizeFx(w, h);

  // Keep the running case on the new geometry (same timing, new distances).
  if (state.route) {
    state.route = buildRoute(state.route.seq, state.route.review);
    graph.edges.forEach((e) => { e.offset = -1; });
  }
  drawConfSpark();
  state.dirty = true;
}

function layoutNodes() {
  const M = graph.M;
  const rtl = state.lang === 'ar';
  const s = rtl ? -1 : 1;
  const w = M.nodeW, h = M.nodeH;
  const shape = chamferD(w, h, M.chamfer);
  $('gateClipPath').setAttribute('d', shape);

  Object.values(graph.nodes).forEach((n) => {
    const p = graph.P[n.id];
    n.outer.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    n.body.setAttribute('d', shape);
    n.sheen.setAttribute('d', shape);
    if (n.beam) {
      n.beam.setAttribute('y', -h / 2);
      n.beam.setAttribute('height', h);
      n.beam.setAttribute('width', 44);
      n.beam.setAttribute('x', -w / 2 - 44);
    }
    n.prog.setAttribute('x', -w / 2 + 10);
    n.prog.setAttribute('y', h / 2 - 5);
    n.progMax = w - 20;

    // Narrow: centred text, no icon. Wide: icon + text aligned to the reading side.
    const dir = rtl ? 'rtl' : 'ltr';
    [n.label, n.sub].forEach((t) => t.setAttribute('direction', dir));
    n.label.setAttribute('font-size', M.label);
    n.sub.setAttribute('font-size', M.sub);
    n.label.setAttribute('letter-spacing', rtl ? 0 : (M.narrow ? '0.04em' : '0.12em'));
    n.sub.setAttribute('letter-spacing', rtl ? 0 : '0.04em');
    n.label.setAttribute('y', M.narrow ? -2 : -3);
    n.sub.setAttribute('y', M.narrow ? 12 : 13);
    if (M.narrow) {
      n.icon.setAttribute('display', 'none');
      [n.label, n.sub].forEach((t) => { t.setAttribute('x', 0); t.setAttribute('text-anchor', 'middle'); });
      n.idx.setAttribute('display', 'none');
    } else {
      n.icon.removeAttribute('display');
      n.icon.setAttribute('transform', `translate(${s * (-w / 2 + 20)} 0)`);
      [n.label, n.sub].forEach((t) => {
        t.setAttribute('x', s * (-w / 2 + 36));
        // In an RTL text element "start" is the right edge, so the anchor stays "start".
        t.setAttribute('text-anchor', 'start');
      });
      n.idx.removeAttribute('display');
      n.idx.setAttribute('font-size', 8);
      n.idx.setAttribute('x', s * (w / 2 - 9));
      n.idx.setAttribute('y', h / 2 - 7);
      n.idx.setAttribute('text-anchor', rtl ? 'start' : 'end');
    }
    n.led.setAttribute('cx', s * (w / 2 - 9));
    n.led.setAttribute('cy', -h / 2 + 9);
  });
}

function layoutEdges() {
  const M = graph.M;
  graph.edges.forEach((e) => {
    const a = graph.P[e.from], b = graph.P[e.to];
    const x1 = a.x, y1 = a.y + M.nodeH / 2, x2 = b.x, y2 = b.y - M.nodeH / 2;
    const c = (y2 - y1) * 0.55;
    const d = `M${x1.toFixed(1)} ${y1.toFixed(1)} C${x1.toFixed(1)} ${(y1 + c).toFixed(1)} ${x2.toFixed(1)} ${(y2 - c).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    Object.values(e.paths).forEach((p) => p.setAttribute('d', d));

    const len = e.paths.core.getTotalLength();
    e.len = len;
    e.dash = len + 1;
    [e.paths.glow, e.paths.core].forEach((p) => {
      p.style.strokeDasharray = `${e.dash} ${e.dash}`;
      p.style.strokeDashoffset = e.on ? 0 : e.dash;
    });

    // Sample the curve once so per-frame lookups are cheap.
    const n = Math.max(2, Math.ceil(len / 2));
    e.n = n;
    e.xs = new Float32Array(n + 1);
    e.ys = new Float32Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const q = e.paths.core.getPointAtLength((len * k) / n);
      e.xs[k] = q.x; e.ys[k] = q.y;
    }

    // Label sits in the free band between rows (edges that skip a row use their first band).
    const rows = b.row - a.row;
    const lp = e.paths.core.getPointAtLength(len * (rows > 1 ? 0.24 : 0.5));
    e.lx = lp.x; e.ly = lp.y;
  });
  layoutLabels();
}

/* Label text depends on language, so it is laid out separately. */
function layoutLabels() {
  const M = graph.M;
  if (!M) return;
  graph.edges.forEach((e) => {
    e.ltext.textContent = edgeLabel(e.from, e.to);
    e.ltext.setAttribute('font-size', M.small);
    e.ltext.setAttribute('direction', state.lang === 'ar' ? 'rtl' : 'ltr');
    let tw = 40;
    try { tw = e.ltext.getComputedTextLength(); } catch (err) { /* not rendered yet */ }
    const pw = tw + 10, ph = M.small + 7;
    e.lrect.setAttribute('x', -pw / 2);
    e.lrect.setAttribute('y', -ph / 2);
    e.lrect.setAttribute('width', pw);
    e.lrect.setAttribute('height', ph);
    e.ltext.setAttribute('y', 0.5);
    e.lg.setAttribute('transform', `translate(${e.lx.toFixed(1)} ${e.ly.toFixed(1)})`);
  });
}

function layoutReadouts() {
  const M = graph.M;
  const cl = graph.P.classifier;
  const right = cl.x + M.nodeW / 2 + 10;
  const avail = M.w - M.padX - right;
  const labelW = M.narrow ? 36 : 42;
  const valW = M.narrow ? 26 : 30;
  const trackW = Math.max(20, avail - labelW - valW - 6);
  const rowGap = M.narrow ? 13 : 15;
  BRANCHES.forEach((id, r) => {
    const b = graph.bars[id];
    const y = cl.y + (r - 1) * rowGap;
    b.label.setAttribute('x', right);
    b.label.setAttribute('y', y);
    b.label.setAttribute('dominant-baseline', 'central');
    b.label.setAttribute('font-size', M.small);
    b.track.setAttribute('x', right + labelW);
    b.track.setAttribute('y', y - 2);
    b.track.setAttribute('width', trackW);
    b.fill.setAttribute('x', right + labelW);
    b.fill.setAttribute('y', y - 2);
    b.trackW = trackW;
    b.w = -1;
    b.val.setAttribute('x', right + labelW + trackW + valW + 4);
    b.val.setAttribute('y', y);
    b.val.setAttribute('dominant-baseline', 'central');
    b.val.setAttribute('font-size', M.small);
  });
  const left = cl.x - M.nodeW / 2 - 10;
  const rtl = state.lang === 'ar';
  [['model', -7], ['lat', 8]].forEach(([k, dy]) => {
    const r = graph.readouts[k];
    // Right edge sits at `left`: that is "end" for LTR text and "start" for RTL text.
    r.t.setAttribute('direction', rtl ? 'rtl' : 'ltr');
    r.t.setAttribute('text-anchor', rtl ? 'start' : 'end');
    r.t.setAttribute('x', left);
    r.t.setAttribute('y', cl.y + dy);
    r.t.setAttribute('font-size', M.small);
  });
}

/* --------------------------------------------------------------------------
   8. ROUTE + TIMELINE FOR ONE CASE
   -------------------------------------------------------------------------- */
function buildRoute(seq, review) {
  const segs = [];
  const nodeD = [0];
  let acc = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const edge = graph.edges.get(`${seq[i]}>${seq[i + 1]}`);
    segs.push({ edge, start: acc, len: edge.len });
    acc += edge.len;
    nodeD.push(acc);
  }

  const T = CONFIG.timing;
  const keys = [{ t: 0, d: 0 }, { t: T.depart, d: 0 }];
  const dwells = [[0, T.depart]];          // [start, end] per node index
  let t = T.depart;
  for (let i = 1; i < seq.length; i++) {
    t += T.travel;
    keys.push({ t, d: nodeD[i] });
    if (i < seq.length - 1) {
      const id = seq[i];
      const dw = id === 'classifier' ? T.classify : id === 'gate' ? (review ? T.reviewHold : T.gateAuto) : T.work;
      dwells[i] = [t, t + dw];
      t += dw;
      keys.push({ t, d: nodeD[i] });
    }
  }
  return {
    seq, segs, nodeD, keys, dwells, review,
    classIdx: seq.indexOf('classifier'),
    gateIdx: seq.indexOf('gate'),
    departT: T.depart,
    arriveT: t,
    duration: Math.max(CONFIG.minCaseDuration, t + T.tail),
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

/* Point at distance d along the route, written into `out` (with its segment). */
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
   9. FX CANVAS — bloom, pulses, sparks, embers, dust (additive light)
   -------------------------------------------------------------------------- */
const fx = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0,
  sparks: [], rings: [], motes: [], sprites: new Map(), clock: 0,
  P0: { x: 0, y: 0, seg: null }, P1: { x: 0, y: 0, seg: null },
};

function initFx() {
  fx.canvas = $('fx');
  fx.ctx = fx.canvas.getContext('2d');
}

function resizeFx(w, h) {
  fx.dpr = Math.min(2, window.devicePixelRatio || 1);
  fx.w = w; fx.h = h;
  fx.canvas.width = Math.round(w * fx.dpr);
  fx.canvas.height = Math.round(h * fx.dpr);
  const want = reducedMotion ? 0 : Math.round(clamp((w * h) / 9000, 24, 60));
  while (fx.motes.length < want) {
    fx.motes.push({ x: rand(0, w), y: rand(0, h), vx: rand(-2, 2), vy: rand(-8, -2), a: rand(0.06, 0.3), ph: rand(0, TAU) });
  }
  fx.motes.length = want;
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
  grad.addColorStop(0.2, `rgba(${r},${g},${b},0.55)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.14)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = grad;
  c.fillRect(0, 0, 64, 64);
  fx.sprites.set(color, spr);
  return spr;
}

/* Sparks shooting out of a node's border, plus an expanding outline ring. */
function burst(id, color, count, power) {
  if (reducedMotion || !graph.M) return;
  const { x, y } = graph.P[id];
  const W = graph.M.nodeW, H = graph.M.nodeH;
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU);
    const ca = Math.cos(a), sa = Math.sin(a);
    const r = Math.min((W / 2) / (Math.abs(ca) || 1e-6), (H / 2) / (Math.abs(sa) || 1e-6));
    const v = power * rand(40, 160);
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

/* Short electrical flicker for the first ~0.3 s after a node activates. */
const FLICKER = [1, 0.25, 1, 0.5, 1, 0.75, 1];
function flickerAt(t) {
  if (t >= 0.3) return 1;
  return FLICKER[Math.min(FLICKER.length - 1, Math.floor((t / 0.3) * FLICKER.length))];
}

function drawFx(dt) {
  const ctx = fx.ctx;
  const M = graph.M;
  if (!fx.w || !M) return;
  fx.clock += dt;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
  ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Dust motes drifting upward
  ctx.fillStyle = '#9fc2ff';
  fx.motes.forEach((m) => {
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.y < -10) { m.y = fx.h + 10; m.x = rand(0, fx.w); }
    if (m.x < -10) m.x = fx.w + 10; else if (m.x > fx.w + 10) m.x = -10;
    ctx.globalAlpha = m.a * (0.55 + 0.45 * Math.sin(fx.clock * 1.3 + m.ph));
    ctx.fillRect(m.x, m.y, 1.3, 1.3);
  });

  // Bloom behind active nodes (the canvas sits under the node layer)
  const caseColor = CASES[state.index].color;
  const ease = 1 - Math.pow(0.002, dt);
  Object.values(graph.nodes).forEach((n) => {
    n.glow += (n.glowTarget - n.glow) * ease;
    n.flickT += dt;
    if (n.glow < 0.01) return;
    const p = graph.P[n.id];
    const a = n.glow * flickerAt(n.flickT);
    const bw = M.nodeW * 2.1, bh = M.nodeH * 4;
    ctx.globalAlpha = 0.5 * a;
    ctx.drawImage(glowSprite(n.glowRed ? FAIL_COLOR : caseColor), p.x - bw / 2, p.y - bh / 2, bw, bh);
  });

  drawPulses(ctx);

  // Embers rising off the gate while a case waits for review
  const gate = graph.nodes.gate;
  if (gate.g.classList.contains('holding') && !reducedMotion && Math.random() < dt * 40) {
    const life = rand(0.6, 1.1);
    const gp = graph.P.gate;
    fx.sparks.push({
      x: gp.x + rand(-M.nodeW / 2 + 6, M.nodeW / 2 - 6), y: gp.y - M.nodeH / 2,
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
    ctx.globalAlpha = p.life / p.max;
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
    chamferPath(ctx, r.x, r.y, M.nodeW + q * 26, M.nodeH + q * 22, M.chamfer + q * 3);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* Comet-like light packets with a fading trail. The trail length follows
   speed, so packets stretch while travelling and sink into a working node. */
const PACKET_ALPHA = [1, 0.55, 0.3];
function drawPulses(ctx) {
  const route = state.route;
  if (!route) return;
  const color = CASES[state.index].color;
  const P0 = fx.P0, P1 = fx.P1;
  const gateD = route.gateIdx >= 0 ? route.nodeD[route.gateIdx] : Infinity;

  for (let k = 0; k < CONFIG.packets; k++) {
    const tk = state.t - k * CONFIG.packetGap;
    if (tk < route.departT) continue;
    const since = tk - route.arriveT;
    let a = (since > 0 ? clamp(1 - since / 0.3, 0, 1) : 1) * (PACKET_ALPHA[k] ?? 0.25);
    if (a <= 0) continue;

    const d = distAt(route, tk);
    const vel = (d - distAt(route, tk - 0.05)) / 0.05;
    if (vel < 6 && since <= 0) a *= 0.35;               // resting inside a node
    const L = clamp(vel * 0.24, 3, 110);
    const col = route.review && d >= gateD + 0.5 ? FAIL_COLOR : color;

    // Trail: short segments, thicker and brighter toward the head
    ctx.strokeStyle = col;
    const steps = 16;
    sampleRoute(route, Math.max(0, d - L), P0);
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      sampleRoute(route, Math.max(0, d - L + L * f), P1);
      if (P0.seg === P1.seg) {              // never draw across a node
        ctx.globalAlpha = a * f * f * 0.95;
        ctx.lineWidth = 0.4 + 3 * f;
        ctx.beginPath();
        ctx.moveTo(P0.x, P0.y);
        ctx.lineTo(P1.x, P1.y);
        ctx.stroke();
      }
      P0.x = P1.x; P0.y = P1.y; P0.seg = P1.seg;
    }

    // Head: coloured bloom + white-hot core
    sampleRoute(route, d, P1);
    const size = k === 0 ? 42 : 28;
    ctx.globalAlpha = a;
    ctx.drawImage(glowSprite(col), P1.x - size / 2, P1.y - size / 2, size, size);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(P1.x, P1.y, k === 0 ? 2.4 : 1.6, 0, TAU);
    ctx.fill();
  }
}

/* --------------------------------------------------------------------------
   10. CASE LIFECYCLE
   -------------------------------------------------------------------------- */
function startCase(index, opts = {}) {
  if (opts.auto && index === 0) state.loop += 1;

  state.index = index;
  state.t = opts.boot ? -CONFIG.bootDelay : 0;
  state.reached = -1;
  state.locked = false;
  state.approved = false;

  const c = CASES[index];
  // Confidence first; everything else (tag, route) is derived from it.
  state.conf = isReviewCase(index) ? rand(...CONFIG.reviewRange) : rand(...CONFIG.passRange);
  state.review = state.conf < CONFIG.passThreshold;
  const seq = state.review ? reviewPath(c.path) : c.path.slice();

  state.prevLatency = state.latency || CONFIG.latencyRange[0];
  state.latency = Math.round(rand(...CONFIG.latencyRange));
  state.cost = Math.max(0.2, CONFIG.costBase + (seq.length - 5.5) * 0.025 + (state.review ? 0.03 : 0) + rand(-0.02, 0.02));
  state.delta = Math.round(rand(...CONFIG.deltaRange));

  // Classifier probabilities: winner = confidence, the rest split the remainder.
  const winner = seq.find((id) => BRANCHES.includes(id)) || 'draft';
  const rest = BRANCHES.filter((b) => b !== winner);
  const split = rand(0.35, 0.65);
  state.probs = { [winner]: state.conf, [rest[0]]: (1 - state.conf) * split, [rest[1]]: (1 - state.conf) * (1 - split) };
  state.winner = winner;

  // Counter: ramps from 0 on load, then eases on from whatever is on screen.
  const from = state.totalShown >= 0 ? state.totalShown : 0;
  state.totalTo = (opts.boot ? CONFIG.startTotal : state.totalTo) + state.delta;
  state.ramp = opts.boot
    ? { from: 0, to: state.totalTo, start: -CONFIG.bootDelay + 0.2, dur: 3.4 }
    : { from, to: state.totalTo, start: 0.25, dur: 2.3 };

  html.style.setProperty('--accent', c.color);
  ui.app.classList.remove('alert');
  setSys('nominal');

  // Graph reset (lit edges fade out through CSS)
  graph.edges.forEach((e) => {
    e.on = false; e.full = false;
    e.g.classList.remove('on', 'full', 'review');
    e.lg.classList.remove('show', 'review');
  });
  Object.values(graph.nodes).forEach((n) => {
    n.g.classList.remove('lit', 'auto', 'review', 'busy', 'holding', 'prog-done');
    n.prog.setAttribute('width', 0);
    n.progW = 0;
    n.glowTarget = 0;
    setSub(n.id, null);
  });
  Object.values(graph.bars).forEach((b) => {
    b.g.classList.remove('win', 'fail', 'active');
    b.fill.setAttribute('width', 0); b.w = 0;
    b.val.textContent = '0.00'; b.txt = '0.00';
  });
  graph.readouts.model.t.classList.remove('show');
  graph.readouts.lat.t.classList.remove('show');

  // Stats: clear the old tag immediately so it can never show next to a new value.
  setTag(null);
  ui.conf.textContent = '—';
  state.confShown = '';
  state.gaugeShown = -1;
  ui.gauge.classList.remove('pass', 'fail');
  setGauge(0.5);

  state.route = buildRoute(seq, state.review);

  // Case card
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
    s.fill.style.transform = '';
  });

  state.dirty = true;
}

function setSys(key) {
  ui.sys.classList.toggle('alert', key === 'alert');
  ui.sysLabel.dataset.key = key;
  ui.sysLabel.textContent = tr(key);
}

/* Tag is always derived from a confidence value (or hidden / scoring). */
function setTag(mode) {
  ui.tag.dataset.key = mode || '';
  if (!mode) { ui.tag.className = 'tag'; ui.tag.textContent = ''; return; }
  ui.tag.textContent = tr(mode);
  ui.tag.className = `tag show ${mode}`;
}
const tagFor = (conf) => (conf < CONFIG.passThreshold ? 'fail' : 'pass');

function activate(n, red) {
  n.glowTarget = 1;
  n.glowRed = !!red;
  n.flickT = 0;
  if (!reducedMotion && n.g.animate) {
    n.g.animate(
      [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }, { opacity: 0.8 }, { opacity: 1 }],
      { duration: 320, easing: 'steps(1, end)' }
    );
  }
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
      setSys('alert');
      glitchTitle();
      activate(node, true);
      burst('gate', FAIL_COLOR, 28, 1.2);
    } else {
      node.g.classList.add('auto');
      setSub('gate', 'gateAuto');
      node.glowTarget = 0.35;
      node.glowRed = false;
      node.flickT = 0;
      burst('gate', color, 8, 0.6);
    }
  } else {
    node.g.classList.add('lit');
    activate(node, false);
    burst(id, color, id === 'output' ? 32 : 16, id === 'output' ? 1.3 : 0.9);
  }

  if (id === 'classifier') {
    graph.readouts.model.v.textContent = `\u00a0${CONFIG.model}`;
    graph.readouts.lat.v.textContent = `\u00a0${state.latency}ms`;
    graph.readouts.model.t.classList.add('show');
    graph.readouts.lat.t.classList.add('show');
    Object.values(graph.bars).forEach((b) => b.g.classList.add('active'));
    state.latT0 = state.t;
    ui.cost.textContent = money(state.cost);
    bump(ui.cost);
    setTag('scoring');
  }

  if (id === 'output') {
    setSub('output', route.review ? 'outEscalated' : 'outSent');
    ui.segs[state.index].seg.classList.add('done');
    ui.segs[state.index].fill.style.transform = '';
    pushHistory(state.deltaHist, state.delta);
    pushHistory(state.latencyHist, state.latency);
    pushHistory(state.costHist, state.cost);
    drawSpark(ui.sparkDelta, state.deltaHist);
    drawSpark(ui.sparkLatency, state.latencyHist);
    ui.costAvg.textContent = money(state.costHist.reduce((s, v) => s + v, 0) / state.costHist.length);
    state.log.unshift({ n: state.index + 1, index: state.index, seq: route.seq, review: route.review, conf: state.conf, latency: state.latency, time: new Date() });
    state.log.length = Math.min(state.log.length, CONFIG.logSize);
    renderLog(true);
  }
}

/* The classifier commits at the end of its "thinking" window. */
function onLock() {
  const route = state.route;
  const bar = graph.bars[state.winner];
  bar.g.classList.add('win');
  bar.g.classList.toggle('fail', route.review);

  const mode = tagFor(state.conf);
  setTag(mode);
  ui.gauge.classList.add(mode);
  setGauge(state.conf);
  ui.conf.textContent = state.conf.toFixed(2);
  state.confShown = ui.conf.textContent;

  pushHistory(state.confHist, state.conf);
  drawConfSpark();

  ui.routeLabel.dataset.key = '';
  renderRouteLabel();
}

function onApprove() {
  const gate = graph.nodes.gate;
  gate.g.classList.remove('holding');
  setSub('gate', 'gateApproved');
  const e = graph.edges.get(`gate>${state.route.seq[state.route.gateIdx + 1]}`);
  if (e) e.g.classList.add('review');
  burst('gate', '#ffffff', 10, 0.7);
}

function pushHistory(arr, v) {
  arr.push(v);
  if (arr.length > CONFIG.historySize) arr.shift();
}

function bump(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
  setTimeout(() => el.classList.remove('bump'), 450);
}

/* --------------------------------------------------------------------------
   11. PER-FRAME UPDATE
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
  if (!graph.M) return;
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
  if (!state.locked && route.classIdx >= 0 && t >= route.dwells[route.classIdx][1]) { state.locked = true; onLock(); }
  if (route.review && !state.approved && route.gateIdx >= 0 && t >= route.dwells[route.gateIdx][1]) { state.approved = true; onApprove(); }

  renderNodeWork(t);
  renderEdges(head);
  renderClassifier(t);
  renderCounters(t);
  drawFx(dt);
}

/* Processing bar, blinking LED and the gate's scan beam. */
function renderNodeWork(t) {
  const route = state.route;
  const M = graph.M;
  for (let i = 0; i < route.seq.length - 1; i++) {
    if (state.reached < i) break;
    const n = graph.nodes[route.seq[i]];
    const [t0, t1] = route.dwells[i];
    const p = clamp((t - t0) / (t1 - t0), 0, 1);
    const w = Math.round(n.progMax * p * 10) / 10;
    if (w !== n.progW) { n.progW = w; n.prog.setAttribute('width', w); }
    const busy = t >= t0 && t < t1;
    if (busy !== n.g.classList.contains('busy')) n.g.classList.toggle('busy', busy);
    if (p >= 1 && !n.g.classList.contains('prog-done')) n.g.classList.add('prog-done');

    if (n.beam && route.review && busy) {
      const sweep = ((t - t0) / 0.45) % 1;                 // two sweeps over the hold
      n.beam.setAttribute('x', -M.nodeW / 2 - 44 + sweep * (M.nodeW + 44));
    }
  }
}

/* Draw the lit part of each connector on the route up to the lead pulse. */
function renderEdges(head) {
  state.route.segs.forEach((s) => {
    const p = clamp((head - s.start) / s.len, 0, 1);
    const e = s.edge;
    if (p === 0 && !e.on) return;            // leave last case's line fading out
    const offset = (1 - p) * e.dash;
    if (Math.abs(offset - e.offset) > 0.05) {
      e.offset = offset;
      e.paths.glow.style.strokeDashoffset = offset;
      e.paths.core.style.strokeDashoffset = offset;
    }
    if (p > 0 && !e.on) {
      e.on = true;
      e.g.classList.add('on');
      e.lg.classList.add('show');
      e.lg.classList.toggle('review', e.to === 'gate' || (state.route.review && e.from === 'gate'));
    }
    if (p >= 1 && !e.full) { e.full = true; e.g.classList.add('full'); }
  });
}

/* Probability bars "argue" while the classifier thinks, then settle. */
function renderClassifier(t) {
  const route = state.route;
  const ci = route.classIdx;
  if (ci < 0 || state.reached < ci) return;
  const [t0, t1] = route.dwells[ci];
  const q = easeOut(clamp((t - t0) / (t1 - t0), 0, 1));
  BRANCHES.forEach((id, r) => {
    const b = graph.bars[id];
    const noise = 0.33 + 0.26 * Math.sin(t * 21 + r * 2.1) * Math.cos(t * 13 + r);
    const v = clamp(lerp(noise, state.probs[id], q), 0, 1);
    const w = Math.round(b.trackW * v * 10) / 10;
    if (w !== b.w) { b.w = w; b.fill.setAttribute('width', w); }
    const txt = v.toFixed(2);
    if (txt !== b.txt) { b.txt = txt; b.val.textContent = txt; }
  });

  // Confidence counts up while scoring; the tag only appears once it is locked.
  if (!state.locked) {
    const conf = 0.5 + (state.conf - 0.5) * q;
    setGauge(conf);
    const shown = conf.toFixed(2);
    if (shown !== state.confShown) { state.confShown = shown; ui.conf.textContent = shown; }
  }

  // Latency rolls to its new value.
  const lq = easeOut(clamp((t - (state.latT0 ?? t0)) / 0.35, 0, 1));
  const lat = Math.round(lerp(state.prevLatency, state.latency, lq));
  if (lat !== state.latShown) { state.latShown = lat; ui.latency.textContent = String(lat); }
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
  const R = state.ramp;
  const p = easeOut(clamp((t - R.start) / R.dur, 0, 1));
  const v = R.from + (R.to - R.from) * p;
  if (v !== state.totalShown) {
    state.totalShown = v;
    setOdometer(v);
    const vi = Math.round(v);
    if (vi !== state.totalInt) { state.totalInt = vi; ui.totalText.textContent = fmtInt(vi); }
  }
  const dp = easeOut(clamp((t - 0.25) / 2.3, 0, 1));
  const delta = Math.round(state.delta * dp);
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

/* Small area sparkline (96×22 viewBox, stretched). */
function drawSpark(svg, values) {
  const line = svg.querySelector('.spark-line');
  const area = svg.querySelector('.spark-area');
  const dot = svg.querySelector('.spark-dot');
  if (values.length < 2) return;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const step = 96 / (CONFIG.historySize - 1);
  const x0 = 96 - step * (values.length - 1);
  const pts = values.map((val, i) => [x0 + i * step, 19 - ((val - lo) / span) * 16]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  line.setAttribute('d', d);
  area.setAttribute('d', `${d}L96 22L${x0.toFixed(1)} 22Z`);
  const last = pts[pts.length - 1];
  dot.setAttribute('cx', last[0].toFixed(1));
  dot.setAttribute('cy', last[1].toFixed(1));
}

/* Last 12 confidences, drawn at real pixel size (round dots), threshold dashed. */
function drawConfSpark() {
  const svg = ui.sparkConf;
  const w = svg.clientWidth, h = svg.clientHeight;
  if (!w || !h) return;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const lo = 0.6, hi = 1.0;
  const y = (v) => (h - 4) - ((clamp(v, lo, hi) - lo) / (hi - lo)) * (h - 8);
  const thr = $('confThreshold');
  thr.setAttribute('x1', 0); thr.setAttribute('x2', w);
  thr.setAttribute('y1', y(CONFIG.passThreshold)); thr.setAttribute('y2', y(CONFIG.passThreshold));
  const vals = state.confHist;
  const step = (w - 8) / (CONFIG.historySize - 1);
  const x0 = w - 4 - step * (vals.length - 1);
  const pts = vals.map((v, i) => [x0 + i * step, y(v)]);
  $('confLine').setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(''));
  const dots = $('confDots');
  dots.textContent = '';
  pts.forEach((p, i) => {
    const cls = `conf-dot${vals[i] < CONFIG.passThreshold ? ' fail' : ''}${i === pts.length - 1 ? ' last' : ''}`;
    svgEl('circle', { class: cls, cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: i === pts.length - 1 ? 3 : 2.2 }, dots);
  });
}

/* --------------------------------------------------------------------------
   12. TEXT (language aware)
   -------------------------------------------------------------------------- */
function setSub(id, key) {
  const n = graph.nodes[id];
  n.subKey = key;
  n.sub.textContent = key ? tr(key) : NODE_TEXT[id][state.lang][1];
}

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

/* Route in the graph header: the middle of the path, e.g. CRM › DRAFT › NOTIFY. */
function routeText(seq) {
  return seq.filter((id) => id !== 'input' && id !== 'classifier' && id !== 'output')
    .map(nodeName).join(` ${tr('chain')} `);
}

function renderRouteLabel() {
  if (ui.routeLabel.dataset.key) { ui.routeLabel.textContent = tr(ui.routeLabel.dataset.key); return; }
  ui.routeLabel.textContent = routeText(state.route.seq);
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
    const res = el('span', `log-res ${entry.review ? 'fail' : 'pass'}`);
    res.append(el('span', null, `${tr(tagFor(entry.conf))} `), el('span', 'num', entry.conf.toFixed(2)));
    line.append(
      el('span', 'log-time num', entry.time.toTimeString().slice(0, 8)),
      el('span', 'log-num num', `#${pad2(entry.n)}`),
      swatch,
      el('span', 'log-text', `${c.title[state.lang] || c.title.en} ${tr('arrow')} ${routeText(entry.seq)}`),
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

  Object.values(graph.nodes).forEach((n) => {
    n.label.textContent = nodeName(n.id);
    setSub(n.id, n.subKey);
  });
  BRANCHES.forEach((id) => { graph.bars[id].label.textContent = tr(BAR_KEYS[id]); });
  graph.readouts.model.k.textContent = tr('model');
  graph.readouts.lat.k.textContent = tr('lat');
  ui.sysLabel.textContent = tr(ui.sysLabel.dataset.key || 'nominal');
  if (ui.tag.dataset.key) ui.tag.textContent = tr(ui.tag.dataset.key);
  ui.segs.forEach((s, i) => { s.seg.title = `${pad2(i + 1)} · ${CASES[i].title[state.lang] || CASES[i].title.en}`; });

  if (graph.M) { layoutNodes(); layoutLabels(); layoutReadouts(); }
  renderCaseText(false);
  renderRouteLabel();
  renderLog(false);
  renderPlayState();
  state.dirty = true;
}

/* --------------------------------------------------------------------------
   13. CONTROLS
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
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && !e.target.closest?.('a')) e.preventDefault(); });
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

  // Relayout the graph whenever its panel changes size.
  const stage = $('stage');
  if (window.ResizeObserver) {
    new ResizeObserver(() => layoutGraph()).observe(stage);
    new ResizeObserver(() => drawConfSpark()).observe(ui.sparkConf);
  } else {
    window.addEventListener('resize', () => { layoutGraph(); drawConfSpark(); });
  }
}

/* Odometer: reels for every digit (+1 spare); leading reels collapse. */
function buildOdometer() {
  const box = $('odometer');
  ui.reels = [];
  ui.commas = [];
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
    if (isReviewCase(i)) seg.classList.add('review');
    seg.style.setProperty('--seg-color', isReviewCase(i) ? FAIL_COLOR : c.color);
    const fill = document.createElement('i');
    fill.className = 'seg-fill';
    seg.appendChild(fill);
    seg.addEventListener('click', () => startCase(i));
    box.appendChild(seg);
    return { seg, fill };
  });
}

/* --------------------------------------------------------------------------
   14. INIT
   -------------------------------------------------------------------------- */
function init() {
  Object.assign(ui, {
    app: $('app'),
    caseNum: $('caseNum'), loopNum: $('loopNum'), caseTitle: $('caseTitle'), caseDetail: $('caseDetail'), source: $('source'),
    totalText: $('totalText'), delta: $('delta'),
    latency: $('latency'), cost: $('cost'), costAvg: $('costAvg'), conf: $('conf'), tag: $('tag'),
    gauge: $('gauge'), gaugeFill: $('gaugeFill'), gaugeNeedle: $('gaugeNeedle'),
    sparkLatency: $('sparkLatency'), sparkDelta: $('sparkDelta'), sparkConf: $('sparkConf'),
    routeLabel: $('routeLabel'), liveLabel: $('liveLabel'), sys: $('sys'), sysLabel: $('sysLabel'),
    log: $('log'), playLabel: $('playLabel'), speedLabel: $('speedLabel'),
  });

  $('caseTotal').textContent = pad2(CASES.length);

  buildEdges();
  buildNodes();
  buildReadouts();
  buildOdometer();
  buildGaugeTicks();
  buildTimeline();
  initFx();

  // Warm start: give the sparklines some history so they read as live immediately.
  for (let i = 0; i < 9; i++) {
    pushHistory(state.latencyHist, Math.round(rand(...CONFIG.latencyRange)));
    pushHistory(state.deltaHist, Math.round(rand(...CONFIG.deltaRange)));
    pushHistory(state.costHist, CONFIG.costBase + rand(-0.04, 0.04));
    pushHistory(state.confHist, i === 3 ? rand(...CONFIG.reviewRange) : rand(...CONFIG.passRange));
  }
  ui.costAvg.textContent = money(state.costHist.reduce((s, v) => s + v, 0) / state.costHist.length);

  state.lang = store.get('wensh-lang') === 'ar' ? 'ar' : 'en';
  layoutGraph();
  startCase(0, { boot: true });
  applyLang(state.lang);
  renderCaseText(true);                 // applyLang set the title directly; replay the intro effect
  drawSpark(ui.sparkLatency, state.latencyHist);
  drawSpark(ui.sparkDelta, state.deltaHist);
  drawConfSpark();
  bindControls();

  // End the boot sequence once the intro animations are done.
  setTimeout(() => html.classList.remove('boot'), 2000);

  requestAnimationFrame((now) => { lastNow = now; requestAnimationFrame(frame); });
}

init();
