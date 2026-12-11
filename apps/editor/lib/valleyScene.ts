/* eslint-disable */
// @ts-nocheck
/**
 * The valley illustration: sky, sun rays, drifting clouds, rolling lawns,
 * flower beds and a meadow that bends away from the cursor. Drawn on a canvas.
 * Returns a function that stops it.
 */
export function startValley(cv: HTMLCanvasElement): () => void {
  let raf = 0;
  const offs: Array<() => void> = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); offs.push(() => t.removeEventListener(type, fn)); };

  
  const ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- helpers ----------
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => t * t * (3 - 2 * t);

  let W, H, DPR, horizon, sun;
  const M = 80; // overscan so parallax never shows an edge
  const pointer = { x: .5, y: .45, tx: .5, ty: .45, px: -1e4, py: -1e4, on: 0 };

  // ---------- scene description (depth 0 = far, 1 = near) ----------
  // Each ridge: depth, base height (fraction of H), valley pull, colours top/bottom, roughness.
  const RIDGES = [
    { d: .05, base: .54, v: .10, amp: .055, f: 2.2, top: '#a9c6e6', bot: '#c7dbef', haze: 1 },
    { d: .15, base: .58, v: .14, amp: .045, f: 3.1, top: '#86b9b3', bot: '#a9cfc6', haze: .7 },
    { d: .30, base: .63, v: .17, amp: .040, f: 2.6, top: '#63a87a', bot: '#86c08f', haze: .4 },
    { d: .50, base: .69, v: .16, amp: .032, f: 2.0, top: '#4f9d5c', bot: '#6fb86e', haze: .15, beds: 1 },
    { d: .75, base: .78, v: .10, amp: .028, f: 1.6, top: '#3f9150', bot: '#5fae5c', haze: 0, beds: 2 },
  ];
  const BED_COLOURS = ['#ff8fb1', '#ffd36b', '#fff4e6', '#c9a7ff', '#ff9f6b', '#ff6f91'];

  let layers = [], clouds = [], flowers = [], grass = [], motes = [], petals = [], grain;

  function ridgeY(r, x, phase) {
    const u = x / W;
    const valley = Math.pow(Math.abs(u - .5) * 2, 1.6) * r.v;           // hills rise toward the edges
    const wobble = Math.sin(u * Math.PI * r.f + phase) * .5 + Math.sin(u * Math.PI * r.f * 2.3 + phase * 1.7) * .25;
    return H * (r.base - valley - wobble * r.amp);
  }

  function buildRidge(r, i) {
    const c = document.createElement('canvas');
    const w = W + M * 2, h = H + M * 2;
    c.width = w * DPR; c.height = h * DPR;
    const g = c.getContext('2d');
    g.scale(DPR, DPR); g.translate(M, M);
    const phase = i * 1.37 + .4;
    const pts = [];
    for (let x = -M; x <= W + M; x += 6) pts.push([x, ridgeY(r, x, phase)]);
    const minY = Math.min(...pts.map((p) => p[1]));

    const path = new Path2D();
    path.moveTo(-M, H + M);
    pts.forEach(([x, y]) => path.lineTo(x, y));
    path.lineTo(W + M, H + M); path.closePath();

    const grad = g.createLinearGradient(0, minY, 0, H);
    grad.addColorStop(0, r.top); grad.addColorStop(1, r.bot);
    g.fillStyle = grad; g.fill(path);

    // sun-side rim light along the crest
    g.save(); g.clip(path);
    const rim = g.createLinearGradient(sun.x - W * .6, 0, sun.x + W * .1, 0);
    rim.addColorStop(0, 'rgba(255,240,200,0)'); rim.addColorStop(1, 'rgba(255,240,200,.22)');
    g.strokeStyle = rim; g.lineWidth = 10;
    g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y + 4) : g.moveTo(x, y + 4))); g.stroke();

    // soft mowing stripes on lawns
    if (r.d >= .3) {
      g.globalAlpha = .07;
      for (let k = 0; k < 14; k++) {
        g.fillStyle = k % 2 ? '#ffffff' : '#0d4a22';
        g.beginPath();
        const off = k * (H * .035);
        pts.forEach(([x, y], j) => { const yy = y + off + 20 + Math.sin(x / 140 + k) * 6; j ? g.lineTo(x, yy) : g.moveTo(x, yy); });
        for (let j = pts.length - 1; j >= 0; j--) { const [x, y] = pts[j]; g.lineTo(x, y + off + 20 + H * .035 + Math.sin(x / 140 + k) * 6); }
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // flower beds: curved bands of tiny blooms that follow the hill
    if (r.beds) {
      const bands = r.beds === 1 ? 3 : 2;
      for (let b = 0; b < bands; b++) {
        const col = BED_COLOURS[(i * 2 + b) % BED_COLOURS.length];
        const depthOff = H * (.03 + b * .045 * (r.beds === 1 ? 1 : 1.4));
        const thick = H * (r.beds === 1 ? .012 : .022);
        const size = r.beds === 1 ? 1.6 : 2.6;
        const from = W * (b % 2 ? .05 : .45), to = W * (b % 2 ? .6 : 1.05);
        // dark bed soil/leaves under the blooms
        for (let k = 0; k < (to - from) / 3; k++) { // leafy base, sparse at the ends
          const x = lerp(from, to, rnd());
          if (rnd() > clamp(Math.min(x - from, to - x) / 120, 0, 1)) continue;
          g.fillStyle = 'rgba(38,110,55,.28)';
          g.beginPath(); g.arc(x, ridgeY(r, x, phase) + depthOff + (rnd() - .3) * thick, size * 2.2, 0, 7); g.fill();
        }
        const n = Math.floor((to - from) / (size * 1.6));
        for (let k = 0; k < n * 2; k++) {
          const x = lerp(from, to, rnd());
          const edge = Math.min(x - from, to - x) / 140;
          if (rnd() > clamp(edge, 0, 1)) continue;
          const y = ridgeY(r, x, phase) + depthOff + (rnd() - .5) * thick * 1.4;
          g.fillStyle = rnd() < .12 ? '#ffffff' : col;
          g.beginPath(); g.arc(x, y, size * (.7 + rnd() * .6), 0, 7); g.fill();
        }
      }
    }
    g.restore();

    // atmospheric haze toward the bottom of far ridges
    if (r.haze) {
      const hz = g.createLinearGradient(0, minY, 0, minY + H * .25);
      hz.addColorStop(0, `rgba(220,236,250,${.0})`); hz.addColorStop(1, `rgba(220,236,250,${.55 * r.haze})`);
      g.save(); g.clip(path); g.fillStyle = hz; g.fillRect(-M, minY, W + M * 2, H); g.restore();
    }
    return { canvas: c, d: r.d, phase, r };
  }

  function buildCloud(scale) {
    const c = document.createElement('canvas');
    const w = 420 * scale, h = 200 * scale;
    c.width = w * DPR; c.height = h * DPR;
    const g = c.getContext('2d'); g.scale(DPR, DPR);
    const puffs = [];
    const count = 5 + Math.floor(rnd() * 4);
    for (let k = 0; k < count; k++) {
      const t = k / (count - 1);
      puffs.push([w * (.16 + t * .68), h * (.68 - Math.sin(t * Math.PI) * (.14 + rnd() * .1)), h * (.16 + Math.sin(t * Math.PI) * .17 + rnd() * .05)]);
    }
    g.filter = `blur(${1.5 * scale}px)`;
    // shadow side
    g.fillStyle = 'rgba(168,196,230,.9)';
    puffs.forEach(([x, y, r]) => { g.beginPath(); g.arc(x + r * .08, y + r * .14, r, 0, 7); g.fill(); });
    // lit body
    puffs.forEach(([x, y, r]) => {
      const gr = g.createRadialGradient(x - r * .3, y - r * .4, r * .1, x, y, r);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, 'rgba(240,247,255,.95)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * .92, 0, 7); g.fill();
    });
    g.filter = 'none';
    // flat base
    g.globalCompositeOperation = 'destination-out';
    const fade = g.createLinearGradient(0, h * .66, 0, h * .82);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = fade; g.fillRect(0, h * .66, w, h);
    return c;
  }

  function buildGrain() {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d'); const img = g.createImageData(160, 160);
    for (let k = 0; k < img.data.length; k += 4) { const v = Math.random() * 255; img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 9; }
    g.putImageData(img, 0, 0); return c;
  }

  function build() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    horizon = H * .55;
    sun = { x: W * .76, y: H * .2, r: Math.min(W, H) * .055 };
    seed = 7;
    layers = RIDGES.map(buildRidge);

    clouds = [];
    const cloudN = Math.round(W / 260);
    for (let k = 0; k < cloudN; k++) {
      const d = .05 + rnd() * .35;
      const s = .45 + d * 1.4;
      clouds.push({ img: buildCloud(s), x: rnd() * (W + 600) - 300, y: H * (.02 + rnd() * .26), d, v: 4 + d * 14, w: 420 * s, h: 200 * s });
    }
    clouds.sort((a, b) => a.d - b.d);

    // foreground: grass tufts and swaying flowers along the near lawn
    const near = layers[layers.length - 1];
    flowers = []; grass = [];
    const fN = Math.round(W / 7);
    for (let k = 0; k < fN; k++) {
      const x = rnd() * (W + 40) - 20;
      const y = H * (.86 + rnd() * .16);
      const depth = (y - H * .86) / (H * .16);
      flowers.push({
        x, y, h: 26 + depth * 46 + rnd() * 12, size: 3.5 + depth * 5,
        col: BED_COLOURS[Math.floor(rnd() * BED_COLOURS.length)], kind: rnd() < .3 ? 1 : 0,
        ph: rnd() * 6.28, bend: 0, depth,
      });
    }
    flowers.sort((a, b) => a.y - b.y);
    const gN = Math.round(W / 3);
    for (let k = 0; k < gN; k++) {
      const y = H * (.84 + rnd() * .18);
      grass.push({ x: rnd() * W, y, h: 10 + (y / H - .84) * 160 + rnd() * 10, ph: rnd() * 6.28, bend: 0, c: rnd() < .5 ? '#3d8a48' : '#5aa957' });
    }
    grass.sort((a, b) => a.y - b.y);

    motes = Array.from({ length: 70 }, () => ({ x: rnd() * W, y: rnd() * H * .8, r: .6 + rnd() * 1.6, v: .1 + rnd() * .3, ph: rnd() * 6.28 }));
    grain = grain || buildGrain();
  }

  // ---------- drawing ----------
  function drawSky(t, ox, oy) {
    const g = ctx.createLinearGradient(0, 0, 0, horizon + H * .1);
    g.addColorStop(0, '#2f7fd9'); g.addColorStop(.55, '#6fb1ee'); g.addColorStop(1, '#d9ecfb');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    const sx = sun.x + ox * .08, sy = sun.y + oy * .08;
    // wide warm bloom
    const bloom = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * .7);
    bloom.addColorStop(0, 'rgba(255,236,190,.55)'); bloom.addColorStop(.25, 'rgba(255,230,180,.18)'); bloom.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = bloom; ctx.fillRect(0, 0, W, H);
    return [sx, sy];
  }

  let rayCv, rayCtx;
  function drawRays(t, sx, sy, strength) {
    const q = 4; // draw at quarter size, then blur up: soft shafts, cheap
    if (!rayCv || rayCv.width !== Math.ceil(W / q)) {
      rayCv = document.createElement('canvas'); rayCv.width = Math.ceil(W / q); rayCv.height = Math.ceil(H / q);
      rayCtx = rayCv.getContext('2d');
    }
    const g = rayCtx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, rayCv.width, rayCv.height);
    g.scale(1 / q, 1 / q);
    const len = Math.hypot(W, H) * 1.2;
    const n = 11;
    for (let k = 0; k < n; k++) {
      // fan from lower-right of the sun around to the left, i.e. down into the valley
      const a = Math.PI * (.42 + (k / (n - 1)) * .62) + Math.sin(t * .07 + k * 2.1) * .035;
      const wdt = .03 + (Math.sin(k * 3.7) * .5 + .5) * .045;
      const pulse = .5 + .5 * Math.sin(t * .35 + k * 1.9);
      const alpha = (.10 + pulse * .10) * strength;
      const gr = g.createRadialGradient(sx, sy, sun.r, sx, sy, len);
      gr.addColorStop(0, `rgba(255,246,222,${alpha})`); gr.addColorStop(.5, `rgba(255,246,222,${alpha * .45})`); gr.addColorStop(1, 'rgba(255,246,222,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, len, a - wdt, a + wdt); g.closePath(); g.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(10px)';
    ctx.drawImage(rayCv, 0, 0, W, H);
    ctx.filter = 'none';
    ctx.restore();
  }

  function drawSun(sx, sy, t) {
    const r = sun.r * (1 + Math.sin(t * .8) * .015);
    const halo = ctx.createRadialGradient(sx, sy, r * .6, sx, sy, r * 3.2);
    halo.addColorStop(0, 'rgba(255,250,230,.9)'); halo.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, r * 3.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
  }

  function drawFlower(f, t, ox) {
    const sway = reduce ? 0 : Math.sin(t * 1.2 + f.ph + f.x * .004) * .08;
    const ang = sway + f.bend;
    const bx = f.x + ox * (.8 + f.depth * .3), by = f.y;
    const tx = bx + Math.sin(ang) * f.h, ty = by - Math.cos(ang) * f.h;
    ctx.strokeStyle = '#2f7a3c'; ctx.lineWidth = 1.2 + f.depth * 1.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + Math.sin(ang) * f.h * .3, by - f.h * .55, tx, ty); ctx.stroke();
    // leaf
    ctx.fillStyle = '#3f9a4c';
    ctx.beginPath(); ctx.ellipse(bx + Math.sin(ang) * f.h * .25 + 4, by - f.h * .35, f.size * .9, f.size * .35, -.6 + ang, 0, 7); ctx.fill();
    const s = f.size;
    if (f.kind) { // tulip
      ctx.fillStyle = f.col;
      ctx.beginPath(); ctx.moveTo(tx - s, ty - s * .2);
      ctx.quadraticCurveTo(tx - s * 1.1, ty - s * 2.2, tx - s * .35, ty - s * 1.7);
      ctx.lineTo(tx, ty - s * 2.2); ctx.lineTo(tx + s * .35, ty - s * 1.7);
      ctx.quadraticCurveTo(tx + s * 1.1, ty - s * 2.2, tx + s, ty - s * .2);
      ctx.quadraticCurveTo(tx, ty + s * .6, tx - s, ty - s * .2); ctx.fill();
    } else { // daisy-like
      ctx.fillStyle = f.col;
      for (let p = 0; p < 6; p++) {
        const a = p / 6 * Math.PI * 2 + ang;
        ctx.beginPath(); ctx.ellipse(tx + Math.cos(a) * s * .8, ty + Math.sin(a) * s * .8, s * .75, s * .42, a, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.arc(tx, ty, s * .45, 0, 7); ctx.fill();
    }
  }

  let last = performance.now(), T = 0;
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; T += reduce ? 0 : dt;
    pointer.x += (pointer.tx - pointer.x) * .06;
    pointer.y += (pointer.ty - pointer.y) * .06;
    const ox = (pointer.x - .5) * -60, oy = (pointer.y - .5) * -24; // parallax direction: scene moves against the cursor

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const [sx, sy] = drawSky(T, ox, oy);

    // rays are stronger when the cursor is near the sun
    const near = 1 - clamp(Math.hypot(pointer.px - sx, pointer.py - sy) / (W * .35), 0, 1);
    drawRays(T, sx, sy, 1 + smooth(near) * .9);
    drawSun(sx, sy, T);

    // clouds behind the far ridges' tops
    for (const c of clouds) {
      c.x += c.v * dt * (reduce ? 0 : 1);
      if (c.x > W + 340) c.x = -c.w - 40;
      ctx.drawImage(c.img, c.x + ox * c.d, c.y + oy * c.d, c.w, c.h);
    }

    // ridges with parallax
    for (const L of layers) {
      ctx.drawImage(L.canvas, -M + ox * L.d, -M + oy * L.d, W + M * 2, H + M * 2);
    }

    ctx.save(); ctx.globalAlpha = .45; ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(rayCv, 0, 0, W, H); ctx.restore();

    // drifting light motes in the beams
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      if (!reduce) { m.y -= m.v * dt * 12; m.x += Math.sin(T * .5 + m.ph) * .08; if (m.y < -10) { m.y = H * .8; m.x = Math.random() * W; } }
      const a = .25 + .25 * Math.sin(T * 1.3 + m.ph);
      ctx.fillStyle = `rgba(255,246,220,${a})`;
      ctx.beginPath(); ctx.arc(m.x + ox * .4, m.y + oy * .4, m.r, 0, 7); ctx.fill();
    }
    ctx.restore();

    // foreground grass + flowers, bending away from the cursor
    const fox = ox * 1.1;
    const reach = 120;
    let gi = 0;
    for (const f of flowers) {
      while (gi < grass.length && grass[gi].y <= f.y) drawBlade(grass[gi++], fox, reach);
      const dx = (f.x + fox) - pointer.px, dy = (f.y - f.h * .7) - pointer.py;
      const dist = Math.hypot(dx, dy);
      const target = dist < reach ? Math.sign(dx || 1) * (1 - dist / reach) * .55 : 0;
      f.bend += (target - f.bend) * .12;
      drawFlower(f, T, fox);
    }
    while (gi < grass.length) drawBlade(grass[gi++], fox, reach);

    // petals scattered by clicks
    for (let k = petals.length - 1; k >= 0; k--) {
      const p = petals[k];
      p.vy += 18 * dt; p.vx *= .99; p.vy *= .985;
      p.x += (p.vx + Math.sin(T * 2 + p.ph) * 12) * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
      if (p.life <= 0) { petals.splice(k, 1); continue; }
      ctx.save(); ctx.globalAlpha = clamp(p.life, 0, 1); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.col; ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * .5, 0, 0, 7); ctx.fill(); ctx.restore();
    }

    // warm light wash from the sun side + subtle grain for an illustrated finish
    ctx.save(); ctx.globalCompositeOperation = 'soft-light';
    const wash = ctx.createLinearGradient(sx, 0, sx - W, H);
    wash.addColorStop(0, 'rgba(255,214,150,.45)'); wash.addColorStop(1, 'rgba(40,80,160,.25)');
    ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, W, H);

    raf = requestAnimationFrame(frame);
  }

  function drawBlade(b, ox, reach) {
    const dx = (b.x + ox) - pointer.px, dy = (b.y - b.h) - pointer.py;
    const dist = Math.hypot(dx, dy);
    const target = dist < reach ? Math.sign(dx || 1) * (1 - dist / reach) * .6 : 0;
    b.bend += (target - b.bend) * .1;
    const a = (reduce ? 0 : Math.sin(T * 1.5 + b.ph + b.x * .01) * .12) + b.bend;
    const x = b.x + ox;
    ctx.strokeStyle = b.c; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, b.y);
    ctx.quadraticCurveTo(x + Math.sin(a) * b.h * .4, b.y - b.h * .6, x + Math.sin(a) * b.h, b.y - Math.cos(a) * b.h);
    ctx.stroke();
  }

  // ---------- input ----------
  on(window, 'pointermove', (e) => {
    pointer.tx = e.clientX / W; pointer.ty = e.clientY / H;
    pointer.px = e.clientX; pointer.py = e.clientY;
  });
  on(document.documentElement, 'pointerleave', () => { pointer.px = pointer.py = -1e4; pointer.tx = .5; pointer.ty = .45; });
  on(window, 'pointerdown', (e) => {
    for (let k = 0; k < 26; k++) {
      const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 160;
      petals.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, s: 3 + Math.random() * 4,
        rot: Math.random() * 6, vr: (Math.random() - .5) * 8, ph: Math.random() * 6, life: 2.5 + Math.random() * 1.5,
        col: BED_COLOURS[Math.floor(Math.random() * BED_COLOURS.length)] });
    }
  });
  let rz; on(window, 'resize', () => { clearTimeout(rz); rz = setTimeout(build, 120); });

  build();
  raf = requestAnimationFrame(frame);

  return () => { cancelAnimationFrame(raf); offs.forEach((f) => f()); };
}
