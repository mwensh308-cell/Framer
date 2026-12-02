/* ==========================================================================
   WENSH DASHBOARD — decision pipeline visualisation
   Plain vanilla JS, no build step. Open index.html directly in a browser.
   ========================================================================== */
'use strict';

/* --------------------------------------------------------------------------
   1. CASE DATA — edit freely.
   Each case needs:
     title  : { en, ar }  big label in the top bar
     detail : { en, ar }  one-line sample of the incoming item
     route  : 'draft' | 'book' | 'quarantine'   which branch the classifier picks
     color  : any CSS colour; the dashboard glows in it while the case runs
   Every 6th case (see CONFIG.reviewEvery) drops to low confidence and is
   held at the Human gate, whatever its route.
   -------------------------------------------------------------------------- */
const CASES = [
  { title: { en: 'EMAIL TRIAGE',     ar: 'فرز البريد' },       detail: { en: 'Re: contract renewal, Q3 pricing',      ar: 'رد: تجديد العقد، أسعار الربع الثالث' },     route: 'draft',      color: '#22d3ee' },
  { title: { en: 'YOUTUBE COMMENT',  ar: 'تعليق يوتيوب' },     detail: { en: '"Is there a part 2 coming?"',           ar: '«هل سيصدر جزء ثانٍ؟»' },                    route: 'draft',      color: '#ff5ea8' },
  { title: { en: 'INBOUND LEAD',     ar: 'عميل محتمل وارد' },  detail: { en: 'Form: 40-seat team wants a demo',       ar: 'نموذج: فريق من 40 شخصًا يطلب عرضًا' },       route: 'book',       color: '#4ade80' },
  { title: { en: 'BROWSER AGENT',    ar: 'وكيل المتصفح' },     detail: { en: 'Agent wants to submit a payment form',  ar: 'الوكيل يريد إرسال نموذج دفع' },             route: 'quarantine', color: '#a78bfa' },
  { title: { en: 'X FEED POST',      ar: 'منشور على X' },      detail: { en: 'Mention: "who built this pipeline?"',   ar: 'إشارة: «من بنى هذا المسار؟»' },              route: 'draft',      color: '#60a5fa' },
  { title: { en: 'SUPPORT TICKET',   ar: 'تذكرة دعم' },        detail: { en: 'Account locked after 2FA reset',        ar: 'الحساب مقفل بعد إعادة ضبط التحقق الثنائي' }, route: 'draft',      color: '#fbbf24' },
  { title: { en: 'CALENDAR REQUEST', ar: 'طلب موعد' },         detail: { en: '"Can we sync Thursday at 3pm?"',        ar: '«هل نلتقي الخميس الساعة 3؟»' },              route: 'book',       color: '#2dd4bf' },
  { title: { en: 'INVOICE DISPUTE',  ar: 'نزاع فاتورة' },      detail: { en: 'Customer charged twice for March',      ar: 'العميل دفع مرتين عن شهر مارس' },            route: 'quarantine', color: '#fb923c' },
  { title: { en: 'DISCORD DM',       ar: 'رسالة ديسكورد' },    detail: { en: 'Collab request from a creator',         ar: 'طلب تعاون من صانع محتوى' },                 route: 'draft',      color: '#818cf8' },
  { title: { en: 'PHISHING ATTEMPT', ar: 'محاولة تصيّد' },     detail: { en: '"Verify your wallet within 24h"',       ar: '«تحقق من محفظتك خلال 24 ساعة»' },           route: 'quarantine', color: '#e879f9' },
  { title: { en: 'PARTNER INTRO',    ar: 'تعريف بشريك' },      detail: { en: 'Warm intro from an investor',           ar: 'تعريف من أحد المستثمرين' },                  route: 'book',       color: '#34d399' },
  { title: { en: 'REFUND REQUEST',   ar: 'طلب استرداد' },      detail: { en: 'Annual plan, day 41 of a 30-day window', ar: 'خطة سنوية، اليوم 41 من مهلة 30 يومًا' },     route: 'draft',      color: '#facc15' },
];

