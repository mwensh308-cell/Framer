/* WENSH / PLC TRAINER — digital twin of the S7-1200 training board.
   No PLC is connected: a 20 Hz scan inside this page plays the CPU.
   Plain script (no modules) so the page also runs from file://.
   Globals: CONFIG, BOARD, CIRCUITS, UI_TEXT, sim. Everything else lives in the engine IIFE. */
'use strict';

/* ================================================================== 1. CONFIG */
const CONFIG = {
  scanMs: 50,                       // 20 Hz program scan
  speeds: [1, 2, 4, 0.5],
  rawSpan: 27648,                   // S7-1200 nominal analogue range, 0..27648 = 0..10 V
  maxRpm: 300,                      // JGY370 at 10 V on AQ0
  traffic: { T1: 10000, T2: 8000, T3: 3000 },   // ms — red, green, amber
  starMs: 3000,                     // star-delta: star time
  sdDeadMs: 150,                    // star-delta: dead time between K2 and K3
  revDeadMs: 200,                   // forward/reverse: dead time after a changeover
  partMs: 1200,                     // conveyor: one part every 1.2 s
  partPulseMs: 120,                 // conveyor: PX1 pulse length
  ctuPreset: 10,
  starPct: 35,                      // star speed, % of full
  tank: { fill: 6, drain: 4, low: 20, highOn: 90, highOff: 80, start: 12 },   // %/s and % — float positions
  ai: { hi: 80, lo: 10 },           // analogue alarm limits, %
  motorTau: 0.3,                    // s — rotor acceleration lag when the drive is enabled
  gaugeTau: 0.18,                   // s — needle first-order filter (§6.7)
  potStart: { pot1: 0.35, pot2: 0 },
  logKeep: 50, logShow: 50,
  bootMs: 1350,
  minBoardW: 660,                   // px — the board's 100 % width never drops below this; the panel scrolls instead
};

/* ================================================================== 2. BOARD */
const L = (en, ar) => ({ en, ar });

const BOARD = {
  size: { w: 600, h: 450 },                                 // mm
  cpu: { model: 'CPU 1214C DC/DC/DC', order: '6ES7214-1AG40-0XB0', di: 14, do: 10, ai: 2, ao: 1, hsc: 6 },
  mains: '220 V AC / 50 Hz',
  control: '24 V DC, 120 W',

  /* Jack field — fixed by the CPU, drawn in this order. `device` is the default patch. */
  di: [
    { addr: 'I0.0', device: 'sb1',   label: L('SB1 push button (green)', 'زر SB1 (أخضر)') },
    { addr: 'I0.1', device: 'sb2',   label: L('SB2 push button (red, NC)', 'زر SB2 (أحمر، NC)'), nc: true },
    { addr: 'I0.2', device: 'sb3',   label: L('SB3 push button / overload', 'زر SB3 / حماية الحمل') },
    { addr: 'I0.3', device: 'sb4',   label: L('SB4 push button', 'زر SB4') },
    { addr: 'I0.4', device: 'sb5',   label: L('SB5 push button', 'زر SB5') },
    { addr: 'I0.5', device: 'sb6',   label: L('SB6 push button', 'زر SB6') },
    { addr: 'I0.6', device: 'sb7',   label: L('SB7 push button', 'زر SB7') },
    { addr: 'I0.7', device: 'sb8',   label: L('SB8 push button', 'زر SB8') },
    { addr: 'I1.0', device: 's1',    label: L('S1 selector', 'مفتاح اختيار S1') },
    { addr: 'I1.1', device: 's2',    label: L('S2 selector', 'مفتاح اختيار S2') },
    { addr: 'I1.2', device: 's3',    label: L('S3 selector', 'مفتاح اختيار S3') },
    { addr: 'I1.3', device: 's4',    label: L('S4 selector', 'مفتاح اختيار S4') },
    { addr: 'I1.4', device: 'estop', label: L('emergency stop (NC)', 'إيقاف الطوارئ (NC)'), nc: true },
    { addr: 'I1.5', device: null,    label: L('spare', 'احتياطي') },
  ],
  do: [
    { addr: 'Q0.0', device: 'k1',     label: L('K1 contactor coil', 'ملف الكونتاكتور K1') },
    { addr: 'Q0.1', device: 'k2',     label: L('K2 contactor coil', 'ملف الكونتاكتور K2') },
    { addr: 'Q0.2', device: 'l1',     label: L('L1 LED lamp', 'لمبة L1') },
    { addr: 'Q0.3', device: 'l2',     label: L('L2 LED lamp', 'لمبة L2') },
    { addr: 'Q0.4', device: 'l3',     label: L('L3 LED lamp', 'لمبة L3') },
    { addr: 'Q0.5', device: 'r1',     label: L('relay module R1', 'ريليه R1') },
    { addr: 'Q0.6', device: 'buzzer', label: L('buzzer', 'جرس') },
    { addr: 'Q0.7', device: 'motor',  label: L('motor relay / drive enable', 'ريليه الموتور') },
    { addr: 'Q1.0', device: null,     label: L('free output', 'خرج حر') },
    { addr: 'Q1.1', device: null,     label: L('free output', 'خرج حر') },
  ],
  ai: [
    { addr: 'AI0', device: 'pot1', label: L('potentiometer 1', 'مقاومة متغيرة 1') },
    { addr: 'AI1', device: 'pot2', label: L('potentiometer 2', 'مقاومة متغيرة 2') },
  ],
  ao: [
    { addr: 'AQ0', device: 'motor', label: L('SB 1232 → motor drive', 'SB 1232 إلى الموتور') },
  ],

  /* Layout on the fixed 1180 × 760 board grid (SVG user units). Zones: [x, y, w, h]; `i` = boot order.
     Four module blocks across the top with 24-unit gutters, the jack field (36-unit row pitch), the field devices below. */
  zones: {
    supply:     { r: [26, 24, 172, 176],   t: 'supply',     i: 0 },
    cpu:        { r: [222, 24, 300, 176],  cap: 'CPU',      i: 1 },
    sb:         { r: [546, 24, 80, 176],   cap: 'SB 1232',  i: 2 },
    hmi:        { r: [650, 24, 300, 210],  t: 'hmi',        i: 3 },
    eth:        { r: [974, 24, 180, 176],  cap: 'PROFINET', i: 3 },
    jacks:      { r: [26, 252, 1128, 142], t: 'jacks',      i: 4 },
    inputs:     { r: [26, 412, 380, 250],  t: 'inputs',     i: 5 },
    outputs:    { r: [430, 412, 340, 250], t: 'outputs',    i: 6, os: true },
    contactors: { r: [794, 412, 180, 136], t: 'contactors', i: 7, os: true },
    relay:      { r: [794, 566, 180, 96],  t: 'relay',      i: 8, os: true },
    motor:      { r: [998, 412, 156, 250], t: 'motor',      i: 9, os: true },
    rail:       { r: [26, 680, 1128, 56],  t: 'rail',       i: 10 },
  },

  /* Physical devices. `at` = centre in board units. Rows of field devices: y 467 / 521 / 575 / 629. */
  devices: [
    { id: 'sb1', kind: 'pb', zone: 'inputs', at: [82, 467], cap: 'g', name: 'SB1' },
    { id: 'sb2', kind: 'pb', zone: 'inputs', at: [82, 521], cap: 'r', name: 'SB2' },
    { id: 'sb3', kind: 'pb', zone: 'inputs', at: [82, 575], cap: 'k', name: 'SB3' },
    { id: 'sb4', kind: 'pb', zone: 'inputs', at: [82, 629], cap: 'k', name: 'SB4' },
    { id: 'sb5', kind: 'pb', zone: 'inputs', at: [170, 467], cap: 'k', name: 'SB5' },
    { id: 'sb6', kind: 'pb', zone: 'inputs', at: [170, 521], cap: 'k', name: 'SB6' },
    { id: 'sb7', kind: 'pb', zone: 'inputs', at: [170, 575], cap: 'k', name: 'SB7' },
    { id: 'sb8', kind: 'pb', zone: 'inputs', at: [170, 629], cap: 'k', name: 'SB8' },
    { id: 's1', kind: 'sel', zone: 'inputs', at: [258, 467], name: 'S1' },
    { id: 's2', kind: 'sel', zone: 'inputs', at: [258, 521], name: 'S2' },
    { id: 's3', kind: 'sel', zone: 'inputs', at: [258, 575], name: 'S3' },
    { id: 's4', kind: 'sel', zone: 'inputs', at: [258, 629], name: 'S4' },
    { id: 'estop', kind: 'es', zone: 'inputs', at: [348, 494], name: 'E-STOP' },
    { id: 'px1', kind: 'px', zone: 'inputs', at: [328, 575], name: 'PX1' },
    { id: 'px2', kind: 'px', zone: 'inputs', at: [372, 575], name: 'PX2' },
    { id: 'ls1', kind: 'ls', zone: 'inputs', at: [328, 629], name: 'LS1' },
    { id: 'ls2', kind: 'ls', zone: 'inputs', at: [372, 629], name: 'LS2' },
    { id: 'l1', kind: 'lamp', zone: 'outputs', at: [476, 467], col: 'pass',   name: 'L1' },
    { id: 'l2', kind: 'lamp', zone: 'outputs', at: [476, 521], col: 'fail',   name: 'L2' },
    { id: 'l3', kind: 'lamp', zone: 'outputs', at: [476, 575], col: 'warn',   name: 'L3' },
    { id: 'l4', kind: 'lamp', zone: 'outputs', at: [476, 629], col: 'pass',   name: 'L4' },
    { id: 'l5', kind: 'lamp', zone: 'outputs', at: [546, 467], col: 'fail',   name: 'L5' },
    { id: 'l6', kind: 'lamp', zone: 'outputs', at: [546, 521], col: 'warn',   name: 'L6' },
    { id: 'l7', kind: 'lamp', zone: 'outputs', at: [546, 575], col: 'accent', name: 'L7' },
    { id: 'l8', kind: 'lamp', zone: 'outputs', at: [546, 629], col: 'accent', name: 'L8' },
    { id: 'buzzer', kind: 'bz', zone: 'outputs', at: [630, 480], name: 'BUZZER' },
    { id: 'tank', kind: 'tank', zone: 'outputs', at: [714, 547], name: 'TANK' },
    { id: 'k1', kind: 'ctr', zone: 'contactors', at: [890, 464], name: 'K1' },
    { id: 'k2', kind: 'ctr', zone: 'contactors', at: [890, 516], name: 'K2' },
    { id: 'relay', kind: 'relay', zone: 'relay', at: [884, 624], name: 'RELAY 8CH' },
    { id: 'motor', kind: 'motor', zone: 'motor', at: [1076, 481], name: 'M1' },
    { id: 'pot1', kind: 'pot', zone: 'jacks', at: [345, 368], name: 'POT1' },
    { id: 'pot2', kind: 'pot', zone: 'jacks', at: [717, 368], name: 'POT2' },
  ],

  /* Bill of materials — the project view totals are computed from this list. */
  components: [
    { q: 1,  egp: 21750, it: L('CPU 1214C DC/DC/DC (6ES7214-1AG40-0XB0)', 'CPU 1214C DC/DC/DC (6ES7214-1AG40-0XB0)') },
    { q: 1,  egp: 74731, it: L('KTP700 Basic PN, 7" (6AV2123-2GB03-0AX0)', 'شاشة KTP700 Basic PN مقاس 7" (6AV2123-2GB03-0AX0)'), full: true, hmi: true },
    { q: 1,  egp: 9000,  it: L('SB 1232 AQ analogue output board', 'لوحة خرج تناظري SB 1232 AQ') },
    { q: 1,  egp: 900,   it: L('Ethernet switch, 5 ports + Cat6 cables', 'سويتش إيثرنت 5 منافذ + كابلات Cat6'), full: true },
    { q: 1,  egp: 510,   it: L('24 V DC / 5 A power supply', 'مصدر تغذية 24 V DC / 5 A') },
    { q: 1,  egp: 577,   it: L('MCB 2-pole 6 A (ABB)', 'قاطع MCB ثنائي القطب 6 A (ABB)') },
    { q: 1,  egp: 300,   it: L('fuses and fuse bases', 'فيوزات وقواعدها') },
    { q: 8,  egp: 1200,  it: L('push buttons 22 mm', 'أزرار ضغط 22 mm') },
    { q: 4,  egp: 720,   it: L('selector switches, 2-position', 'مفاتيح اختيار بوضعين') },
    { q: 1,  egp: 350,   it: L('emergency stop, mushroom head', 'زر طوارئ برأس مشروم') },
    { q: 2,  egp: 390,   it: L('inductive proximity sensors PNP M12', 'حساسات تقارب حثية PNP M12') },
    { q: 2,  egp: 50,    it: L('potentiometers 10 kΩ + knobs', 'مقاومات متغيرة 10 kΩ + مقابض') },
    { q: 2,  egp: 400,   it: L('limit switches', 'مفاتيح نهاية المشوار') },
    { q: 8,  egp: 1384,  it: L('LED lamps 22 mm, 24 V', 'لمبات LED مقاس 22 mm، 24 V') },
    { q: 2,  egp: 1096,  it: L('contactors LC1D09BD, 24 V DC', 'كونتاكتورات LC1D09BD، 24 V DC') },
    { q: 1,  egp: 250,   it: L('relay module, 8 channels, opto-isolated', 'موديول ريليه 8 قنوات بعزل ضوئي') },
    { q: 1,  egp: 500,   it: L('DC gear motor JGY370, 24 V', 'موتور تيار مستمر بجيربوكس JGY370، 24 V') },
    { q: 1,  egp: 100,   it: L('buzzer 24 V', 'جرس 24 V') },
    { q: 80, egp: 320,   it: L('4 mm banana jacks', 'مقابس موز 4 mm') },
    { q: 30, egp: 1200,  it: L('banana leads', 'أسلاك توصيل بأطراف موز') },
    { q: 1,  egp: 1500,  it: L('terminal blocks + DIN rail + wire duct', 'ترمينالات + قضيب DIN + مجرى أسلاك') },
    { q: 1,  egp: 800,   it: L('wire, ferrules, numbering', 'أسلاك وأطراف وترقيم') },
    { q: 1,  egp: 4500,  it: L('aluminium frame + printed acrylic face', 'إطار ألومنيوم + واجهة أكريليك مطبوعة') },
    { q: 1,  egp: 250,   it: L('mains cable, main switch, inlet socket', 'كابل الكهرباء ومفتاح رئيسي ومقبس دخل') },
    { q: 1,  egp: 5000,  it: L('assembly, wiring and testing', 'التجميع والتوصيل والاختبار') },
  ],
  importedUsd: [1300, 1500],
  importedRangeUsd: [1300, 4300],
  spec: [
    { k: L('mains', 'التغذية الرئيسية'),          v: L('220 V AC / 50 Hz', '220 V AC / 50 Hz') },
    { k: L('control', 'جهد التحكم'),               v: L('24 V DC, 120 W', '24 V DC, 120 W') },
    { k: L('I/O', 'الدخل والخرج'),                 v: null },   // computed from BOARD.cpu
    { k: L('network', 'الشبكة'),                   v: L('PROFINET / Ethernet', 'PROFINET / Ethernet') },
    { k: L('software', 'البرمجيات'),               v: L('TIA Portal STEP 7 Basic + WinCC Basic', 'TIA Portal STEP 7 Basic + WinCC Basic') },
    { k: L('panel', 'اللوحة'),                     v: L('60 × 45 cm aluminium', '60 × 45 cm ألومنيوم') },
    { k: L('applications', 'التطبيقات'),           v: L('9 applications', '9 تطبيقات') },
    { k: L('connections', 'التوصيل'),              v: L('4 mm banana points', 'نقاط موز 4 mm') },
  ],
};

/* ================================================================== 3. CIRCUITS
   One entry per teaching circuit. `wiring` is how the board is patched when the circuit is selected.
   scan(cs, io, k) runs once per 50 ms program scan and returns the output image:
     io.I  input bits by address        io.R  rising edges        io.A  analogue raw values
     io.q  this circuit's outputs from the previous scan, after the e-stop gate (= contactor aux contacts)
     io.H  HMI bits, io.HR their rising edges, io.t simulated time in ms, io.dt scan period in ms
     k.ton(timer, in)  IEC TON on { pre, et, q } in ms      k.log(key, detail, colour)
   Everything the engine shows (readout cells, HMI page, state word, motor) is derived from cs and q. */
const W = (addr, device, en, ar, extra) => Object.assign({ addr, device, label: L(en, ar) }, extra || {});

