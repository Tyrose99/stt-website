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
  // The hero sequence takes ~1.6 screens of scrolling:
  //   first 25%  windup + shot (first ~2s of video, fast)
  //   rest       ball flying at the screen (rest of the video, slow)
  //   at the end the ball hits the screen: flash + shake, the hero slams in
  const FRAME_COUNT = 97;
  const VIDEO_SECONDS = 8.06;
  const FAST_SECONDS = 2;            // windup + shot
  const FAST_SCROLL = 0.25;          // share of the scroll for the windup + shot
  const SEQ_END = 1;                 // pinned scroll = 1.6 screens, all of it the video; the hero lands as the pin releases
  const frames = new Array(FRAME_COUNT);
  const colors = new Array(FRAME_COUNT).fill('rgb(48,37,39)');

  // Scroll -> video position. Fast rate first, slow rate after,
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
  const FOCAL = [[0, .5], [.05, .48], [.15, .5], [1, .5]];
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
    const w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
    if (w === canvas.width && h === canvas.height && drawn !== -1) return;
    canvas.width = w; canvas.height = h;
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

  // Cover-fit placement of a frame on a w x h canvas.
  const placeFrame = (img, w, h, i) => {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    // Portrait screens: pull back slightly so the stick stays in view; the vignette blends the top/bottom into the sampled color.
    const scale = Math.max(w / iw, h / ih) * (w < h ? 0.9 : 1);
    const dw = iw * scale, dh = ih * scale;
    const fx = focalAt(i / (FRAME_COUNT - 1));
    return { dx: clamp(w / 2 - fx * dw, w - dw, 0), dy: (h - dh) / 2, dw, dh };
  };

  function draw(i) {
    i = clamp(i, 0, FRAME_COUNT - 1);
    if (i === drawn) return;
    const img = nearestLoaded(i);
    if (!img) return;
    const { dx, dy, dw, dh } = placeFrame(img, canvas.width, canvas.height, i);
    ctx.drawImage(img, dx, dy, dw, dh);
    drawn = i;
    const c = colors[i];
    if (c !== lastColor) { intro.style.setProperty('--vbg', c); lastColor = c; }
  }

  /* ---------------- Scroll state ---------------- */
  let hit = false, hitAt = 0;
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
    const q = clamp(p / SEQ_END, 0, 1);                        // position in the sequence
    target = PACE(q) * (FRAME_COUNT - 1);
    intro.classList.toggle('is-scrolled', p > 0.005);

    // the ball reaches the screen at the end of the video: flash + shake, the hero slams in
    const atEnd = q >= 0.985 && cur >= FRAME_COUNT - 2.5;
    if (!hit && atEnd) { hit = true; hitAt = performance.now(); intro.classList.add('is-hit'); }
    else if (hit && q < 0.985) {
      hit = false; intro.classList.remove('is-hit');
      if (!slamPlayed) intro.classList.remove('hero-show', 'hero-cue');   // hero text hidden again until it slams in
    }

    const introBottom = intro.getBoundingClientRect().bottom;
    nav.classList.toggle('is-solid', introBottom < 80);
  };

  // Frame-rate independent easing toward the scroll target, so fast flicks still glide through every frame.
  let lastT = 0;
  const tick = (t) => {
    update();
    if (!prefersReducedMotion) {
      const dt = lastT ? Math.min(0.05, Math.max(0.001, (t - lastT) / 1000)) : 1 / 60;
      lastT = t;
      const diff = target - cur;
      cur = Math.abs(diff) < 0.02 ? target : cur + diff * (1 - Math.exp(-14 * dt));
      draw(Math.round(cur));
    }
  };
  // jump the animation straight to where the scroll is (used when a link skips past the intro)
  const settleIntro = () => { update(); cur = target; drawn = -1; draw(Math.round(cur)); update(); };

  /* ---------------- Smooth scroll (Lenis) ---------------- */
  let lenis = null;
  const startLoop = () => {
    if (window.Lenis && !prefersReducedMotion) {
      lenis = new window.Lenis({ lerp: 0.12, smoothWheel: true, wheelMultiplier: 1 });
      lenis.stop();
    }
    const raf = (t) => { if (lenis) lenis.raf(t); tick(t); requestAnimationFrame(raf); };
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
      intro.classList.add('is-hit', 'hero-show', 'hero-cue');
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

  /* ---------------- Hero slam ---------------- */
  // Once per visit, when the snap lands on the hero, "SET" then "THE TONE." slam in (CSS: .hero-slam),
  // with a short scroll hold (~1.1s). Any scroll, tap or key during it jumps straight to the end state.
  // Afterwards (and for links / reduced motion) the hero is simply shown (.hero-show).
  const SLAM_MS = 1100;
  let slamPlayed = false, slamLock = false, slamPending = false, slamTimers = [];
  const revealHero = () => { intro.classList.remove('hero-slam'); intro.classList.add('hero-show', 'hero-cue'); };
  const endSlam = () => {
    if (!slamLock && !slamPending) return;
    slamTimers.forEach(clearTimeout); slamTimers = [];
    slamPending = false;
    revealHero();
    slamLock = false;
  };
  const playSlam = () => {
    if (slamPlayed || prefersReducedMotion) { revealHero(); return; }
    slamPlayed = true;
    // make sure the hero is up (the video can trail the snap by a few frames)
    if (!hit) { cur = target; drawn = -1; draw(Math.round(cur)); update(); }
    intro.classList.remove('hero-show', 'hero-cue', 'hero-slam');
    // let the ball-impact flash (0.9s) mostly fade before the text slams in; only matters right after
    // the impact. This short wait is not part of the scroll hold, and any input skips it.
    const wait = Math.max(0, 600 - (performance.now() - hitAt));
    slamPending = true;
    slamTimers.push(setTimeout(() => {
      slamPending = false;
      void intro.offsetWidth;
      intro.classList.add('hero-slam');
      slamLock = true;   // nothing moves after the snap; any input ends the slam (no lenis.stop(): its
                         // overflow:hidden on <html> would un-pin the sticky hero for the length of the slam)
      slamTimers.push(setTimeout(() => intro.classList.add('hero-cue'), 950));
      slamTimers.push(setTimeout(endSlam, SLAM_MS));
    }, wait));
  };
  // the visitor wants to move on: finish instantly and let this same input scroll
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) =>
    window.addEventListener(type, () => { if (slamLock || slamPending) endSlam(); }, { capture: true, passive: true }));

  /* ---------------- Snap to the hero ---------------- */
  // A downward scroll that starts inside the intro and comes to rest near its end (the last part
  // of the ball's flight, or a little past the hero) glides to the exact point where the
  // "SET THE TONE." hero fills the screen. The fixed nav sits over the hero's own top padding
  // (sized to the nav height), so the hero's top edge lines up with the top of the screen.
  // Never snaps when scrolling up, or when a scroll starts at/after the hero (normal page scrolling).
  let linkScrolling = false, linkTimer = 0, touching = false, snapping = false, snapTimer = 0, snapSafety = 0;
  let resting = true, gestureStartY = 0, lastY = 0;
  const introEndY = () => intro.offsetTop + intro.offsetHeight - stage.clientHeight;
  const snapDone = () => { snapping = false; clearTimeout(snapSafety); resting = true; lastY = window.scrollY; };
  const blocked = () => prefersReducedMotion || linkScrolling || touching || snapping || slamLock || slamPending ||
    document.body.classList.contains('is-loading') || drawer.classList.contains('is-open') || $('#sheet').classList.contains('is-open');
  const onRest = () => {
    resting = true;
    const y = window.scrollY;
    lastY = y;
    if (blocked()) return;
    const end = introEndY(), vh = window.innerHeight;
    const movedDown = y > gestureStartY + 2;
    const startedInIntro = gestureStartY < end - 1;
    const nearEnd = y >= end - vh * 0.25 && y <= end + vh * 0.7;
    if (!movedDown || !startedInIntro || !nearEnd) { if (hit) revealHero(); return; }   // no snap: just show the hero
    if (Math.abs(y - end) < 1) { playSlam(); return; }          // landed exactly on the hero
    snapping = true;
    snapSafety = setTimeout(() => { if (snapping) { snapDone(); if (hit) revealHero(); } }, 1100);
    const landed = () => {
      if (!snapping) return;                                    // cancelled by the visitor
      snapDone();
      if (Math.abs(window.scrollY - introEndY()) < 2) playSlam(); else if (hit) revealHero();
    };
    if (lenis) lenis.scrollTo(end, { duration: 0.7, easing: (t) => 1 - Math.pow(1 - t, 3), onComplete: landed });
    else { window.scrollTo({ top: end, behavior: 'smooth' }); setTimeout(landed, 750); }
  };
  const queueRest = () => { clearTimeout(snapTimer); snapTimer = setTimeout(onRest, 150); };
  window.addEventListener('scroll', () => {
    if (snapping) return;
    if (resting) { resting = false; gestureStartY = lastY; }      // a new scroll begins where the last one rested
    queueRest();
  }, { passive: true });
  // the visitor takes over again: cancel any snap in progress
  window.addEventListener('touchstart', () => {
    touching = true; clearTimeout(snapTimer);
    if (snapping) { snapDone(); if (lenis) lenis.scrollTo(window.scrollY, { immediate: true, force: true }); }
  }, { passive: true });
  window.addEventListener('touchend', () => { touching = false; queueRest(); }, { passive: true });
  window.addEventListener('wheel', () => { if (snapping) snapDone(); }, { passive: true });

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
    // no title-section snapping while a link is gliding to its section
    linkScrolling = true; clearTimeout(linkTimer); clearTimeout(snapTimer);
    if (snapping) snapDone();
    endSlam(); slamPlayed = true; intro.classList.add('hero-show', 'hero-cue');   // links skip the slam
    linkTimer = setTimeout(() => { linkScrolling = false; resting = true; lastY = window.scrollY; }, 1700);
    // links to sections below the intro skip it: jump to the end of the intro, then glide to the section
    const introEnd = intro.offsetTop + intro.offsetHeight - stage.clientHeight;
    if (id !== '#top' && window.scrollY < introEnd - 1) {
      if (lenis) lenis.scrollTo(introEnd, { immediate: true, force: true }); else window.scrollTo(0, introEnd);
      settleIntro();
    }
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
