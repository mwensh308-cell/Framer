// Extra motion layer: cursor, scroll progress, section HUD, heading scramble,
// marquee, project filters, workflow pipeline, magnetic buttons, chip stagger.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(pointer: fine)").matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- scroll progress + section HUD ---------- */
function initProgressAndHud() {
  const bar = $(".progress span");
  const hud = $(".hud");
  const sections = $$("main section[data-hud]");
  hud.innerHTML =
    `<span class="hud__count"><b>00</b> / ${String(sections.length - 1).padStart(2, "0")}</span>` +
    `<ol>${sections.map(s => `<li><a href="#${s.id}" tabindex="-1" data-label="${s.dataset.hud}"></a></li>`).join("")}</ol>`;
  const ticks = $$("a", hud);
  const count = $(".hud__count b", hud);
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const i = sections.indexOf(e.target);
      ticks.forEach((t, j) => t.classList.toggle("is-on", j === i));
      count.textContent = String(i).padStart(2, "0");
      hud.classList.toggle("is-visible", i > 0);
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach(s => io.observe(s));

  let ticking = false;
  const update = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update, { passive: true });
  update();
}

/* ---------- custom cursor ---------- */
function initCursor() {
  if (!fine || reduce) return;
  const dot = document.createElement("div");
  const ring = document.createElement("div");
  dot.className = "cursor-dot"; ring.className = "cursor-ring";
  dot.setAttribute("aria-hidden", "true"); ring.setAttribute("aria-hidden", "true");
  document.body.append(dot, ring);
  document.documentElement.classList.add("has-cursor");
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, shown = false;
  addEventListener("pointermove", e => {
    x = e.clientX; y = e.clientY;
    if (!shown) { shown = true; rx = x; ry = y; dot.classList.add("is-on"); ring.classList.add("is-on"); }
    const t = e.target.closest("a, button, .filter");
    ring.classList.toggle("is-link", !!t);
    ring.classList.toggle("is-card", !t && !!e.target.closest(".tilt"));
  }, { passive: true });
  document.addEventListener("pointerleave", () => { shown = false; dot.classList.remove("is-on"); ring.classList.remove("is-on"); });
  addEventListener("pointerdown", () => ring.classList.add("is-down"));
  addEventListener("pointerup", () => ring.classList.remove("is-down"));
  const loop = () => {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    requestAnimationFrame(loop);
  };
  loop();
}

/* ---------- magnetic buttons ---------- */
function initMagnetic() {
  if (!fine || reduce) return;
  $$(".btn, .nav__cta, .copy, .filter, .orbit").forEach(el => {
    const strength = el.classList.contains("orbit") ? 0.35 : 0.28;
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--tx", `${(e.clientX - r.left - r.width / 2) * strength}px`);
      el.style.setProperty("--ty", `${(e.clientY - r.top - r.height / 2) * strength}px`);
    });
    el.addEventListener("pointerleave", () => { el.style.setProperty("--tx", "0px"); el.style.setProperty("--ty", "0px"); });
  });
}

/* ---------- heading decrypt / scramble ---------- */
function initScramble() {
  const glyphs = "!<>-_\\/[]{}=+*^?#01ABCDEFX";
  const esc = c => (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c);
  const run = el => {
    const final = el.textContent;
    const queue = [...final].map((c, i) => {
      const start = Math.floor(Math.random() * 10);
      return { c, start, end: start + 10 + Math.floor(Math.random() * 14) + Math.floor(i * 0.4) };
    });
    let frame = 0;
    const tick = () => {
      let out = "", done = 0;
      for (const q of queue) {
        if (frame >= q.end || q.c === " ") { out += esc(q.c); done++; }
        else if (frame >= q.start) out += `<span class="sc">${esc(glyphs[Math.floor(Math.random() * glyphs.length)])}</span>`;
        else out += `<span class="sc sc--off">${esc(q.c)}</span>`;
      }
      el.innerHTML = out;
      frame++;
      if (done < queue.length) requestAnimationFrame(tick);
      else el.textContent = final;
    };
    tick();
  };
  const heads = $$(".h2t");
  heads.forEach(el => {
    // screen readers get a stable copy; the animated one is decorative
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = el.textContent;
    el.after(sr);
    el.setAttribute("aria-hidden", "true");
  });
  if (reduce) return;
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    setTimeout(() => run(e.target), 180);
  }), { threshold: 0.6 });
  heads.forEach(h => io.observe(h));
}

