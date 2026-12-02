/* =========================================================
   SET THE TONE LACROSSE: site script
   Mockup only: no form sends or saves anything.
   ========================================================= */
(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;
  root.classList.add('js');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------------- Frames + pacing ---------------- */
  const FRAME_COUNT = 97;
  const VIDEO_SECONDS = 8.06;
  const FAST_SECONDS = 3.5;          // run + shot
  const FAST_SCROLL = 0.25;          // ...uses the first 25% of the scrub
  const SCRUB_END = 0.88;            // portion of the pinned section used for scrubbing; the rest holds the hero
  const frames = new Array(FRAME_COUNT);
  const colors = new Array(FRAME_COUNT).fill('rgb(41,28,25)');

  // Scroll -> video position. Fast rate for the first 25%, slow rate after,
  // blended with a smoothstep so the speed change has no jerk.
  const PACE = (() => {
    const N = 1000, fastEnd = FAST_SECONDS / VIDEO_SECONDS;
    const rA = fastEnd / FAST_SCROLL, rB = (1 - fastEnd) / (1 - FAST_SCROLL), w = 0.07;
    const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
    const table = new Float32Array(N + 1);
    let acc = 0;
    for (let i = 1; i <= N; i++) {
      const s = (i - 0.5) / N;
      const rate = rB + (rA - rB) * (1 - smooth(FAST_SCROLL - w, FAST_SCROLL + w, s));
      acc += rate / N;
      table[i] = acc;
    }
    for (let i = 0; i <= N; i++) table[i] /= acc;
    return (s) => { const x = clamp(s, 0, 1) * N, i = Math.floor(x); return i >= N ? 1 : table[i] + (table[i + 1] - table[i]) * (x - i); };
  })();

  // Where to center the crop on narrow (phone) screens, by video position: keeps player + ball in view.
  const FOCAL = [[0, .52], [.19, .5], [.31, .53], [.375, .5], [.417, .45], [.5, .47], [.583, .49], [.667, .5], [1, .5]];
  const focalAt = (t) => {
    for (let i = 1; i < FOCAL.length; i++) {
      if (t <= FOCAL[i][0]) { const [t0, f0] = FOCAL[i - 1], [t1, f1] = FOCAL[i]; return f0 + (f1 - f0) * ((t - t0) / (t1 - t0)); }
    }
    return .5;
  };

  const frameSrc = (i) => `/assets/frames/f${String(i + 1).padStart(3, '0')}.webp`;
  const probe = document.createElement('canvas'); probe.width = 16; probe.height = 9;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  const edgeColor = (img) => {
    try {
      pctx.drawImage(img, 0, 0, 16, 9);
      const d = pctx.getImageData(0, 0, 16, 9).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
        if (x > 0 && x < 15 && y > 0 && y < 8) continue;
        const k = (y * 16 + x) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++;
      }
      return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
    } catch (e) { return null; }
  };

  /* ---------------- Loader ---------------- */
  const loader = $('#loader'), fill = $('#loaderFill'), pct = $('#loaderPct');
  let loaded = 0;
  const setProgress = () => {
    const p = loaded / FRAME_COUNT;
    fill.style.transform = `scaleX(${p})`;
    pct.textContent = Math.round(p * 100) + '%';
  };
  const loadFrame = (i) => new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => {
        frames[i] = img;
        const c = edgeColor(img); if (c) colors[i] = c;
        loaded++; setProgress(); resolve();
      });
    };
    img.onerror = () => { loaded++; setProgress(); resolve(); };
    img.src = frameSrc(i);
  });

  // Load the first frame first so the stage has something to show, then the rest in parallel batches.
  const loadAll = async () => {
    await loadFrame(0);
    const order = [];
    for (let i = 1; i < FRAME_COUNT; i++) order.push(i);
    const BATCH = 8;
    for (let i = 0; i < order.length; i += BATCH) await Promise.all(order.slice(i, i + BATCH).map(loadFrame));
  };

  /* ---------------- Canvas ---------------- */
  const intro = $('#intro'), stage = $('#stage'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
  const nav = $('#nav');
  let cur = 0, target = 0, drawn = -1, lastColor = '';

  const sizeCanvas = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stage.clientWidth * dpr);
    canvas.height = Math.round(stage.clientHeight * dpr);
    drawn = -1;
    draw(Math.round(cur));
  };

  const nearestLoaded = (i) => {
    for (let d = 0; d < FRAME_COUNT; d++) {
      if (frames[i - d]) return frames[i - d];
      if (frames[i + d]) return frames[i + d];
    }
    return null;
  };

  function draw(i) {
    i = clamp(i, 0, FRAME_COUNT - 1);
    if (i === drawn) return;
    const img = nearestLoaded(i);
    if (!img) return;
    const cw = canvas.width, ch = canvas.height, iw = img.naturalWidth, ih = img.naturalHeight;
    // Portrait screens: pull back slightly so player + ball both fit; the vignette blends the top/bottom into the sampled color.
    const scale = Math.max(cw / iw, ch / ih) * (cw < ch ? 0.8 : 1);
    const dw = iw * scale, dh = ih * scale;
    const fx = focalAt(i / (FRAME_COUNT - 1));
    const dx = clamp(cw / 2 - fx * dw, cw - dw, 0);
    const dy = (ch - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    drawn = i;
    const c = colors[i];
    if (c !== lastColor) { intro.style.setProperty('--vbg', c); lastColor = c; }
  }

  /* ---------------- Scroll state ---------------- */
  let hit = false;
  const introProgress = () => {
    const r = intro.getBoundingClientRect();
    const total = intro.offsetHeight - stage.clientHeight;
    return total > 0 ? clamp(-r.top / total, 0, 1) : 1;
  };

  const update = () => {
    if (prefersReducedMotion) {
      nav.classList.toggle('is-solid', window.scrollY > 40);
      return;
    }
    const p = introProgress();
    const s = clamp(p / SCRUB_END, 0, 1);
    target = PACE(s) * (FRAME_COUNT - 1);
    intro.classList.toggle('is-scrolled', p > 0.005);

    if (!hit && p >= SCRUB_END - 0.004) { hit = true; intro.classList.add('is-hit'); }
    else if (hit && p < SCRUB_END - 0.03) { hit = false; intro.classList.remove('is-hit'); }

    const introBottom = intro.getBoundingClientRect().bottom;
    nav.classList.toggle('is-solid', introBottom < 80);
  };

  const tick = () => {
    update();
    if (!prefersReducedMotion) {
      const diff = target - cur;
      cur = Math.abs(diff) < 0.02 ? target : cur + diff * 0.22;
      draw(Math.round(cur));
    }
  };

  /* ---------------- Smooth scroll (Lenis) ---------------- */
  let lenis = null;
  const startLoop = () => {
    if (window.Lenis && !prefersReducedMotion) {
      lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1 });
      lenis.stop();
    }
    const raf = (t) => { if (lenis) lenis.raf(t); tick(); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  };

  /* ---------------- Boot ---------------- */
  const reveal = () => {
    window.scrollTo(0, 0);
    sizeCanvas();
    loader.classList.add('is-done');
    setTimeout(() => {
      document.body.classList.remove('is-loading');
      if (lenis) lenis.start();
    }, prefersReducedMotion ? 0 : 380);
    setTimeout(() => loader.classList.add('is-gone'), prefersReducedMotion ? 50 : 900);
    if (prefersReducedMotion) {
      cur = target = 30; drawn = -1; draw(30);
      intro.classList.add('is-hit');
    }
  };

  window.addEventListener('DOMContentLoaded', () => {
    startLoop();
    sizeCanvas();
    const fontsReady = document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    Promise.all([loadAll(), fontsReady]).then(() => setTimeout(reveal, 180));
  });

  window.addEventListener('scroll', update, { passive: true });

  let rT;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(sizeCanvas, 120); });

  /* ---------------- Reveal on scroll ---------------- */
  $$('[data-stagger]').forEach((g) => [...g.children].forEach((el, i) => el.style.setProperty('--i', i)));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    $$('[data-reveal], [data-stagger]').forEach((el) => io.observe(el));
  } else {
    $$('[data-reveal], [data-stagger]').forEach((el) => el.classList.add('is-in'));
  }

  /* ---------------- Card tilt ---------------- */
  if (finePointer && !prefersReducedMotion) {
    $$('[data-tilt]').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg) translateY(-4px)`;
      });
      card.addEventListener('pointerleave', () => { card.style.transform = ''; });
    });
  }

  /* ---------------- Button press ---------------- */
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn');
    if (!b) return;
    b.classList.remove('is-pressed'); void b.offsetWidth; b.classList.add('is-pressed');
    setTimeout(() => b.classList.remove('is-pressed'), 420);
  });

  /* ---------------- Mobile drawer ---------------- */
  const burger = $('#burger'), drawer = $('#drawer');
  const setDrawer = (open) => {
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (lenis) open ? lenis.stop() : lenis.start();
  };
  burger.addEventListener('click', () => setDrawer(!drawer.classList.contains('is-open')));
  $('.drawer__bg').addEventListener('click', () => setDrawer(false));

  /* ---------------- Anchor links ---------------- */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    const el = id === '#top' ? document.body : $(id);
    if (!el) return;
    e.preventDefault();
    if (a.dataset.topic) { const sel = $('#cTopic'); if (sel) sel.value = a.dataset.topic; }
    const wasOpen = drawer.classList.contains('is-open');
    if (wasOpen) setDrawer(false);
    const offset = -(nav.offsetHeight - 10);
    if (lenis) lenis.scrollTo(id === '#top' ? 0 : el, { offset, duration: 1.4 });
    else window.scrollTo({ top: id === '#top' ? 0 : el.getBoundingClientRect().top + window.scrollY + offset, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  });

  /* ---------------- Validation helper ---------------- */
  const validate = (form) => {
    const bad = $$('input, select, textarea', form).filter((f) => !f.checkValidity());
    $$('.is-invalid', form).forEach((f) => f.classList.remove('is-invalid'));
    bad.forEach((f) => { void f.offsetWidth; f.classList.add('is-invalid'); });
    if (bad[0]) bad[0].focus();
    return bad.length === 0;
  };
  document.addEventListener('input', (e) => { if (e.target.classList) e.target.classList.remove('is-invalid'); });

  /* ---------------- Fake forms (newsletter, camps, contact) ---------------- */
  $$('form.js-fake').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!validate(form)) return;
      form.classList.add('is-sent');           // nothing is sent anywhere
      setTimeout(() => { form.classList.remove('is-sent'); form.reset(); }, 5000);
    });
  });

  /* ---------------- Registration sheet ---------------- */
  const sheet = $('#sheet'), sheetTitle = $('#sheetTitle'), sheetForm = $('#sheetForm');
  let lastFocus = null;
  const openSheet = (name) => {
    lastFocus = document.activeElement;
    if (drawer.classList.contains('is-open')) setDrawer(false);
    sheetTitle.textContent = name || 'Training';
    sheet.classList.remove('is-done');
    sheetForm.reset();
    sheet.classList.add('is-open');
    sheet.setAttribute('aria-hidden', 'false');
    if (lenis) lenis.stop();
    setTimeout(() => $('#rName').focus({ preventScroll: true }), 450);
  };
  const closeSheet = () => {
    sheet.classList.remove('is-open');
    sheet.setAttribute('aria-hidden', 'true');
    if (lenis) lenis.start();
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-register]');
    if (t) { e.preventDefault(); openSheet(t.dataset.register); return; }
    if (e.target.closest('[data-close]')) closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (sheet.classList.contains('is-open')) closeSheet();
      else if (drawer.classList.contains('is-open')) setDrawer(false);
    }
    if (e.key === 'Tab' && sheet.classList.contains('is-open')) {
      const f = $$('button, input, select, textarea, [href]', $('.sheet__panel')).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  sheetForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(sheetForm)) return;
    sheet.classList.add('is-done');            // mockup: nothing is sent or saved
    setTimeout(() => $('.sheet__done .btn').focus({ preventScroll: true }), 300);
  });
})();