/* Node labels: [title, sub-label] per language. */
const NODE_TEXT = {
  input:      { en: ['INPUT', 'ingest · normalize'],     ar: ['المدخلات', 'استقبال · تهيئة'] },
  classifier: { en: ['CLASSIFIER', 'intent · risk'],     ar: ['المصنِّف', 'النية · المخاطر'] },
  draft:      { en: ['DRAFT REPLY', 'llm · compose'],    ar: ['مسودة رد', 'صياغة الرد'] },
  book:       { en: ['BOOK CALL', 'calendar · api'],     ar: ['حجز مكالمة', 'التقويم'] },
  quarantine: { en: ['QUARANTINE', 'sandbox · hold'],    ar: ['العزل', 'بيئة معزولة'] },
  gate:       { en: ['HUMAN GATE', 'standby'],           ar: ['البوابة البشرية', 'في الانتظار'] },
  output:     { en: ['OUTPUT', 'dispatch'],              ar: ['المخرجات', 'الإرسال'] },
};

/* Interface strings. Keys match data-i18n attributes in index.html. */
const UI_TEXT = {
  en: {
    appTitle: 'DECISION PIPELINE', case: 'case', total: 'total decisions', thisCase: 'this case',
    latency: 'latency', cost: 'cost / case', confidence: 'confidence',
    pass: 'PASS', fail: 'FAIL · REVIEW', live: 'live', paused: 'paused',
    route: 'route', classifying: 'classifying…', play: 'play', pause: 'pause', next: 'next', speed: 'speed',
    gateAuto: 'auto-pass', gateReview: 'human review', gateApproved: 'approved',
    outSent: 'sent', outEscalated: 'sent · reviewed', logEmpty: '> awaiting first decision…', arrow: '→',
  },
  ar: {
    appTitle: 'مسار القرارات', case: 'حالة', total: 'إجمالي القرارات', thisCase: 'هذه الحالة',
    latency: 'زمن الاستجابة', cost: 'التكلفة / حالة', confidence: 'الثقة',
    pass: 'ناجح', fail: 'فشل · مراجعة', live: 'مباشر', paused: 'متوقف',
    route: 'المسار', classifying: 'جارٍ التصنيف…', play: 'تشغيل', pause: 'إيقاف', next: 'التالي', speed: 'السرعة',
    gateAuto: 'تمرير تلقائي', gateReview: 'مراجعة بشرية', gateApproved: 'تمت الموافقة',
    outSent: 'تم الإرسال', outEscalated: 'أُرسل بعد المراجعة', logEmpty: '> بانتظار أول قرار…', arrow: '←',
  },
};

/* --------------------------------------------------------------------------
   2. CONFIG — timing and number ranges.
   -------------------------------------------------------------------------- */
const CONFIG = {
  caseDuration: 3.0,           // seconds per case at 1×
  reviewEvery: 6,              // every Nth case goes to the Human gate
  passRange: [0.80, 0.99],     // normal confidence
  reviewRange: [0.70, 0.72],   // low confidence (≈ 0.71)
  latencyBase: 256,            // ms, shown with a few ms of jitter
  latencyJitter: 6,
  costPerCase: 0.42,
  startTotal: 184320,          // where the big counter starts
  deltaRange: [38, 164],       // decisions added per case
  speeds: [1, 2, 0.5],         // speed button cycles through these
  timing: {
    depart: 0.3,               // pulse leaves Input
    travel: 0.46,              // time per edge
    dwell: 0.12,               // pause inside each node
    reviewHold: 0.6,           // extra hold at the Human gate on review cases
  },
  packets: 3,                  // light pulses per case
  packetGap: 0.09,             // seconds between pulses
  trailDots: 7,
  trailSpacing: 6,             // svg units between trail dots
  logSize: 3,
};

/* --------------------------------------------------------------------------
   3. GRAPH LAYOUT (SVG viewBox is 600 × 430)
   -------------------------------------------------------------------------- */
const NODE_W = 156;
const NODE_H = 46;
const LAYOUT = {
  input:      { x: 300, y: 30 },
  classifier: { x: 300, y: 118 },
  draft:      { x: 100, y: 214 },
  book:       { x: 300, y: 214 },
  quarantine: { x: 500, y: 214 },
  gate:       { x: 300, y: 310 },
  output:     { x: 300, y: 398 },
};
const EDGES = [
  ['input', 'classifier'],
  ['classifier', 'draft'], ['classifier', 'book'], ['classifier', 'quarantine'],
  ['draft', 'gate'], ['book', 'gate'], ['quarantine', 'gate'],
  ['gate', 'output'],
];