const CIRCUITS = [
  { /* -------------------------------------------------------------- C1 */
    id: 'startstop', n: 1, level: 'beginner',
    name: L('START / STOP with seal-in', 'تشغيل وإيقاف موتور'),
    core: L('self-holding contact, fail-safe stop', 'تلامس ذاتي التثبيت وإيقاف آمن'),
    note: L('The stop button is wired NC and programmed as a NO contact, so a broken wire stops the motor — that is the fail-safe principle.',
            'زر الإيقاف موصل NC ويُكتب في البرنامج كتلامس NO، فلو انقطع السلك يقف الموتور تلقائيًا، وهذا هو مبدأ Fail-safe'),
    hint: L('Press SB1 — K1 pulls in and seals itself. SB2 is NC: pressing it opens the circuit. Click R1 on the relay module to trip the overload.',
            'اضغط SB1 — يعمل K1 ويثبّت نفسه. SB2 موصل NC: الضغط عليه يفتح الدائرة. اضغط R1 على موديول الريليه لفصل حماية الحمل.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START (NO)', 'تشغيل (NO)', { role: 'start' }),
            W('I0.1', 'sb2', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }),
            W('I0.2', 'r1', 'overload', 'حماية الحمل', { role: 'overload', nc: true }) ],
      do: [ W('Q0.0', 'k1', 'K1 coil', 'ملف K1'),
            W('Q0.1', 'l1', 'run lamp', 'لمبة تشغيل', { col: 'pass' }),
            W('Q0.2', 'l2', 'stop lamp', 'لمبة توقف', { col: 'fail' }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'stop' } ],
    init: () => ({}),
    /* Q0.0 = (I0.0 OR Q0.0) AND I0.1 AND I0.2 — the seal-in contact is K1's own auxiliary,
       so when the e-stop drops K1 the seal is broken and START is needed again. */
    scan(cs, io) {
      const k1 = (io.I['I0.0'] || io.q['Q0.0']) && io.I['I0.1'] && io.I['I0.2'];
      return { 'Q0.0': k1, 'Q0.1': k1, 'Q0.2': !k1 };
    },
    motor: (cs, q) => ({ on: q['Q0.0'], pct: 100, dir: 1 }),
    state: (cs, q) => (q['Q0.0'] ? 'stateRun' : 'stateIdle'),
    cells: [
      { k: 'bool', t: 'sealIn', get: (cs, q) => q['Q0.0'] },
      { k: 'bool', t: 'K1 · Q0.0', get: (cs, q) => q['Q0.0'], col: 'grn' },
      { k: 'rpm', t: 'motor' },
      { k: 'rt', t: 'runTime' },
    ],
    hmi: (cs, q) => ({ big: [{ t: q['Q0.0'] ? 'stateRun' : 'stateIdle' }], cls: q['Q0.0'] ? '' : 'acc', sub: ['K1 · Q0.0'], run: q['Q0.0'] }),
  },

  { /* -------------------------------------------------------------- C2 */
    id: 'fwdrev', n: 2, level: 'beginner',
    name: L('FORWARD / REVERSE with interlock', 'عكس اتجاه الدوران'),
    core: L('two contactors, mutual interlock', 'كونتاكتوران مع تعشيق متبادل'),
    note: L('K1 = (FWD OR K1) AND STOP AND NOT K2 — each coil blocks the other, so the two contactors can never close together.',
            'K1 = (FWD OR K1) AND STOP AND NOT K2 — كل ملف يمنع الآخر، فلا يُغلق الكونتاكتوران معًا أبدًا.'),
    hint: L('SB1 forward, SB2 reverse, SB3 (NC) stop. Reversing drops the running coil, waits 200 ms, then pulls in the other.',
            'SB1 أمام، SB2 خلف، SB3 (NC) إيقاف. عند العكس يفصل الملف العامل وينتظر 200 ms ثم يعمل الآخر.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'FORWARD', 'أمام', { role: 'start' }),
            W('I0.1', 'sb2', 'REVERSE', 'خلف', { role: 'start' }),
            W('I0.2', 'sb3', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }) ],
      do: [ W('Q0.0', 'k1', 'K1 forward', 'K1 أمام'),
            W('Q0.1', 'k2', 'K2 reverse', 'K2 خلف'),
            W('Q0.2', 'l1', 'run lamp', 'لمبة تشغيل', { col: 'pass' }) ],
    },
    controls: [ { dev: 'sb1', t: 'forward' }, { dev: 'sb2', t: 'reverse' }, { dev: 'sb3', t: 'stop' } ],
    init: () => ({ req: 0, dead: 0 }),
    estop(cs) { cs.req = 0; cs.dead = 0; },
    scan(cs, io) {
      const stop = io.I['I0.2'];
      let k1 = io.q['Q0.0'], k2 = io.q['Q0.1'];
      if (io.R['I0.0']) cs.req = 1;
      if (io.R['I0.1']) cs.req = 2;
      if (!stop) {
        if (k1 || k2) cs.dead = CONFIG.revDeadMs;
        k1 = k2 = false; cs.req = 0;
      } else {
        if (cs.req === 2 && k1) { k1 = false; cs.dead = CONFIG.revDeadMs; }   // reversing: drop K1 first
        if (cs.req === 1 && k2) { k2 = false; cs.dead = CONFIG.revDeadMs; }
        if (cs.dead > 0) cs.dead = Math.max(0, cs.dead - io.dt);             // dead time blocks the other coil
        else if (cs.req === 1) { k1 = !k2; cs.req = 0; }                      // AND NOT K2
        else if (cs.req === 2) { k2 = !k1; cs.req = 0; }                      // AND NOT K1
      }
      if (k1 && k2) k2 = false;                                               // never both — belt and braces
      return { 'Q0.0': k1, 'Q0.1': k2, 'Q0.2': k1 || k2 };
    },
    motor: (cs, q) => ({ on: q['Q0.0'] || q['Q0.1'], pct: 100, dir: q['Q0.1'] ? -1 : 1 }),
    state: (cs, q) => (q['Q0.0'] || q['Q0.1'] ? 'stateRun' : cs.dead > 0 ? 'stateTiming' : 'stateIdle'),
    cells: [
      { k: 'bool', t: ['K1 ·', { t: 'forward' }], get: (cs, q) => q['Q0.0'], col: 'grn' },
      { k: 'bool', t: ['K2 ·', { t: 'reverse' }], get: (cs, q) => q['Q0.1'], col: 'grn' },
      { k: 'rpm', t: 'motor' },
      { k: 'rt', t: 'runTime' },
    ],
    hmi: (cs, q) => ({
      big: [{ t: q['Q0.0'] ? 'forward' : q['Q0.1'] ? 'reverse' : 'stateIdle' }],
      cls: q['Q0.0'] || q['Q0.1'] ? '' : 'acc', sub: [q['Q0.0'] ? 'K1 · CW' : q['Q0.1'] ? 'K2 · CCW' : 'K1 · K2'], run: q['Q0.0'] || q['Q0.1'],
    }),
  },

  { /* -------------------------------------------------------------- C3 */
    id: 'traffic', n: 3, level: 'mid',
    name: L('TRAFFIC LIGHT with TON timers', 'إشارة مرور'),
    core: L('three timers, 21 s cycle', 'ثلاثة مؤقتات، دورة 21 s'),
    note: L('T1 – TON = 10 s runs red and moves to green; T2 – TON = 8 s runs green and moves to amber; T3 – TON = 3 s runs amber and resets the cycle.',
            'T1 – TON = 10 s يشغّل الأحمر ثم ينتقل إلى الأخضر، وT2 – TON = 8 s يشغّل الأخضر ثم الأصفر، وT3 – TON = 3 s يشغّل الأصفر ثم يعيد الدورة.'),
    hint: L('SB1 starts the 21 s cycle: red 10 s, green 8 s, amber 3 s, then red again. SB2 freezes it; SB1 restarts at red from 0 s.',
            'SB1 يبدأ دورة 21 s: أحمر 10 s، أخضر 8 s، أصفر 3 s، ثم الأحمر من جديد. SB2 يجمّدها، وSB1 يعيدها من الأحمر عند 0 s.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START', 'تشغيل', { role: 'start' }),
            W('I0.1', 'sb2', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }) ],
      do: [ W('Q0.0', 'l1', 'red', 'أحمر', { col: 'fail', quiet: true }),
            W('Q0.1', 'l2', 'amber', 'أصفر', { col: 'warn', quiet: true }),
            W('Q0.2', 'l3', 'green', 'أخضر', { col: 'pass', quiet: true }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'stop' } ],
    /* phase 0 = RED (T1), 1 = GREEN (T2), 2 = AMBER (T3) */
    phases: [ { key: 'red', tn: 'T1', q: 'Q0.0' }, { key: 'green', tn: 'T2', q: 'Q0.2' }, { key: 'amber', tn: 'T3', q: 'Q0.1' } ],
    init: () => ({ run: false, ph: 0, T: [ { pre: CONFIG.traffic.T1, et: 0, q: false },
                                            { pre: CONFIG.traffic.T2, et: 0, q: false },
                                            { pre: CONFIG.traffic.T3, et: 0, q: false } ] }),
    estop(cs) { cs.run = false; },
    scan(cs, io, k) {
      if (io.R['I0.0'] && io.I['I0.1']) { cs.run = true; cs.ph = 0; cs.T.forEach((t) => { t.et = 0; t.q = false; }); }
      if (!io.I['I0.1']) cs.run = false;                       // STOP freezes the phase and its timer
      if (cs.run && k.ton(cs.T[cs.ph], true)) {
        const P = this.phases, from = P[cs.ph], nx = (cs.ph + 1) % 3, to = P[nx];
        k.log('evTimer', [from.tn + ' ·', { t: from.key }, '→', { t: to.key }, '· ' + (cs.T[cs.ph].pre / 1000).toFixed(1) + ' s'], 'accent');
        cs.T[cs.ph].et = 0; cs.T[cs.ph].q = false; cs.ph = nx;
      }
      return { 'Q0.0': cs.run && cs.ph === 0, 'Q0.2': cs.run && cs.ph === 1, 'Q0.1': cs.run && cs.ph === 2 };
    },
    state: (cs) => (cs.run ? 'stateTiming' : cs.T.some((t) => t.et > 0) ? 'stateStop' : 'stateIdle'),
    cells: [
      { k: 'timer', t: ['T1 ·', { t: 'red' }],   tm: (cs) => cs.T[0], act: (cs) => cs.run && cs.ph === 0 },
      { k: 'timer', t: ['T2 ·', { t: 'green' }], tm: (cs) => cs.T[1], act: (cs) => cs.run && cs.ph === 1 },
      { k: 'timer', t: ['T3 ·', { t: 'amber' }], tm: (cs) => cs.T[2], act: (cs) => cs.run && cs.ph === 2 },
      { k: 'cycle', t: 'cycle' },
    ],
    phaseLabel(cs) { const p = this.phases[cs.ph]; return cs.run ? [{ t: p.key }, '· ' + cs.T[cs.ph].pre / 1000 + ' s'] : null; },
    hmi(cs, q, v) {
      const p = this.phases[cs.ph], t = cs.T[cs.ph];
      return { big: cs.run ? [{ t: p.key }] : [{ t: this.state(cs) }], cls: cs.run ? (p.key === 'red' ? 'bad' : p.key === 'amber' ? 'warn' : '') : 'acc',
               sub: [p.tn + ' · ' + ((t.pre - t.et - (cs.run ? v.sub : 0)) / 1000).toFixed(1) + ' s'], run: cs.run };
    },
  },

  { /* -------------------------------------------------------------- C4 */
    id: 'stardelta', n: 4, level: 'mid',
    name: L('STAR / DELTA changeover', 'تشغيل ستار / دلتا'),
    core: L('timer changeover from star (K2) to delta (K3)', 'تحويل بالمؤقت من ستار (K2) إلى دلتا (K3)'),
    note: L('K2 (star) and K3 (delta) are never closed together — that would be a short circuit — so a 150 ms dead time separates them.',
            'لا يُغلق K2 (ستار) وK3 (دلتا) معًا أبدًا لأن ذلك قصر في الدائرة، لذا يفصل بينهما زمن 150 ms.'),
    hint: L('SB1 starts in star (K1 + K2) for 3 s, then 150 ms dead time, then delta (K1 + K3). SB2 opens K3, waits 150 ms, then K1.',
            'SB1 يبدأ ستار (K1 + K2) لمدة 3 s، ثم زمن فاصل 150 ms، ثم دلتا (K1 + K3). SB2 يفصل K3 وينتظر 150 ms ثم K1.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START', 'تشغيل', { role: 'start' }),
            W('I0.1', 'sb2', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }) ],
      do: [ W('Q0.0', 'k1', 'K1 main', 'K1 رئيسي'),
            W('Q0.1', 'k2', 'K2 star', 'K2 ستار'),
            W('Q0.2', 'r2', 'K3 delta', 'K3 دلتا', { ctr: 'K3' }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'stop' } ],
    /* st: 0 idle, 1 star, 2 dead, 3 delta, 4 stopping */
    init: () => ({ st: 0, T: { pre: CONFIG.starMs, et: 0, q: false }, D: { pre: CONFIG.sdDeadMs, et: 0, q: false }, S: { pre: CONFIG.sdDeadMs, et: 0, q: false } }),
    estop(cs) { cs.st = 0; cs.T.et = cs.D.et = cs.S.et = 0; },
    scan(cs, io, k) {
      const stop = io.I['I0.1'];
      if (io.R['I0.0'] && stop && cs.st === 0) { cs.st = 1; cs.T.et = 0; }
      if (!stop && cs.st >= 1 && cs.st <= 3) { cs.st = 4; cs.S.et = 0; }
      if (cs.st === 1 && k.ton(cs.T, true)) { cs.st = 2; cs.D.et = 0; k.log('evTimer', ['T1 ·', { t: 'star' }, '→', { t: 'dead' }, '· 3.0 s'], 'accent'); }
      else if (cs.st === 2 && k.ton(cs.D, true)) { cs.st = 3; k.log('evPhase', [{ t: 'dead' }, '→', { t: 'delta' }, '· 150 ms'], 'accent'); }
      else if (cs.st === 4 && k.ton(cs.S, true)) { cs.st = 0; }
      const K1 = cs.st >= 1, K2 = cs.st === 1, K3 = cs.st === 3 && !K2;
      return { 'Q0.0': K1, 'Q0.1': K2, 'Q0.2': K3 };
    },
    motor: (cs, q) => ({ on: q['Q0.0'], pct: q['Q0.1'] ? CONFIG.starPct : q['Q0.2'] ? 100 : -1, dir: 1 }),   // -1 = coast
    state: (cs) => ['stateIdle', 'stateTiming', 'stateTiming', 'stateRun', 'stateStop'][cs.st],
    cells: [
      { k: 'timer', t: ['T1 ·', { t: 'star' }], tm: (cs) => cs.T, act: (cs) => cs.st === 1 },
      { k: 'trio', t: 'contactors' },
      { k: 'rpm', t: 'motor' },
      { k: 'steps', t: 'cycle' },
    ],
    hmi: (cs, q) => ({ big: [{ t: ['stateIdle', 'star', 'dead', 'delta', 'stateStop'][cs.st] }], cls: cs.st === 0 ? 'acc' : cs.st === 4 ? 'warn' : '',
                       sub: [q['Q0.1'] ? 'K1 + K2' : q['Q0.2'] ? 'K1 + K3' : q['Q0.0'] ? 'K1' : '—'], run: q['Q0.0'] }),
  },

  { /* -------------------------------------------------------------- C5 */
    id: 'counting', n: 5, level: 'mid',
    name: L('PRODUCT COUNTING with a CTU', 'عد المنتجات على سير'),
    core: L('proximity sensor, counter, preset', 'حساس تقارب، عداد، قيمة مطلوبة'),
    note: L('A CTU counts each rising edge on I1.5; when CV reaches PV = 10 its output Q lights L1 and stops the conveyor.',
            'العداد CTU يعدّ كل حافة صاعدة على I1.5، وعندما تبلغ CV القيمة PV = 10 يضيء خرجه Q اللمبة L1 ويوقف السير.'),
    hint: L('SB1 starts the conveyor; PX1 on I1.5 sees a part every 1.2 s. At 10 the conveyor stops and L1 lights. SB2 resets the CTU.',
            'SB1 يشغّل السير، والحساس PX1 على I1.5 يرى قطعة كل 1.2 s. عند 10 يقف السير وتضيء L1. SB2 يصفّر العداد CTU.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START', 'تشغيل', { role: 'start' }),
            W('I0.1', 'sb2', 'RESET', 'تصفير', { role: 'reset' }),
            W('I1.5', 'px1', 'part sensor', 'حساس القطع') ],
      do: [ W('Q0.0', 'k1', 'conveyor', 'السير'),
            W('Q0.1', 'l1', 'preset lamp', 'لمبة العدد', { col: 'pass' }),
            W('Q0.2', 'l2', 'pulse lamp', 'لمبة النبضة', { col: 'warn', quiet: true }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'reset' } ],
    init: () => ({ run: false, cv: 0, lastT: -1, iv: 0, belt: 0, sensor: false }),
    keep: (cs) => ({ belt: cs.belt, sensor: cs.sensor }),
    estop(cs) { cs.run = false; },
    /* plant model: parts pass PX1 every 1.2 s while the belt moves (a 120 ms pulse) */
    plant(cs, dt, q, sim) {
      if (q['Q0.0']) cs.belt += dt;
      cs.sensor = cs.belt % CONFIG.partMs >= CONFIG.partMs - CONFIG.partPulseMs;
      sim.dev.px1 = cs.sensor;
    },
    scan(cs, io, k) {
      if (io.R['I0.0']) cs.run = true;
      const rst = io.I['I0.1'];
      if (rst && cs.cv > 0) { cs.cv = 0; k.log('evReset', ['CTU · CV = 0'], 'warn'); }
      if (io.R['I1.5'] && !rst) {
        cs.cv = Math.min(999, cs.cv + 1);
        if (cs.lastT >= 0) cs.iv = io.t - cs.lastT;
        cs.lastT = io.t;
        k.log('evPart', ['PX1 · I1.5 · CV ' + cs.cv], 'accent');
        if (cs.cv === CONFIG.ctuPreset) k.log('evPreset', ['CTU · PV ' + CONFIG.ctuPreset], 'pass');
      }
      const q = cs.cv >= CONFIG.ctuPreset, conv = cs.run && !q;
      if (!conv) cs.lastT = -1;
      return { 'Q0.0': conv, 'Q0.1': q, 'Q0.2': io.I['I1.5'] };
    },
    motor: (cs, q) => ({ on: q['Q0.0'], pct: 100, dir: 1 }),
    state: (cs, q) => (q['Q0.0'] ? 'stateRun' : cs.cv >= CONFIG.ctuPreset ? 'stateStop' : 'stateIdle'),
    cells: [
      { k: 'odo', t: 'count', get: (cs) => cs.cv, digits: 3 },
      { k: 'num', t: 'preset', get: () => ({ v: String(CONFIG.ctuPreset), u: 'CTU' }) },
      { k: 'num', t: 'partsMin', get: (cs) => ({ v: cs.iv ? (60000 / cs.iv).toFixed(1) : '—', u: '/min' }) },
      { k: 'num', t: 'lastPart', get: (cs) => ({ v: cs.iv ? (cs.iv / 1000).toFixed(1) : '—', u: 's' }) },
    ],
    hmi: (cs, q) => ({ big: [cs.cv + ' / ' + CONFIG.ctuPreset], cls: cs.cv >= CONFIG.ctuPreset ? 'warn' : '', sub: [{ t: 'count' }, '· CTU'],
                       bar: Math.min(1, cs.cv / CONFIG.ctuPreset), run: q['Q0.0'] }),
  },

  { /* -------------------------------------------------------------- C6 */
    id: 'tank', n: 6, level: 'mid',
    name: L('TANK LEVEL with level sensors', 'منسوب خزان'),
    core: L('two floats, pump, low-level alarm', 'عوامتان، مضخة، إنذار منسوب منخفض'),
    note: L('The pump stops at the high float; a low level while the pump is commanded latches the alarm until the level recovers.',
            'تقف المضخة عند العوامة العليا، وانخفاض المنسوب أثناء أمر التشغيل يثبّت الإنذار حتى يعود المنسوب.'),
    hint: L('SB1 puts the pump in auto: it fills at 6 %/s to the high float LS2 and stops, the tank drains at 4 %/s. SB2 stops.',
            'SB1 يضع المضخة في الوضع الآلي: تملأ بمعدل 6 %/s حتى العوامة العليا LS2 ثم تقف، ويُصرَّف الخزان بمعدل 4 %/s. SB2 للإيقاف.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START', 'تشغيل', { role: 'start' }),
            W('I0.1', 'sb2', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }),
            W('I0.6', 'ls1', 'low float', 'عوامة سفلى'),
            W('I0.7', 'ls2', 'high float', 'عوامة عليا') ],
      do: [ W('Q0.0', 'k1', 'pump', 'مضخة'),
            W('Q0.1', 'l1', 'low alarm', 'إنذار منخفض', { col: 'fail' }),
            W('Q0.2', 'l2', 'filling', 'ملء', { col: 'pass', quiet: true }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'stop' } ],
    init: () => ({ run: false, alarm: false, level: CONFIG.tank.start, hi: false }),
    keep: (cs) => ({ level: cs.level, hi: cs.hi }),
    estop(cs) { cs.run = false; },
    /* plant model: fill 6 %/s with the pump on, drain 4 %/s with it off; the high float has 90/80 % travel */
    plant(cs, dt, q, sim) {
      const T = CONFIG.tank;
      cs.level = Math.max(0, Math.min(100, cs.level + (q['Q0.0'] ? T.fill : -T.drain) * dt / 1000));
      if (cs.level >= T.highOn) cs.hi = true; else if (cs.level < T.highOff) cs.hi = false;
      sim.dev.ls1 = cs.level >= T.low;
      sim.dev.ls2 = cs.hi;
    },
    scan(cs, io, k) {
      if (io.R['I0.0'] && io.I['I0.1']) cs.run = true;
      if (!io.I['I0.1']) cs.run = false;
      const pump = cs.run && !io.I['I0.7'];
      const was = cs.alarm;
      if (pump && !io.I['I0.6']) cs.alarm = true;
      if (io.I['I0.6']) cs.alarm = false;
      if (cs.alarm !== was) k.log(cs.alarm ? 'evAlarm' : 'evAlarmClr', [{ t: 'alarmLow' }, '· LS1 · I0.6'], cs.alarm ? 'fail' : 'muted');
      return { 'Q0.0': pump, 'Q0.1': cs.alarm, 'Q0.2': pump };
    },
    motor: (cs, q) => ({ on: q['Q0.0'], pct: 100, dir: 1 }),
    state: (cs, q) => (cs.alarm ? 'stateAlarm' : cs.run ? 'stateRun' : 'stateIdle'),
    cells: [
      { k: 'level', t: 'tankLevel' },
      { k: 'bool', t: ['K1 ·', { t: 'pump' }], get: (cs, q) => q['Q0.0'], col: 'grn' },
      { k: 'bool', t: 'alarmLow', get: (cs) => cs.alarm, col: 'red' },
      { k: 'rt', t: 'runTime' },
    ],
    hmi: (cs, q) => ({ big: [cs.level.toFixed(0) + ' %'], cls: cs.alarm ? 'acc' : '', sub: [{ t: 'tankLevel' }, '·', { t: q['Q0.0'] ? 'pump' : 'stateIdle' }],
                       bar: cs.level / 100, chip: cs.alarm ? 'LO' : null, run: q['Q0.0'] }),
  },

  { /* -------------------------------------------------------------- C7 */
    id: 'analog', n: 7, level: 'adv',
    name: L('ANALOGUE READING with NORM_X / SCALE_X', 'قراءة إشارة تناظرية'),
    core: L('raw 0–27648 → 0–100 %', 'تحويل القيمة الخام 0–27648 إلى 0–100 %'),
    note: L('Digital versus analogue signals, the controller’s conversion resolution, and turning raw values into engineering units.',
            'الفرق بين الإشارات الرقمية والتناظرية، ودقة التحويل داخل وحدة التحكم، وتحويل القيم الخام لقيم هندسية'),
    hint: L('Drag the AI0 knob, or focus it and use the arrow keys (1 %). Above 80 % the HI alarm pulses the buzzer; below 10 % the LO alarm shows.',
            'اسحب مقبض AI0 أو استخدم الأسهم عليه (1 %). فوق 80 % ينبض الجرس بإنذار حد أعلى، وتحت 10 % يظهر إنذار حد أدنى.'),
    wiring: {
      ai: [ W('AI0', 'pot1', 'pot 1', 'مقاومة 1') ],
      do: [ W('Q0.6', 'buzzer', 'HI alarm', 'إنذار أعلى', { quiet: true }) ],
    },
    controls: [ { pot: 'pot1', step: -1, lbl: '−1 %' }, { pot: 'pot1', step: 1, lbl: '+1 %' } ],
    init: () => ({ hi: false, lo: false }),
    scan(cs, io, k) {
      const pct = Math.min(1, Math.max(0, io.A.AI0 / CONFIG.rawSpan)) * 100;   // NORM_X then SCALE_X
      const hi = pct > CONFIG.ai.hi, lo = pct < CONFIG.ai.lo;
      if (hi !== cs.hi) { cs.hi = hi; k.log(hi ? 'evAlarm' : 'evAlarmClr', [{ t: 'alarmHigh' }, '· SCALE_X ' + pct.toFixed(1) + ' %'], hi ? 'warn' : 'muted'); }
      if (lo !== cs.lo) { cs.lo = lo; k.log(lo ? 'evAlarm' : 'evAlarmClr', [{ t: 'alarmLow' }, '· SCALE_X ' + pct.toFixed(1) + ' %'], lo ? 'accent' : 'muted'); }
      return { 'Q0.6': hi && io.t % 1000 < 500 };                                // buzzer pulses at 1 Hz
    },
    state: (cs) => (cs.hi || cs.lo ? 'stateAlarm' : 'stateRun'),
    cells: [
      { k: 'num', t: 'raw',   get: (cs, q, v) => ({ v: String(v.raw), u: '/ 27648' }) },
      { k: 'num', t: 'norm',  get: (cs, q, v) => ({ v: v.norm.toFixed(3), u: '0–1' }) },
      { k: 'num', t: 'scale', get: (cs, q, v) => ({ v: v.pct.toFixed(1), u: '%', cls: cs.hi ? 'warn' : cs.lo ? 'acc' : '' }) },
      { k: 'gauge', t: ['AI0 · 0–10 V'], get: (cs, q, v) => v.pct, volt: (cs, q, v) => v.volt },
    ],
    hmi: (cs, q, v) => ({ big: [v.pct.toFixed(1) + ' %'], cls: cs.hi ? 'warn' : cs.lo ? 'acc' : '', sub: ['SCALE_X · AI0'],
                          bar: v.pct / 100, chip: cs.hi ? 'HI' : cs.lo ? 'LO' : null, run: null }),
  },

  { /* -------------------------------------------------------------- C8 */
    id: 'speed', n: 8, level: 'adv',
    name: L('MOTOR SPEED by analogue output', 'التحكم في سرعة موتور'),
    core: L('AQ0 0–10 V → 0–300 rpm', 'AQ0 من 0–10 V إلى 0–300 rpm'),
    note: L('AQ0 = SCALE_X(NORM_X(AI0)) as 0–10 V; with the enable off the output is forced to 0 V and the rotor stops dead.',
            'AQ0 = SCALE_X(NORM_X(AI0)) بجهد 0–10 V، ومع فصل التمكين يُجبر الخرج على 0 V ويقف الموتور فورًا.'),
    hint: L('SB1 enables K1, SB2 (NC) stops. Turn AI0 to set AQ0 0–10 V; the rotor follows, 0–300 rpm, and L1 brightens with speed.',
            'SB1 يمكّن K1، وSB2 (NC) للإيقاف. أدر AI0 لضبط AQ0 من 0 إلى 10 V فيتبعه الموتور من 0 إلى 300 rpm وتزيد إضاءة L1 مع السرعة.'),
    wiring: {
      di: [ W('I0.0', 'sb1', 'START', 'تشغيل', { role: 'start' }),
            W('I0.1', 'sb2', 'STOP (NC)', 'إيقاف (NC)', { role: 'stop', nc: true }) ],
      ai: [ W('AI0', 'pot1', 'speed pot', 'ضبط السرعة') ],
      ao: [ W('AQ0', 'motor', 'speed out', 'مخرج السرعة') ],
      do: [ W('Q0.0', 'k1', 'enable', 'تمكين'),
            W('Q0.1', 'l1', 'tacho lamp', 'لمبة السرعة', { col: 'pass', quiet: true, tacho: true }) ],
    },
    controls: [ { dev: 'sb1', t: 'start' }, { dev: 'sb2', t: 'stop' } ],
    init: () => ({}),
    scan(cs, io) {
      const k1 = (io.I['I0.0'] || io.q['Q0.0']) && io.I['I0.1'];
      return { 'Q0.0': k1, 'Q0.1': k1, AQ0: k1 ? io.A.AI0 : 0 };
    },
    motor: (cs, q) => ({ on: q['Q0.0'] && q.AQ0 > 0, pct: (q.AQ0 || 0) / CONFIG.rawSpan * 100, dir: 1 }),
    state: (cs, q) => (q['Q0.0'] ? 'stateRun' : 'stateIdle'),
    cells: [
      { k: 'num', t: 'raw',   get: (cs, q, v) => ({ v: String(v.raw), u: 'AI0' }) },
      { k: 'num', t: 'scale', get: (cs, q, v) => ({ v: v.aqPct.toFixed(1), u: '% AQ0' }) },
      { k: 'rpm', t: 'motor' },
      { k: 'gauge', t: ['AQ0 · 0–10 V'], get: (cs, q, v) => v.aqPct, volt: (cs, q, v) => v.aqVolt },
    ],
    hmi: (cs, q, v) => ({ big: [v.aqPct.toFixed(0) + ' %'], cls: q['Q0.0'] ? '' : 'acc', sub: [Math.round(Math.abs(v.rpm)) + ' rpm · ' + v.aqVolt.toFixed(1) + ' V'],
                          bar: v.aqPct / 100, run: q['Q0.0'] }),
  },

  { /* -------------------------------------------------------------- C9 */
    id: 'hmi', n: 9, level: 'adv',
    name: L('CONTROL FROM THE HMI', 'التحكم من شاشة HMI'),
    core: L('start/stop and alarms from the KTP700', 'تشغيل وإيقاف وإنذارات من شاشة KTP700'),
    note: L('The physical push buttons are not wired: the operator works only from the KTP700, and the alarm must be reset there.',
            'الأزرار الميدانية غير موصلة: المشغّل يعمل من شاشة KTP700 فقط، ويجب تصفير الإنذار منها.'),
    hint: L('No field buttons: START and STOP live on the KTP700 screen. E-STOP latches an alarm that HMI RESET clears once the mushroom is released.',
            'لا توجد أزرار ميدانية: التشغيل والإيقاف من شاشة KTP700. الطوارئ تثبّت إنذارًا يُمسح بزر RESET في الشاشة بعد تحرير الزر.'),
    wiring: {
      di: [ W('I1.4', 'estop', 'E-STOP (NC)', 'طوارئ (NC)', { role: 'estop', nc: true }) ],
      do: [ W('Q0.0', 'k1', 'K1 coil', 'ملف K1'),
            W('Q0.1', 'l1', 'run lamp', 'لمبة تشغيل', { col: 'pass' }),
            W('Q0.2', 'l2', 'alarm lamp', 'لمبة إنذار', { col: 'fail' }),
            W('Q0.6', 'buzzer', 'buzzer', 'جرس') ],
    },
    controls: [ { dev: 'hmiStart', t: 'start', role: 'start' }, { dev: 'hmiStop', t: 'stop', role: 'stop' }, { dev: 'hmiReset', t: 'reset', role: 'reset' } ],
    hmiOnly: true,
    init: () => ({ alarm: false }),
    refuse: (cs, role) => (role === 'start' && cs.alarm ? 'refAlarm' : null),
    scan(cs, io, k) {
      const es = io.I['I1.4'];
      if (!es && !cs.alarm) { cs.alarm = true; k.log('evAlarm', ['E-STOP · I1.4'], 'fail'); }
      if (io.HR.reset && es && cs.alarm) { cs.alarm = false; k.log('evAlarmClr', ['HMI · RESET'], 'muted'); }
      const k1 = (io.H.start || io.q['Q0.0']) && !io.H.stop && !cs.alarm && es;
      return { 'Q0.0': k1, 'Q0.1': k1, 'Q0.2': cs.alarm, 'Q0.6': cs.alarm };
    },
    motor: (cs, q) => ({ on: q['Q0.0'], pct: 100, dir: 1 }),
    state: (cs, q) => (cs.alarm ? 'stateAlarm' : q['Q0.0'] ? 'stateRun' : 'stateIdle'),
    cells: [
      { k: 'bool', t: 'K1 · Q0.0', get: (cs, q) => q['Q0.0'], col: 'grn' },
      { k: 'bool', t: 'stateAlarm', get: (cs) => cs.alarm, col: 'red' },
      { k: 'rpm', t: 'motor' },
      { k: 'rt', t: 'runTime' },
    ],
    hmi: (cs, q) => ({ big: [{ t: cs.alarm ? 'stateAlarm' : q['Q0.0'] ? 'stateRun' : 'stateIdle' }], cls: cs.alarm ? 'bad' : q['Q0.0'] ? '' : 'acc',
                       sub: ['K1 · Q0.0'], ban: cs.alarm, run: q['Q0.0'] }),
  },
];

