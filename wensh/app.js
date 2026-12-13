(() => {
  "use strict";

  const C = Object.assign(
    { whatsapp: "", phone: "", instagram: "", email: "", price: 690, currency: "ج.م", maxQty: 5 },
    window.WENSH || {}
  );
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.classList.add("js");

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const pad = (n) => String(n).padStart(2, "0");
  const toLatinDigits = (s) =>
    String(s || "")
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));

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
      el.removeAttribute("href");
      el.removeAttribute("target");
      return;
    }
    el.href = c.href;
    const v = $("[data-contact-value]", el);
    if (v && c.value) {
      v.textContent = c.value;
      v.setAttribute("dir", "ltr");
      v.setAttribute("lang", "en");
    }
  });

  $$("[data-wa-size]").forEach((a) => {
    const href = waLink("أهلاً wensh، محتاج مساعدة في مقاس بنطلون Nike Wide Leg.\nطولي: \nوزني: ");
    if (href) {
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener";
    }
  });

  $$("[data-currency]").forEach((el) => (el.textContent = C.currency));
  $$("[data-price]").forEach((el) => (el.textContent = fmt(C.price)));
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---------- Size + quantity, shared by the buy box and the order form ---------- */
  const state = { size: "", qty: 1 };

  function render() {
    $$("[data-total]").forEach((el) => (el.textContent = fmt(C.price * state.qty)));
    $$("[data-qty-value]").forEach((el) => (el.textContent = state.qty));
    $$("[data-sum-size]").forEach((el) => (el.textContent = state.size || "—"));
    $$("[data-size-label]").forEach((el) => (el.textContent = state.size ? `مقاس ${state.size}` : "اختار مقاسك"));
    $$('[data-qty="-1"]').forEach((b) => b.setAttribute("aria-disabled", String(state.qty <= 1)));
    $$('[data-qty="1"]').forEach((b) => b.setAttribute("aria-disabled", String(state.qty >= C.maxQty)));
  }

  function setSizeError(show) {
    $$("[data-size-group]").forEach((g) => g.classList.toggle("is-invalid", show));
    $$("[data-size-error]").forEach((e) => (e.hidden = !show));
  }

  $$("input[data-size]").forEach((input) =>
    input.addEventListener("change", () => {
      state.size = input.value;
      $$("input[data-size]").forEach((i) => (i.checked = i.value === state.size));
      setSizeError(false);
      render();
    })
  );

  $$("[data-qty]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-disabled") === "true") return;
      state.qty = Math.min(C.maxQty, Math.max(1, state.qty + Number(btn.dataset.qty)));
      render();
    })
  );

  render();

  /* ---------- Buy box → order form ---------- */
  const orderSection = $("#order");
  const nameInput = $("#f-name");
  const continueBtn = $("[data-continue]");

  continueBtn.addEventListener("click", (e) => {
    e.preventDefault();
    if (!state.size) {
      setSizeError(true);
      const first = $('[data-size-group="hero"] input');
      first.focus();
      return;
    }
    orderSection.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    window.setTimeout(() => nameInput.focus({ preventScroll: true }), reduceMotion ? 0 : 700);
  });

  /* ---------- Gallery ---------- */
  const gallery = $("[data-gallery]");
  if (gallery) {
    const track = $("[data-track]", gallery);
    const slides = $$(".slide", track);
    const thumbs = $$("[data-thumb]", gallery);
    const bars = $$("[data-bars] i", gallery);
    const count = $("[data-count]", gallery);
    const n = slides.length;
    const rtl = () => getComputedStyle(track).direction === "rtl";
    let index = 0;
    let raf = 0;

    const setActive = (i) => {
      index = i;
      thumbs.forEach((t, k) => t.setAttribute("aria-current", String(k === i)));
      bars.forEach((b, k) => b.classList.toggle("is-on", k === i));
      count.textContent = `${pad(i + 1)} / ${pad(n)}`;
    };

    const go = (i) => {
      i = (i + n) % n;
      track.scrollTo({ left: (rtl() ? -1 : 1) * i * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
      setActive(i);
    };

    track.addEventListener(
      "scroll",
      () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const i = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
          if (i !== index && i >= 0 && i < n) setActive(i);
        });
      },
      { passive: true }
    );

    thumbs.forEach((t, k) => t.addEventListener("click", () => go(k)));
    $("[data-next]", gallery).addEventListener("click", () => go(index + 1));
    $("[data-prev]", gallery).addEventListener("click", () => go(index - 1));

    track.addEventListener("keydown", (e) => {
      const forward = rtl() ? "ArrowLeft" : "ArrowRight";
      const back = rtl() ? "ArrowRight" : "ArrowLeft";
      if (e.key === forward) go(index + 1);
      else if (e.key === back) go(index - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(n - 1);
      else return;
      e.preventDefault();
    });

    window.addEventListener("resize", () => go(index));
    setActive(0);
  }

  /* ---------- Order form → WhatsApp ---------- */
  const form = $("[data-order-form]");
  const status = $("[data-form-status]");
  const phoneRe = /^(?:\+?20|0020|0)?1[0125]\d{8}$/;

  const fields = {
    name: { el: $("#f-name"), check: (v) => (v.trim().length >= 2 ? "" : "اكتب اسمك.") },
    phone: {
      el: $("#f-phone"),
      check: (v) =>
        phoneRe.test(toLatinDigits(v).replace(/[\s-]/g, "")) ? "" : "اكتب رقم موبايل مصري صحيح، زي 01012345678.",
    },
    governorate: { el: $("#f-gov"), check: (v) => (v ? "" : "اختار المحافظة.") },
    address: { el: $("#f-address"), check: (v) => (v.trim().length >= 8 ? "" : "اكتب العنوان بالتفصيل.") },
  };

  function showFieldError(key, msg) {
    const { el } = fields[key];
    const wrap = el.closest(".field");
    const err = $(".field-error", wrap);
    wrap.classList.toggle("is-invalid", Boolean(msg));
    el.setAttribute("aria-invalid", msg ? "true" : "false");
    err.textContent = msg;
    err.hidden = !msg;
  }

  let attempted = false;
  Object.keys(fields).forEach((key) => {
    const { el, check } = fields[key];
    const evt = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => attempted && showFieldError(key, check(el.value)));
    el.addEventListener("blur", () => attempted && showFieldError(key, check(el.value)));
  });

  function buildMessage() {
    const notes = $("#f-notes").value.trim();
    const lines = [
      "طلب جديد من موقع wensh",
      "",
      "المنتج: Nike Wide Leg Sweatpants – Light Grey",
      `المقاس: ${state.size}`,
      `الكمية: ${state.qty}`,
      `الإجمالي: ${fmt(C.price * state.qty)} ${C.currency} (من غير الشحن)`,
      "الدفع: عند الاستلام",
      "",
      `الاسم: ${fields.name.el.value.trim()}`,
      `الموبايل: ${toLatinDigits(fields.phone.el.value).trim()}`,
      `المحافظة: ${fields.governorate.el.value}`,
      `العنوان: ${fields.address.el.value.trim()}`,
    ];
    if (notes) lines.push(`ملاحظات: ${notes}`);
    return lines.join("\n");
  }

  function setStatus(kind, html) {
    status.className = `form-status is-${kind}`;
    status.innerHTML = html;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    attempted = true;

    const invalid = [];
    if (!state.size) {
      setSizeError(true);
      invalid.push($('[data-size-group="form"] input'));
    }
    Object.keys(fields).forEach((key) => {
      const msg = fields[key].check(fields[key].el.value);
      showFieldError(key, msg);
      if (msg) invalid.push(fields[key].el);
    });

    if (invalid.length) {
      setStatus("error", "في بيانات ناقصة، راجع الخانات المعلّمة بالأحمر.");
      invalid[0].focus();
      return;
    }

    const message = buildMessage();
    if (!waNumber) {
      setStatus(
        "warn",
        'الطلب جاهز، بس رقم واتساب المتجر لسه متضافش. تقدر تكلمنا من <a href="#contact">قسم التواصل</a>.'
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
    setStatus("ok", `تمام! كمّل في واتساب ودوس «إرسال». لو واتساب مفتحش، <a href="${href}" target="_blank" rel="noopener">اضغط هنا</a>.`);
  });

  /* ---------- Header hairline + mobile buy bar ---------- */
  const header = $("[data-header]");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const buybar = $("[data-buybar]");
  if (buybar && "IntersectionObserver" in window) {
    const seen = { cta: true, order: false, footer: false };
    const update = () => {
      const show = !seen.cta && !seen.order && !seen.footer;
      buybar.classList.toggle("is-visible", show);
      buybar.inert = !show;
    };
    const watch = (el, key, opts) =>
      new IntersectionObserver(([entry]) => {
        seen[key] = entry.isIntersecting;
        update();
      }, opts).observe(el);
    watch(continueBtn, "cta");
    watch(orderSection, "order");
    watch($(".site-footer"), "footer");
  }

  /* ---------- Reveal on scroll ---------- */
  const reveals = $$(".reveal");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        }),
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    reveals.forEach((el) => io.observe(el));
  }
})();