/* --------------------------------------------------------------------------
   4. HELPERS
   -------------------------------------------------------------------------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pad2 = (n) => String(n).padStart(2, '0');
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);

function svgEl(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(node);
  return node;
}

/* Translate a UI key in the current language. */
const tr = (key) => UI_TEXT[state.lang][key] ?? UI_TEXT.en[key] ?? key;

/* localStorage can throw (private mode, blocked storage), so guard it. */
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } },
};

/* --------------------------------------------------------------------------
   5. STATE
   -------------------------------------------------------------------------- */
const state = {
  lang: 'en',
  playing: true,
  speedIdx: 0,
  index: 0,            // 0-based index into CASES
  t: 0,                // seconds into the current case (simulation time)
  route: null,         // geometry + timeline for the current case
  reached: -1,         // last route node the lead pulse has reached
  conf: 0, review: false, latency: 0, delta: 0,
  classifyT: null,     // time the classifier fired (drives the confidence count-up)
  approved: false,
  totalFrom: CONFIG.startTotal,
  totalTo: CONFIG.startTotal,
  totalShown: -1, deltaShown: -1, confShown: '',
  log: [],
  dirty: true,         // forces one render while paused
};

const graph = { nodes: {}, edges: {}, packets: [], chips: {} };
const html = document.documentElement;
const ui = {};

/* --------------------------------------------------------------------------
   6. BUILD THE SVG GRAPH
   -------------------------------------------------------------------------- */
function buildGraph() {
  const edgesLayer = $('edges');
  const nodesLayer = $('nodes');
  const pulsesLayer = $('pulses');

  // Edges: curved cubic connector from the bottom port to the top port.
  EDGES.forEach(([from, to]) => {
    const a = LAYOUT[from], b = LAYOUT[to];
    const x1 = a.x, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y - NODE_H / 2;
    const c = (y2 - y1) * 0.6;
    const d = `M${x1} ${y1} C${x1} ${y1 + c} ${x2} ${y2 - c} ${x2} ${y2}`;

    const g = svgEl('g', { class: 'edge' }, edgesLayer);
    svgEl('path', { d, class: 'edge-base' }, g);
    svgEl('path', { d, class: 'edge-flow' }, g);
    const glow = svgEl('path', { d, class: 'edge-glow' }, g);
    const core = svgEl('path', { d, class: 'edge-active' }, g);

    const len = core.getTotalLength();
    const dash = len + 1;
    [glow, core].forEach((p) => {
      p.style.strokeDasharray = `${dash} ${dash}`;
      p.style.strokeDashoffset = dash;
    });
    graph.edges[`${from}>${to}`] = { g, glow, core, len, dash, offset: dash, on: false };
  });

  // Nodes
  Object.keys(LAYOUT).forEach((id, i) => {
    const { x, y } = LAYOUT[id];
    const w = NODE_W, h = NODE_H;
    const g = svgEl('g', { class: 'node', transform: `translate(${x} ${y})` }, nodesLayer);
    svgEl('rect', { class: 'node-halo', x: -w / 2, y: -h / 2, width: w, height: h, rx: 12, filter: 'url(#bloom)' }, g);
    svgEl('rect', { class: 'node-body', x: -w / 2, y: -h / 2, width: w, height: h, rx: 9 }, g);
    svgEl('rect', { class: 'node-bar', x: -w / 2 + 8, y: -h / 2 + 12, width: 2, height: h - 24, rx: 1 }, g);
    const ring = svgEl('rect', { class: 'node-ring', x: -w / 2, y: -h / 2, width: w, height: h, rx: 9 }, g);
    if (id !== 'input') svgEl('circle', { class: 'port', cx: 0, cy: -h / 2, r: 3 }, g);
    if (id !== 'output') svgEl('circle', { class: 'port', cx: 0, cy: h / 2, r: 3 }, g);
    svgEl('text', { class: 'node-idx', x: w / 2 - 8, y: -h / 2 + 11 }, g).textContent = `N${pad2(i + 1)}`;
    const label = svgEl('text', { class: 'node-label', x: 0, y: -1 }, g);
    const sub = svgEl('text', { class: 'node-sub', x: 0, y: 13 }, g);
    graph.nodes[id] = { g, ring, label, sub, subKey: null };
  });

  // Readouts beside the classifier: confidence on the right, latency on the left.
  const cl = LAYOUT.classifier;
  graph.chips.score = svgEl('text', { class: 'chip', x: cl.x + NODE_W / 2 + 14, y: cl.y + 4 }, nodesLayer);
  graph.chips.latency = svgEl('text', { class: 'chip', x: cl.x - NODE_W / 2 - 14, y: cl.y + 4, 'text-anchor': 'end' }, nodesLayer);

  // Light packets: a bright core, a soft halo and a fading trail.
  for (let k = 0; k < CONFIG.packets; k++) {
    const g = svgEl('g', { class: 'packet', opacity: 0 }, pulsesLayer);
    const trail = [];
    for (let j = 0; j < CONFIG.trailDots; j++) {
      const f = 1 - j / CONFIG.trailDots;
      trail.push(svgEl('circle', { class: 'trail', r: (0.6 + 2.2 * f).toFixed(2), opacity: (0.85 * f).toFixed(2) }, g));
    }
    const halo = svgEl('circle', { class: 'p-halo', r: 12 }, g);
    const core = svgEl('circle', { class: 'p-core', r: 2.6 }, g);
    graph.packets.push({ g, trail, halo, core, alpha: -1, red: false });
  }
}

