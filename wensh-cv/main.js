// Start/stop motor circuit with a seal-in contact.
(() => {
  const root = document.getElementById("circuit");
  const state = root.querySelector(".circuit__state");
  const pressed = { start: false, stop: false };
  let k1 = false;

  function scan() {
    const b = !pressed.stop;                // stop is wired normally closed
    k1 = b && (pressed.start || k1);        // K1's own contact holds the rung
    const on = { in: true, stop: b, b, start: b && pressed.start, seal: k1, c: k1, k: k1 };
    root.querySelectorAll("[data-n]").forEach(el => el.classList.toggle("on", on[el.dataset.n]));
    const text = k1 ? "Motor running" : "Motor stopped";
    if (state.textContent !== text) state.textContent = text;
  }

  root.querySelectorAll("[data-push]").forEach(btn => {
    const key = btn.dataset.push;
    const set = v => { pressed[key] = v; btn.classList.toggle("down", v); scan(); };
    btn.addEventListener("pointerdown", e => { if (e.button === 0) set(true); });
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach(t => btn.addEventListener(t, () => { if (pressed[key]) set(false); }));
    // keyboard and assistive tech send a click with no pointer: press briefly
    btn.addEventListener("click", e => { if (e.detail === 0) { set(true); setTimeout(() => set(false), 220); } });
    btn.addEventListener("contextmenu", e => e.preventDefault());
  });

  scan();
  document.getElementById("yr").textContent = new Date().getFullYear();
})();
