// Shared caption tokenizer: used by index.html (as a classic script) and by the
// node tools (evaluated with new Function). Keep it dependency free.
(function (g) {
  var LATIN = /^[A-Za-z0-9.\-+#&']+$/;
  var MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g; // tashkeel + tatweel

  // segments: [{t, c}] -> units: [{text, runs:[{t,c}]}]
  function splitWords(segments) {
    var chars = [];
    (segments || []).forEach(function (s) {
      Array.from(s.t).forEach(function (ch) { chars.push({ ch: ch, c: s.c }); });
    });
    var words = [], cur = null;
    chars.forEach(function (o) {
      if (/\s/.test(o.ch)) { if (cur) words.push(cur); cur = null; return; }
      if (!cur) cur = { text: '', runs: [] };
      cur.text += o.ch;
      var last = cur.runs[cur.runs.length - 1];
      if (last && last.c === o.c) last.t += o.ch; else cur.runs.push({ t: o.ch, c: o.c });
    });
    if (cur) words.push(cur);
    // keep multi-word Latin names ("Career Ops", "UI UX Pro Max") together as one unit
    var out = [];
    words.forEach(function (w) {
      var prev = out[out.length - 1];
      if (prev && LATIN.test(prev.text.replace(/ /g, '')) && LATIN.test(w.text) &&
          prev.runs.length === 1 && w.runs.length === 1 && prev.runs[0].c === w.runs[0].c) {
        prev.text += ' ' + w.text; prev.runs[0].t += ' ' + w.runs[0].t;
      } else out.push(w);
    });
    return out;
  }
  function letterCount(text) { return text.replace(MARKS, '').replace(/\s/g, '').length; }
  function plainText(segments) { return (segments || []).map(function (s) { return s.t; }).join('').replace(/\s+/g, ' ').trim(); }
  // Pure timeline from data.json: [{i, kind, start, end, hold, collected}]
  function timeline(data) {
    var t = 0, prev = 0;
    return data.steps.map(function (s, i) {
      var c = s.collected == null ? (i === 0 ? 0 : prev) : s.collected;
      var r = { i: i, kind: s.kind, start: t, end: t + s.hold, hold: s.hold, collected: c, prevCollected: prev };
      t += s.hold; prev = c; return r;
    });
  }
  g.CV = { splitWords: splitWords, letterCount: letterCount, plainText: plainText, timeline: timeline };
})(typeof window !== 'undefined' ? window : globalThis);