/* Builds the route (edges + per-node distances) and its timeline for one case. */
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

  // Keyframes of (time, distance). The pulse eases along each edge and rests in each node.
  const T = CONFIG.timing;
  const keys = [{ t: 0, d: 0 }];
  let t = T.depart;
  keys.push({ t, d: 0 });
  for (let i = 1; i < seq.length; i++) {
    t += T.travel;
    keys.push({ t, d: nodeD[i] });
    if (i < seq.length - 1) {
      t += seq[i] === 'gate' && review ? T.reviewHold : T.dwell;
      keys.push({ t, d: nodeD[i] });
    }
  }

  return {
    seq, segs, nodeD, keys, review,
    departT: T.depart,
    arriveT: t,
    total: acc,
    duration: CONFIG.caseDuration + (review ? T.reviewHold : 0),
  };
}

/* Distance travelled along the route at time t. */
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

/* Point on the route at distance d. */
function pointAt(route, d) {
  const segs = route.segs;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (d <= s.start + s.len || i === segs.length - 1) {
      return s.edge.core.getPointAtLength(clamp(d - s.start, 0, s.len));
    }
  }
  return { x: 0, y: 0 };
}

/* --------------------------------------------------------------------------
   7. CASE LIFECYCLE
   -------------------------------------------------------------------------- */
function startCase(index) {
  if (index === 0) ui.dots.forEach((dot) => dot.classList.remove('done'));

  state.index = index;
  state.t = 0;
  state.reached = -1;
  state.classifyT = null;
  state.approved = false;

  const c = CASES[index];
  state.review = (index + 1) % CONFIG.reviewEvery === 0;
  state.conf = state.review ? rand(...CONFIG.reviewRange) : rand(...CONFIG.passRange);
  state.latency = Math.round(CONFIG.latencyBase + rand(-CONFIG.latencyJitter, CONFIG.latencyJitter));
  state.delta = Math.round(rand(...CONFIG.deltaRange));

  // Counter: continue from whatever is on screen to the new target.
  state.totalFrom = state.totalShown >= 0 ? state.totalShown : state.totalTo;
  state.totalTo += state.delta;

  // Case colour fades in via the transition on --accent.
  html.style.setProperty('--accent', c.color);
  ui.app.classList.remove('alert');

  // Reset the graph. Lit edges fade out through CSS.
  Object.values(graph.edges).forEach((e) => {
    e.on = false;
    e.g.classList.remove('on', 'review');
  });
  Object.entries(graph.nodes).forEach(([id, n]) => {
    n.g.classList.remove('lit', 'auto', 'review', 'approved');
    setSub(id, null);
  });
  graph.chips.score.classList.remove('show', 'fail');
  graph.chips.latency.classList.remove('show');
  graph.packets.forEach((p) => { p.g.classList.remove('red'); p.red = false; });

  // Stats
  ui.tag.className = 'tag';
  ui.tag.dataset.key = '';
  ui.conf.textContent = '—';
  state.confShown = '';
  ui.meter.style.width = '0%';
  ui.meter.classList.remove('fail');
  ui.latency.textContent = String(CONFIG.latencyBase);

  state.route = buildRoute(c.route, state.review);

  // Top bar
  ui.caseNum.textContent = pad2(index + 1);
  ui.dots.forEach((dot, i) => dot.classList.toggle('current', i === index));
  renderCaseText(true);
  ui.routeLabel.dataset.key = 'classifying';
  ui.routeLabel.textContent = tr('classifying');

  state.dirty = true;
}