/* ================================================================== 4. UI_TEXT  [en, ar] */
const UI_TEXT = {
  appTitle: ['PLC TRAINER', 'لوحة تدريب PLC'],
  board: ['BOARD', 'اللوحة'],
  project: ['PROJECT', 'المشروع'],
  circuit: ['CIRCUIT', 'الدائرة'],
  of: ['of', 'من'],
  levelBeginner: ['beginner', 'مبتدئ'],
  levelMid: ['intermediate', 'متوسط'],
  levelAdv: ['advanced', 'متقدم'],
  stateIdle: ['IDLE', 'جاهز'],
  stateRun: ['RUNNING', 'قيد التشغيل'],
  stateTiming: ['TIMING', 'توقيت'],
  stateStop: ['STOPPED', 'متوقف'],
  stateEstop: ['E-STOP', 'إيقاف طوارئ'],
  stateAlarm: ['ALARM', 'إنذار'],
  live: ['live', 'مباشر'],
  sim: ['SIM', 'محاكاة'],
  noPlc: ['no PLC connected', 'لا يوجد اتصال بمتحكم'],
  scan: ['SCAN', 'دورة المسح'],
  run: ['run', 'تشغيل'],
  pause: ['pause', 'إيقاف مؤقت'],
  step: ['step', 'خطوة'],
  speed: ['speed', 'السرعة'],
  reset: ['reset', 'تصفير'],
  stopAll: ['stop all', 'إيقاف الكل'],
  start: ['START', 'تشغيل'],
  stop: ['STOP', 'إيقاف'],
  forward: ['FORWARD', 'أمام'],
  reverse: ['REVERSE', 'خلف'],
  estop: ['E-STOP', 'طوارئ'],
  jacks: ['I/O JACKS', 'مقابس الدخل والخرج'],
  inputs: ['INPUTS', 'عناصر الدخل'],
  outputs: ['OUTPUTS', 'عناصر الخرج'],
  analog: ['ANALOGUE', 'تناظري'],
  supply: ['SUPPLY', 'التغذية'],
  hmi: ['HMI', 'الشاشة'],
  motor: ['MOTOR', 'الموتور'],
  relay: ['RELAY', 'الريليهات'],
  contactors: ['CONTACTORS', 'الكونتاكتورات'],
  rail: ['TERMINALS', 'الترمينال'],
  timer: ['TIMER', 'المؤقت'],
  cycle: ['CYCLE', 'الدورة'],
  red: ['RED', 'أحمر'],
  amber: ['AMBER', 'أصفر'],
  green: ['GREEN', 'أخضر'],
  count: ['COUNT', 'العد'],
  preset: ['PRESET', 'القيمة المطلوبة'],
  partsMin: ['PARTS / MIN', 'قطعة / دقيقة'],
  lastPart: ['LAST PART', 'آخر قطعة'],
  runTime: ['RUN TIME', 'زمن التشغيل'],
  raw: ['RAW', 'القيمة الخام'],
  norm: ['NORM_X', 'التحويل إلى 0–1'],
  scale: ['SCALE_X', 'التحويل إلى 0–100%'],
  percent: ['percent', 'نسبة مئوية'],
  volt: ['V', 'فولت'],
  alarmHigh: ['HIGH', 'حد أعلى'],
  alarmLow: ['LOW', 'حد أدنى'],
  tripped: ['TRIPPED', 'مفصول'],
  sealIn: ['SEAL-IN', 'ذاكرة التشغيل'],
  howItWorks: ['how it works', 'كيف تعمل'],
  basicBuild: ['basic build, no HMI', 'النسخة الأساسية (بدون شاشة)'],
  fullBuild: ['full build with HMI', 'النسخة الكاملة (بشاشة HMI)'],
  hmiShare: ['the HMI alone is ≈ 58% of the cost', 'شاشة HMI ≈ 58% من التكلفة'],
  pricesAt: ['prices: December 2026', 'الأسعار: ديسمبر 2026'],
  components: ['COMPONENTS', 'المكونات'],
  qty: ['QTY', 'الكمية'],
  item: ['ITEM', 'الصنف'],
  priceEgp: ['EGP', 'ج.م'],
  imported: ['imported kit, before shipping, customs and tax', 'مستورد جاهز، قبل الشحن والجمارك والضريبة'],
  localBasic: ['local — basic', 'محلي — أساسي'],
  localFull: ['local — full', 'محلي — كامل'],
  spec: ['SPECIFICATION', 'المواصفات'],
  logTitle: ['EVENT LOG', 'سجل الأحداث'],
  logEmpty: ['> awaiting first event…', '> بانتظار أول حدث…'],
  evCircuit: ['circuit selected', 'اختيار الدائرة'],
  evStart: ['start pressed', 'ضغط تشغيل'],
  evStop: ['stop pressed', 'ضغط إيقاف'],
  evEstop: ['E-STOP pressed', 'ضغط الطوارئ'],
  evEstopRel: ['E-STOP released', 'تحرير الطوارئ'],
  evPickup: ['contactor picked up', 'كونتاكتور يعمل'],
  evDropout: ['contactor dropped out', 'كونتاكتور يفصل'],
  evTimer: ['timer elapsed', 'انتهاء المؤقت'],
  evPhase: ['phase changed', 'تغيّر الطور'],
  evPart: ['part counted', 'عدّ قطعة'],
  evPreset: ['preset reached', 'بلوغ القيمة المطلوبة'],
  evAlarm: ['alarm raised', 'إنذار'],
  evAlarmClr: ['alarm cleared', 'زوال الإنذار'],
  evPaused: ['simulation paused', 'إيقاف المحاكاة'],
  evResumed: ['simulation resumed', 'استئناف المحاكاة'],
  evSpeed: ['speed changed', 'تغيير السرعة'],
  evReset: ['counters reset', 'تصفير العدادات'],
  evAllOff: ['all outputs dropped', 'قطع كل المخارج'],
  evOverload: ['overload tripped', 'فصل حماية الحمل'],
  /* additions the screens need beyond the base table */
  state: ['state', 'الحالة'],
  cost: ['COST', 'التكلفة'],
  comparison: ['COMPARISON', 'المقارنة'],
  fullOnly: ['full build only', 'في النسخة الكاملة فقط'],
  importedRange: ['the project introduction quotes 1,300–4,300 USD for imported boards', 'مقدمة المشروع تذكر نطاق 1,300–4,300 USD للوحات المستوردة'],
  evInput: ['input changed', 'تغيّر دخل'],
  evOverloadRst: ['overload reset', 'إعادة حماية الحمل'],
  evLamp: ['lamp changed state', 'تغيّر حالة لمبة'],
  refEstop: ['refused — E-STOP latched', 'مرفوض — الطوارئ مضغوطة'],
  refNotWired: ['refused — not wired in this circuit', 'مرفوض — غير موصل في هذه الدائرة'],
  refAlarm: ['refused — alarm not reset', 'مرفوض — الإنذار لم يُصفَّر'],
  tankLevel: ['LEVEL', 'المنسوب'],
  pump: ['PUMP', 'مضخة'],
  on: ['ON', 'تشغيل'],
  off: ['OFF', 'فصل'],
  star: ['STAR', 'ستار'],
  dead: ['DEAD', 'فاصل'],
  delta: ['DELTA', 'دلتا'],
  boardAria: ['S7-1200 training board', 'لوحة تدريب S7-1200'],
  /* layout pass: short circuit names for the chips and the HMI title, status line, C7 keys, board notes */
  chip1: ['Seal-in', 'تثبيت ذاتي'],
  chip2: ['Fwd/Rev', 'أمام/خلف'],
  chip3: ['Traffic light', 'إشارة مرور'],
  chip4: ['Star-delta', 'ستار/دلتا'],
  chip5: ['Counter', 'عدّاد'],
  chip6: ['Tank level', 'منسوب خزان'],
  chip7: ['Analogue', 'تناظري'],
  chip8: ['Motor speed', 'سرعة موتور'],
  chip9: ['HMI', 'شاشة HMI'],
  simulation: ['SIMULATION', 'محاكاة'],
  plcOff: ['PLC disconnected', 'المتحكم PLC غير متصل'],
  paused: ['paused', 'متوقفة مؤقتًا'],
  stepKey: ['→', '←'],
  hmiOn: ['ON', 'تشغيل'],
  hmiBan: ['E-STOP · I1.4', 'إيقاف الطوارئ · I1.4'],
  lower: ['LOWER', 'خفض'],
  raise: ['RAISE', 'رفع'],
  noteC7: ['Field buttons not used in C7 — turn the AI0 knob', 'الأزرار الميدانية غير مستخدمة في C7 — أدر مقبض AI0'],
  noteC9: ['Field buttons disabled in C9 — drive it from the HMI', 'الأزرار الميدانية معطلة في C9 — التحكم من شاشة HMI'],
};

