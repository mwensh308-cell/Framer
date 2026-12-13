(() => {
  "use strict";

  const C = Object.assign(
    { whatsapp: "", phone: "", instagram: "", email: "", price: 690, currency: "LE", maxQty: 5 },
    window.WENSH || {}
  );
  const PRODUCT = "Nike Wide Leg Sweatpants - Light Grey";
  const THUMB = "images/01-flatlay-thumb.jpg";
  const STORE_KEY = "wensh-bag";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const money = (n) =>
    `${C.currency} ${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const toLatinDigits = (s) =>
    String(s || "")
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
  const announcer = $("[data-announce]");
  const announce = (msg) => {
    announcer.textContent = "";
    window.setTimeout(() => (announcer.textContent = msg), 30);
  };

  /* ---------- Store contact details (from config.js) ---------- */
  const waNumber = toLatinDigits(C.whatsapp).replace(/\D/g, "");
  const igHandle = String(C.instagram || "").trim().replace(/^@/, "");
  const phoneDigits = toLatinDigits(C.phone).replace(/[^\d+]/g, "");
  const waLink = (text) =>
    waNumber ? `https://wa.me/${waNumber}${text ? `?text=${encodeURIComponent(text)}` : ""}` : "";

  const contacts = {
    whatsapp: { href: waLink(""), value: C.phone || (waNumber ? `+${waNumber}` : "") },
    phone: { href: phoneDigits ? `tel:${phoneDigits}` : "", value: C.phone },
    instagram: { href: igHandle ? `https://instagram.com/${igHandle}` : "", value: igHandle ? `@${igHandle}` : "" },
    email: { href: C.email ? `mailto:${C.email}` : "", value: C.email },
  };

  $$("[data-contact]").forEach((el) => {
    const c = contacts[el.dataset.contact];
    if (!c || !c.href) {
      if (el.hasAttribute("data-hide-empty")) el.hidden = true;
      el.removeAttribute("href");
      el.removeAttribute("target");
      return;
    }
    el.href = c.href;
    const v = $("[data-contact-value]", el);
    if (v && c.value) v.textContent = c.value;
  });

  $$("[data-wa-size]").forEach((a) => {
    const href = waLink(`Hi wensh, I need help choosing a size for the ${PRODUCT}.\nHeight: \nWeight: `);
    if (href) {
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener";
    }
  });

  $$("[data-price]").forEach((el) => (el.textContent = money(C.price)));
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---------- Header ---------- */
  const header = $("[data-header]");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 4);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Hero slider ---------- */
  const hero = $("[data-hero]");
  if (hero) {
    const slides = $$(".hero-slide", hero);
    const dots = $$("[data-hero-dot]", hero);
    const pauseBtn = $("[data-hero-pause]", hero);
    const pauseUse = $("use", pauseBtn);
    let index = 0;
    let timer = 0;
    let userPaused = reduceMotion;
    let hovering = false;

    const show = (i) => {
      index = (i + slides.length) % slides.length;
      slides.forEach((s, k) => {
        const on = k === index;
        s.classList.toggle("is-active", on);
        if (on) s.removeAttribute("aria-hidden");
        else s.setAttribute("aria-hidden", "true");
        $$("img[loading=lazy]", s).forEach((img) => on && img.removeAttribute("loading"));
      });
      dots.forEach((d, k) => d.setAttribute("aria-current", String(k === index)));
    };
    const stop = () => window.clearInterval(timer);
    const start = () => {
      stop();
      if (userPaused || hovering || document.hidden) return;
      timer = window.setInterval(() => show(index + 1), 6000);
    };
    const setPaused = (p) => {
      userPaused = p;
      pauseBtn.dataset.paused = String(p);
      pauseBtn.setAttribute("aria-label", p ? "Play slideshow" : "Pause slideshow");
      pauseUse.setAttribute("href", p ? "#i-play" : "#i-pause");
      start();
    };

    dots.forEach((d, k) =>
      d.addEventListener("click", () => {
        show(k);
        start();
      })
    );
    pauseBtn.addEventListener("click", () => setPaused(!userPaused));
    hero.addEventListener("mouseenter", () => ((hovering = true), stop()));
    hero.addEventListener("mouseleave", () => ((hovering = false), start()));
    hero.addEventListener("focusin", () => ((hovering = true), stop()));
    hero.addEventListener("focusout", (e) => {
      if (!hero.contains(e.relatedTarget)) {
        hovering = false;
        start();
      }
    });
    document.addEventListener("visibilitychange", start);
    show(0);
    setPaused(userPaused);
  }

  /* ---------- Product gallery ---------- */
  const gallery = $("[data-gallery]");
  if (gallery) {
    const track = $("[data-track]", gallery);
    const slides = $$(".slide", track);
    const thumbs = $$("[data-thumb]", gallery);
    const count = $("[data-count]", gallery);
    const n = slides.length;
    let index = 0;
    let raf = 0;

    const setActive = (i) => {
      index = i;
      thumbs.forEach((t, k) => t.setAttribute("aria-current", String(k === i)));
      count.textContent = `${i + 1} / ${n}`;
    };
    const go = (i, smooth = true) => {
      i = (i + n) % n;
      track.scrollTo({ left: i * track.clientWidth, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
      setActive(i);
    };

    track.addEventListener(
      "scroll",
      () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const i = Math.round(track.scrollLeft / track.clientWidth);
          if (i !== index && i >= 0 && i < n) setActive(i);
        });
      },
      { passive: true }
    );
    thumbs.forEach((t, k) => t.addEventListener("click", () => go(k)));
    $("[data-next]", gallery).addEventListener("click", () => go(index + 1));
    $("[data-prev]", gallery).addEventListener("click", () => go(index - 1));
    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(n - 1);
      else return;
      e.preventDefault();
    });
    window.addEventListener("resize", () => go(index, false));
    setActive(0);
  }

  /* ---------- Size and quantity on the product ---------- */
  const pick = { size: "", qty: 1 };
  const sizeGroup = $("[data-sizes]");
  const sizeInputs = $$('input[name="size"]', sizeGroup);
  const sizeError = $("[data-size-error]");

  const renderPick = () => {
    $$("[data-size-label]").forEach((el) => (el.textContent = pick.size));
    $$("[data-pdp-qty-value]").forEach((el) => (el.textContent = pick.qty));
    $$('[data-pdp-qty="-1"]').forEach((b) => b.setAttribute("aria-disabled", String(pick.qty <= 1)));
    $$('[data-pdp-qty="1"]').forEach((b) => b.setAttribute("aria-disabled", String(pick.qty >= C.maxQty)));
  };
  const setSizeError = (on) => {
    sizeGroup.classList.toggle("is-invalid", on);
    sizeError.hidden = !on;
  };

  sizeInputs.forEach((input) =>
    input.addEventListener("change", () => {
      pick.size = input.value;
      setSizeError(false);
      renderPick();
    })
  );
  $$("[data-pdp-qty]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-disabled") === "true") return;
      pick.qty = Math.min(C.maxQty, Math.max(1, pick.qty + Number(btn.dataset.pdpQty)));
      renderPick();
    })
  );
  renderPick();

  const requireSize = () => {
    if (pick.size) return true;
    setSizeError(true);
    sizeGroup.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    sizeInputs[0].focus({ preventScroll: true });
    announce("Please select a size.");
    return false;
  };

  /* ---------- Bag ---------- */
  let bag = [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE_KEY) || "[]");
    if (Array.isArray(saved)) {
      bag = saved
        .filter((l) => l && sizeInputs.some((i) => i.value === l.size))
        .map((l) => ({ size: l.size, qty: Math.min(C.maxQty, Math.max(1, Number(l.qty) || 1)) }));
    }
  } catch (_) {
    bag = [];
  }
  const save = () => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(bag));
    } catch (_) {
      /* Private mode: the bag still works for this visit. */
    }
  };
  const itemCount = () => bag.reduce((a, l) => a + l.qty, 0);
  const subtotal = () => bag.reduce((a, l) => a + l.qty * C.price, 0);

  const linesEl = $("[data-lines]");
  const coLinesEl = $("[data-co-lines]");
  const bagBtn = $(".bag-btn");

  function renderBag() {
    const count = itemCount();
    $$("[data-bag-count]").forEach((el) => {
      el.textContent = count;
      el.hidden = count === 0;
    });
    bagBtn.setAttribute("aria-label", count ? `Open bag, ${count} ${count === 1 ? "item" : "items"}` : "Open bag");
    $$("[data-bag-title-count]").forEach((el) => (el.textContent = count ? `(${count})` : ""));
    $$("[data-subtotal]").forEach((el) => (el.textContent = money(subtotal())));
    $("[data-bag-empty]").hidden = bag.length > 0;
    $("[data-bag-foot]").hidden = bag.length === 0;

    linesEl.innerHTML = "";
    coLinesEl.innerHTML = "";
    bag.forEach((line) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <div class="line-img"><img src="${THUMB}" width="240" height="320" alt=""></div>
        <div>
          <p class="line-name">${PRODUCT}</p>
          <p class="line-meta">Size: ${line.size}</p>
          <div class="line-row">
            <div class="qty qty--sm" role="group" aria-label="Quantity, size ${line.size}">
              <button type="button" data-line-qty="-1" aria-label="Decrease quantity, size ${line.size}" aria-disabled="${line.qty <= 1}"><svg class="icon" aria-hidden="true"><use href="#i-minus"/></svg></button>
              <output aria-live="polite">${line.qty}</output>
              <button type="button" data-line-qty="1" aria-label="Increase quantity, size ${line.size}" aria-disabled="${line.qty >= C.maxQty}"><svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg></button>
            </div>
            <p class="line-price">${money(line.qty * C.price)}</p>
          </div>
          <button class="text-btn line-remove" type="button" data-line-remove aria-label="Remove size ${line.size} from bag">Remove</button>
        </div>`;
      li.dataset.size = line.size;
      linesEl.appendChild(li);

      const co = document.createElement("li");
      co.innerHTML = `<span>Size ${line.size} × ${line.qty}</span><span>${money(line.qty * C.price)}</span>`;
      coLinesEl.appendChild(co);
    });
  }

  linesEl.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-size]");
    if (!li) return;
    const line = bag.find((l) => l.size === li.dataset.size);
    if (!line) return;
    const qtyBtn = e.target.closest("[data-line-qty]");
    if (qtyBtn) {
      if (qtyBtn.getAttribute("aria-disabled") === "true") return;
      line.qty = Math.min(C.maxQty, Math.max(1, line.qty + Number(qtyBtn.dataset.lineQty)));
      save();
      renderBag();
      const again = $(`li[data-size="${line.size}"] [data-line-qty="${qtyBtn.dataset.lineQty}"]`, linesEl);
      if (again) again.focus();
      return;
    }
    if (e.target.closest("[data-line-remove]")) {
      bag = bag.filter((l) => l !== line);
      save();
      renderBag();
      announce(`Size ${line.size} removed from bag.`);
      (bag.length ? $("[data-line-remove]", linesEl) : $("#bag-title")).focus();
    }
  });

  const addToBag = () => {
    const line = bag.find((l) => l.size === pick.size);
    if (line) line.qty = Math.min(C.maxQty, line.qty + pick.qty);
    else bag.push({ size: pick.size, qty: pick.qty });
    save();
    renderBag();
  };

  /* ---------- Drawers ---------- */
  const drawers = {};
  $$("[data-drawer]").forEach((d) => (drawers[d.dataset.drawer] = d));
  let openName = "";
  let lastTrigger = null;
  let inerted = [];
  const panelMs = reduceMotion ? 0 : 360;

  function openDrawer(name, trigger) {
    const d = drawers[name];
    if (!d) return;
    if (openName && openName !== name) closeDrawer({ returnFocus: false, instant: true });
    lastTrigger = trigger || document.activeElement;
    openName = name;
    d.hidden = false;
    void d.offsetWidth;
    d.classList.add("is-open");
    document.body.classList.add("is-locked");
    inerted = Array.from(document.body.children).filter(
      (el) => el !== d && !el.inert && !el.matches("svg, script, [data-announce]")
    );
    inerted.forEach((el) => (el.inert = true));
    $$(`[data-open="${name}"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
    return d;
  }

  function closeDrawer({ returnFocus = true, instant = false } = {}) {
    const d = drawers[openName];
    if (!d) return;
    const name = openName;
    openName = "";
    d.classList.remove("is-open");
    document.body.classList.remove("is-locked");
    inerted.forEach((el) => (el.inert = false));
    inerted = [];
    $$(`[data-open="${name}"]`).forEach((b) => b.setAttribute("aria-expanded", "false"));
    const finish = () => {
      if (!d.classList.contains("is-open")) d.hidden = true;
    };
    if (instant) finish();
    else window.setTimeout(finish, panelMs);
    updateSticky();
    if (returnFocus) {
      const target = lastTrigger && lastTrigger.isConnected && lastTrigger.getClientRects().length ? lastTrigger : bagBtn;
      target.focus({ preventScroll: true });
    }
  }

  $$("[data-open]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const d = openDrawer(btn.dataset.open, btn);
      if (!d) return;
      if (btn.dataset.open === "bag") showView("bag", false);
      $("[data-close].icon-btn", d).focus();
    })
  );
  $$("[data-drawer] [data-close]").forEach((el) => el.addEventListener("click", () => closeDrawer()));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openName) {
      e.preventDefault();
      closeDrawer();
    }
  });

  $$("[data-close-nav]").forEach((a) =>
    a.addEventListener("click", (e) => {
      const target = $(a.getAttribute("href"));
      if (!target) return;
      e.preventDefault();
      closeDrawer({ returnFocus: false, instant: true });
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    })
  );

  /* ---------- Bag view and checkout view ---------- */
  const bagView = $('[data-view="bag"]');
  const form = $('[data-view="checkout"]');
  const status = $("[data-status]");

  function showView(view, moveFocus = true) {
    const toCheckout = view === "checkout" && bag.length > 0;
    bagView.hidden = toCheckout;
    form.hidden = !toCheckout;
    if (!moveFocus) return;
    if (toCheckout) $("#co-title").focus();
    else ($("[data-checkout]").offsetParent ? $("[data-checkout]") : $("#bag-title")).focus();
  }

  $("[data-checkout]").addEventListener("click", () => showView("checkout"));
  $("[data-back]").addEventListener("click", () => showView("bag"));

  $("[data-add]").addEventListener("click", (e) => {
    if (!requireSize()) return;
    addToBag();
    openDrawer("bag", e.currentTarget);
    showView("bag", false);
    $("#bag-title").focus();
    announce(`Added to bag: size ${pick.size}, quantity ${pick.qty}.`);
  });

  $("[data-buy]").addEventListener("click", (e) => {
    if (!requireSize()) return;
    addToBag();
    openDrawer("bag", e.currentTarget);
    showView("checkout");
  });

  $("[data-sticky-add]").addEventListener("click", (e) => {
    if (!requireSize()) return;
    addToBag();
    openDrawer("bag", e.currentTarget);
    showView("bag", false);
    $("#bag-title").focus();
    announce(`Added to bag: size ${pick.size}, quantity ${pick.qty}.`);
  });

  /* ---------- Checkout form → WhatsApp ---------- */
  const phoneRe = /^(?:\+?20|0020|0)?1[0125]\d{8}$/;
  const fields = {
    name: { el: $("#f-name"), check: (v) => (v.trim().length >= 2 ? "" : "Please enter your name.") },
    phone: {
      el: $("#f-phone"),
      check: (v) =>
        phoneRe.test(toLatinDigits(v).replace(/[\s-]/g, ""))
          ? ""
          : "Please enter a valid Egyptian mobile number, like 01012345678.",
    },
    governorate: { el: $("#f-gov"), check: (v) => (v ? "" : "Please choose your governorate.") },
    address: { el: $("#f-address"), check: (v) => (v.trim().length >= 8 ? "" : "Please enter your full address.") },
  };

  const showFieldError = (key, msg) => {
    const { el } = fields[key];
    const wrap = el.closest(".field");
    const err = $(".field-error", wrap);
    wrap.classList.toggle("is-invalid", Boolean(msg));
    el.setAttribute("aria-invalid", msg ? "true" : "false");
    err.textContent = msg;
    err.hidden = !msg;
  };

  let attempted = false;
  Object.keys(fields).forEach((key) => {
    const { el, check } = fields[key];
    const evt = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => attempted && showFieldError(key, check(el.value)));
    el.addEventListener("blur", () => attempted && showFieldError(key, check(el.value)));
  });

  const buildMessage = () => {
    const notes = $("#f-notes").value.trim();
    const lines = ["New order from wensh", "", PRODUCT];
    bag.forEach((l) => lines.push(`- Size ${l.size} x ${l.qty} = ${money(l.qty * C.price)}`));
    lines.push(
      `Subtotal: ${money(subtotal())} (shipping not included)`,
      "Payment: Cash on delivery",
      "",
      `Name: ${fields.name.el.value.trim()}`,
      `Mobile: ${toLatinDigits(fields.phone.el.value).trim()}`,
      `Governorate: ${fields.governorate.el.value}`,
      `Address: ${fields.address.el.value.trim()}`
    );
    if (notes) lines.push(`Notes: ${notes}`);
    return lines.join("\n");
  };

  const setStatus = (kind, html) => {
    status.className = `form-status is-${kind}`;
    status.innerHTML = html;
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    attempted = true;
    if (!bag.length) {
      setStatus("error", "Your bag is empty.");
      return;
    }
    const invalid = [];
    Object.keys(fields).forEach((key) => {
      const msg = fields[key].check(fields[key].el.value);
      showFieldError(key, msg);
      if (msg) invalid.push(fields[key].el);
    });
    if (invalid.length) {
      setStatus("error", "Some details are missing. Please check the fields marked in red.");
      invalid[0].focus();
      return;
    }

    const message = buildMessage();
    if (!waNumber) {
      setStatus(
        "warn",
        'Your order is ready, but the store’s WhatsApp number hasn’t been added yet. Please reach us from the <a href="#contact" data-status-contact>contact section</a>.'
      );
      return;
    }
    const href = waLink(message);
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setStatus(
      "ok",
      `Almost done. Press “Send” in WhatsApp to place your order. If WhatsApp didn’t open, <a href="${href}" target="_blank" rel="noopener">tap here</a>.`
    );
  });

  status.addEventListener("click", (e) => {
    const link = e.target.closest("[data-status-contact]");
    if (!link) return;
    e.preventDefault();
    closeDrawer({ returnFocus: false, instant: true });
    const target = $("#contact");
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  });

  /* ---------- Sticky add to bag on phones ---------- */
  const sticky = $("[data-sticky]");
  const seen = { hero: true, buy: false, footer: false };
  function updateSticky() {
    if (!sticky) return;
    const show = !seen.hero && !seen.buy && !seen.footer && !openName;
    sticky.classList.toggle("is-visible", show);
    if (!openName) sticky.inert = !show;
  }
  if (sticky && "IntersectionObserver" in window) {
    const watch = (el, key) =>
      new IntersectionObserver(([entry]) => {
        seen[key] = entry.isIntersecting;
        updateSticky();
      }).observe(el);
    if (hero) watch(hero, "hero");
    watch($("[data-buy-area]"), "buy");
    watch($(".footer"), "footer");
  }

  renderBag();
  updateSticky();
})();