/* Fires once each time the lead pulse reaches a node on the route. */
function onReach(i) {
  const route = state.route;
  const id = route.seq[i];
  const node = graph.nodes[id];
  const isGate = id === 'gate';

  if (isGate) {
    node.g.classList.add(route.review ? 'review' : 'auto');
    setSub('gate', route.review ? 'gateReview' : 'gateAuto');
    if (route.review) ui.app.classList.add('alert');
  } else {
    node.g.classList.add('lit');
  }
  ping(node.ring);

  if (id === 'classifier') {
    state.classifyT = state.t;
    ui.latency.textContent = String(state.latency);
    ui.meter.style.width = `${clamp((state.conf - 0.6) / 0.4, 0, 1) * 100}%`;
    ui.meter.classList.toggle('fail', route.review);
    ui.tag.dataset.key = route.review ? 'fail' : 'pass';
    ui.tag.textContent = tr(ui.tag.dataset.key);
    ui.tag.className = `tag show ${route.review ? 'fail' : 'pass'}`;
    graph.chips.score.textContent = `p=${state.conf.toFixed(2)}`;
    graph.chips.score.classList.add('show');
    graph.chips.score.classList.toggle('fail', route.review);
    graph.chips.latency.textContent = `${state.latency}ms`;
    graph.chips.latency.classList.add('show');
    ui.routeLabel.dataset.key = '';
    renderRouteLabel();
  }

  if (id === 'output') {
    setSub('output', route.review ? 'outEscalated' : 'outSent');
    ui.dots[state.index].classList.add('done');
    state.log.unshift({
      n: state.index + 1, index: state.index, review: route.review,
      conf: state.conf, time: new Date(),
    });
    state.log.length = Math.min(state.log.length, CONFIG.logSize);
    renderLog(true);
  }
}