/* ================================================================== 5. STATE — one source of truth */
const sim = {
  circuit: 0,
  io: {
    in: new Array(14).fill(false),                   // I0.0 … I1.5
    out: new Array(10).fill(false),                  // Q0.0 … Q1.1
    analog: { AI0: Math.round(CONFIG.potStart.pot1 * CONFIG.rawSpan), AI1: Math.round(CONFIG.potStart.pot2 * CONFIG.rawSpan), AQ0: 0 },
  },
  /* physical device state: true = pressed / actuated / on */
  dev: { sb1: false, sb2: false, sb3: false, sb4: false, sb5: false, sb6: false, sb7: false, sb8: false,
         s1: false, s2: false, s3: false, s4: false, estop: false,
         px1: false, px2: false, ls1: false, ls2: false, r1: false,
         hmiStart: false, hmiStop: false, hmiReset: false },
  pulse: {},                                         // presses shorter than a scan are held for one scan
  pot: { pot1: CONFIG.potStart.pot1, pot2: CONFIG.potStart.pot2 },
  cs: CIRCUITS.map((c) => Object.assign(c.init(), { q: {}, rt: 0, wasRun: false })),
  eStopOk: true,
  paused: false,
  speed: 1,
  tMs: 0,                                            // simulated clock, ms
  acc: 0,                                            // sub-scan remainder, s
  motor: { rpm: 0, angle: 0, on: false },
  gauge: 0,
  log: [],
  lang: 'en',
  view: 'board',
  get phase() { return this.cs[this.circuit].ph; },
  get timers() { return this.cs[this.circuit].T; },
  get counts() { return this.cs[this.circuit].cv; },
};