/* ---------- marquee (scroll-velocity aware) ---------- */
function initMarquee() {
  const rows = $$(".marquee__row");
  rows.forEach(row => {
    const track = $(".marquee__track", row);
    const clone = track.cloneNode(true);
    row.append(clone);
  });
  if (reduce) return;
  let lastY = scrollY, vel = 0;
  const state = rows.map(row => ({ row, x: 0, speed: parseFloat(row.dataset.speed) || 0.5, w: 0 }));
  const measure = () => state.forEach(s => { s.w = $(".marquee__track", s.row).offsetWidth; });
  measure();
  addEventListener("resize", measure, { passive: true });
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe($(".marquee"));
  const loop = () => {
    const dy = scrollY - lastY; lastY = scrollY;
    vel += (clamp(dy, -60, 60) - vel) * 0.1;
    if (visible) {
      state.forEach(s => {
        const dir = Math.sign(s.speed);
        s.x -= s.speed + dir * Math.abs(vel) * 0.18;
        if (s.w) { if (s.x <= -s.w) s.x += s.w; if (s.x > 0) s.x -= s.w; }
        s.row.style.transform = `translate3d(${s.x}px,0,0) skewX(${clamp(-vel * 0.25, -8, 8)}deg)`;
      });
    }
    requestAnimationFrame(loop);
  };
  loop();
}

/* ---------- project filters (FLIP) ---------- */
function initFilters() {
  const btns = $$(".filter");
  const cards = $$(".projects .project");
  const status = $("#filter-status");
  btns.forEach(b => {
    const f = b.dataset.filter;
    const n = f === "all" ? cards.length : cards.filter(c => c.dataset.cat.split(" ").includes(f)).length;
    b.insertAdjacentHTML("beforeend", `<sup>${n}</sup>`);
  });
  btns.forEach(b => b.addEventListener("click", () => {
    const f = b.dataset.filter;
    btns.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    const first = new Map(cards.filter(c => !c.classList.contains("is-hidden")).map(c => [c, c.getBoundingClientRect()]));
    let shown = 0;
    cards.forEach(c => {
      const on = f === "all" || c.dataset.cat.split(" ").includes(f);
      c.classList.toggle("is-hidden", !on);
      if (on) { shown++; c.classList.add("in"); }
    });
    status.textContent = `${shown} project${shown === 1 ? "" : "s"} shown`;
    if (reduce) return;
    cards.forEach((c, i) => {
      if (c.classList.contains("is-hidden")) return;
      const last = c.getBoundingClientRect();
      const prev = first.get(c);
      if (prev) {
        const dx = prev.left - last.left, dy = prev.top - last.top;
        if (dx || dy) c.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 560, easing: "cubic-bezier(.16,1,.3,1)" });
      } else {
        c.animate([
          { opacity: 0, translate: "0 24px", filter: "blur(6px)", clipPath: "inset(0 0 100% 0)" },
          { opacity: 1, translate: "0 0", filter: "blur(0)", clipPath: "inset(0 0 0 0)" }
        ], { duration: 620, delay: Math.min(i, 6) * 45, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
      }
    });
  }));
}

/* ---------- workflow pipeline ---------- */
function initFlow() {
  const flow = $(".flow");
  const steps = $$(".flow__step", flow);
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = flow.getBoundingClientRect();
    const p = reduce ? 1 : clamp((innerHeight * 0.78 - r.top) / (r.height + innerHeight * 0.25), 0, 1);
    flow.style.setProperty("--fill", p.toFixed(3));
    steps.forEach((s, i) => s.classList.toggle("is-lit", p >= (i / (steps.length - 1)) * 0.98 - 0.001));
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update, { passive: true });
  update();
}

/* ---------- terminal + chips stagger ---------- */
function initStagger() {
  $$(".chips").forEach(ul => $$("li", ul).forEach((li, i) => li.style.setProperty("--i", i)));
  $$(".term__out li").forEach((li, i) => li.style.setProperty("--i", i));
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add("is-live");
    io.unobserve(e.target);
  }), { threshold: 0.25 });
  $$(".module, .term").forEach(el => io.observe(el));
}

/* ---------- orbit spin speeds up with scroll ---------- */
function initOrbit() {
  const orbit = $(".orbit svg");
  if (!orbit || reduce) return;
  let angle = 0, lastY = scrollY, boost = 0;
  const loop = () => {
    const dy = Math.abs(scrollY - lastY); lastY = scrollY;
    boost += (Math.min(dy, 80) - boost) * 0.08;
    angle = (angle + 0.25 + boost * 0.5) % 360;
    orbit.style.transform = `rotate(${angle}deg)`;
    if (scrollY < innerHeight * 1.2) requestAnimationFrame(loop);
    else { const resume = () => { if (scrollY < innerHeight * 1.2) { removeEventListener("scroll", resume); requestAnimationFrame(loop); } }; addEventListener("scroll", resume, { passive: true }); }
  };
  loop();
}

initProgressAndHud();
initScramble();
initMarquee();
initFilters();
initFlow();
initStagger();
initCursor();
initMagnetic();
initOrbit();