/* Expanding ring when a pulse hits a node (Web Animations API, no reflow tricks). */
function ping(ring) {
  if (!ring.animate) return;
  ring.animate(
    [{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.18, 1.5)' }],
    { duration: 650 / CONFIG.speeds[state.speedIdx], easing: 'cubic-bezier(.2,.7,.3,1)' }
  );
}

/* --------------------------------------------------------------------------
   8. PER-FRAME UPDATE
   -------------------------------------------------------------------------- */
let lastNow = performance.now();

function frame(now) {
  // Clamp dt so a background tab does not jump several cases on return.
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;

  if (state.playing) {
    state.t += dt * CONFIG.speeds[state.speedIdx];
    if (state.t >= state.route.duration) startCase((state.index + 1) % CASES.length);
    render();
  } else if (state.dirty) {
    render();
  }
  state.dirty = false;
  requestAnimationFrame(frame);
}

function render() {
  const route = state.route;
  const t = state.t;
  const head = distAt(route, t);   // distance of the lead pulse

  // Nodes reached by the lead pulse
  while (state.reached < route.seq.length - 1) {
    const next = state.reached + 1;
    const hit = next === 0 ? t >= 0.05 : t >= route.departT && head >= route.nodeD[next] - 0.5;
    if (!hit) break;
    state.reached = next;
    onReach(next);
  }

  // Human gate releases the held case
  if (route.review && !state.approved && head > route.nodeD[3] + 1) {
    state.approved = true;
    graph.nodes.gate.g.classList.add('approved');
    setSub('gate', 'gateApproved');
    graph.edges['gate>output'].g.classList.add('review');
  }

  renderEdges(head);
  renderPackets();
  renderCounters();
}

/* Draw the lit part of each edge on the route up to the lead pulse. */
function renderEdges(head) {
  state.route.segs.forEach((s) => {
    const p = clamp((head - s.start) / s.len, 0, 1);
    const e = s.edge;
    if (p === 0 && !e.on) return;          // leave last case's line fading out
    const offset = (1 - p) * e.dash;
    if (Math.abs(offset - e.offset) > 0.05) {
      e.offset = offset;
      e.glow.style.strokeDashoffset = offset;
      e.core.style.strokeDashoffset = offset;
    }
    if (p > 0 && !e.on) {
      e.on = true;
      e.g.classList.add('on');
    }
  });
}

/* Position every light packet and its trail. */
function renderPackets() {
  const route = state.route;
  graph.packets.forEach((pk, k) => {
    const tk = state.t - k * CONFIG.packetGap;
    let alpha = 0;
    if (tk >= route.departT) {
      const since = tk - route.arriveT;
      alpha = (since > 0 ? clamp(1 - since / 0.35, 0, 1) : 1) * (k === 0 ? 1 : k === 1 ? 0.6 : 0.35);
    }
    if (alpha !== pk.alpha) {
      pk.alpha = alpha;
      pk.g.setAttribute('opacity', alpha.toFixed(3));
    }
    if (alpha === 0) return;

    const d = distAt(route, tk);
    const p = pointAt(route, d);
    pk.halo.setAttribute('cx', p.x); pk.halo.setAttribute('cy', p.y);
    pk.core.setAttribute('cx', p.x); pk.core.setAttribute('cy', p.y);

    for (let j = 0; j < pk.trail.length; j++) {
      const dot = pk.trail[j];
      const dj = d - (j + 1) * CONFIG.trailSpacing;
      if (dj < 0) { dot.setAttribute('visibility', 'hidden'); continue; }
      const q = pointAt(route, dj);
      dot.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', q.x); dot.setAttribute('cy', q.y);
    }

    // On review cases the pulse turns red once it leaves the Human gate.
    const red = route.review && d >= route.nodeD[3] + 0.5;
    if (red !== pk.red) { pk.red = red; pk.g.classList.toggle('red', red); }
  });
}

/* Big total counter, per-case delta, and the confidence count-up. */
function renderCounters() {
  const p = easeOut(clamp((state.t - 0.25) / 2.3, 0, 1));
  const total = Math.round(state.totalFrom + (state.totalTo - state.totalFrom) * p);
  if (total !== state.totalShown) {
    state.totalShown = total;
    ui.total.textContent = fmtInt(total);
  }
  const delta = Math.round(state.delta * p);
  if (delta !== state.deltaShown) {
    state.deltaShown = delta;
    ui.delta.textContent = `+${delta}`;
  }
  if (state.classifyT !== null) {
    const q = easeOut(clamp((state.t - state.classifyT) / 0.4, 0, 1));
    const shown = (0.5 + (state.conf - 0.5) * q).toFixed(2);
    if (shown !== state.confShown) {
      state.confShown = shown;
      ui.conf.textContent = shown;
    }
  }
}

/* --------------------------------------------------------------------------
   9. TEXT RENDERING (language aware)
   -------------------------------------------------------------------------- */
function setSub(id, key) {
  const n = graph.nodes[id];
  n.subKey = key;
  n.sub.textContent = key ? tr(key) : NODE_TEXT[id][state.lang][1];
}

function renderCaseText(animate) {
  const c = CASES[state.index];
  ui.caseTitle.textContent = c.title[state.lang] || c.title.en;
  ui.caseDetail.textContent = c.detail[state.lang] || c.detail.en;
  if (animate) {
    ui.caseTitle.classList.remove('swap');
    void ui.caseTitle.offsetWidth;          // restart the CSS animation
    ui.caseTitle.classList.add('swap');
  }
}

function nodeName(id) { return NODE_TEXT[id][state.lang][0]; }

function renderRouteLabel() {
  if (ui.routeLabel.dataset.key) {
    ui.routeLabel.textContent = tr(ui.routeLabel.dataset.key);
    return;
  }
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
  state.log.forEach((entry, i) => {
    const c = CASES[entry.index];
    const line = document.createElement('div');
    line.className = 'log-line' + (animateFirst && i === 0 ? ' new' : '');

    const time = document.createElement('span');
    time.className = 'log-time num';
    time.textContent = entry.time.toTimeString().slice(0, 8);

    const num = document.createElement('span');
    num.className = 'log-num num';
    num.textContent = `#${pad2(entry.n)}`;

    const swatch = document.createElement('i');
    swatch.className = 'log-swatch';
    swatch.style.background = c.color;
    swatch.style.boxShadow = `0 0 6px ${c.color}`;

    const text = document.createElement('span');
    text.className = 'log-text';
    const target = nodeName(c.route) + (entry.review ? ` ${tr('arrow')} ${nodeName('gate')}` : '');
    text.textContent = `${c.title[state.lang] || c.title.en} ${tr('arrow')} ${target}`;

    const res = document.createElement('span');
    res.className = `log-res ${entry.review ? 'fail' : 'pass'}`;
    const resLabel = document.createElement('span');
    resLabel.textContent = tr(entry.review ? 'fail' : 'pass') + ' ';
    const resNum = document.createElement('span');
    resNum.className = 'num';
    resNum.textContent = entry.conf.toFixed(2);
    res.append(resLabel, resNum);

    line.append(time, num, swatch, text, res);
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

  Object.entries(graph.nodes).forEach(([id, n]) => {
    n.label.textContent = NODE_TEXT[id][state.lang][0];
    setSub(id, n.subKey);
  });
  if (ui.tag.dataset.key) ui.tag.textContent = tr(ui.tag.dataset.key);
  renderCaseText(false);
  renderRouteLabel();
  renderLog(false);
  renderPlayState();
}

/* --------------------------------------------------------------------------
   10. CONTROLS
   -------------------------------------------------------------------------- */
function togglePlay() {
  state.playing = !state.playing;
  renderPlayState();
}

function nextCase() {
  startCase((state.index + 1) % CASES.length);
}

function cycleSpeed() {
  state.speedIdx = (state.speedIdx + 1) % CONFIG.speeds.length;
  ui.speedLabel.textContent = `${CONFIG.speeds[state.speedIdx]}×`;
}

function toggleLang() {
  applyLang(state.lang === 'en' ? 'ar' : 'en');
}

function bindControls() {
  $('playBtn').addEventListener('click', togglePlay);
  $('nextBtn').addEventListener('click', nextCase);
  $('speedBtn').addEventListener('click', cycleSpeed);
  $('langBtn').addEventListener('click', toggleLang);

  // Space always means pause/play, even when a button has focus
  // (Enter still activates the focused button). A button "clicks" on Space
  // keyup, so cancel that too.
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ') e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowRight': case 'n': case 'N': nextCase(); break;
      case 's': case 'S': cycleSpeed(); break;
      case 'l': case 'L': toggleLang(); break;
      default: break;
    }
  });
}