/* ================================================================== ENGINE */
(function engine() {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const DI = BOARD.di.map((d) => d.addr);
  const DO = BOARD.do.map((d) => d.addr);
  const SPAN = CONFIG.rawSpan;
  const NAME = {};
  BOARD.devices.forEach((d) => { NAME[d.id] = d.name; });
  for (let i = 1; i <= 8; i++) NAME['r' + i] = 'R' + i;
  NAME.hmiStart = 'HMI START'; NAME.hmiStop = 'HMI STOP'; NAME.hmiReset = 'HMI RESET';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const cur = () => CIRCUITS[sim.circuit];
  const ccs = () => sim.cs[sim.circuit];
  const tr = (key) => { const v = UI_TEXT[key]; return v ? v[sim.lang === 'ar' ? 1 : 0] : key; };
  const lbl = (o) => (o ? o[sim.lang] : '');
  /* token text: a key, a literal, { t: key }, or an array of those */
  const tx = (x) => (x == null ? '' : Array.isArray(x) ? x.map(tx).join(' ')
    : typeof x === 'object' ? tr(x.t) : UI_TEXT[x] ? tr(x) : String(x));
  const fmt = (n) => n.toLocaleString('en-US');
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const hms = (ms) => { const s = Math.floor(ms / 1000); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  /* DOM writes go through these: a 20 Hz scan must not thrash the DOM. */
  const setText = (el, v) => { if (el && el._t !== v) { el._t = v; el.textContent = v; } };
  const toggle = (el, cls, on) => { on = !!on; const k = '_c' + cls; if (el && el[k] !== on) { el[k] = on; el.classList.toggle(cls, on); } };
  const setAttr = (el, a, v) => { const k = '_a' + a; if (el && el[k] !== v) { el[k] = v; el.setAttribute(a, v); } };
  const setStyle = (el, p, v) => { const k = '_s' + p; if (el && el[k] !== v) { el[k] = v; el.style.setProperty(p, v); } };

  /* ---------------------------------------------------------------- wiring tables, per circuit */
  const ZONE_OF = {};
  BOARD.devices.forEach((d) => { ZONE_OF[d.id] = d.zone; });
  ZONE_OF.r1 = ZONE_OF.r2 = 'relay';
  const WIRE = CIRCUITS.map((c) => {
    const w = c.wiring, di = w.di || [], dout = w.do || [], ai = w.ai || [], ao = w.ao || [];
    const all = di.concat(dout, ai, ao);
    const inMap = {};
    BOARD.di.forEach((d) => { inMap[d.addr] = { device: null }; });   // an unpatched jack reads 0
    di.forEach((d) => { inMap[d.addr] = d; });
    const devAddr = {};
    DI.forEach((a) => { if (inMap[a].device) devAddr[inMap[a].device] = a; });
    const byAddr = {}, devQ = {};
    all.forEach((d) => { byAddr[d.addr] = d; });
    dout.forEach((d) => { devQ[d.device] = DO.indexOf(d.addr); });
    const devOn = new Set(all.map((d) => d.device));
    devOn.add('estop');
    if (c.motor) devOn.add('motor');
    if (c.id === 'tank') devOn.add('tank');
    if (ao.length) devOn.add('sb');
    const zones = new Set(['supply', 'cpu', 'hmi', 'eth', 'jacks', 'rail']);
    devOn.forEach((id) => { if (ZONE_OF[id] && id !== 'estop') zones.add(ZONE_OF[id]); });
    if (ao.length) zones.add('sb');
    const counts = { DI: di.length, DO: dout.length, AI: ai.length, AO: ao.length };
    const list = di.concat(dout, ai, ao);
    return { di, dout, ai, ao, inMap, devAddr, byAddr, devQ, devOn, zones, counts, list };
  });

  /* ---------------------------------------------------------------- event log */
  let logId = 0, logDirty = true;
  function log(key, detail, col) {
    sim.log.unshift({ t: sim.tMs, key, detail: detail || [], col: col || 'accent', id: ++logId });
    if (sim.log.length > CONFIG.logKeep) sim.log.length = CONFIG.logKeep;
    logDirty = true;
  }

  /* ---------------------------------------------------------------- 6. SCAN */
  let prevIn = null, prevH = { start: false, stop: false, reset: false };
  const jolts = [];
  const devRaw = (id) => !!(sim.dev[id] || sim.pulse[id]);
  const kit = {
    ton(t, inp) {                                        // IEC TON, q latched while et = pt
      if (!inp) { t.et = 0; t.q = false; } else { t.et = Math.min(t.pre, t.et + CONFIG.scanMs); t.q = t.et >= t.pre; }
      return t.q;
    },
    log,
  };

  function readInputs(Wi) {
    for (let i = 0; i < 14; i++) {
      const m = Wi.inMap[DI[i]];
      sim.io.in[i] = m.device ? (m.nc ? !devRaw(m.device) : devRaw(m.device)) : false;
    }
  }

  function logOutput(Wi, addr, on) {
    const d = Wi.byAddr[addr];
    if (!d) return;
    const name = d.ctr || NAME[d.device];
    if (d.device === 'k1' || d.device === 'k2' || d.ctr) {
      log(on ? 'evPickup' : 'evDropout', [name + ' · ' + addr], on ? 'pass' : 'muted');
      if (on && (d.device === 'k1' || d.device === 'k2')) jolts.push(d.device);
    } else if (!d.quiet) {
      log('evLamp', [name + ' · ' + addr + ' ·', { t: on ? 'on' : 'off' }], on ? 'accent' : 'muted');
    }
  }

  function writeOutputs(q, silent) {
    const Wi = WIRE[sim.circuit];
    for (let i = 0; i < 10; i++) {
      const v = !!q[DO[i]];
      if (v !== sim.io.out[i]) { if (!silent) logOutput(Wi, DO[i], v); sim.io.out[i] = v; }
    }
    sim.io.analog.AQ0 = q.AQ0 | 0;
  }

  function motorFrom(c, cs, q) {
    const m = c.motor ? c.motor(cs, q) : null;
    sim.motor.on = !!(m && m.on);
    sim.motor.pct = m ? m.pct : 0;
    sim.motor.dir = m ? m.dir : 1;
    if (!sim.motor.on) sim.motor.rpm = 0;              // a DC motor with its enable off stops dead
  }

  function scan(silent) {
    const c = cur(), cs = ccs(), Wi = WIRE[sim.circuit], dt = CONFIG.scanMs;
    /* 1) plant (belt, tank) then read inputs and analogue values */
    if (c.plant) c.plant(cs, dt, cs.q, sim);
    readInputs(Wi);
    const I = {}, R = {};
    if (!prevIn) prevIn = sim.io.in.slice();
    for (let i = 0; i < 14; i++) { I[DI[i]] = sim.io.in[i]; R[DI[i]] = sim.io.in[i] && !prevIn[i]; }
    prevIn = sim.io.in.slice();
    const H = { start: devRaw('hmiStart'), stop: devRaw('hmiStop'), reset: devRaw('hmiReset') };
    const HR = { start: H.start && !prevH.start, stop: H.stop && !prevH.stop, reset: H.reset && !prevH.reset };
    prevH = H;
    sim.pulse = {};
    /* 2) e-stop supply state */
    sim.eStopOk = !sim.dev.estop;
    /* 3) the selected circuit's program */
    const out = c.scan(cs, { I, R, A: { AI0: sim.io.analog.AI0, AI1: sim.io.analog.AI1 }, q: cs.q, H, HR, t: sim.tMs, dt }, kit) || {};
    /* 4) e-stop supply gate — after the logic, before the outputs. Nothing bypasses it. */
    if (!sim.eStopOk) { for (const k in out) out[k] = 0; out.AQ0 = 0; }
    const q = {};
    DO.forEach((a) => { q[a] = !!out[a]; });
    q.AQ0 = out.AQ0 | 0;
    cs.q = q;                                           // aux contacts follow the real (gated) outputs
    /* 5) write outputs, motor and gauge targets; 6) transitions are logged inside writeOutputs */
    writeOutputs(q, silent);
    motorFrom(c, cs, q);
    const st = c.state(cs, q), running = st === 'stateRun' || st === 'stateTiming';
    if (running && !cs.wasRun) cs.rt = 0;
    if (running) cs.rt += dt;
    cs.wasRun = running;
    sim.tMs += dt;
  }

  /* drop every output in the same frame (e-stop, stop all, reset) */
  function dropAll() {
    const q = { AQ0: 0 };
    DO.forEach((a) => { q[a] = false; });
    ccs().q = q;
    writeOutputs(q);
    motorFrom(cur(), ccs(), q);
    readInputs(WIRE[sim.circuit]);
  }

  /* ---------------------------------------------------------------- actions */
  function setEstop(on) {
    sim.dev.estop = on;
    sim.eStopOk = !on;
    if (on) {
      log('evEstop', ['I1.4'], 'fail');
      CIRCUITS.forEach((c, i) => { if (c.estop) c.estop(sim.cs[i]); sim.cs[i].q = {}; });   // every seal-in is broken
      dropAll();
      const card = $('card');
      card.classList.remove('flick'); card.classList.add('flick');
      setTimeout(() => card.classList.remove('flick'), 320);
    } else {
      log('evEstopRel', ['I1.4'], 'pass');
      readInputs(WIRE[sim.circuit]);
    }
    root.classList.toggle('alert', on);
    $('app').classList.toggle('alert', on);
  }

  function stopAll() {
    CIRCUITS.forEach((c, i) => { if (c.estop) c.estop(sim.cs[i]); sim.cs[i].q = {}; });
    dropAll();
    log('evAllOff', ['Q0.0 … Q1.1'], 'warn');
  }

  function resetCircuit() {
    const c = cur(), cs = ccs();
    Object.assign(cs, c.init(), c.keep ? c.keep(cs) : {}, { q: {}, rt: 0, wasRun: false });
    dropAll();
    log('evReset', ['C' + c.n], 'warn');
    applyCircuit();
  }

  function selectCircuit(i, quiet) {
    if (i < 0 || i >= CIRCUITS.length) return;
    const changed = i !== sim.circuit;
    sim.circuit = i;
    const c = cur(), cs = ccs();
    sim.dev.px1 = sim.dev.ls1 = sim.dev.ls2 = false;     // plant-driven devices belong to their circuit
    if (c.plant) c.plant(cs, 0, cs.q, sim);
    writeOutputs(cs.q, true);                            // restore this circuit's own output image
    motorFrom(c, cs, cs.q);
    if (sim.motor.on && sim.motor.pct >= 0) sim.motor.rpm = sim.motor.dir * sim.motor.pct / 100 * CONFIG.maxRpm;
    readInputs(WIRE[i]);
    prevIn = null;
    if (!sim.paused) scan(true);                         // settle: the resting outputs appear without log noise
    applyCircuit();
    if (!quiet && changed) log('evCircuit', ['C' + c.n], 'accent');
    store('wensh.circuit', String(i));
  }

  function setPaused(p) {
    sim.paused = p;
    root.classList.toggle('paused', p);
    log(p ? 'evPaused' : 'evResumed', ['t = ' + hms(sim.tMs)], 'muted');
    const b = $('bRun');
    b.setAttribute('aria-pressed', String(p));
    const t = $('bRunTx'); t.dataset.t = p ? 'run' : 'pause'; t.textContent = tr(t.dataset.t);
  }

  function stepSim() {
    scan(); scan();                                      // 100 ms of simulated time
    integrate(0.1);
  }

  function cycleSpeed() {
    const s = CONFIG.speeds, i = (s.indexOf(sim.speed) + 1) % s.length;
    sim.speed = s[i];
    setText($('spd'), sim.speed + '×');
    log('evSpeed', [sim.speed + '×'], 'muted');
  }

  /* integrate the physical things that move: rotor and gauge needle (sim seconds) */
  function integrate(dt) {
    const m = sim.motor;
    if (m.on) {
      const tgt = m.pct < 0 ? m.rpm : m.dir * m.pct / 100 * CONFIG.maxRpm;   // pct < 0: coasting
      m.rpm += (tgt - m.rpm) * (1 - Math.exp(-dt / CONFIG.motorTau));
    } else m.rpm = 0;
    m.angle = (m.angle + m.rpm / 60 * 360 * dt) % 360;
    const gt = gaugeTarget();
    sim.gauge += (gt - sim.gauge) * (1 - Math.exp(-dt / CONFIG.gaugeTau));
  }

  function derived() {
    const raw = sim.io.analog.AI0, norm = clamp(raw / SPAN, 0, 1), aq = sim.io.analog.AQ0, aqN = clamp(aq / SPAN, 0, 1);
    return { raw, norm, pct: norm * 100, volt: norm * 10, aqPct: aqN * 100, aqVolt: aqN * 10, rpm: sim.motor.rpm, sub: sim.acc * 1000 };
  }
  function gaugeTarget() {
    const g = cur().cells.find((x) => x.k === 'gauge');
    return g ? g.get(ccs(), ccs().q, derived()) : 0;
  }

  /* ================================================================== 7. BUILD — the board SVG on a fixed 1180 × 760 grid
     The board is a physical panel: it is NOT mirrored in Arabic. Only the surrounding UI mirrors
     (header order, panel sides, text alignment and the patch-lead flow direction). Arabic labels on the
     board are set right-to-left at the same positions; Latin codes inside them are isolated. */
  const svg = $('boardSvg'), wrap = $('boardWrap'), canvas = $('boardCanvas'), hits = $('hits'), tip = $('tip');
  const VB = { w: 1180, h: 760 };
  let R = {};                   // element references into the current board
  const JP = {};                // jack positions by address
  let ANCH = {};                // patch-lead routes by device id
  const DEV = {};
  BOARD.devices.forEach((d) => { DEV[d.id] = d; });
  const f = (n) => Math.round(n * 10) / 10;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* bidi: in Arabic every Latin run (codes, units, numbers) is isolated left-to-right */
  const AR_RE = /[؀-ۿ]/;
  const LAT_RE = /[A-Za-z0-9(][A-Za-z0-9 .,:/×"'()+=\-–_·%Ωµ*]*[A-Za-z0-9"%Ω)×]|[A-Za-z0-9]/g;
  const isAr = (s) => AR_RE.test(s);
  function wrapRuns(s, open, close, e) {
    e = e || esc;
    let out = '', i = 0;
    s.replace(LAT_RE, (m, off) => { out += e(s.slice(i, off)) + open + e(m) + close; i = off + m.length; return m; });
    return out + e(s.slice(i));
  }
  /* order codes (6ES7214-1AG40-0XB0, S7-1200 …) never break across lines */
  const escCode = (t) => esc(t).replace(/\b[A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+\b/g, '<span class="nw">$&</span>');
  function rich(s) {
    s = s == null ? '' : String(s);
    return sim.lang === 'ar' ? wrapRuns(s, '<bdi dir="ltr">', '</bdi>', escCode) : escCode(s);
  }
  const svgRich = (s) => wrapRuns(s, '<tspan class="ltr">', '</tspan>');
  /* pos: l / m / r = where the text sits physically; Arabic text runs right-to-left from that point */
  const anc = (pos, ar) => (pos === 'm' ? 'middle' : (pos === 'l') !== ar ? 'start' : 'end');
  function T(cls, x, y, s, pos, extra) {
    s = s == null ? '' : String(s);
    pos = pos || 'l';
    const ar = sim.lang === 'ar' && isAr(s);
    return `<text class="${cls}" x="${f(x)}" y="${f(y)}" text-anchor="${anc(pos, ar)}" data-pos="${pos}"` +
      `${ar ? ' direction="rtl"' : ''}${extra || ''}>${ar ? svgRich(s) : esc(s)}</text>`;
  }
  function setSvgText(el, s) {
    if (!el) return;
    s = s == null ? '' : String(s);
    if (el._t === s) return;
    el._t = s;
    const ar = sim.lang === 'ar' && isAr(s);
    if (ar) { el.innerHTML = svgRich(s); el.setAttribute('direction', 'rtl'); }
    else { el.textContent = s; el.removeAttribute('direction'); }
    el.setAttribute('text-anchor', anc(el.dataset.pos || 'l', ar));
  }
  const RC = (cls, x, y, w, h, rx, extra) => `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(Math.max(0, w))}" height="${f(Math.max(0, h))}"${rx ? ` rx="${rx}"` : ''}${extra || ''}/>`;
  const CI = (cls, x, y, r, extra) => `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"${extra || ''}/>`;

  function zrect(name) { const z = BOARD.zones[name].r; return { x: z[0], y: z[1], w: z[2], h: z[3] }; }
  function zcontent(name) { const r = zrect(name); return { x: r.x + 12, y: r.y + 28, w: r.w - 24, h: r.h - 36 }; }
  function zopen(name) {
    const z = BOARD.zones[name], r = zrect(name);
    const cap = T('silk', r.x + 12, r.y + 16, z.t ? tr(z.t) : z.cap, 'l', z.t ? ` data-t="${z.t}"` : '');
    return `<g class="zone${z.os ? ' os' : ''}" data-zone="${name}" style="--i:${z.i}">` + RC('zbox', r.x, r.y, r.w, r.h, 4) + cap;
  }

  function defs() {
    return '<defs>' +
      '<linearGradient id="gFrame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1420"/><stop offset="1" stop-color="#0a0f18"/></linearGradient>' +
      '<radialGradient id="gLampOff" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#1a2333"/><stop offset="0.7" stop-color="#0c111c"/></radialGradient>' +
      '<radialGradient id="gGloss" cx="35%" cy="30%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gBezel" cx="40%" cy="35%" r="70%"><stop offset="0" style="stop-color:var(--line-strong)"/><stop offset="1" style="stop-color:var(--node-fill)"/></radialGradient>' +
      '<linearGradient id="gMotor" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--node-fill)"/><stop offset="0.45" style="stop-color:var(--line-strong)"/><stop offset="1" style="stop-color:var(--node-fill)"/></linearGradient>' +
      '<pattern id="pHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" style="fill:var(--node-fill)"/><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--line-strong)" stroke-width="2"/></pattern>' +
      '<pattern id="pTerm" width="10" height="14" patternUnits="userSpaceOnUse"><rect x="0.5" y="0.5" width="9" height="13" rx="1" style="fill:var(--line-strong);stroke:var(--dim)" stroke-width="0.5"/><circle cx="5" cy="4" r="1.8" style="fill:var(--node-fill)"/><circle cx="5" cy="10" r="1.8" style="fill:var(--node-fill)"/></pattern>' +
      '</defs>';
  }

  function drawSupply() {
    const o = [];
    o.push(RC('blk', 38, 52, 52, 86, 3), RC('mcb-lev', 50, 62, 28, 18, 2));
    o.push(T('lbl b', 64, 104, 'MCB', 'm'), T('lbl', 64, 122, '2P 6A', 'm'));
    ['F1', 'F2'].forEach((n, i) => { o.push(RC('blk', 38 + i * 28, 146, 24, 46, 2), T('lbl', 50 + i * 28, 169, n, 'm')); });
    o.push(RC('blk', 98, 52, 88, 140, 3), T('lbl b', 106, 70, '24 V DC'), T('lbl', 106, 88, '5 A · 120 W'));
    o.push(CI('led g', 176, 64, 3.5));
    o.push(CI('term-p', 120, 152, 7), CI('term-n', 164, 152, 7));
    o.push(T('lbl', 120, 176, '24V', 'm'), T('lbl', 164, 176, '0V', 'm'));
    return o.join('');
  }

  function drawCpu() {
    const o = [];
    o.push(RC('blk', 234, 52, 276, 140, 4));
    o.push(T('lbl', 246, 68, 'SIMATIC S7-1200'), T('lbl b', 246, 86, 'CPU 1214C'), T('lbl', 246, 103, 'DC/DC/DC'));
    [['ledRun', 'RUN', 406], ['ledStop', 'STOP', 446], ['ledErr', 'ERROR', 487]].forEach(([id, n, x], i) => {
      o.push(CI('led' + (i === 0 ? ' run' : ''), x, 66, 3.5, ` id="${id}"`), T('lbl', x, 82, n, 'm'));
    });
    const x0 = 272, pitch = (500 - x0) / 14;
    o.push(T('lbl', 246, 126, 'DI'), T('lbl', 246, 144, 'DO'));
    for (let i = 0; i < 14; i++) o.push(RC('led', x0 + i * pitch, 123, pitch - 3, 6, 1, ` id="cpuDi${i}"`));
    for (let i = 0; i < 10; i++) o.push(RC('led', x0 + i * pitch, 141, pitch - 3, 6, 1, ` id="cpuDo${i}"`));
    o.push(RC('port', 474, 167, 24, 17, 2), CI('led g', 464, 172, 2.5));
    o.push(T('lbl', 246, 176, 'X1 PROFINET · AI0 AI1'));
    return o.join('');
  }

  function drawSb() {
    const o = [], cx = 586;
    o.push(RC('blk', 558, 52, 56, 140, 3), T('lbl b', cx, 68, 'SB', 'm'), T('lbl', cx, 85, '1232', 'm'), T('lbl', cx, 101, 'AQ ×1', 'm'));
    o.push(`<g class="jack a" id="sbJack" data-tip="AQ0">${CI('jhit', cx, 146, 12)}${CI('ring', cx, 146, 6)}${CI('hole', cx, 146, 3)}${T('addr', cx, 170, 'AQ0', 'm')}</g>`);
    return o.join('');
  }

  function drawHmi() {
    const o = [], ar = sim.lang === 'ar';
    const sx = 680, sy = 56, sw = 240, sh = 144;            // 800 × 480 panel, 5:3
    R.hmiBox = { sx, sy, sw, sh };
    o.push('<g class="hmi">', RC('bezel', 662, 52, 276, 174, 6), RC('scr', sx, sy, sw, sh, 3));
    o.push(T('lbl', 800, 214, 'KTP700 Basic PN · 7"', 'm'));
    o.push(T('ttl', ar ? sx + sw - 10 : sx + 10, sy + 14, '', ar ? 'r' : 'l', ' id="hmiTtl"'), CI('run', ar ? sx + 11 : sx + sw - 11, sy + 13, 3.5, ' id="hmiRun"'));
    o.push(RC('chipbg', sx + sw - 46, sy + 26, 36, 17, 3, ' id="hmiChip"'), T('chiptx', sx + sw - 28, sy + 35, '', 'm', ' id="hmiChipTx"'));
    o.push(T('big', sx + sw / 2, sy + 60, '', 'm', ' id="hmiBig"'), T('sub', sx + sw / 2, sy + 84, '', 'm', ' id="hmiSub"'));
    o.push(RC('trk', sx + 12, sy + 99, sw - 24, 5, 2.5, ' id="hmiTrk"'), RC('fil', sx + 12, sy + 99, 0, 5, 2.5, ' id="hmiFil"'));
    o.push(RC('ban', sx + 10, sy + 74, sw - 20, 20, 3, ' id="hmiBan"'), T('bantx', sx + sw / 2, sy + 84, tr('hmiBan'), 'm', ' id="hmiBanTx"'));
    for (let i = 0; i < 3; i++) o.push(`<g class="sk" id="hmiK${i}">${RC('', 0, 0, 10, 26, 4)}${T('', 0, 0, '', 'm')}</g>`);
    o.push('</g>');
    return o.join('');
  }

  function drawEth() {
    const o = [];
    o.push(RC('blk', 986, 52, 156, 140, 3), T('lbl', 994, 70, 'ETH SWITCH · 5 PORT'), T('lbl', 994, 88, 'Cat6 · RJ45'));
    for (let i = 0; i < 5; i++) {
      const x = 994 + i * 28.5;
      o.push(RC('port', x, 148, 22, 18, 2), CI(i < 2 ? 'led g' : 'led', x + 11, 138, 3), T('lbl', x + 11, 178, 'P' + (i + 1), 'm'));
    }
    return o.join('');
  }

  /* jack field: three rows on a 36-unit pitch, 14 cells; the lane at the left of each cell carries the leads down */
  const JROWS = [{ ids: DI, cls: 'i', lab: 'DI', y: 296 }, { ids: DO, cls: 'o', lab: 'DO', y: 332 }, { ids: ['AI0', 'AI1', 'AQ0'], cls: 'a', lab: 'AI · AQ', y: 368 }];
  const CELL0 = 100, CELLW = 74.4;
  function drawJacks(hit) {
    const o = [];
    let j = 0;
    JROWS.forEach((row) => {
      o.push(T('lbl', 38, row.y, row.lab));
      row.ids.forEach((addr, i) => {
        const x = CELL0 + i * CELLW + 22, y = row.y;
        JP[addr] = [x, y];
        o.push(`<g class="jack ${row.cls} dim" data-addr="${addr}" data-tip="${addr}" tabindex="${j === 0 ? 0 : -1}" role="img" aria-label="${addr}" style="--j:${j++}">` +
          CI('jhit', x, y, 12) + CI('jfr', x, y, 10) + CI('ring', x, y, 6) + CI('hole', x, y, 3) + T('addr', x + 11, y, addr) + '</g>');
      });
    });
    ['pot1', 'pot2'].forEach((id, i) => {
      const [x, y] = DEV[id].at, kr = 12, rr = 15;
      ANCH[id] = { pot: x, y: y + rr + 1 };
      const a0 = -135 * Math.PI / 180, a1 = 135 * Math.PI / 180;
      const arc = `M${f(x + rr * Math.sin(a0))} ${f(y - rr * Math.cos(a0))}A${rr} ${rr} 0 1 1 ${f(x + rr * Math.sin(a1))} ${f(y - rr * Math.cos(a1))}`;
      o.push(`<g class="pot dev" id="d-${id}"><path class="pot-ring" d="${arc}"/>${CI('potk', x, y, kr)}` +
        `<g transform="translate(${f(x)},${f(y)})"><g id="pp-${id}"><line class="potp" x1="0" y1="-2" x2="0" y2="${-(kr - 2)}"/></g></g>` +
        T('lbl n', x + 22, y - 7, NAME[id] + ' · AI' + i) + T('lbl mono', x + 22, y + 8, '0.0 V', 'l', ` id="pv-${id}"`) + '</g>');
      hit.push({ id, kind: 'pot', x: x - 22, y: y - 22, w: 44, h: 44, aria: NAME[id] + ' · AI' + i });
    });
    return o.join('');
  }

  /* field devices: patch leads come down a lane on the device's left and turn in at its row */
  const FROWS = [467, 521, 575, 629];
  const COL_LANE = { 82: 29.5, 170: 120, 258: 208, 476: 434, 546: 512 };
  const laneFor = (x, y) => COL_LANE[x] + FROWS.indexOf(y) * (x === 476 ? 2 : 2.5);
  function drawPb(d, x, y, hit) {
    const r = 14;
    ANCH[d.id] = { lane: laneFor(x, y), y, x: x - r - 2 };
    hit.push({ id: d.id, kind: 'pb', x: x - 26.5, y: y - 26.5, w: 53, h: 53, aria: d.name });
    return `<g transform="translate(${x},${y})"><g class="pb dev" id="d-${d.id}">${CI('bez', 0, 0, r)}` +
      `<g class="cap">${CI('cap' + d.cap, 0, 0, 10)}${CI('hl', 0, -2.5, 6)}</g>${T('lbl n', 0, r + 11, d.name, 'm')}</g></g>`;
  }
  function drawSel(d, x, y, hit) {
    const r = 14;
    ANCH[d.id] = { lane: laneFor(x, y), y, x: x - r - 2 };
    hit.push({ id: d.id, kind: 'sel', x: x - 26.5, y: y - 26.5, w: 53, h: 53, aria: d.name, toggle: true });
    return `<g transform="translate(${x},${y})"><g class="sel dev" id="d-${d.id}">${CI('bez', 0, 0, r)}` +
      `<g class="lever"><rect class="lev" x="-2" y="-8" width="4" height="16" rx="2"/>${CI('lev', 0, -5.5, 1.4)}</g>` +
      T('lbl', -r - 5, -r + 2, '0', 'm') + T('lbl', r + 5, -r + 2, '1', 'm') + T('lbl n', 0, r + 11, d.name, 'm') + '</g></g>';
  }
  function drawEs(d, x, y, hit) {
    const r = 18;                                       // 36-unit head, 2-unit ring
    ANCH.estop = { lane: 416, y, x: x + r + 2 };          // from the right gutter, clear of the note band
    hit.push({ id: 'estop', kind: 'es', x: x - 26, y: y - 26, w: 52, h: 52, aria: 'E-STOP', toggle: true });
    return `<g transform="translate(${x},${y})"><g class="es dev" id="d-estop">${CI('es-ring', 0, 0, r)}` +
      `<g class="mush">${CI('es-cap', 0, 0, 13)}${CI('hl', 0, -3.5, 8)}</g>` + T('lbl b', 0, r + 14, tr('estop'), 'm', ' data-t="estop"') + '</g></g>';
  }
  function drawPx(d, x, y) {
    ANCH[d.id] = d.id === 'px1' ? { lane: 302.5, y, x: x - 7 } : { lane: 418, y, x: x + 7 };
    return `<g transform="translate(${x},${y})"><g class="sens dev" id="d-${d.id}">${RC('body', -6, -9, 12, 16, 1.5)}` +
      '<path class="thr" d="M-6 -5.5h12M-6 -2h12M-6 1.5h12"/>' + RC('face', -5, 7, 10, 3, 0) + CI('led', 0, -12.5, 2.2, ` id="led-${d.id}"`) +
      T('lbl', 0, 22, d.name, 'm') + '</g></g>';
  }
  function drawLs(d, x, y) {
    ANCH[d.id] = d.id === 'ls1' ? { lane: 305, y, x: x - 8 } : { lane: 420.5, y, x: x + 8 };
    return `<g transform="translate(${x},${y})"><g class="sens dev" id="d-${d.id}">${RC('body', -7, -4, 14, 10, 1.5)}` +
      `<g transform="translate(-5,-4)"><line class="lev" x1="0" y1="0" x2="10" y2="-7"/></g>${CI('led', 4, 1, 1.8, ` id="led-${d.id}"`)}` +
      T('lbl', 0, 18, d.name, 'm') + '</g></g>';
  }

  function drawInputs(hit) {
    const o = [];
    BOARD.devices.filter((d) => d.zone === 'inputs' && d.kind !== 'es').forEach((d) => {
      const [x, y] = d.at;
      if (d.kind === 'pb') o.push(drawPb(d, x, y, hit));
      else if (d.kind === 'sel') o.push(drawSel(d, x, y, hit));
      else if (d.kind === 'px') o.push(drawPx(d, x, y));
      else if (d.kind === 'ls') o.push(drawLs(d, x, y));
    });
    return o.join('');
  }

  function drawOutputs() {
    const o = [];
    BOARD.devices.filter((d) => d.zone === 'outputs').forEach((d) => {
      const [x, y] = d.at;
      if (d.kind === 'lamp') {
        const r = 14;
        ANCH[d.id] = { lane: laneFor(x, y), y, x: x - r - 2 };
        o.push(`<g transform="translate(${x},${y})"><g class="lamp dev" id="d-${d.id}" style="--lc:${LAMP_COL[d.col]}">` +
          CI('lbz', 0, 0, r) + CI('tint', 0, 0, 12.2) + CI('lens', 0, 0, 11.5) + CI('gloss', 0, 0, 11.5) +
          CI('spec', -4, -4.4, 1.3) + T('lbl n', 0, r + 11, d.name, 'm') + '</g></g>');
      } else if (d.kind === 'bz') {
        ANCH.buzzer = { down: x, y: y - 15 };
        o.push(`<g transform="translate(${x},${y})"><g class="bz dev" id="d-buzzer">${CI('grille', 0, 0, 14)}` +
          CI('slt', 0, 0, 10) + CI('slt', 0, 0, 6) + CI('slt', 0, 0, 2) + T('lbl n', 0, 26, d.name, 'm') + '</g></g>');
      } else if (d.kind === 'tank') {
        const hh = 80, hw = 14;
        R.tankGeom = { x, y, hh, hw };
        ANCH.tank = { down: x, y: y - hh - 1 };
        const yl = y + hh - 2 * hh * CONFIG.tank.low / 100, yh = y + hh - 2 * hh * CONFIG.tank.highOn / 100;
        o.push(`<g class="tank dev" id="d-tank">` + RC('vessel', x - hw, y - hh, 2 * hw, 2 * hh, 4) +
          RC('water', x - hw + 2, y + hh - 2, 2 * hw - 4, 0, 0, ' id="tankWater"') +
          CI('flt', x - hw - 6, yl, 3.5, ' id="flt-ls1"') + CI('flt', x - hw - 6, yh, 3.5, ' id="flt-ls2"') +
          T('lbl', x + hw + 5, yl, 'LS1') + T('lbl', x + hw + 5, yh, 'LS2') +
          T('lbl n', x, y + hh + 18, d.name, 'm') + '</g>');
      }
    });
    o.push(T('phase', 630, 560, '', 'm', ' id="phaseTx"'));
    return o.join('');
  }

  function drawContactors() {
    const o = [], w = 120, h = 44;
    ['k1', 'k2'].forEach((id, n) => {
      const [x, y] = DEV[id].at;
      ANCH[id] = { lane: 780 + n * 4, y, x: x - w / 2 - 1 };
      const poles = [4, 24, 44];
      const fix = poles.map((px) => `M${px} ${f(-h * 0.06)}v${f(h * 0.14)}M${px} ${f(h * 0.3)}v${f(h * 0.14)}`).join('');
      o.push(`<g transform="translate(${x},${y})"><g class="ctr dev" id="d-${id}">` + RC('body', -w / 2, -h / 2, w, h, 4) +
        T('lbl b', -w / 2 + 8, -8, DEV[id].name) + T('lbl', -w / 2 + 8, 10, 'LC1D09') +
        RC('coil', w / 2 - 24, -h / 2 + 4, 16, 9, 1.5) + `<path class="fixp" d="${fix}"/><g class="poles">` +
        poles.map((px) => RC('bar', px - 4, h * 0.08, 8, h * 0.14 + 1.5, 0)).join('') + '</g></g></g>');
    });
    return o.join('');
  }

  function drawRelay(hit) {
    const o = [];
    o.push(RC('blk', 802, 594, 164, 60, 3));
    for (let i = 0; i < 8; i++) {
      const x = 806 + (i % 4) * 39, y = 598 + Math.floor(i / 4) * 28;
      o.push(RC('rcube', x, y, 35, 24, 2), CI('rled', x + 28, y + 8, 3, ` id="rled${i}"`), T('lbl', x + 5, y + 15, 'R' + (i + 1)));
      if (i === 0) {
        o.push(RC('tripbox', x - 1, y - 1, 37, 26, 3, ' id="tripBox"'));
        hit.push({ id: 'r1', kind: 'trip', x: x + 17.5 - 27, y: y + 12 - 23, w: 54, h: 46, sq: true, aria: 'R1 · overload', toggle: true });
      }
    }
    ANCH.r1 = { lane: 788, y: 610, x: 805 };
    ANCH.r2 = { lane: 776, via: 593, x: 862, y: 597 };
    o.push(T('trip', 962, 582, tr('tripped'), 'r', ' id="tripTx" data-t="tripped"'));
    return o.join('');
  }

  function drawMotor() {
    const o = [], cx = 1076, bw = 40, by = 446, bh = 70, k = 1.3;
    let ribs = '';
    for (let yy = by + 8; yy < by + bh - 4; yy += 7) ribs += `M${cx - bw / 2 + 3} ${yy}h${bw - 6}`;
    const wr = 16, wy = 558;
    ANCH.motor = { down: cx, y: by - 2 };
    const blade = [0, 120, 240].map((a) => {
      const p = (px, py) => { const t = a * Math.PI / 180; return f(px * Math.cos(t) - py * Math.sin(t)) + ' ' + f(px * Math.sin(t) + py * Math.cos(t)); };
      return `M${p(-1.6 * k, -2 * k)}L${p(-3.4 * k, -11 * k)}L${p(3.4 * k, -11 * k)}L${p(1.6 * k, -2 * k)}Z`;
    }).join('');
    o.push(`<g class="mot dev" id="d-motor">` + RC('body', cx - bw / 2, by, bw, bh, 6) + `<path class="rib" d="${ribs}"/>` +
      RC('blk', cx - 17, by + bh, 34, 14, 2) + RC('shaft', cx - 2.5, by + bh + 14, 5, 10, 0) + CI('win', cx, wy, wr) +
      `<g transform="translate(${cx},${wy})"><g id="rotor"><path class="blade" d="${blade}"/>${CI('blk', 0, 0, 3)}</g>` +
      CI('blur', 0, 0, 11, ' id="rotBlur" pathLength="100" stroke-dasharray="30 70" opacity="0"') + '</g>' +
      T('lbl b', cx, 590, 'M1 · JGY370', 'm') + T('lbl', cx, 606, '24 V DC · 0–300 rpm', 'm') +
      T('lbl n mono', cx, 624, '0 rpm', 'm', ' id="motRpm"') + '</g>');
    return o.join('');
  }

  function drawRail() {
    return RC('rail-duct', 140, 690, 1002, 10, 2) + RC('rail-din', 38, 719, 1104, 6, 0) + RC('rail-term', 42, 712, 1096, 14, 0);
  }

  /* the note a circuit shows when it does not use the field buttons */
  function drawNote() {
    return '<g class="bnote" id="bnote" style="display:none">' + RC('', 112, 415, 288, 36, 5) +
      T('', 256, 426.5, '', 'm', ' id="bnote1"') + T('k2', 256, 441.5, '', 'm', ' id="bnote2"') + '</g>';
  }

  function buildBoard() {
    R = { hmiBox: null };
    ANCH = {};
    const hit = [], s = [defs()];
    s.push(RC('frame', 6, 6, 1168, 748, 8), RC('face', 14, 14, 1152, 732, 4));
    [[12, 12], [1168, 12], [12, 748], [1168, 748]].forEach(([x, y]) => s.push(CI('screw', x, y, 3)));
    s.push(zopen('supply'), drawSupply(), '</g>');
    s.push(zopen('cpu'), drawCpu(), '</g>');
    s.push(zopen('sb'), drawSb(), '</g>');
    s.push(zopen('hmi'), drawHmi(), '</g>');
    s.push(zopen('eth'), drawEth(), '</g>');
    s.push(zopen('jacks'), drawJacks(hit), '</g>');
    s.push(zopen('inputs'), drawInputs(hit), '</g>');
    const es = DEV.estop;
    s.push('<g class="zone" data-zone="estop" style="--i:5">', drawEs(es, es.at[0], es.at[1], hit), '</g>');
    s.push(zopen('outputs'), drawOutputs(), '</g>');
    s.push(zopen('contactors'), drawContactors(), '</g>');
    s.push(zopen('relay'), drawRelay(hit), '</g>');
    s.push(zopen('motor'), drawMotor(), '</g>');
    s.push(zopen('rail'), drawRail(), '</g>');
    s.push('<g id="patchA" class="patches"></g><g id="patchB" class="patches out"></g>');
    s.push(drawNote());
    svg.innerHTML = s.join('');
    svg.setAttribute('aria-label', tr('boardAria'));

    /* overlay: one real <button> per board control (keyboard + screen readers), in board units */
    for (let i = 0; i < 3; i++) hit.push({ id: 'hmi' + i, kind: 'hmi', x: 0, y: 0, w: 0, h: 0, sq: true, aria: 'HMI' });
    hits.innerHTML = hit.map((h) => {
      const pot = h.kind === 'pot';
      return `<button type="button" class="${h.sq ? 'sq' : ''}" data-dev="${h.id}" data-kind="${h.kind}" aria-label="${esc(h.aria)}"` +
        (h.toggle ? ' aria-pressed="false"' : '') + (pot ? ' role="slider" aria-valuemin="0" aria-valuemax="100" data-pot="1"' : '') +
        ` style="left:${f(h.x)}px;top:${f(h.y)}px;width:${f(h.w)}px;height:${f(h.h)}px"></button>`;
    }).join('');

    /* references */
    R.jack = {};
    svg.querySelectorAll('.jack[data-addr]').forEach((g) => { R.jack[g.dataset.addr] = { g }; });
    R.jIn = DI.map((a) => R.jack[a].g);
    R.jOut = DO.map((a) => R.jack[a].g);
    R.sbJack = $('sbJack');
    R.cpuDi = DI.map((a, i) => $('cpuDi' + i));
    R.cpuDo = DO.map((a, i) => $('cpuDo' + i));
    R.ledRun = $('ledRun'); R.ledStop = $('ledStop'); R.ledErr = $('ledErr');
    R.dev = {};
    svg.querySelectorAll('.dev[id^="d-"]').forEach((g) => { R.dev[g.id.slice(2)] = g; });
    R.zone = {};
    svg.querySelectorAll('.zone[data-zone]').forEach((g) => { R.zone[g.dataset.zone] = g; });
    R.rled = []; for (let i = 0; i < 8; i++) R.rled.push($('rled' + i));
    R.tripBox = $('tripBox'); R.tripTx = $('tripTx');
    R.rotor = $('rotor'); R.rotBlur = $('rotBlur'); R.motRpm = $('motRpm');
    R.tankWater = $('tankWater'); R.flt1 = $('flt-ls1'); R.flt2 = $('flt-ls2');
    R.pxLed = { px1: $('led-px1'), px2: $('led-px2') };
    R.lsLed = { ls1: $('led-ls1'), ls2: $('led-ls2') };
    R.phaseTx = $('phaseTx');
    R.potP = { pot1: $('pp-pot1'), pot2: $('pp-pot2') };
    R.potV = { pot1: $('pv-pot1'), pot2: $('pv-pot2') };
    R.note = $('bnote'); R.note1 = $('bnote1'); R.note2 = $('bnote2');
    ['hmiTtl', 'hmiRun', 'hmiBig', 'hmiSub', 'hmiChip', 'hmiChipTx', 'hmiTrk', 'hmiFil', 'hmiBan', 'hmiBanTx'].forEach((id) => { R[id] = $(id); });
    R.hmiK = [0, 1, 2].map((i) => { const g = $('hmiK' + i); return { g, rect: g.querySelector('rect'), text: g.querySelector('text') }; });
    R.patch = [$('patchA'), $('patchB')];
    R.patchFlip = 0;
    R.hit = {};
    hits.querySelectorAll('button').forEach((b) => { R.hit[b.dataset.dev] = b; });
    R.hitHmi = [0, 1, 2].map((i) => R.hit['hmi' + i]);
    potsChanged = true;
  }

  /* ================================================================== 8. LAYOUT — zoom. 100 % = the board fills the panel width
     (never under CONFIG.minBoardW px); the panel scrolls for the rest. The board is drawn once; zoom only scales it. */
  let lastCW = 0, potsChanged = true, booted = false, zoomUser = 0, zoomNow = 1, scale = 1;
  const LABEL_PX = 11, MIN_PX = 9;
  function autoZoom(base) {
    if (window.innerWidth < 700) return 1.5;
    for (const z of [1, 1.5, 2]) if (base * z / VB.w * LABEL_PX >= MIN_PX) return z;
    return 2;
  }
  function layout(force) {
    const cw = wrap.clientWidth;
    if (cw < 40 || (!force && cw === lastCW)) return;
    lastCW = cw;
    applyZoom(false);
    fitLog();
  }
  function applyZoom(keep) {
    const cw = wrap.clientWidth, base = Math.max(cw, CONFIG.minBoardW), z = zoomUser || autoZoom(base);
    let fx = 0, fy = 0;
    if (keep && canvas.offsetWidth) {
      fx = (wrap.scrollLeft + wrap.clientWidth / 2) / canvas.offsetWidth;
      fy = (wrap.scrollTop + wrap.clientHeight / 2) / canvas.offsetHeight;
    }
    zoomNow = z;
    let w = Math.round(base * z);
    /* a board a few px taller than the panel shrinks to fit rather than show a scrollbar, if labels stay ≥ 9 px */
    const hFit = Math.floor(wrap.clientHeight * VB.w / VB.h);
    if (z === 1 && w > hFit && w - hFit < 28 && hFit / VB.w * LABEL_PX >= MIN_PX) w = hFit;
    canvas.style.width = w + 'px';
    scale = w / VB.w;
    hits.style.transform = 'scale(' + scale.toFixed(5) + ')';
    document.querySelectorAll('#zoom button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.z) === z)));
    if (keep) {
      wrap.scrollLeft = fx * canvas.offsetWidth - wrap.clientWidth / 2;
      wrap.scrollTop = fy * canvas.offsetHeight - wrap.clientHeight / 2;
    }
  }

  const LAMP_COL = { pass: 'var(--on)', fail: 'var(--fail)', warn: 'var(--warn)', accent: 'var(--jack-out)' };
  const NOTE = { 7: 'noteC7', 9: 'noteC9' };

  /* Rewire the board for the selected circuit: halos, patch leads, zone and device dimming, the field-button note. */
  function applyBoard() {
    if (!R.jack) return;
    const c = cur(), Wi = WIRE[sim.circuit];
    let n = 0;
    DI.concat(DO, ['AI0', 'AI1', 'AQ0']).forEach((addr) => {
      const j = R.jack[addr], e = Wi.byAddr[addr];
      if (e) j.g.style.setProperty('--d', (n++ * 18) + 'ms');
      toggle(j.g, 'used', !!e);
      toggle(j.g, 'dim', !e);
      j.g.setAttribute('aria-label', e ? addr + ' · ' + lbl(e.label) : addr);
    });
    toggle(R.sbJack, 'used', !!Wi.byAddr.AQ0);
    toggle(R.sbJack, 'dim', !Wi.byAddr.AQ0);
    drawPatches();
    Object.keys(R.zone).forEach((z) => toggle(R.zone[z], 'off', z !== 'estop' && !Wi.zones.has(z)));
    Object.keys(R.dev).forEach((id) => toggle(R.dev[id], 'unw', !Wi.devOn.has(id)));
    BOARD.devices.filter((d) => d.kind === 'lamp').forEach((d) => {
      const e = Wi.dout.find((x) => x.device === d.id);
      setStyle(R.dev[d.id], '--lc', LAMP_COL[(e && e.col) || d.col] || LAMP_COL.pass);
    });
    Object.keys(R.hit).forEach((id) => { if (!/^hmi\d$/.test(id)) toggle(R.hit[id], 'off', id !== 'estop' && !canUse(id)); });
    const nk = NOTE[c.n];
    R.note.style.display = nk ? '' : 'none';
    if (nk) {
      const parts = tr(nk).split(' — ');
      setSvgText(R.note1, parts[0]);
      setSvgText(R.note2, parts[1] || '');
    }
    placeHmi();
    svg.setAttribute('aria-label', tr('boardAria') + ' · C' + c.n);
  }

  /* patch leads: polylines with rounded corners. Jack → its lane → the gutter under the jack field
     (one track per lead) → the device's lane → its row → the device. Buzzer, tank and motor take the lead from above. */
  function poly(pts, rad) {
    pts = pts.filter((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) > 0.05 || Math.abs(p[1] - pts[i - 1][1]) > 0.05);
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1), r = Math.min(rad, l1 / 2, l2 / 2);
      const ax = x1 - (x1 - x0) / l1 * r, ay = y1 - (y1 - y0) / l1 * r, bx = x1 + (x2 - x1) / l2 * r, by = y1 + (y2 - y1) / l2 * r;
      d += `L${f(ax)} ${f(ay)}Q${f(x1)} ${f(y1)} ${f(bx)} ${f(by)}`;
    }
    const e = pts[pts.length - 1];
    return d + `L${f(e[0])} ${f(e[1])}`;
  }
  function drawPatches() {
    const Wi = WIRE[sim.circuit], nx = R.patch[R.patchFlip ^ 1], old = R.patch[R.patchFlip];
    R.patchFlip ^= 1;
    let n = 0;
    nx.innerHTML = Wi.list.map((e) => {
      const p = JP[e.addr], a = ANCH[e.device];
      if (!p || !a) return '';
      const cls = e.addr[0] === 'I' ? 'i' : e.addr[0] === 'Q' ? 'o' : 'a';
      const [jx, jy] = p, row = JROWS.findIndex((r) => r.y === jy), lane = jx - 21 + row * 3, gy = 397 + n * 2.4;
      const pts = [[jx - 6, jy], [lane, jy]];
      if (a.pot != null) pts.push([lane, 388], [a.pot, 388], [a.pot, a.y]);
      else if (a.down != null) pts.push([lane, gy], [a.down, gy], [a.down, a.y]);
      else if (a.via != null) pts.push([lane, gy], [a.lane, gy], [a.lane, a.via], [a.x, a.via], [a.x, a.y]);
      else pts.push([lane, gy], [a.lane, gy], [a.lane, a.y], [a.x, a.y]);
      return `<path class="patch flow ${cls}" style="--d:${n++ * 18}ms" d="${poly(pts, 6)}"/>`;
    }).join('');
    nx.classList.remove('out');
    old.classList.add('out');
    setTimeout(() => { if (old.classList.contains('out')) old.innerHTML = ''; }, 200);
  }

  /* HMI soft keys: the circuit's controls, drawn on the KTP700 and backed by real buttons (hit area 46 units tall) */
  function placeHmi() {
    if (!R.hmiBox) return;
    const { sx, sy, sw, sh } = R.hmiBox, ks = cur().controls.filter((k) => k.dev), n = ks.length;
    const gap = 8, w = n ? (sw - 16 - (n - 1) * gap) / n : 0, y = sy + sh - 34, h = 26;
    for (let i = 0; i < 3; i++) {
      const K = R.hmiK[i], b = R.hitHmi[i], k = ks[i];
      K.dev = k ? k.dev : null;
      K.g.style.display = k ? '' : 'none';
      b.style.display = k ? '' : 'none';
      if (!k) continue;
      const x = sx + 8 + i * (w + gap);
      setAttr(K.rect, 'x', f(x)); setAttr(K.rect, 'y', f(y)); setAttr(K.rect, 'width', f(w)); setAttr(K.rect, 'height', h);
      setAttr(K.text, 'x', f(x + w / 2)); setAttr(K.text, 'y', f(y + h / 2));
      setSvgText(K.text, tr(k.t));
      Object.assign(b.style, { left: f(x) + 'px', top: f(y - 10) + 'px', width: f(w) + 'px', height: (h + 20) + 'px' });
      b.dataset.dev = k.dev;
      b.dataset.kind = 'pb';
      b.setAttribute('aria-label', 'HMI · ' + tr(k.t));
    }
  }

  /* ---------------------------------------------------------------- side column builders */
  const LEVELS = { beginner: 'levelBeginner', mid: 'levelMid', adv: 'levelAdv' };
  const STATE_CLS = { stateIdle: 'off', stateRun: 'on', stateTiming: 'on', stateEstop: 'fault', stateAlarm: 'fault', stateStop: 'warn' };
  let CELLS = [], IO = [], SOFT = [];

  function buildSelector() {
    $('csel').innerHTML = CIRCUITS.map((c, i) =>
      `<button type="button" data-c="${i}" aria-pressed="${i === sim.circuit}" title="C${c.n} · ${esc(lbl(c.name))}"><b class="num">${c.n}</b><span>${esc(tr('chip' + c.n))}</span></button>`).join('');
    chipFade();
  }
  function chipFade() {
    const s = $('csel'), sl = Math.abs(s.scrollLeft);
    toggle($('chips'), 'fs', sl > 2);
    toggle($('chips'), 'fe', sl + s.clientWidth < s.scrollWidth - 2);
  }
  function chipIntoView(smooth) {
    const s = $('csel'), b = s.querySelector('button[aria-pressed="true"]');
    if (!b) return;
    const cr = s.getBoundingClientRect(), br = b.getBoundingClientRect();
    const d = (br.left + br.width / 2) - (cr.left + cr.width / 2);
    if (Math.abs(d) > 1) s.scrollBy({ left: d, behavior: smooth ? 'smooth' : 'auto' });
  }

  function buildCard() {
    const c = cur(), other = sim.lang === 'ar' ? 'en' : 'ar';
    setText($('cnum'), c.n + ' / ' + CIRCUITS.length);
    const lv = $('clvl'); lv.className = 'lvl ' + c.level; lv.textContent = tr(LEVELS[c.level]);
    $('cname').innerHTML = rich(lbl(c.name));
    const co = $('cother'); co.textContent = c.name[other]; co.lang = other; co.dir = other === 'ar' ? 'rtl' : 'ltr'; co.title = c.name[other];
    $('cdesc').innerHTML = rich(lbl(c.core));
    $('cnote').innerHTML = rich(lbl(c.note));
    /* every circuit gets the same control shape; C7's two keys step the AI0 knob and repeat while held */
    $('soft').innerHTML = c.controls.map((k) => (k.dev
      ? `<button type="button" class="btn${k.t === 'stop' ? ' halt' : k.t === 'start' || k.t === 'forward' || k.t === 'reverse' ? ' go' : ''}" data-dev="${k.dev}">${esc(tr(k.t))}</button>`
      : `<button type="button" class="btn${k.step < 0 ? ' halt' : ' go'}" data-pot="${k.pot}" data-step="${k.step}" aria-label="${esc(tr(k.step < 0 ? 'lower' : 'raise'))} AI0 · ${esc(k.lbl)}">${esc(tr(k.step < 0 ? 'lower' : 'raise'))}</button>`)).join('');
    SOFT = Array.from($('soft').querySelectorAll('button[data-dev]'));
    $('csel').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.c) === sim.circuit)));
    chipIntoView(booted);
    $('fhint').innerHTML = rich(lbl(c.hint));
  }

  function gaugeSvg() {
    const cx = 42, cy = 40, r = 34;
    const p = (a) => { const t = a * Math.PI / 180; return f(cx + r * Math.sin(t)) + ' ' + f(cy - r * Math.cos(t)); };
    const arc = `M${p(-120)}A${r} ${r} 0 1 1 ${p(120)}`;
    let ticks = '';
    for (let i = 0; i < 9; i++) {
      const a = (-120 + 30 * i) * Math.PI / 180;
      ticks += `M${f(cx + (r - 6) * Math.sin(a))} ${f(cy - (r - 6) * Math.cos(a))}L${f(cx + (r - 10) * Math.sin(a))} ${f(cy - (r - 10) * Math.cos(a))}`;
    }
    return `<svg class="gauge" viewBox="0 0 84 62" aria-hidden="true"><path class="trk" d="${arc}"/><path class="fil" d="${arc}" pathLength="100" stroke-dasharray="0 100"/>` +
      `<path class="tick" d="${ticks}"/><line class="ndl" x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r + 9}"/><circle class="hub" cx="${cx}" cy="${cy}" r="3"/></svg>`;
  }
  function odoHtml(n) {
    let s = '<span class="odo">';
    for (let i = 0; i < n; i++) { s += '<span class="reel"><span>'; for (let d = 0; d <= 10; d++) s += '<i>' + (d % 10) + '</i>'; s += '</span></span>'; }
    return s + '</span>';
  }

  function buildCells() {
    const c = cur(), box = $('cells'), cs = ccs();
    box.innerHTML = '';
    CELLS = c.cells.map((cell) => {
      const el = document.createElement('div');
      el.className = 'cell';
      let body = '';
      const val = (u) => `<div class="val num"><span class="vv"></span><span class="unit">${u || ''}</span></div>`;
      switch (cell.k) {
        case 'bool': body = '<div class="bool"><span class="lamp-h off"></span><span class="bt"></span></div>'; break;
        case 'rpm': body = val('rpm'); break;
        case 'rt': body = val(''); break;
        case 'timer': body = val('s') + '<div class="tbar"><i></i></div>'; break;
        case 'cycle': body = val('/ 21 s') + '<div class="cyc"><span class="r"></span><span class="g"></span><span class="a"></span><i class="head"></i></div>'; break;
        case 'odo': body = odoHtml(cell.digits || 2); break;
        case 'num': body = val(''); break;
        case 'gauge': body = '<div class="gwrap">' + gaugeSvg() + '<div><div class="gv num"><span class="vv">0.0</span><span class="unit">V</span></div><div class="unit gp num"></div></div></div>'; break;
        case 'steps': body = '<div class="val"><span class="vv"></span></div><div class="steps">' +
          [tr('star') + ' 3 s', tr('dead') + ' 150 ms', tr('delta')].map((s) => `<span>${esc(s)}</span>`).join('') + '</div>'; break;
        case 'level': body = val('%') + '<div class="lbar"><i></i></div>'; break;
        case 'trio': body = '<div class="mini">' + ['K1', 'K2', 'K3'].map((k) => `<span class="num"><i class="lamp-h off"></i>${k}</span>`).join('') + '</div>'; break;
      }
      el.innerHTML = `<span class="eyebrow">${esc(tx(cell.t))}</span>` + body;
      box.appendChild(el);
      const C = { cell, el, vv: el.querySelector('.vv'), unit: el.querySelector('.val .unit'), valEl: el.querySelector('.val'),
                  lamp: el.querySelector('.lamp-h'), bt: el.querySelector('.bt'), bar: el.querySelector('.tbar i, .lbar i') };
      if (cell.k === 'odo') {
        const o = el.querySelector('.odo'), v0 = cell.get(cs);
        C.odo = { el: o, v: v0, last: v0, flashT: 0,
                  reels: Array.from(o.querySelectorAll('.reel')).reverse().map((r) => ({ reel: r, strip: r.firstChild })) };
      }
      if (cell.k === 'cycle') { C.head = el.querySelector('.head'); C.segs = Array.from(el.querySelectorAll('.cyc span')); }
      if (cell.k === 'gauge') { C.fil = el.querySelector('.fil'); C.ndl = el.querySelector('.ndl'); C.gp = el.querySelector('.gp'); C.vv = el.querySelector('.gv .vv'); }
      if (cell.k === 'steps') C.steps = Array.from(el.querySelectorAll('.steps span'));
      if (cell.k === 'trio') C.trio = Array.from(el.querySelectorAll('.mini span'));
      return C;
    });
  }

  const RANK = { I: 0, Q: 1, A: 2 };
  function addrIndex(a) {
    if (a[0] === 'I') return DI.indexOf(a);
    if (a[0] === 'Q') return 100 + DO.indexOf(a);
    return a === 'AQ0' ? 300 : 200 + Number(a.slice(2));
  }
  function buildIO() {
    const Wi = WIRE[sim.circuit], list = Wi.list.slice().sort((a, b) => addrIndex(a.addr) - addrIndex(b.addr) || RANK[a.addr[0]] - RANK[b.addr[0]]);
    const box = $('iolist'), two = list.length > 4;
    box.className = 'iolist' + (two ? ' two' : '');
    box.style.gridTemplateRows = two ? `repeat(${Math.ceil(list.length / 2)}, auto)` : '';
    box.style.gridAutoFlow = two ? 'column' : '';
    box.innerHTML = list.map((e) => {
      const t = e.addr[0] === 'I' ? 'i' : e.addr[0] === 'Q' ? 'o' : 'a';
      return `<div class="io-row"><span class="ach ${t} num">${e.addr}</span><span class="lamp-h off"></span><span class="il">${rich(lbl(e.label))}</span><span class="iv num"></span></div>`;
    }).join('');
    const rows = box.querySelectorAll('.io-row');
    IO = list.map((e, i) => ({ e, lamp: rows[i].querySelector('.lamp-h'), iv: rows[i].querySelector('.iv'),
                              di: DI.indexOf(e.addr), dq: DO.indexOf(e.addr) }));
    const k = Wi.counts;
    setText($('iocount'), `${k.DI} DI · ${k.DO} DO · ${k.AI} AI` + (k.AO ? ` · ${k.AO} AO` : ''));
  }

  function applySide() { buildCard(); buildCells(); buildIO(); }
  function applyCircuit() { applyBoard(); applySide(); }

  /* ================================================================== 9. DRAW — one rAF loop: scans, physics, paint.
     No layout reads in here; geometry only changes in layout(). */
  const TANK_I = CIRCUITS.findIndex((c) => c.id === 'tank');
  const LAMPS = BOARD.devices.filter((d) => d.kind === 'lamp').map((d) => d.id);
  const PBS = ['sb1', 'sb2', 'sb3', 'sb4', 'sb5', 'sb6', 'sb7', 'sb8'];
  const SELS = ['s1', 's2', 's3', 's4'];
  let lastNow = 0, tick = 0, parallax = null, logTop = 0;
  const swCls = (el, base, cls) => { const v = base + (cls ? ' ' + cls : ''); if (el && el._cn !== v) { el._cn = v; el.setAttribute('class', v); } };

  function frame(now) {
    const real = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0;
    lastNow = now;
    if (booted && !sim.paused) {
      const dt = real * sim.speed, step = CONFIG.scanMs / 1000;
      sim.acc += dt;
      while (sim.acc >= step) { sim.acc -= step; scan(); }
      integrate(dt);
    }
    tick += real;
    const slow = tick >= 0.1;                            // numeric read-outs refresh at 10 Hz
    if (slow) tick = 0;
    paint(real, slow);
    if (parallax) { setStyle(root, '--px', parallax[0].toFixed(3)); setStyle(root, '--py', parallax[1].toFixed(3)); parallax = null; }
    requestAnimationFrame(frame);
  }

  function paint(real, slow) {
    if (!R.jack || !R.ledRun || !CELLS) return;
    const c = cur(), cs = ccs(), q = cs.q || {}, Wi = WIRE[sim.circuit], v = derived(), es = !sim.eStopOk;
    const out = sim.io.out, inn = sim.io.in;

    /* jack field and the CPU status LEDs read the same bits */
    for (let i = 0; i < 14; i++) { toggle(R.jIn[i], 'on', inn[i]); toggle(R.cpuDi[i], 'g', inn[i]); }
    for (let i = 0; i < 10; i++) { toggle(R.jOut[i], 'on', out[i]); toggle(R.cpuDo[i], 'g', out[i]); }
    toggle(R.jack.AI0.g, 'on', !!Wi.byAddr.AI0 && sim.io.analog.AI0 > 0);
    toggle(R.jack.AI1.g, 'on', !!Wi.byAddr.AI1 && sim.io.analog.AI1 > 0);
    const aq = sim.io.analog.AQ0 > 0;
    toggle(R.jack.AQ0.g, 'on', aq); toggle(R.sbJack, 'on', aq);
    toggle(R.ledRun, 'g', booted && !sim.paused);
    toggle(R.ledStop, 'y', !booted || sim.paused);
    toggle(R.ledErr, 'r', es);

    /* field devices */
    PBS.forEach((id) => toggle(R.dev[id], 'down', devRaw(id)));
    SELS.forEach((id) => toggle(R.dev[id], 'on', sim.dev[id]));
    toggle(R.dev.estop, 'latched', sim.dev.estop);
    ['px1', 'px2'].forEach((id) => toggle(R.pxLed[id], 'y', sim.dev[id]));
    ['ls1', 'ls2'].forEach((id) => { toggle(R.lsLed[id], 'y', sim.dev[id]); toggle(R.dev[id], 'on', sim.dev[id]); });

    /* outputs: everything follows the real output image */
    const isOn = (id) => { const i = Wi.devQ[id]; return i != null && out[i]; };
    LAMPS.forEach((id) => {
      const on = isOn(id);
      toggle(R.dev[id], 'on', on);
      const e = Wi.dout.find((x) => x.device === id);
      if (e && e.tacho) {
        if (!R.dev[id]._lens) R.dev[id]._lens = R.dev[id].querySelector('.lens');
        setAttr(R.dev[id]._lens, 'opacity', on ? (0.25 + 0.75 * v.aqPct / 100).toFixed(2) : '1');
      }
    });
    toggle(R.dev.buzzer, 'on', isOn('buzzer'));
    ['k1', 'k2'].forEach((id) => toggle(R.dev[id], 'on', isOn(id)));
    while (jolts.length) {
      const g = R.dev[jolts.shift()];
      if (!g) continue;
      g._j = !g._j;
      g.classList.remove('ja', 'jb');
      g.classList.add(g._j ? 'ja' : 'jb');
    }
    for (let i = 0; i < 8; i++) toggle(R.rled[i], 'on', isOn('r' + (i + 1)));
    const trip = c.id === 'startstop' && sim.dev.r1;
    toggle(R.tripBox, 'on', trip); toggle(R.tripTx, 'on', trip);

    /* motor: the rotor angle is integrated per frame in integrate(); here it is only drawn */
    const m = sim.motor, arpm = Math.abs(m.rpm);
    toggle(R.dev.motor, 'on', m.on);
    setAttr(R.rotor, 'transform', 'rotate(' + m.angle.toFixed(1) + ')');
    setAttr(R.rotBlur, 'opacity', clamp(arpm / CONFIG.maxRpm, 0, 0.5).toFixed(2));
    if (slow) setText(R.motRpm, Math.round(arpm) + ' rpm');

    /* tank (circuit 6 plant) */
    if (R.tankGeom && TANK_I >= 0) {
      const tg = R.tankGeom, lv = sim.cs[TANK_I].level, h = (2 * tg.hh - 3) * lv / 100;
      setAttr(R.tankWater, 'height', f(h)); setAttr(R.tankWater, 'y', f(tg.y + tg.hh - 1.5 - h));
      const own = sim.circuit === TANK_I;
      toggle(R.flt1, 'wet', own ? sim.dev.ls1 : lv >= CONFIG.tank.low);
      toggle(R.flt2, 'wet', own ? sim.dev.ls2 : sim.cs[TANK_I].hi);
    }
    setSvgText(R.phaseTx, c.phaseLabel ? tx(c.phaseLabel(cs)) : '');

    /* potentiometers */
    if (potsChanged) {
      ['pot1', 'pot2'].forEach((id) => {
        setAttr(R.potP[id], 'transform', 'rotate(' + (-135 + 270 * sim.pot[id]).toFixed(1) + ')');
        setText(R.potV[id], (sim.pot[id] * 10).toFixed(1) + ' V');
        const b = R.hit[id];
        if (b) { b.setAttribute('aria-valuenow', String(Math.round(sim.pot[id] * 100))); b.setAttribute('aria-valuetext', (sim.pot[id] * 10).toFixed(2) + ' V'); }
      });
      potsChanged = false;
    }

    paintHmi(c, cs, q, v, es);
    paintStatus(c, cs, q, v, es);
    paintCells(real, slow, cs, q, v);
    paintIO(slow);
    SOFT.forEach((b) => toggle(b, 'down', devRaw(b.dataset.dev)));
    SELS.concat('estop').forEach((id) => { const b = R.hit[id]; if (b) setAttr(b, 'aria-pressed', String(!!sim.dev[id])); });
    if (R.hit.r1) setAttr(R.hit.r1, 'aria-pressed', String(!!sim.dev.r1));
    if (logDirty) renderLog();
  }

  /* the HMI says ON where the circuit state says RUNNING: one place in the page names the state */
  const hmiTok = (x) => (Array.isArray(x) ? x.map(hmiTok) : x && typeof x === 'object' && x.t === 'stateRun' ? { t: 'hmiOn' } : x);
  function paintHmi(c, cs, q, v, es) {
    const h = c.hmi(cs, q, v) || {}, short = tr('chip' + c.n);
    setSvgText(R.hmiTtl, sim.lang === 'ar' ? short + ' · C' + c.n : 'C' + c.n + ' · ' + short);
    setSvgText(R.hmiBig, es ? tr('stateEstop') : tx(hmiTok(h.big)));
    swCls(R.hmiBig, 'big', es ? 'bad' : h.cls);
    setSvgText(R.hmiSub, es ? (sim.lang === 'ar' ? tr('estop') + ' · I1.4' : 'I1.4 · ' + tr('estop')) : tx(h.sub));
    const ban = es || !!h.ban, bar = !ban && h.bar != null;
    toggle(R.hmiBan, 'on', ban);
    setAttr(R.hmiSub, 'opacity', ban ? '0' : '1');
    setAttr(R.hmiBanTx, 'opacity', ban ? '1' : '0');
    setAttr(R.hmiTrk, 'opacity', bar ? '1' : '0');
    setAttr(R.hmiFil, 'opacity', bar ? '1' : '0');
    if (bar && R.hmiBox) setAttr(R.hmiFil, 'width', f((R.hmiBox.sw - 24) * clamp(h.bar, 0, 1)));
    const chip = es ? null : h.chip;
    toggle(R.hmiChip, 'on', !!chip); toggle(R.hmiChip, 'lo', chip === 'LO');
    toggle(R.hmiChipTx, 'lo', chip === 'LO');
    setSvgText(R.hmiChipTx, chip || '');
    toggle(R.hmiRun, 'on', !!h.run && !es);
    R.hmiK.forEach((K) => toggle(K.g, 'down', !!K.dev && devRaw(K.dev)));
  }

  /* one neutral status line on the board panel; the circuit state lives only in the card's state chip */
  function paintStatus(c, cs, q, v, es) {
    setText($('statusHz'), sim.paused ? tr('paused') : '20 Hz');
    const st = es ? 'stateEstop' : c.state(cs, q);
    const sw = $('sword');
    setText(sw, tr(st));
    swCls(sw, 'schip', STATE_CLS[st]);
    /* the TON that is running now, counting down */
    let ct = '';
    if (!es) {
      const tc = c.cells.find((x) => x.k === 'timer' && x.act(cs));
      if (tc) {
        const t = tc.tm(cs), left = Math.max(0, t.pre - t.et - (sim.paused ? 0 : v.sub));
        ct = String(tc.t[0]).replace(' ·', '') + ' ' + (left / 1000).toFixed(1) + ' s';
      } else if (c.id === 'fwdrev' && cs.dead > 0) ct = cs.dead + ' ms';
      else if (c.id === 'stardelta' && (cs.st === 2 || cs.st === 4)) ct = Math.max(0, CONFIG.sdDeadMs - (cs.st === 2 ? cs.D.et : cs.S.et)) + ' ms';
    }
    setText($('ctimer'), ct);
  }

  /* ================================================================== 10. READOUTS — cells, odometer, gauge, I/O strip, log */
  const CYCLE_AT = [0, CONFIG.traffic.T1, CONFIG.traffic.T1 + CONFIG.traffic.T2];
  const CYCLE_MS = CONFIG.traffic.T1 + CONFIG.traffic.T2 + CONFIG.traffic.T3;

  function setOdo(O, target, real) {
    if (target > O.last) O.flashT = 0.3;                 // flash on every new count (§6.9)
    O.last = target;
    O.v += (target - O.v) * (1 - Math.exp(-real / 0.09));
    if (Math.abs(target - O.v) < 0.002) O.v = target;
    O.flashT = Math.max(0, O.flashT - real);
    toggle(O.el, 'flash', O.flashT > 0);
    const d = O.v, top = Math.max(d, target);
    O.reels.forEach((r, i) => {
      const pow = Math.pow(10, i);
      let pos;
      if (i === 0) pos = d % 10;
      else pos = Math.floor(d / pow) % 10 + clamp((d % pow) - (pow - 1), 0, 1);
      setStyle(r.strip, 'transform', 'translateY(' + (-pos * 1.08).toFixed(3) + 'em)');
      toggle(r.reel, 'lz', i > 0 && Math.floor(top) < pow);   // leading zeros collapse
    });
  }

  function paintCells(real, slow, cs, q, v) {
    CELLS.forEach((C) => {
      const cell = C.cell;
      switch (cell.k) {
        case 'bool': {
          const on = !!cell.get(cs, q, v);
          toggle(C.lamp, 'off', !on); toggle(C.lamp, cell.col || 'on', on);
          setText(C.bt, tr(on ? 'on' : 'off'));
          break;
        }
        case 'rpm':
          if (slow) setText(C.vv, String(Math.round(Math.abs(v.rpm))));
          break;
        case 'rt':
          if (slow) setText(C.vv, hms(cs.rt));
          break;
        case 'timer': {
          const t = cell.tm(cs), act = cell.act(cs), et = Math.min(t.pre, t.et + (act && !sim.paused ? v.sub : 0));
          if (slow) { setText(C.vv, (et / 1000).toFixed(1)); setText(C.unit, '/ ' + (t.pre / 1000).toFixed(1) + ' s'); }
          setStyle(C.bar, 'transform', 'scaleX(' + (et / t.pre).toFixed(4) + ')');
          toggle(C.el, 'act', act);
          break;
        }
        case 'cycle': {
          const T = cs.T[cs.ph], pos = CYCLE_AT[cs.ph] + Math.min(T.pre, T.et + (cs.run && !sim.paused ? v.sub : 0));
          if (slow) setText(C.vv, (pos / 1000).toFixed(1));
          setStyle(C.head, 'inset-inline-start', (pos / CYCLE_MS * 100).toFixed(2) + '%');
          C.segs.forEach((s, i) => toggle(s, 'ph-on', cs.run && [0, 1, 2][i] === cs.ph));
          break;
        }
        case 'odo':
          setOdo(C.odo, cell.get(cs), real);
          break;
        case 'num': {
          if (!slow) break;
          const r = cell.get(cs, q, v);
          setText(C.vv, r.v); setText(C.unit, r.u || '');
          toggle(C.valEl, 'warn', r.cls === 'warn'); toggle(C.valEl, 'acc', r.cls === 'acc');
          break;
        }
        case 'gauge': {
          const p = clamp(sim.gauge, 0, 100);
          setAttr(C.fil, 'stroke-dasharray', p.toFixed(2) + ' 100');
          setAttr(C.ndl, 'transform', 'rotate(' + (-120 + 2.4 * p).toFixed(2) + ' 42 40)');
          if (slow) { setText(C.vv, cell.volt(cs, q, v).toFixed(2)); setText(C.gp, cell.get(cs, q, v).toFixed(1) + ' %'); }
          break;
        }
        case 'steps': {
          const st = cs.st;
          C.steps.forEach((s, i) => { toggle(s, 'on', st === i + 1); toggle(s, 'done', st >= 1 && st <= 3 && i + 1 < st); });
          setText(C.vv, tr(['stateIdle', 'star', 'dead', 'delta', 'stateStop'][st]));
          break;
        }
        case 'level': {
          const lv = sim.cs[TANK_I].level;
          if (slow) setText(C.vv, lv.toFixed(0));
          setStyle(C.bar, 'transform', 'scaleX(' + (lv / 100).toFixed(4) + ')');
          break;
        }
        case 'trio':
          ['Q0.0', 'Q0.1', 'Q0.2'].forEach((a, i) => {
            const on = !!q[a], s = C.trio[i], l = s.firstChild;
            toggle(s, 'on', on); toggle(l, 'off', !on); toggle(l, 'grn', on);
          });
          break;
      }
    });
  }

  function paintIO(slow) {
    IO.forEach((r) => {
      let on, val;
      if (r.di >= 0) { on = sim.io.in[r.di]; val = on ? '1' : '0'; }
      else if (r.dq >= 0) { on = sim.io.out[r.dq]; val = on ? '1' : '0'; }
      else {
        const raw = r.e.addr === 'AQ0' ? sim.io.analog.AQ0 : sim.io.analog[r.e.addr];
        on = raw > 0;
        if (!slow && r.iv._t) val = r.iv._t; else val = (raw / SPAN * 10).toFixed(1) + ' V';
      }
      toggle(r.lamp, 'off', !on); toggle(r.lamp, r.dq >= 0 ? 'grn' : 'on', on);
      setText(r.iv, val);
    });
  }

  const LOG_COL = { accent: 'var(--text-2)', pass: 'var(--on)', fail: 'var(--fail)', warn: 'var(--warn)', muted: 'var(--off)' };
  function renderLog() {
    logDirty = false;
    const ol = $('log'), items = sim.log.slice(0, CONFIG.logShow);
    if (!items.length) ol.innerHTML = `<li class="empty">${esc(tr('logEmpty'))}</li>`;
    else {
      ol.innerHTML = items.map((e) => `<li${e.id > logTop ? ' class="new"' : ''}><span class="sw" style="background:${LOG_COL[e.col] || LOG_COL.accent}"></span>` +
        `<time class="num">${hms(e.t)}</time><span class="lt">${rich(tr(e.key))} · ${rich(tx(e.detail))}</span></li>`).join('');
      logTop = items[0].id;
    }
    fitLog();
  }
  /* the log list shows whole rows only: its height is cut at the last row that fits, the rest scrolls */
  const DESK = window.matchMedia('(min-width: 1080px)');
  function fitLog() {
    const ol = $('log'), panel = $('logPanel');
    if (!ol || !ol.firstElementChild || sim.view !== 'board') return;
    let avail = 240;
    if (DESK.matches) {
      const cs = getComputedStyle(panel), head = panel.querySelector('.panel-head');
      avail = panel.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - head.offsetHeight - parseFloat(getComputedStyle(head).marginBottom);
    }
    const top = ol.firstElementChild.offsetTop;
    let h = 0;
    for (const li of ol.children) {
      const b = li.offsetTop - top + li.offsetHeight;
      if (b > avail + 0.5) break;
      h = b;
    }
    if (!h) h = Math.min(avail, ol.firstElementChild.offsetHeight);
    ol.style.height = Math.max(0, Math.floor(h)) + 'px';
  }

  /* ================================================================== 11. CONTROLS — board, card, footer, keyboard, language, view */
  function canUse(id) {
    const c = cur();
    if (id === 'estop') return true;
    if (/^hmi(Start|Stop|Reset)$/.test(id)) return !!c.hmiOnly;
    return WIRE[sim.circuit].devOn.has(id);
  }
  function roleOf(id) {
    const c = cur(), Wi = WIRE[sim.circuit], k = c.controls.find((x) => x.dev === id);
    if (k && k.role) return k.role;
    const a = Wi.devAddr[id];
    return a ? Wi.inMap[a].role || null : null;
  }
  function devLabel(id) { const a = WIRE[sim.circuit].devAddr[id]; return NAME[id] + (a ? ' · ' + a : ''); }
  function shake(id) {
    let el = R.dev[id];
    if (!el && /^hmi/.test(id)) { const K = R.hmiK.find((x) => x.dev === id); el = K && K.g; }
    if (!el && id === 'r1') el = R.tripBox;
    if (!el) return;
    el._sh = !el._sh;
    el.classList.remove('shk-a', 'shk-b');
    el.classList.add(el._sh ? 'shk-a' : 'shk-b');
  }
  function refuse(id, key) { shake(id); log(key, [NAME[id] || id], 'fail'); }

  /* momentary contacts: press on pointerdown, release on pointerup / leave / cancel */
  function press(id) {
    if (!canUse(id)) { refuse(id, 'refNotWired'); return false; }
    const role = roleOf(id), c = cur();
    if (sim.dev.estop && role === 'start') { refuse(id, 'refEstop'); return false; }
    const r = c.refuse ? c.refuse(ccs(), role) : null;
    if (r) { refuse(id, r); return false; }
    sim.dev[id] = true;
    sim.pulse[id] = true;                                // a click shorter than one scan is still seen once
    log(role === 'start' ? 'evStart' : role === 'stop' ? 'evStop' : 'evInput', [devLabel(id)], role === 'stop' ? 'warn' : 'accent');
    return true;
  }
  function release(id) { if (sim.dev[id]) sim.dev[id] = false; }

  /* maintained devices */
  function flip(id, kind) {
    if (kind === 'es') { setEstop(!sim.dev.estop); return; }
    if (kind === 'trip') {
      if (cur().id !== 'startstop') { refuse('r1', 'refNotWired'); return; }
      sim.dev.r1 = !sim.dev.r1;
      log(sim.dev.r1 ? 'evOverload' : 'evOverloadRst', ['R1 · I0.2'], sim.dev.r1 ? 'fail' : 'pass');
      return;
    }
    if (!canUse(id)) { refuse(id, 'refNotWired'); return; }
    sim.dev[id] = !sim.dev[id];
    log('evInput', [devLabel(id) + ' · ' + (sim.dev[id] ? 1 : 0)], 'accent');
  }

  function setPot(id, val) {
    val = clamp(val, 0, 1);
    if (val === sim.pot[id]) return;
    sim.pot[id] = val;
    sim.io.analog[id === 'pot1' ? 'AI0' : 'AI1'] = Math.round(val * SPAN);
    potsChanged = true;
  }
  function potKey(id, e) {
    const s = { ArrowUp: 0.01, ArrowRight: 0.01, ArrowDown: -0.01, ArrowLeft: -0.01, PageUp: 0.1, PageDown: -0.1 }[e.key];
    if (s == null && e.key !== 'Home' && e.key !== 'End') return false;
    e.preventDefault();
    if (!canUse(id)) { if (!e.repeat) refuse(id, 'refNotWired'); return true; }
    setPot(id, e.key === 'Home' ? 0 : e.key === 'End' ? 1 : Math.round((sim.pot[id] + s) * 1000) / 1000);
    return true;
  }
  function potDrag(e, b) {
    const id = b.dataset.dev;
    e.preventDefault();
    if (!canUse(id)) { refuse(id, 'refNotWired'); return; }
    b.focus({ preventScroll: true });
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    const x0 = e.clientX, y0 = e.clientY, v0 = sim.pot[id];
    const mv = (ev) => setPot(id, v0 + ((ev.clientX - x0) - (ev.clientY - y0)) * 0.05 / 10);   // 1 px = 0.05 V
    const up = () => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); };
    b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  }

  const held = new Map();                               // pointerId / key → device id
  function down(b, key) {
    const id = b.dataset.dev, kind = b.dataset.kind || 'pb';
    if (kind === 'pb' || kind === 'hmi') { if (press(id)) held.set(key, id); }
    else flip(id, kind);
  }
  function up(key) { const id = held.get(key); if (id) { release(id); held.delete(key); } }

  function bindControls(box, sel) {
    box.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const b = e.target.closest(sel);
      if (!b || !box.contains(b)) return;
      if (b.dataset.kind === 'pot') { potDrag(e, b); return; }
      if (!b.dataset.dev) return;
      e.preventDefault();                                // no focus ring on mouse presses, no text selection
      down(b, 'p' + e.pointerId);
    });
    box.addEventListener('pointerout', (e) => {
      const b = e.target.closest(sel);
      if (b && held.get('p' + e.pointerId) === b.dataset.dev && !b.contains(e.relatedTarget)) up('p' + e.pointerId);
    });
    box.addEventListener('keydown', (e) => {
      const b = e.target.closest(sel);
      if (!b) return;
      if (b.dataset.kind === 'pot' && potKey(b.dataset.dev, e)) return;
      if ((e.key === ' ' || e.key === 'Enter') && b.dataset.dev) {
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat) down(b, 'k');
      }
    });
    box.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); up('k'); }
    });
  }
  window.addEventListener('pointerup', (e) => up('p' + e.pointerId));
  window.addEventListener('pointercancel', (e) => up('p' + e.pointerId));
  window.addEventListener('blur', () => { Array.from(held.keys()).forEach(up); });

  /* ---------------------------------------------------------------- language */
  function setLang(l) {
    sim.lang = l;
    root.lang = l;
    root.dir = l === 'ar' ? 'rtl' : 'ltr';           // the UI mirrors; the board drawing does not
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = tr(el.dataset.t); el._t = undefined; });
    const lb = $('langBtn');
    lb.querySelector('.en').classList.toggle('on', l === 'en');
    lb.querySelector('.ar').classList.toggle('on', l === 'ar');
    store('wensh.lang', l);
    buildSelector();
    buildProject();
    buildBoard(); applyBoard();
    applySide();
    logDirty = true;
    logTop = sim.log.length ? sim.log[0].id : 0;       // a re-render is not a new event
  }

  /* ---------------------------------------------------------------- view */
  function setView(vw) {
    sim.view = vw === 'project' ? 'project' : 'board';
    $('app').classList.toggle('project', sim.view === 'project');
    document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.view === sim.view)));
    try { if (location.hash !== '#' + sim.view) history.replaceState(null, '', '#' + sim.view); } catch (e) { /* file:// in some browsers */ }
    if (sim.view === 'board') requestAnimationFrame(() => { layout(true); chipIntoView(false); chipFade(); });
  }

  /* ---------------------------------------------------------------- project view, from BOARD.components */
  function buildProject() {
    const comps = BOARD.components, egp = tr('priceEgp');
    const full = comps.reduce((t, x) => t + x.egp, 0), basic = comps.filter((x) => !x.full).reduce((t, x) => t + x.egp, 0);
    const cur = `<bdi class="cur">${esc(egp)}</bdi>`;
    $('totBasic').innerHTML = `<bdi class="num" dir="ltr">${fmt(basic)}</bdi>${cur}`;
    $('totFull').innerHTML = `<bdi class="num" dir="ltr">${fmt(full)}</bdi>${cur}`;
    $('ctab').innerHTML = `<thead><tr><th class="q">${esc(tr('qty'))}</th><th class="it">${esc(tr('item'))}</th><th class="p"><bdi>${esc(egp)}</bdi></th></tr></thead><tbody>` +
      comps.map((x) => `<tr><td class="q"><bdi class="num" dir="ltr">${x.q}×</bdi></td><td class="it">${rich(lbl(x.it))}${x.full ? ' <span class="fo">*</span>' : ''}</td>` +
        `<td class="p"><bdi dir="ltr">${fmt(x.egp)}</bdi></td></tr>`).join('') + '</tbody>';
    const [u0, u1] = BOARD.importedUsd;
    const row = (k, n, u) => `<tr><td class="lab">${rich(k)}</td><td class="n"><bdi dir="ltr">${n}</bdi></td><td class="u"><bdi>${esc(u)}</bdi></td></tr>`;
    $('cmp').innerHTML = row(tr('localBasic'), fmt(basic), egp) + row(tr('localFull'), fmt(full), egp) + row(tr('imported'), `${fmt(u0)}–${fmt(u1)}`, 'USD');
    $('importedRange').innerHTML = rich(tr('importedRange'));
    const k = BOARD.cpu;
    $('spec').innerHTML = BOARD.spec.map((x) => `<div><dt>${rich(lbl(x.k))}</dt>` +
      `<dd>${rich(x.v ? lbl(x.v) : `${k.di} DI · ${k.do} DO · ${k.ai} AI · ${k.ao} AO`)}</dd></div>`).join('');
  }

  /* ---------------------------------------------------------------- tooltips and parallax */
  function tipFor(el) {
    const a = el.dataset.tip, e = WIRE[sim.circuit].byAddr[a];
    if (e) return a + ' · ' + lbl(e.label);
    const d = BOARD.di.concat(BOARD.do, BOARD.ai, BOARD.ao).find((x) => x.addr === a);
    return a + (d ? ' · ' + lbl(d.label) : '');
  }
  function showTip(el) {
    tip.innerHTML = rich(tipFor(el));
    const r = canvas.getBoundingClientRect(), b = el.getBoundingClientRect();
    tip.style.left = Math.round(b.left + b.width / 2 - r.left) + 'px';
    tip.style.top = Math.round(b.top - r.top - 6) + 'px';
    tip.classList.add('show');
  }
  svg.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[data-tip]');
    if (!el) { tip.classList.remove('show'); return; }
    showTip(el);
  });
  svg.addEventListener('pointerleave', () => tip.classList.remove('show'));
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    parallax = [e.clientX / window.innerWidth * 2 - 1, e.clientY / window.innerHeight * 2 - 1];
  }, { passive: true });

  /* ---------------------------------------------------------------- bindings */
  function bindAll() {
    bindControls(hits, 'button');
    bindControls($('soft'), 'button[data-dev]');
    /* C7: LOWER / RAISE step the AI0 knob by 1 % and repeat while held */
    let potRep = 0;
    const potStep = (b) => {
      const id = b.dataset.pot;
      if (!canUse(id)) { refuse(id, 'refNotWired'); return false; }
      setPot(id, Math.round((sim.pot[id] + Number(b.dataset.step) / 100) * 1000) / 1000);
      return true;
    };
    $('soft').addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-pot]');
      if (!b || e.button > 0) return;
      e.preventDefault();
      if (!potStep(b)) return;
      b.classList.add('down');
      const rep = () => { potStep(b); potRep = setTimeout(rep, 70); };
      potRep = setTimeout(rep, 420);
      const end = () => { clearTimeout(potRep); b.classList.remove('down'); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    });
    $('soft').addEventListener('keydown', (e) => {
      const b = e.target.closest('button[data-pot]');
      if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); potStep(b); }
    });
    $('csel').addEventListener('scroll', chipFade, { passive: true });
    $('zoom').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-z]');
      if (!b) return;
      zoomUser = Number(b.dataset.z);
      applyZoom(true);
    });
    /* keyboard route through the jack field: Tab reaches one jack, arrows move between them */
    svg.addEventListener('keydown', (e) => {
      const g = e.target.closest && e.target.closest('.jack[data-addr]');
      if (!g) return;
      const rows = JROWS.map((r) => r.ids);
      let r = rows.findIndex((x) => x.includes(g.dataset.addr)), i = rows[r].indexOf(g.dataset.addr);
      const k = e.key;
      if (k === 'ArrowRight') i++; else if (k === 'ArrowLeft') i--; else if (k === 'ArrowDown') r++; else if (k === 'ArrowUp') r--;
      else if (k === 'Home') i = 0; else if (k === 'End') i = 99; else return;
      e.preventDefault(); e.stopPropagation();
      r = clamp(r, 0, 2); i = clamp(i, 0, rows[r].length - 1);
      Object.keys(R.jack).forEach((a) => R.jack[a].g.setAttribute('tabindex', '-1'));
      const t = R.jack[rows[r][i]].g;
      t.setAttribute('tabindex', '0');
      t.focus();
    });
    svg.addEventListener('focusin', (e) => { const g = e.target.closest('[data-tip]'); if (g) showTip(g); });
    svg.addEventListener('focusout', () => tip.classList.remove('show'));
    $('csel').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-c]');
      if (b) selectCircuit(Number(b.dataset.c));
    });
    $('bRun').addEventListener('click', () => setPaused(!sim.paused));
    $('bStep').addEventListener('click', () => { if (!sim.paused) setPaused(true); stepSim(); });
    $('bSpeed').addEventListener('click', cycleSpeed);
    $('bReset').addEventListener('click', resetCircuit);
    $('bStopAll').addEventListener('click', stopAll);
    $('langBtn').addEventListener('click', () => setLang(sim.lang === 'ar' ? 'en' : 'ar'));
    document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
    window.addEventListener('hashchange', () => setView(location.hash.slice(1)));
    /* mouse clicks must not leave focus rings on the footer and card buttons */
    document.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') return;
      const b = e.target.closest('.ftr button, .csel button, .tab, .lang, .zoom button, #soft button');
      if (b) setTimeout(() => b.blur(), 0);
    });

    /* keyboard: Space run/pause, → step (← in Arabic), S speed, 1–9 circuits, L language */
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      const k = e.key;
      if (k === ' ') {
        if (tag === 'BUTTON') return;                    // Space on a focused button presses that button
        e.preventDefault();
        if (!e.repeat) setPaused(!sim.paused);
      } else if (k === (sim.lang === 'ar' ? 'ArrowLeft' : 'ArrowRight')) {
        if (t && t.dataset && t.dataset.kind === 'pot') return;
        e.preventDefault();
        if (!sim.paused) setPaused(true);
        stepSim();
      } else if (k === 's' || k === 'S') { e.preventDefault(); cycleSpeed(); }
      else if (k === 'l' || k === 'L') { e.preventDefault(); setLang(sim.lang === 'ar' ? 'en' : 'ar'); }
      else if (/^[1-9]$/.test(k)) { e.preventDefault(); selectCircuit(Number(k) - 1); }
    });
  }

  /* ================================================================== 12. INIT */
  function init() {
    const l = recall('wensh.lang');
    if (l === 'ar' || l === 'en') sim.lang = l;
    const ci = parseInt(recall('wensh.circuit'), 10);
    if (ci >= 0 && ci < CIRCUITS.length) sim.circuit = ci;
    const k = BOARD.cpu;
    $('cpuLine').textContent = $('cpuLine').title = `CPU 1214C DC/DC/DC · ${k.di} DI · ${k.do} DO · ${k.ai} AI · ${k.ao} AO`;
    bindAll();
    setLang(sim.lang);
    setView(location.hash === '#project' ? 'project' : 'board');
    let pend = false;
    const relayout = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; layout(); fitLog(); chipFade(); }); };
    if (window.ResizeObserver) { const ro = new ResizeObserver(relayout); ro.observe(wrap); ro.observe($('logPanel')); }
    window.addEventListener('resize', () => { relayout(); if (!zoomUser) applyZoom(false); });
    layout(true);
    selectCircuit(sim.circuit, true);
    requestAnimationFrame(frame);
    setTimeout(() => { root.classList.remove('boot'); booted = true; }, CONFIG.bootMs);
  }
  init();
})();
