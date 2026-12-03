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
  // The hero sequence takes ~5 screens of scrolling:
  //   0-20%  windup + shot (first ~2s of video, fast)
  //   20-80% ball flying at the screen (rest of the video, slow)
  //   80-100% glass: cracks race out, then shards fall away revealing the hero
  const FRAME_COUNT = 97;
  const VIDEO_SECONDS = 8.06;
  const FAST_SECONDS = 2;            // windup + shot
  const VIDEO_PART = 0.8;            // video uses the first 80% of the sequence, glass the last 20%
  const FAST_SCROLL = 0.2 / VIDEO_PART; // = first 20% of the whole sequence
  const SEQ_END = 5 / 5.4;           // pinned scroll = 5.4 screens: 5 for the sequence, 0.4 holding the revealed hero
  const BREAK_AT = 0.4;              // within the glass part: cracks before this point, shards falling after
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
    G = null; glassState = -1;   // glass is rebuilt for the new size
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

  // Cover-fit placement of a frame on a w x h canvas (shared by the video canvas and the glass texture).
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

  /* ---------------- Broken glass ---------------- */
  // Spiderweb cracks race out from where the ball hits, then the glass breaks into
  // angular shards (each carrying its piece of the last frame) that fall with gravity,
  // spin and tilt. Fully driven by scroll, so scrolling up puts the glass back together.
  const glass = $('#glass'), gctx = glass.getContext('2d');
  let G = null;            // built glass: { shards, spokes, rings, cx, cy, maxR, w, h }
  let glassState = -1;     // last drawn value (avoid redundant redraws)

  const rng = (() => { let s = 1337; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

  const buildGlass = () => {
    const img = frames[FRAME_COUNT - 1];
    const w = canvas.width, h = canvas.height;
    if (!img || !w || !h) return null;
    glass.width = w; glass.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Texture = the last frame exactly as the video canvas shows it.
    const tex = document.createElement('canvas'); tex.width = w; tex.height = h;
    const t = tex.getContext('2d');
    const pl = placeFrame(img, w, h, FRAME_COUNT - 1);
    t.fillStyle = colors[FRAME_COUNT - 1]; t.fillRect(0, 0, w, h);
    t.drawImage(img, pl.dx, pl.dy, pl.dw, pl.dh);

    // Impact point = ball center.
    const cx = pl.dx + pl.dw * 0.5, cy = pl.dy + pl.dh * 0.5;
    const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 1.04;

    // Spokes (radial cracks) x rings (spiderweb), jittered so it looks like real glass.
    const A = 15;
    const RING = [0, 0.035, 0.085, 0.16, 0.26, 0.39, 0.55, 0.75, 1.0];
    const step = (Math.PI * 2) / A;
    const ang = []; for (let a = 0; a < A; a++) ang.push(a * step + (rng() - 0.5) * step * 0.7);
    const V = ang.map((base) => RING.map((rf, k) => {
      if (k === 0) return [cx, cy];
      const r = rf * maxR * (k === RING.length - 1 ? 1 : 1 + (rng() - 0.5) * 0.22);
      const an = base + (rng() - 0.5) * step * 0.25;
      return [cx + Math.cos(an) * r, cy + Math.sin(an) * r];
    }));

    // Jagged midpoints so cracks zig-zag like real glass (shared by cracks and shard edges).
    const K = RING.length - 1;
    const kink = (p, q, amt) => {
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, dx = q[0] - p[0], dy = q[1] - p[1];
      const j = (rng() - 0.5) * 2 * amt;
      return [mx - dy * j, my + dx * j];
    };
    const M = V.map((col) => col.slice(0, K).map((p, k) => kink(p, col[k + 1], 0.13)));          // on spokes
    const RM = V.map((col, a) => col.map((p, k) => (k === 0 || k === K ? null : kink(p, V[(a + 1) % A][k], 0.1)))); // on rings
    const ringPath = (a, k) => (RM[a][k] ? [RM[a][k]] : []);

    // Shard polygons between neighbouring spokes and rings (some split into angular pieces).
    const polys = [];
    for (let a = 0; a < A; a++) {
      const b = (a + 1) % A;
      for (let k = 0; k < K; k++) {
        const Va0 = V[a][k], Va1 = V[a][k + 1], Vb1 = V[b][k + 1], Vb0 = V[b][k];
        const outer = ringPath(a, k + 1), inner = ringPath(a, k);
        if (k === 0) { polys.push([Va0, M[a][0], Va1, ...outer, Vb1, M[b][0]]); continue; }
        if (k >= 2 && rng() < 0.55) {
          if (rng() < 0.5) {
            polys.push([Va0, M[a][k], Va1, ...outer, Vb1]);
            polys.push([Vb1, M[b][k], Vb0, ...inner, Va0]);
          } else {
            polys.push([Va1, ...outer, Vb1, M[b][k], Vb0]);
            polys.push([Vb0, ...inner, Va0, M[a][k], Va1]);
          }
        } else polys.push([Va0, M[a][k], Va1, ...outer, Vb1, M[b][k], Vb0, ...inner]);
      }
    }

    const shards = [];
    for (const poly of polys) {
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity, sx = 0, sy = 0;
      for (const [x, y] of poly) { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); sx += x; sy += y; }
      minx = Math.max(Math.floor(minx) - 2, -4); miny = Math.max(Math.floor(miny) - 2, -4);
      maxx = Math.min(Math.ceil(maxx) + 2, w + 4); maxy = Math.min(Math.ceil(maxy) + 2, h + 4);
      const bw = maxx - minx, bh = maxy - miny;
      if (bw < 2 || bh < 2) continue;
      const gx = sx / poly.length, gy = sy / poly.length;
      const cv = document.createElement('canvas'); cv.width = bw; cv.height = bh;
      const c = cv.getContext('2d');
      c.translate(-minx, -miny);
      c.beginPath(); poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
      c.save(); c.clip(); c.drawImage(tex, 0, 0);
      // a faint sheen so shards read as glass once they tilt
      const sh = c.createLinearGradient(minx, miny, maxx, maxy);
      sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(255,255,255,.06)');
      c.fillStyle = sh; c.fill(); c.restore();
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(70,20,20,.35)'; c.lineWidth = 2.6 * dpr; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.1 * dpr; c.stroke();

      const dx = gx - cx, dy = gy - cy, dist = Math.hypot(dx, dy) || 1;
      const nd = dist / maxR;
      shards.push({
        cv, minx, miny, ox: gx - minx, oy: gy - miny, gx, gy,
        delay: nd * 0.38 + rng() * 0.08,                       // center shards go first
        vx: (dx / dist) * (0.10 + rng() * 0.22),               // burst outward
        vy: (dy / dist) * (0.06 + rng() * 0.14) - rng() * 0.08,
        spin: (rng() - 0.5) * (2.4 + (1 - nd) * 3),
        tilt: (rng() - 0.5) * 5,
        grow: 0.08 + (1 - nd) * 0.3 + rng() * 0.1,              // comes toward the viewer
      });
    }

    // Crack paths for the "racing outward" stage.
    const spokes = V.map((col, a) => {
      const pts = [col[0]];
      for (let k = 0; k < K; k++) pts.push(M[a][k], col[k + 1]);
      return pts.map(([x, y]) => [x, y, Math.hypot(x - cx, y - cy)]);
    });
    const rings = [];
    for (let k = 1; k < K; k++) for (let a = 0; a < A; a++) {
      const p = V[a][k], q = V[(a + 1) % A][k];
      const pts = rng() < 0.5 ? [p, RM[a][k], q] : [q, RM[a][k], p];   // grows from one side
      rings.push({ pts, r: Math.min(Math.hypot(p[0] - cx, p[1] - cy), Math.hypot(q[0] - cx, q[1] - cy)) });
    }
    glassState = -1;
    return { shards, spokes, rings, cx, cy, maxR, w, h, dpr };
  };

  const easeOut = (x) => 1 - Math.pow(1 - x, 3);

  const drawCracks = (g, prog) => {
    const R = easeOut(prog) * g.maxR;
    gctx.lineCap = 'round'; gctx.lineJoin = 'round';
    for (const pass of [['rgba(60,10,10,.35)', 3 * g.dpr], ['rgba(255,255,255,.92)', 1.15 * g.dpr]]) {
      gctx.strokeStyle = pass[0]; gctx.lineWidth = pass[1];
      gctx.beginPath();
      for (const sp of g.spokes) {
        gctx.moveTo(g.cx, g.cy);
        for (let k = 1; k < sp.length; k++) {
          const [x, y, d] = sp[k], [px, py, pd] = sp[k - 1];
          if (d <= R) { gctx.lineTo(x, y); continue; }
          const f = (R - pd) / (d - pd); if (f > 0) gctx.lineTo(px + (x - px) * f, py + (y - py) * f);
          break;
        }
      }
      for (const s of g.rings) {
        if (R <= s.r) continue;
        const f = clamp((R - s.r) / (s.r * 0.5 + 20 * g.dpr), 0, 1) * 2;   // 0..2 along the two-segment path
        const [a, m, b] = s.pts;
        gctx.moveTo(a[0], a[1]);
        if (f <= 1) gctx.lineTo(a[0] + (m[0] - a[0]) * f, a[1] + (m[1] - a[1]) * f);
        else { gctx.lineTo(m[0], m[1]); gctx.lineTo(m[0] + (b[0] - m[0]) * (f - 1), m[1] + (b[1] - m[1]) * (f - 1)); }
      }
      gctx.stroke();
    }
    // bright impact point
    const glow = gctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, 40 * g.dpr);
    glow.addColorStop(0, `rgba(255,255,255,${0.9 * Math.min(1, prog * 4)})`); glow.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = glow; gctx.fillRect(g.cx - 40 * g.dpr, g.cy - 40 * g.dpr, 80 * g.dpr, 80 * g.dpr);
  };

  const drawShards = (g, t) => {
    for (const s of g.shards) {
      const lt = clamp((t - s.delay) / (1 - s.delay), 0, 1);
      if (lt <= 0) { gctx.drawImage(s.cv, s.minx, s.miny); continue; }
      const alpha = lt > 0.72 ? 1 - (lt - 0.72) / 0.28 : 1;
      if (alpha <= 0) continue;
      const x = s.gx + s.vx * lt * g.w * 0.9;
      const y = s.gy + s.vy * lt * g.h * 0.7 + 1.5 * g.h * lt * lt;       // gravity
      const tilt = s.tilt * lt, sc = 1 + s.grow * lt;
      gctx.save();
      gctx.globalAlpha = alpha;
      gctx.translate(x, y);
      gctx.rotate(s.spin * lt);
      gctx.scale(sc * Math.max(0.12, Math.abs(Math.cos(tilt))), sc * Math.max(0.3, Math.abs(Math.cos(tilt * 0.6))));
      gctx.drawImage(s.cv, -s.ox, -s.oy);
      gctx.restore();
    }
  };

  const drawGlass = (s) => {
    const key = Math.round(s * 2000);
    if (key === glassState) return;
    if (s <= 0) { gctx.clearRect(0, 0, glass.width, glass.height); glassState = key; return; }
    if (!G) G = buildGlass();
    if (!G) return;
    gctx.clearRect(0, 0, G.w, G.h);
    if (s < BREAK_AT) drawCracks(G, clamp((s - 0.02) / (BREAK_AT - 0.1), 0, 1));
    else drawShards(G, (s - BREAK_AT) / (1 - BREAK_AT));
    glassState = key;
  };

  /* ---------------- Scroll state ---------------- */
  let hit = false, impact = false, glassTarget = 0, glassCur = 0;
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
    const q = clamp(p / SEQ_END, 0, 1);                        // position in the 5-screen sequence
    target = PACE(clamp(q / VIDEO_PART, 0, 1)) * (FRAME_COUNT - 1);
    glassTarget = clamp((q - VIDEO_PART) / (1 - VIDEO_PART), 0, 1);
    intro.classList.toggle('is-scrolled', p > 0.005);

    // flash + shake the moment the ball reaches the glass
    if (!impact && glassTarget > 0) { impact = true; intro.classList.add('is-impact'); }
    else if (impact && glassTarget <= 0) { impact = false; intro.classList.remove('is-impact'); }
    // glass breaks: video canvas hands over to the shards, hero is revealed behind them
    if (!hit && glassCur >= BREAK_AT) { hit = true; intro.classList.add('is-hit'); }
    else if (hit && glassCur < BREAK_AT) { hit = false; intro.classList.remove('is-hit'); }

    const introBottom = intro.getBoundingClientRect().bottom;
    nav.classList.toggle('is-solid', introBottom < 80);
  };

  const tick = () => {
    update();
    if (!prefersReducedMotion) {
      const diff = target - cur;
      cur = Math.abs(diff) < 0.02 ? target : cur + diff * 0.22;
      draw(Math.round(cur));
      const gd = glassTarget - glassCur;
      glassCur = Math.abs(gd) < 0.001 ? glassTarget : glassCur + gd * 0.3;
      drawGlass(glassCur);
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
    // pre-build the glass shards while the visitor is still at the top
    if (!prefersReducedMotion) setTimeout(() => { if (!G) G = buildGlass(); }, 1200);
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