/* --------------------------------------------------------------------------
   11. INIT
   -------------------------------------------------------------------------- */
function init() {
  Object.assign(ui, {
    app: $('app'),
    caseNum: $('caseNum'), caseTitle: $('caseTitle'), caseDetail: $('caseDetail'),
    total: $('total'), delta: $('delta'),
    latency: $('latency'), conf: $('conf'), tag: $('tag'), meter: $('meterFill'),
    routeLabel: $('routeLabel'), liveLabel: $('liveLabel'), log: $('log'),
    playLabel: $('playLabel'), speedLabel: $('speedLabel'),
  });

  $('caseTotal').textContent = pad2(CASES.length);
  $('cost').textContent = `$${CONFIG.costPerCase.toFixed(2)}`;

  // Progress dots, one per case; review cases are marked so they show red once done.
  const dotsBox = $('caseDots');
  ui.dots = CASES.map((_, i) => {
    const dot = document.createElement('i');
    if ((i + 1) % CONFIG.reviewEvery === 0) dot.classList.add('review');
    dotsBox.appendChild(dot);
    return dot;
  });

  buildGraph();
  bindControls();

  const savedLang = store.get('wensh-lang');
  state.lang = savedLang === 'ar' ? 'ar' : 'en';
  startCase(0);
  applyLang(state.lang);

  requestAnimationFrame((now) => { lastNow = now; requestAnimationFrame(frame); });
}

init();
