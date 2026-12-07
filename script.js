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
  const SEQ_END = 1;                 // pinned scroll = 2 screens, all of it the sequence; the hero lands as the pin releases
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

  /* ---------------- Ball hits the glass ---------------- */
  // A sheet of clear glass sits between the viewer and the scene. Everything below is a
  // pure function of g (0..1 = the glass part of the scroll), so scrolling back reverses it.
  //   0.00-0.10  impact: ball squashes against the glass, small flash at the contact point (+ CSS shake)
  //   0.03-0.13  cracks shoot out: radial + broken concentric rings + crushed zone
  //   0.10-0.50  ball rebounds into the scene: shrinks, spins, arcs down, fades
  //   0.15-0.40  glass holds while secondary cracks creep out
  //   0.40-1.00  glass gives way: center first, then outward; shards fall with physics
  const T_FADE = 0.06, T_CRACK0 = 0.03, T_CRACK1 = 0.13, T_SEC0 = 0.16, T_HOLD = 0.4, T_REB0 = 0.1, T_REB1 = 0.5;
  const BALL_SRC_FRAME = 88;                                 // last frame where the whole ball is in view
  const BALL_SRC = { cx: 0.499, cy: 0.496, r: 0.24 };        // measured: center (fractions), radius (fraction of width)
  const BALL_END_R = 0.5;                                    // ball radius in the final frame (fraction of width)

  const glass = $('#glass'), gctx = glass.getContext('2d');
  let G = null;            // built scene (see buildGlass)
  let glassState = -1;     // last drawn value (avoid redundant redraws)

  const rng = (() => { let s = 1337; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

  // The hero, drawn into a canvas from its real layout, so shards can show it refracted.
  const snapHero = (w, h, dpr) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const sr = stage.getBoundingClientRect();
    const vw = stage.clientWidth, vh = stage.clientHeight;
    x.fillStyle = '#0A0A0A'; x.fillRect(0, 0, w, h);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    // red glow behind the hero (stage::after)
    x.save();
    x.translate(vw * 0.5, vh * 0.55); x.scale(vw * 0.707, vh * 0.778);
    const rg = x.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, 'rgba(225,20,28,.22)'); rg.addColorStop(0.6, 'rgba(225,20,28,0)');
    x.fillStyle = rg; x.fillRect(-2, -2, 4, 4);
    x.restore();
    // red slash band
    const sl = $('.hero__slash').getBoundingClientRect();
    x.save();
    x.translate(sl.left + sl.width / 2 - sr.left, sl.top + sl.height / 2 - sr.top);
    x.rotate(-8 * Math.PI / 180);
    const bw = vw * 1.7, bh = vh * 0.26;
    const lg = x.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    lg.addColorStop(0, 'rgba(225,20,28,0)'); lg.addColorStop(0.3, 'rgba(225,20,28,.18)'); lg.addColorStop(0.5, 'rgba(225,20,28,.32)');
    lg.addColorStop(0.7, 'rgba(225,20,28,.18)'); lg.addColorStop(1, 'rgba(225,20,28,0)');
    x.fillStyle = lg; x.fillRect(-bw / 2, -bh / 2, bw, bh);
    x.restore();
    // text, word by word at its real position
    const setFont = (el) => {
      const cs = getComputedStyle(el);
      x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if ('letterSpacing' in x) x.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      x.fillStyle = cs.color;
      return cs;
    };
    const drawWords = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const el = node.parentElement, cs = setFont(el);
        const asc = x.measureText('H').fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
        const txt = node.textContent, upper = cs.textTransform === 'uppercase';
        const re = /\S+/g; let m;
        while ((m = re.exec(txt))) {
          const range = document.createRange(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
          const r = range.getBoundingClientRect();
          if (!r.width) continue;
          x.textAlign = 'left'; x.textBaseline = 'alphabetic';
          x.fillText(upper ? m[0].toUpperCase() : m[0], r.left - sr.left, r.top - sr.top + asc);
        }
      }
    };
    drawWords($('.hero__title')); drawWords($('.hero__tag'));
    // buttons
    $$('.hero__ctas .btn').forEach((b) => {
      const r = b.getBoundingClientRect(), bw2 = b.offsetWidth, bh2 = b.offsetHeight;
      x.save();
      x.translate(r.left + r.width / 2 - sr.left, r.top + r.height / 2 - sr.top);
      x.save(); x.transform(1, 0, Math.tan(-8 * Math.PI / 180), 1, 0, 0);
      if (b.classList.contains('btn--ghost')) { x.strokeStyle = '#F5F5F5'; x.lineWidth = 2; x.strokeRect(-bw2 / 2 + 1, -bh2 / 2 + 1, bw2 - 2, bh2 - 2); }
      else { x.fillStyle = '#E1141C'; x.fillRect(-bw2 / 2, -bh2 / 2, bw2, bh2); }
      x.restore();
      const span = b.querySelector('span'); setFont(span); x.fillStyle = '#F5F5F5';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(span.textContent.toUpperCase(), 0, 1);
      x.restore();
    });
    return c;
  };

  const buildGlass = () => {
    const last = frames[FRAME_COUNT - 1], src = frames[BALL_SRC_FRAME];
    const w = canvas.width, h = canvas.height;
    if (!last || !src || !w || !h) return null;
    glass.width = w; glass.height = h;
    const dpr = w / stage.clientWidth;
    const pl = placeFrame(last, w, h, FRAME_COUNT - 1);
    const fs = pl.dw / last.naturalWidth;
    const cx = pl.dx + pl.dw * 0.5, cy = pl.dy + pl.dh * 0.5;          // contact point = ball center
    const ballR = BALL_END_R * last.naturalWidth * fs;

    // last video frame, for a seamless hand-off from the video canvas
    const tex = document.createElement('canvas'); tex.width = w; tex.height = h;
    const tc = tex.getContext('2d');
    tc.fillStyle = colors[FRAME_COUNT - 1]; tc.fillRect(0, 0, w, h);
    tc.drawImage(last, pl.dx, pl.dy, pl.dw, pl.dh);

    // ball sprite cut from the video
    const sR = BALL_SRC.r * src.naturalWidth, bs = Math.ceil(sR * 2);
    const ball = document.createElement('canvas'); ball.width = ball.height = bs;
    const bc = ball.getContext('2d');
    bc.beginPath(); bc.arc(bs / 2, bs / 2, sR * 0.985, 0, Math.PI * 2); bc.clip();
    bc.drawImage(src, bs / 2 - BALL_SRC.cx * src.naturalWidth, bs / 2 - BALL_SRC.cy * src.naturalHeight);
    const rim = bc.createRadialGradient(bs / 2, bs / 2, sR * 0.55, bs / 2, bs / 2, sR);
    rim.addColorStop(0, 'rgba(120,40,40,0)'); rim.addColorStop(1, 'rgba(120,40,40,.28)');
    bc.fillStyle = rim; bc.fillRect(0, 0, bs, bs);

    const hero = snapHero(w, h, dpr);

    // ---- crack pattern: radial spokes x concentric rings, denser near the center ----
    const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
    const A = 18;
    const RING = [0, .014, .03, .05, .078, .115, .165, .235, .33, .46, .63, .82, 1.12];
    const K = RING.length - 1, CRUSH = 4;                              // rings < CRUSH = crushed zone
    const step = (Math.PI * 2) / A;
    const ang = []; for (let a = 0; a < A; a++) ang.push(a * step + (rng() - 0.5) * step * 0.6);
    const V = ang.map((base) => RING.map((rf, k) => {
      if (k === 0) return [cx, cy];
      const r = rf * maxR * (k === K ? 1 : 1 + (rng() - 0.5) * 0.2);
      const an = base + (rng() - 0.5) * step * 0.22;
      return [cx + Math.cos(an) * r, cy + Math.sin(an) * r];
    }));
    const kink = (p, q, amt) => {
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, dx = q[0] - p[0], dy = q[1] - p[1];
      const j = (rng() - 0.5) * 2 * amt;
      return [mx - dy * j, my + dx * j];
    };
    const M = V.map((col) => col.slice(0, K).map((p, k) => kink(p, col[k + 1], 0.07)));       // slightly jagged spokes
    const RM = V.map((col, a) => col.map((p, k) => (k === 0 || k === K ? null : kink(p, V[(a + 1) % A][k], 0.09))));
    const dist = (p) => Math.hypot(p[0] - cx, p[1] - cy);

    // crack segments, each with a radius and an appear time (primary burst or later secondary creep)
    const segs = [];   // { pts:[...], r, prim, ts }
    const spokeLen = ang.map(() => (0.4 + rng() * 0.6));               // uneven primary lengths (fraction of maxR)
    V.forEach((col, a) => {
      for (let k = 0; k < K; k++) {
        const pts = [col[k], M[a][k], col[k + 1]];
        const r0 = dist(col[k]);
        segs.push({ pts, r: r0, prim: r0 < spokeLen[a] * maxR, ts: T_SEC0 + (r0 / maxR) * (T_HOLD - 0.04 - T_SEC0) });
      }
    });
    for (let k = 1; k < K; k++) for (let a = 0; a < A; a++) {
      const p = V[a][k], q = V[(a + 1) % A][k];
      const pts = rng() < 0.5 ? [p, RM[a][k], q] : [q, RM[a][k], p];
      const pr = k < CRUSH ? 0.95 : clamp(0.9 - k * 0.07, 0.25, 0.9);
      segs.push({ pts, r: Math.min(dist(p), dist(q)), prim: rng() < pr, ts: T_SEC0 + rng() * (T_HOLD - 0.04 - T_SEC0) });
    }

    // ---- shards from the crack pattern (crushed zone split into many tiny pieces) ----
    const polys = [];
    for (let a = 0; a < A; a++) {
      const b = (a + 1) % A;
      for (let k = 0; k < K; k++) {
        const Va0 = V[a][k], Va1 = V[a][k + 1], Vb1 = V[b][k + 1], Vb0 = V[b][k];
        const outer = RM[a][k + 1] ? [RM[a][k + 1]] : [], inner = RM[a][k] ? [RM[a][k]] : [];
        const poly = k === 0 ? [Va0, M[a][0], Va1, ...outer, Vb1, M[b][0]] : [Va0, M[a][k], Va1, ...outer, Vb1, M[b][k], Vb0, ...inner];
        if (k > 0 && k < CRUSH) {
          // crushed zone: cut along a diagonal, add that crack to the burst
          const d0 = rng() < 0.5;
          const p = d0 ? Va0 : Vb0, q = d0 ? Vb1 : Va1, mid = kink(p, q, 0.12);
          segs.push({ pts: [p, mid, q], r: dist(p), prim: true, ts: 0 });
          if (d0) { polys.push([Va0, M[a][k], Va1, ...outer, Vb1, mid]); polys.push([Vb1, M[b][k], Vb0, ...inner, Va0, mid]); }
          else { polys.push([Va1, ...outer, Vb1, M[b][k], Vb0, mid]); polys.push([Vb0, ...inner, Va0, M[a][k], Va1, mid]); }
        } else polys.push(poly);
      }
    }

    const shards = polys.map((poly) => {
      let area = 0, gx = 0, gy = 0, minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
        area += x1 * y2 - x2 * y1;
        gx += x1; gy += y1;
        minx = Math.min(minx, x1); maxx = Math.max(maxx, x1); miny = Math.min(miny, y1); maxy = Math.max(maxy, y1);
      }
      area = Math.abs(area) / 2; gx /= poly.length; gy /= poly.length;
      const size = Math.sqrt(area), nd = dist([gx, gy]) / maxR;
      const small = size < 26 * dpr;
      const ddx = gx - cx, ddy = gy - cy, dl = Math.hypot(ddx, ddy) || 1;
      const sh = {
        rel: poly.map(([x, y]) => [x - gx, y - gy]), gx, gy, size, small,
        rad: Math.max(maxx - minx, maxy - miny),
        onscreen: maxx > -10 && minx < w + 10 && maxy > -10 && miny < h + 10,
        release: Math.min(0.84, T_HOLD + 0.42 * Math.pow(nd, 0.85) + rng() * 0.05),
        grav: small ? 1.7 + rng() * 0.5 : 2.6 + rng() * 0.7,           // big pieces drop heavier
        vx: (ddx / dl) * (0.03 + rng() * 0.07), vy: -rng() * 0.05,
        flut: small ? (0.01 + rng() * 0.02) : 0, flutF: 8 + rng() * 10, ph: rng() * 6.28,
        spin: (rng() - 0.5) * (small ? 8 : 2.2),
        tx: (rng() - 0.5) * (small ? 10 : 4), ty: (rng() - 0.5) * (small ? 10 : 4),
        push: 0.05 + rng() * (small ? 0.15 : 0.3),                     // forward, toward the viewer
        ox: (rng() - 0.5) * 7 * dpr, oy: (rng() - 0.5) * 7 * dpr,       // refraction shift
      };
      // glitter: a few sparkles where the piece breaks loose
      sh.glit = Array.from({ length: small ? 1 : 3 }, () => ({
        dx: (rng() - 0.5) * size, dy: (rng() - 0.5) * size, vx: (rng() - 0.5) * 0.25, vy: -rng() * 0.15,
        life: 0.07 + rng() * 0.08, s: (0.8 + rng() * 1.6) * dpr, tw: rng() * 50,
      }));
      return sh;
    }).filter((s) => s.onscreen);

    // dust kicked off the crushed zone at impact
    const dust = Array.from({ length: 70 }, () => {
      const an = rng() * Math.PI * 2, sp = 0.02 + rng() * 0.12;
      return { vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, born: 0.03 + rng() * 0.05, life: 0.15 + rng() * 0.15, s: (0.6 + rng() * 1.8) * dpr };
    });

    glassState = -1;
    return { w, h, dpr, cx, cy, maxR, ballR, tex, ball, bs, sR, hero, segs, shards, dust, crushR: RING[CRUSH] * maxR };
  };

  // ---- drawing helpers ----
  const addSeg = (pts, f, ox, oy) => {         // f: 0..1 along a 3-point polyline
    const [a, m, b] = pts;
    gctx.moveTo(a[0] + ox, a[1] + oy);
    const t = f * 2;
    if (t <= 1) gctx.lineTo(a[0] + (m[0] - a[0]) * t + ox, a[1] + (m[1] - a[1]) * t + oy);
    else { gctx.lineTo(m[0] + ox, m[1] + oy); gctx.lineTo(m[0] + (b[0] - m[0]) * (t - 1) + ox, m[1] + (b[1] - m[1]) * (t - 1) + oy); }
  };
  // thin cracks that catch the light: soft glow, dark edge on one side, bright silver edge on the other
  const strokeCracks = (addAll, d) => {
    const passes = [[4 * d, 'rgba(255,255,255,.06)', 0, 0], [1.3 * d, 'rgba(0,0,0,.45)', 0.7 * d, 0.7 * d], [0.9 * d, 'rgba(236,244,255,.95)', -0.35 * d, -0.35 * d]];
    gctx.lineCap = 'round'; gctx.lineJoin = 'round';
    for (const [lw, col, ox, oy] of passes) { gctx.beginPath(); addAll(ox, oy); gctx.lineWidth = lw; gctx.strokeStyle = col; gctx.stroke(); }
  };
  const glassSheen = (g) => {
    const lg = gctx.createLinearGradient(0, 0, g.w, g.h);
    lg.addColorStop(0, 'rgba(210,230,255,.07)'); lg.addColorStop(0.35, 'rgba(210,230,255,.015)');
    lg.addColorStop(0.5, 'rgba(255,255,255,.07)'); lg.addColorStop(0.62, 'rgba(210,230,255,.01)'); lg.addColorStop(1, 'rgba(210,230,255,.05)');
    return lg;
  };

  const drawBall = (g, s) => {
    if (s >= T_REB1) return;
    let r = g.ballR, x = g.cx, y = g.cy, kx = 1, ky = 1, rot = 0, a = 1;
    if (s < T_REB0) {                                   // rubber compression, then spring back
      const t = s / T_REB0;
      const q = 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - (t > 0.87 ? 0.015 * Math.sin(Math.PI * (t - 0.87) / 0.13) : 0);
      kx = 1 + q; ky = 1 - q * 0.85;
    } else {                                            // rebound: away from the viewer, slower, spinning, falling
      const t = (s - T_REB0) / (T_REB1 - T_REB0);
      const e = 1 - Math.pow(1 - t, 1.7);
      r = g.ballR / (1 + e * 24);
      x = g.cx + g.w * 0.05 * e;
      y = g.cy + g.h * (-0.05 * e + 0.34 * t * t);
      rot = t * 1.6;
      a = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;
    }
    gctx.save();
    gctx.globalAlpha = a;
    gctx.translate(x, y); gctx.rotate(rot); gctx.scale(kx, ky);
    const k = g.bs / (2 * g.sR);
    gctx.drawImage(g.ball, -r * k, -r * k, 2 * r * k, 2 * r * k);
    gctx.restore();
    if (s >= T_REB0 && a > 0) {                          // soft glow around the receding ball
      const gl = gctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.7);
      gl.addColorStop(0, `rgba(255,200,190,${0.35 * a})`); gl.addColorStop(1, 'rgba(255,200,190,0)');
      gctx.fillStyle = gl; gctx.fillRect(x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4);
    }
  };

  const drawGlass = (s) => {
    const key = Math.round(s * 4000);
    if (key === glassState) return;
    if (s <= 0) { gctx.clearRect(0, 0, glass.width, glass.height); glassState = key; return; }
    if (!G) G = buildGlass();
    if (!G) return;
    const g = G, d = g.dpr;
    gctx.clearRect(0, 0, g.w, g.h);

    // 1. hand-off from the video, 2. the ball (behind the glass)
    if (s < T_FADE) { gctx.globalAlpha = 1 - s / T_FADE; gctx.drawImage(g.tex, 0, 0); gctx.globalAlpha = 1; }
    drawBall(g, s);

    // 3. glass still in the frame: sheen + cracks
    if (s < T_HOLD) {
      gctx.fillStyle = glassSheen(g); gctx.fillRect(0, 0, g.w, g.h);
      const P = easeOut(clamp((s - T_CRACK0) / (T_CRACK1 - T_CRACK0), 0, 1)), R = P * g.maxR * 1.15;
      if (P > 0) {
        // frosted crushed zone
        const cz = gctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, g.crushR * 1.2);
        cz.addColorStop(0, `rgba(255,255,255,${0.32 * P})`); cz.addColorStop(0.5, `rgba(235,242,255,${0.12 * P})`); cz.addColorStop(1, 'rgba(235,242,255,0)');
        gctx.fillStyle = cz; gctx.fillRect(g.cx - g.crushR * 1.2, g.cy - g.crushR * 1.2, g.crushR * 2.4, g.crushR * 2.4);
        strokeCracks((ox, oy) => {
          for (const sg of g.segs) {
            let f = 0;
            if (sg.prim && R > sg.r) f = clamp((R - sg.r) / (sg.r * 0.35 + 18 * d), 0, 1);
            if (s > sg.ts) f = Math.max(f, clamp((s - sg.ts) / 0.05, 0, 1));
            if (f > 0) addSeg(sg.pts, f, ox, oy);
          }
        }, d);
      }
    } else {
      // pieces still in place: sheen + their crack edges
      const t = s;
      const inPlace = g.shards.filter((sh) => t < sh.release);
      const addPolys = (ox, oy) => {
        for (const sh of inPlace) {
          sh.rel.forEach(([x, y], i) => (i ? gctx.lineTo(sh.gx + x + ox, sh.gy + y + oy) : gctx.moveTo(sh.gx + x + ox, sh.gy + y + oy)));
          gctx.closePath();
        }
      };
      if (inPlace.length) {
        gctx.save(); gctx.beginPath(); addPolys(0, 0); gctx.clip();
        gctx.fillStyle = glassSheen(g); gctx.fillRect(0, 0, g.w, g.h);
        gctx.restore();
        strokeCracks(addPolys, d);
      }
      // 4. falling shards
      for (const sh of g.shards) {
        if (t < sh.release) continue;
        const tau = (t - sh.release) / (1 - sh.release);
        const alpha = tau > 0.78 ? 1 - (tau - 0.78) / 0.22 : 1;
        if (alpha <= 0) continue;
        const px = sh.gx + sh.vx * tau * g.w + sh.flut * g.w * Math.sin(sh.ph + tau * sh.flutF);
        const py = sh.gy + sh.vy * tau * g.h + 0.5 * sh.grav * tau * tau * g.h * 1.3;
        const ax = sh.tx * tau, ay = sh.ty * tau;
        const sx = Math.max(0.08, Math.abs(Math.cos(ay))), sy = Math.max(0.08, Math.abs(Math.cos(ax)));
        const sc = 1 + sh.push * tau;
        const spec = Math.pow(clamp((Math.sin(ax) * 0.6 + Math.sin(ay) * 0.8 + 1) / 2, 0, 1), 3);   // light glint
        gctx.save();
        gctx.globalAlpha = alpha;
        gctx.translate(px, py); gctx.rotate(sh.spin * tau); gctx.scale(sc * sx, sc * sy);
        gctx.beginPath();
        sh.rel.forEach(([x, y], i) => (i ? gctx.lineTo(x, y) : gctx.moveTo(x, y)));
        gctx.closePath();
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        if (!sh.small) {
          // refraction: the hero behind this piece, shifted and slightly magnified
          gctx.save(); gctx.clip();
          const rr = sh.rad * sc * 0.75 + 4 * d;
          const bx = Math.max(0, px - rr), by = Math.max(0, py - rr), bw = Math.min(g.w, px + rr) - bx, bh = Math.min(g.h, py + rr) - by;
          if (bw > 1 && bh > 1) {
            const mag = 1.04, shiftX = sh.ox + Math.sin(ay) * 6 * d, shiftY = sh.oy + Math.sin(ax) * 6 * d;
            const sw = bw / mag, shh = bh / mag;
            const sx0 = clamp(bx + (bw - sw) / 2 + shiftX, 0, g.w - sw), sy0 = clamp(by + (bh - shh) / 2 + shiftY, 0, g.h - shh);
            gctx.drawImage(g.hero, sx0, sy0, sw, shh, bx, by, bw, bh);
          }
          gctx.fillStyle = `rgba(215,232,255,${0.04 + 0.2 * spec})`; gctx.fill();
          gctx.restore();
        } else {
          gctx.fillStyle = `rgba(235,244,255,${0.1 + 0.55 * spec})`; gctx.fill();
        }
        gctx.lineJoin = 'round';
        gctx.lineWidth = 2 * d; gctx.strokeStyle = 'rgba(0,0,0,.35)'; gctx.stroke();
        gctx.lineWidth = 1 * d; gctx.strokeStyle = `rgba(255,255,255,${0.3 + 0.65 * spec})`; gctx.stroke();
        gctx.restore();
      }
      // glitter where pieces break loose
      for (const sh of g.shards) {
        for (const p of sh.glit) {
          const lt = (t - sh.release) / p.life;
          if (lt <= 0 || lt >= 1) continue;
          const x = sh.gx + p.dx + p.vx * lt * g.w * p.life * 3, y = sh.gy + p.dy + (p.vy + 0.9 * lt) * lt * g.h * p.life * 3;
          const tw = 0.5 + 0.5 * Math.sin(p.tw + lt * 40);
          gctx.globalAlpha = Math.sin(Math.PI * lt) * tw;
          gctx.fillStyle = '#F2F8FF';
          gctx.fillRect(x - p.s, y - p.s * 0.25, p.s * 2, p.s * 0.5); gctx.fillRect(x - p.s * 0.25, y - p.s, p.s * 0.5, p.s * 2);
        }
      }
      gctx.globalAlpha = 1;
    }

    // dust off the crushed zone
    for (const p of g.dust) {
      const lt = (s - p.born) / p.life;
      if (lt <= 0 || lt >= 1) continue;
      gctx.globalAlpha = 0.45 * Math.sin(Math.PI * lt);
      gctx.fillStyle = '#FFFFFF';
      gctx.fillRect(g.cx + p.vx * lt * g.w - p.s / 2, g.cy + (p.vy * lt + 0.05 * lt * lt) * g.h - p.s / 2, p.s, p.s);
    }
    gctx.globalAlpha = 1;

    // tiny bright flash exactly at the contact point
    if (s < 0.09) {
      const f = s / 0.09, I = f < 0.25 ? f / 0.25 : 1 - (f - 0.25) / 0.75;
      const fr = (30 + 110 * f) * d;
      const fl = gctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, fr);
      fl.addColorStop(0, `rgba(255,255,255,${I})`); fl.addColorStop(0.35, `rgba(255,240,240,${0.6 * I})`); fl.addColorStop(1, 'rgba(255,240,240,0)');
      gctx.fillStyle = fl; gctx.fillRect(g.cx - fr, g.cy - fr, fr * 2, fr * 2);
    }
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
    const q = clamp(p / SEQ_END, 0, 1);                        // position in the 2-screen sequence
    target = PACE(clamp(q / VIDEO_PART, 0, 1)) * (FRAME_COUNT - 1);
    glassTarget = clamp((q - VIDEO_PART) / (1 - VIDEO_PART), 0, 1);
    intro.classList.toggle('is-scrolled', p > 0.005);

    // small sharp shake the moment the ball reaches the glass
    if (!impact && glassTarget > 0) { impact = true; intro.classList.add('is-impact'); }
    else if (impact && glassTarget <= 0) { impact = false; intro.classList.remove('is-impact'); }
    // from the impact on, the glass canvas takes over from the video and the hero sits behind the glass
    if (!hit && glassCur > 0.0005) { hit = true; intro.classList.add('is-hit'); }
    else if (hit && glassCur <= 0.0005) { hit = false; intro.classList.remove('is-hit'); }

    const introBottom = intro.getBoundingClientRect().bottom;
    nav.classList.toggle('is-solid', introBottom < 80);
  };

  // Frame-rate independent easing toward the scroll target, so fast flicks still glide through every frame.
  // The glass also has a top speed, so even a hard flick plays the whole shatter (about 0.55s minimum).
  let lastT = 0;
  const GLASS_MAX_SPEED = 1.8; // glass progress per second
  const tick = (t) => {
    update();
    if (!prefersReducedMotion) {
      const dt = lastT ? Math.min(0.05, Math.max(0.001, (t - lastT) / 1000)) : 1 / 60;
      lastT = t;
      const diff = target - cur;
      cur = Math.abs(diff) < 0.02 ? target : cur + diff * (1 - Math.exp(-14 * dt));
      draw(Math.round(cur));
      const gd = glassTarget - glassCur;
      if (Math.abs(gd) < 0.0005) glassCur = glassTarget;
      else {
        const step = gd * (1 - Math.exp(-16 * dt)), cap = GLASS_MAX_SPEED * dt;
        glassCur += Math.max(-cap, Math.min(cap, step));
      }
      drawGlass(glassCur);
    }
  };
  // jump the animation straight to where the scroll is (used when a link skips past the intro)
  const settleIntro = () => { update(); cur = target; glassCur = glassTarget; drawn = -1; };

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
