// BlobToy: the world's picture. The light bake and the static layers (far cave, mid silhouettes, the room
// dressed as materials, the foreground frame). Built once per canvas scale; never reads or changes the sim state.
//
// LIGHT. One lantern, treated as a small disc (an area light), baked into a grid of 4-unit cells covering the
// room plus a margin. Each cell's light is the visible fraction of NS sample points on the disc times a soft
// inverse-square falloff, I = vis * 1 / (1 + (d / D0)^2), where visibility is a segment against every oriented
// rectangle (the slab test in the rectangle's own frame). Partial visibility across the disc is what makes the
// shadow edges soft (penumbra), with no blur pass. A cell inside a rectangle ignores that rectangle, so a slab's
// own face is lit rather than black. Every layer is drawn as albedo (its colour fully lit) and multiplied by
// the light: ambient is a cool tint added to the warm lamp term, never a brightness lift.
(function (root) {
  'use strict';

  const SIM = typeof require === 'function' ? require('./sim.js') : root.BlobSim;
  const { W, H, RECTS, LANTERN } = SIM;

  const M = 48;                      // margin around the room, so parallaxed layers never show an edge
  const CELL = 4;
  const LW = Math.ceil((W + 2 * M) / CELL), LH = Math.ceil((H + 2 * M) / CELL);
  const NS = 12;                     // samples on the lantern disc
  const DISC = 22;                   // its radius (bigger disc, softer penumbra)
  const D0 = 420;                    // falloff distance
  const AMB = [0.12, 0.15, 0.23];    // shadow tint (cool)
  const LAMP = [1.0, 0.8, 0.55];     // lamp colour
  const GAIN = 1.55;

  const P = {
    void: '#07090d',
    far: '#59647a', farDark: '#3a4356',
    mid: '#2c3443',
    rock: '#7d818a', rockDark: '#4e535e', rockEdge: '#20242c',
    wood: '#8a6a4c', woodDark: '#5b4331', woodLight: '#b08a62', endGrain: '#c4a27a',
    fungus: '#f2d9c2', fungusShade: '#c49c8a', gill: '#94687a', spot: '#fff4e6',
    lichen: '#b39a5e', dirt: '#5f5243', pebble: '#8b8478',
    rope: '#b49a72', ink: '#0b0d12',
  };

  function hash(i) { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

  // ---------- light ----------
  function segHitsRect(x0, y0, x1, y1, r) {
    const ax = x0 - r.cx, ay = y0 - r.cy, bx = x1 - r.cx, by = y1 - r.cy;
    const p0x = ax * r.c + ay * r.s, p0y = -ax * r.s + ay * r.c;
    const p1x = bx * r.c + by * r.s, p1y = -bx * r.s + by * r.c;
    let t0 = 0, t1 = 1;
    for (const [p, q, h] of [[p0x, p1x, r.hw], [p0y, p1y, r.hh]]) {
      const d = q - p;
      if (Math.abs(d) < 1e-9) { if (p < -h || p > h) return false; continue; }
      let a = (-h - p) / d, b = (h - p) / d;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
    return true;
  }

  let baked = null;
  function bake() {
    if (baked) return baked;
    const I = new Float32Array(LW * LH);
    const samples = [];
    for (let k = 0; k < NS; k++) { // golden-angle disc, deterministic
      const a = k * 2.399963, rr = DISC * Math.sqrt((k + 0.5) / NS);
      samples.push([LANTERN.x + Math.cos(a) * rr, LANTERN.y + Math.sin(a) * rr]);
    }
    const blockers = RECTS.filter((r) => r.id !== 3);
    for (let j = 0; j < LH; j++) {
      for (let i = 0; i < LW; i++) {
        const x = i * CELL - M + CELL / 2, y = j * CELL - M + CELL / 2;
        const own = blockers.filter((r) => !SIM.insideRect(x, y, r));
        let vis = 0;
        for (const [sx, sy] of samples) {
          let hit = false;
          for (const r of own) if (segHitsRect(sx, sy, x, y, r)) { hit = true; break; }
          if (!hit) vis++;
        }
        const d = Math.hypot(x - LANTERN.x, y - LANTERN.y);
        I[j * LW + i] = (vis / NS) / (1 + (d / D0) * (d / D0));
      }
    }
    baked = { I, LW, LH, CELL, M };
    return baked;
  }

  // Light intensity at a world point (bilinear).
  function lightAt(x, y) {
    const b = bake();
    const fx = Math.max(0, Math.min(LW - 1.001, (x + M) / CELL - 0.5)), fy = Math.max(0, Math.min(LH - 1.001, (y + M) / CELL - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = b.I[j * LW + i], c = b.I[j * LW + i + 1], d = b.I[(j + 1) * LW + i], e = b.I[(j + 1) * LW + i + 1];
    return (a * (1 - u) + c * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  }

  function lightCanvas() {
    const b = bake();
    const c = document.createElement('canvas');
    c.width = LW; c.height = LH;
    const g = c.getContext('2d'), img = g.createImageData(LW, LH);
    for (let k = 0; k < LW * LH; k++) {
      const l = b.I[k] * GAIN;
      img.data[4 * k] = Math.min(255, 255 * (AMB[0] + LAMP[0] * l));
      img.data[4 * k + 1] = Math.min(255, 255 * (AMB[1] + LAMP[1] * l));
      img.data[4 * k + 2] = Math.min(255, 255 * (AMB[2] + LAMP[2] * l));
      img.data[4 * k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // ---------- layer helpers ----------
  function layer(scale) {
    const c = document.createElement('canvas');
    c.width = Math.round((W + 2 * M) * scale); c.height = Math.round((H + 2 * M) * scale);
    const g = c.getContext('2d');
    g.setTransform(scale, 0, 0, scale, M * scale, M * scale);
    return { c, g };
  }
  // Multiply a layer by the light, keeping its own alpha.
  // strength < 1 mixes the light toward `lift`, a flat fill: distant layers take weaker shadows, and the room
  // keeps a floor of light so every surface still reads in shadow.
  function light(L, lc, strength = 1, lift = 'rgb(70,72,92)') {
    const { c } = L;
    const lit = document.createElement('canvas');
    lit.width = c.width; lit.height = c.height;
    const g = lit.getContext('2d');
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (strength < 1) { // flatten the light toward its mean for distant layers (less contrast with depth)
      g.globalAlpha = strength;
    }
    g.drawImage(lc, 0, 0, c.width, c.height);
    if (strength < 1) { g.globalAlpha = 1 - strength; g.fillStyle = lift; g.fillRect(0, 0, c.width, c.height); g.globalAlpha = 1; }
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'source-over'; // the same context is handed out again by getContext
    return lit;
  }
  function inRect(g, r, fn) { g.save(); g.translate(r.cx, r.cy); g.rotate(r.ang); fn(g); g.restore(); }

  // A wobbly closed outline around a rectangle's local box. Edges listed as flat stay exactly on the collision
  // line, so what you see is what you land on; the others are chipped inward only.
  function chunkyPath(g, hw, hh, seed, flat = { top: true }, chip = 4) {
    const pts = [];
    const n = Math.max(6, Math.round(hw / 10));
    const m = Math.max(3, Math.round(hh / 8));
    const jit = (k, on) => (on ? 0 : hash(seed * 97 + k) * chip);
    for (let i = 0; i <= n; i++) pts.push([-hw + (2 * hw * i) / n, -hh + jit(i, flat.top)]);
    for (let i = 1; i <= m; i++) pts.push([hw - jit(i + 40, flat.right), -hh + (2 * hh * i) / m]);
    for (let i = n - 1; i >= 0; i--) pts.push([-hw + (2 * hw * i) / n, hh - jit(i + 80, flat.bottom)]);
    for (let i = m - 1; i >= 1; i--) pts.push([-hw + jit(i + 120, flat.left), -hh + (2 * hh * i) / m]);
    g.beginPath();
    // round the corners: draw through midpoints with quadratic curves
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let s = mid(pts[pts.length - 1], pts[0]);
    g.moveTo(s[0], s[1]);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], e = mid(p, q);
      g.quadraticCurveTo(p[0], p[1], e[0], e[1]);
    }
    g.closePath();
  }

  // Shade a shape lighter on the side facing the lantern, darker away (hand-painted light direction, as Ori does).
  function facingGradient(g, r, lightCol, darkCol, ext) {
    const lx = LANTERN.x - r.cx, ly = LANTERN.y - r.cy, l = Math.hypot(lx, ly) || 1;
    // into the rectangle's frame
    const ux = (lx * r.c + ly * r.s) / l, uy = (-lx * r.s + ly * r.c) / l;
    const gr = g.createLinearGradient(ux * ext, uy * ext, -ux * ext, -uy * ext);
    gr.addColorStop(0, lightCol); gr.addColorStop(1, darkCol);
    return gr;
  }

  // A smooth 1D noise from a few sines with hashed phases (deterministic).
  function wave(x, seed, amp) {
    return amp * (0.55 * Math.sin(x * 0.021 + hash(seed) * 6.28) + 0.3 * Math.sin(x * 0.047 + hash(seed + 1) * 6.28)
      + 0.15 * Math.sin(x * 0.11 + hash(seed + 2) * 6.28));
  }
  // Layered rock: stacked irregular bands, each broken into blocks by leaning cracks, lit from above (a lighter
  // top lip, a darker underside). Fills the box x0..x1, y0..y1.
  function strata(g, x0, y0, x1, y1, seed, o) {
    const { top, bottom, lip, gap, band = 54, contrast = 1, jitter = 0 } = o;
    let y = y0 - band * 0.5, row = 0;
    while (y < y1 + band) {
      const h = band * (0.55 + hash(seed + row * 7) * 0.9);
      const amp = band * 0.28;
      const edge = (x) => y + wave(x, seed + row * 13, amp);
      const next = (x) => y + h + wave(x, seed + (row + 1) * 13, amp);
      // the band body
      g.beginPath(); g.moveTo(x0 - 5, edge(x0 - 5));
      for (let x = x0; x <= x1 + 5; x += 8) g.lineTo(x, edge(x));
      for (let x = x1 + 5; x >= x0 - 5; x -= 8) g.lineTo(x, next(x));
      g.closePath();
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, top); gr.addColorStop(1, bottom);
      g.fillStyle = gr; g.fill();
      if (jitter) { // some bands sit further back (darker), some catch more light
        const j = (hash(seed + row * 19) - 0.5) * 2 * jitter;
        g.fillStyle = j < 0 ? `rgba(0,0,0,${(-j).toFixed(3)})` : `rgba(255,255,255,${(j * 0.6).toFixed(3)})`; g.fill();
      }
      // lit lip along its top, a dark gap under it
      g.lineWidth = 2; g.strokeStyle = lip; g.globalAlpha = 0.55 * contrast;
      g.beginPath(); for (let x = x0; x <= x1; x += 8) (x === x0 ? g.moveTo : g.lineTo).call(g, x, edge(x) + 1.5); g.stroke();
      g.lineWidth = 2.5; g.strokeStyle = gap; g.globalAlpha = 0.8 * contrast;
      g.beginPath(); for (let x = x0; x <= x1; x += 8) (x === x0 ? g.moveTo : g.lineTo).call(g, x, next(x) - 0.5); g.stroke();
      // a few leaning cracks, most running only part way down the band
      g.lineWidth = 1.4;
      let cx = x0 + hash(seed + row * 3) * 120;
      while (cx < x1) {
        const lean = (hash(seed + cx) - 0.5) * 30, part = 0.4 + hash(seed + cx * 3) * 0.6;
        const ya = edge(cx) + 2, yb = ya + (next(cx + lean) - ya) * part;
        g.beginPath(); g.moveTo(cx, ya); g.quadraticCurveTo(cx + lean * 0.2, (ya + yb) / 2, cx + lean * part, yb); g.stroke();
        cx += 90 + hash(seed + cx + row) * 170;
      }
      g.globalAlpha = 1;
      y += h; row++;
    }
  }

  // ---------- materials ----------
  // A chunky rock: flat top on the collision line (the face you land on), rounded ends, a smooth bulging
  // underside. A lighter top plane, as if seen a little from above, gives it thickness.
  function stonePath(g, r, seed) {
    const hw = r.hw, hh = r.hh, e = hh * 0.85;
    g.beginPath();
    g.moveTo(-hw + e * 0.5, -hh);
    g.lineTo(hw - e * 0.5, -hh);
    g.quadraticCurveTo(hw, -hh, hw, -hh + e * 0.6);
    // the underside is flat across the middle, on the collision line, so a hanging blob touches it
    g.bezierCurveTo(hw, hh * (0.4 + hash(seed) * 0.4), hw * 0.85, hh + 1, hw * 0.55, hh + 1);
    g.lineTo(-hw * 0.55, hh + 1);
    g.bezierCurveTo(-hw * 0.85, hh + 1, -hw, hh * (0.6 + hash(seed + 2) * 0.4), -hw, -hh + e * 0.7);
    g.quadraticCurveTo(-hw, -hh, -hw + e * 0.5, -hh);
    g.closePath();
  }
  function stone(g, r, seed) {
    inRect(g, r, (g) => {
      stonePath(g, r, seed);
      g.fillStyle = facingGradient(g, r, '#8d929b', '#4a4f59', r.hh + 6); g.fill();
      g.save(); g.clip();
      // the top plane
      g.fillStyle = 'rgba(205,210,218,0.32)'; g.fillRect(-r.hw, -r.hh, 2 * r.hw, 6);
      g.strokeStyle = 'rgba(25,28,34,0.6)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-r.hw, -r.hh + 6); for (let x = -r.hw; x <= r.hw; x += 8) g.lineTo(x, -r.hh + 6 + (hash(seed * 5 + x) - 0.5) * 1.5); g.stroke();
      // facets on the front: two darker planes meeting at leaning edges
      for (let k = 0; k < 3; k++) {
        const x = -r.hw * 0.6 + k * r.hw * 0.55 + (hash(seed + k * 9) - 0.5) * 12;
        g.fillStyle = k % 2 ? 'rgba(20,24,30,0.22)' : 'rgba(220,225,235,0.08)';
        g.beginPath(); g.moveTo(x, -r.hh + 6); g.lineTo(x + 18, -r.hh + 6); g.lineTo(x + 10 + hash(seed + k) * 10, r.hh); g.lineTo(x - 8, r.hh); g.closePath(); g.fill();
      }
      // speckle
      for (let k = 0; k < r.hw; k++) {
        const x = (hash(seed * 7 + k) * 2 - 1) * r.hw, y = -r.hh + 6 + hash(seed * 11 + k) * (2 * r.hh - 6);
        g.fillStyle = hash(seed + k * 3) < 0.5 ? 'rgba(20,22,28,0.3)' : 'rgba(225,220,210,0.18)';
        g.fillRect(x, y, 1.5 + hash(k) * 2, 1.2);
      }
      // a crack from the top plane down
      g.strokeStyle = 'rgba(14,16,20,0.75)'; g.lineWidth = 1.3;
      let x = (hash(seed + 5) - 0.3) * r.hw * 0.8, y = -r.hh + 6;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 3; k++) { x += (hash(seed + 9 + k) - 0.5) * 12; y += r.hh * 0.5; g.lineTo(x, y); }
      g.stroke();
      g.restore();
      // ochre lichen spilling over the front edge
      for (let k = 0; k < Math.round(r.hw / 14); k++) {
        const x0 = (hash(seed * 31 + k) * 2 - 1) * (r.hw - 10), w = 5 + hash(seed * 37 + k) * 10;
        g.fillStyle = P.lichen;
        g.beginPath(); g.ellipse(x0, -r.hh + 5.5, w, 2.4, 0, 0, Math.PI * 2); g.fill();
        const dl = 3 + hash(seed * 43 + k) * 8;
        g.beginPath(); g.ellipse(x0 + w * 0.2, -r.hh + 6 + dl / 2, 1.5, dl / 2, 0, 0, Math.PI * 2); g.fill();
      }
      stonePath(g, r, seed);
      g.lineWidth = 1.7; g.strokeStyle = P.rockEdge; g.stroke();
    });
  }

  function plank(g, r, seed) {
    inRect(g, r, (g) => {
      g.beginPath(); g.roundRect(-r.hw, -r.hh, 2 * r.hw, 2 * r.hh, 3);
      g.fillStyle = facingGradient(g, r, P.woodLight, P.woodDark, r.hh + 4); g.fill();
      g.save(); g.clip();
      // grain: long wavy lines, a knot
      g.strokeStyle = 'rgba(60,40,26,0.55)'; g.lineWidth = 0.9;
      for (let k = 0; k < 4; k++) {
        const y0 = -r.hh + (2 * r.hh * (k + 0.6)) / 4.4;
        g.beginPath(); g.moveTo(-r.hw, y0);
        for (let x = -r.hw; x <= r.hw; x += 6) g.lineTo(x, y0 + Math.sin(x * 0.07 + seed + k) * 0.9);
        g.stroke();
      }
      const kx = (hash(seed) - 0.5) * r.hw;
      g.beginPath(); g.ellipse(kx, 0, 4, 2, 0, 0, Math.PI * 2); g.stroke();
      // a seam: two boards
      g.strokeStyle = 'rgba(30,20,12,0.7)'; g.lineWidth = 1.2;
      const sx = (hash(seed + 3) - 0.5) * r.hw * 0.8;
      g.beginPath(); g.moveTo(sx, -r.hh); g.lineTo(sx, r.hh); g.stroke();
      g.restore();
      // nails
      g.save(); g.beginPath(); g.roundRect(-r.hw, -r.hh, 2 * r.hw, 2 * r.hh, 3); g.clip();
      g.fillStyle = 'rgba(240,210,170,0.22)'; g.fillRect(-r.hw, -r.hh, 2 * r.hw, 4);
      g.restore();
      g.fillStyle = '#2a2622';
      for (const nx of [-r.hw + 6, sx - 4, sx + 4, r.hw - 6]) { g.beginPath(); g.arc(nx, -r.hh * 0.2, 1.3, 0, Math.PI * 2); g.fill(); }
      g.beginPath(); g.roundRect(-r.hw, -r.hh, 2 * r.hw, 2 * r.hh, 3);
      g.lineWidth = 1.5; g.strokeStyle = '#1e1610'; g.stroke();
    });
  }

  function shelf(g, r) {
    // brackets first, against the wall under the plank
    g.fillStyle = P.woodDark; g.strokeStyle = '#1e1610'; g.lineWidth = 1.4;
    for (const bx of [24, r.cx + r.hw - 30]) {
      g.beginPath(); g.moveTo(bx, r.cy + r.hh); g.lineTo(bx + 18, r.cy + r.hh); g.lineTo(bx, r.cy + r.hh + 22); g.closePath();
      if (bx === 24) { g.fill(); g.stroke(); }
    }
    // a hanging post-bracket at the free end: a short leg of rope to the wall would be noise; a diagonal strut reads
    g.lineWidth = 3; g.strokeStyle = P.woodDark;
    g.beginPath(); g.moveTo(r.cx + r.hw - 22, r.cy + r.hh); g.lineTo(26, r.cy + r.hh + 46); g.stroke();
    g.lineWidth = 1; g.strokeStyle = '#1e1610'; g.stroke();
    plank(g, r, 4);
  }

  function hung(g, r) {
    // ropes from the ceiling to each end, with a twist pattern, then the plank
    for (const sx of [-0.82, 0.82]) {
      const x = r.cx + sx * r.hw;
      g.strokeStyle = P.rope; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(x - sx * 6, 24); g.lineTo(x, r.cy - r.hh + 1); g.stroke();
      g.strokeStyle = 'rgba(60,45,28,0.7)'; g.lineWidth = 1;
      for (let y = 30; y < r.cy - r.hh - 2; y += 6) {
        const t = (y - 24) / (r.cy - r.hh - 24), xx = x - sx * 6 * (1 - t);
        g.beginPath(); g.moveTo(xx - 1.2, y); g.lineTo(xx + 1.2, y + 2.5); g.stroke();
      }
      g.fillStyle = P.rope; g.beginPath(); g.ellipse(x, r.cy - r.hh, 3.2, 2.2, 0, 0, Math.PI * 2); g.fill();
    }
    plank(g, r, 8);
  }

  function log(g, r) {
    inRect(g, r, (g) => {
      const R2 = r.hh;
      g.beginPath(); g.roundRect(-r.hw, -r.hh, 2 * r.hw, 2 * r.hh, [R2 * 0.5, R2, R2, R2 * 0.5]);
      g.fillStyle = facingGradient(g, r, '#7a5c40', '#3e2d20', r.hh + 4); g.fill();
      g.save(); g.clip();
      // bark: interrupted ridges along the log
      for (let k = 0; k < 6; k++) {
        const y = -r.hh + (2 * r.hh * (k + 0.5)) / 6;
        let x = -r.hw + hash(60 + k) * 12;
        while (x < r.hw) {
          const l = 10 + hash(Math.round(x) * 3 + k) * 26;
          g.strokeStyle = k % 2 ? 'rgba(30,20,12,0.6)' : 'rgba(190,150,110,0.25)'; g.lineWidth = k % 2 ? 1.4 : 1;
          g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + (hash(k + x) - 0.5) * 2, x + l, y); g.stroke();
          x += l + 4 + hash(x + k) * 6;
        }
      }
      g.restore();
      g.lineWidth = 1.5; g.strokeStyle = '#1b130c';
      g.beginPath(); g.roundRect(-r.hw, -r.hh, 2 * r.hw, 2 * r.hh, [R2 * 0.5, R2, R2, R2 * 0.5]); g.stroke();
      // the sawn end (left), end grain rings
      g.save(); g.translate(-r.hw + 3, 0);
      g.fillStyle = P.endGrain; g.beginPath(); g.ellipse(0, 0, 5, r.hh - 0.5, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(110,80,50,0.8)'; g.lineWidth = 0.8;
      for (let k = 1; k <= 3; k++) { g.beginPath(); g.ellipse(0.6, 0, 5 * k / 4, (r.hh - 0.5) * k / 4, 0, 0, Math.PI * 2); g.stroke(); }
      g.strokeStyle = '#1b130c'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(0, 0, 5, r.hh - 0.5, 0, 0, Math.PI * 2); g.stroke();
      g.restore();
      // a tiny sprout of fungus on top, toward the far end
      g.fillStyle = P.fungus; g.strokeStyle = P.ink; g.lineWidth = 1;
      g.beginPath(); g.ellipse(r.hw * 0.55, -r.hh - 1, 5, 2.6, 0, Math.PI, Math.PI * 2); g.fill(); g.stroke();
    });
  }

  function fungus(g, cap, stem) {
    // stem: a pale, slightly bowed cylinder with a skirt, flaring into the floor
    g.save();
    const sx = stem.cx, top = stem.cy - stem.hh, bot = stem.cy + stem.hh;
    g.beginPath();
    g.moveTo(sx - stem.hw, top); g.quadraticCurveTo(sx - stem.hw - 4, (top + bot) / 2, sx - stem.hw - 9, bot + 2);
    g.lineTo(sx + stem.hw + 9, bot + 2); g.quadraticCurveTo(sx + stem.hw + 2, (top + bot) / 2, sx + stem.hw, top); g.closePath();
    g.fillStyle = facingGradient(g, { cx: sx, cy: stem.cy, c: 1, s: 0 }, P.fungus, P.fungusShade, stem.hw + 6); g.fill();
    g.strokeStyle = P.ink; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = 'rgba(120,100,80,0.45)'; g.lineWidth = 1;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(sx - 6 + k * 6, top + 10); g.quadraticCurveTo(sx - 7 + k * 6, (top + bot) / 2, sx - 9 + k * 9, bot - 2); g.stroke(); }
    // skirt (annulus) under the cap
    g.fillStyle = P.fungusShade; g.beginPath(); g.ellipse(sx, top + 8, stem.hw + 5, 4, 0, 0, Math.PI); g.fill(); g.stroke();
    g.restore();
    // cap: the top is flat within a few units of the collision line; the rim curls down over the gills
    const c = cap, x0 = c.cx - c.hw - 4, x1 = c.cx + c.hw + 4, yt = c.cy - c.hh, yb = c.cy + c.hh;
    // gills underneath
    g.fillStyle = P.gill;
    g.beginPath(); g.moveTo(x0 + 2, yb - 4); g.quadraticCurveTo(c.cx, yb + 16, x1 - 2, yb - 4); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(40,28,32,0.6)'; g.lineWidth = 0.8;
    for (let k = -8; k <= 8; k++) { g.beginPath(); g.moveTo(c.cx + k * 2, yb + 8); g.lineTo(c.cx + k * 7.5, yb - 3); g.stroke(); }
    g.beginPath();
    g.moveTo(x0, yb - 2);
    g.bezierCurveTo(x0 - 2, yt + 2, x0 + 10, yt - 1, c.cx, yt - 1.5);
    g.bezierCurveTo(x1 - 10, yt - 1, x1 + 2, yt + 2, x1, yb - 2);
    g.quadraticCurveTo(c.cx, yb + 6, x0, yb - 2);
    g.closePath();
    g.fillStyle = facingGradient(g, { cx: c.cx, cy: c.cy, c: 1, s: 0 }, P.fungus, P.fungusShade, c.hh + 8); g.fill();
    g.save(); g.clip();
    for (let k = 0; k < 9; k++) {
      g.fillStyle = P.spot;
      g.beginPath(); g.ellipse(c.cx + (hash(900 + k) * 2 - 1) * c.hw * 0.85, yt + 3 + hash(910 + k) * (c.hh), 2 + hash(920 + k) * 3.5, 1.4 + hash(930 + k) * 2, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.strokeStyle = P.ink; g.lineWidth = 1.6; g.stroke();
  }

  function roomRock(g) {
    // walls, ceiling and floor: one rock mass, with the inner edges exactly on the collision lines
    const inner = (g) => { g.beginPath(); g.rect(24, 24, W - 48, 836); };
    g.save();
    g.beginPath(); g.rect(-M, -M, W + 2 * M, H + 2 * M); g.rect(24, 24, W - 48, 836); g.clip('evenodd');
    strata(g, -M, -M, W + M, H + M, 4000, { top: '#5a5f68', bottom: '#33373f', lip: '#9aa0aa', gap: '#121419', band: 70, contrast: 0.6 });
    g.restore();
    // the inner rim: a dark line on the collision edge so the room's shape reads
    g.strokeStyle = P.rockEdge; g.lineWidth = 2; inner(g); g.stroke();
    // the floor's top: packed dirt, pebbles, ochre tufts
    g.fillStyle = P.dirt; g.fillRect(24, 860, W - 48, 9);
    for (let k = 0; k < 46; k++) {
      const x = 28 + hash(k + 1000) * (W - 56), rr = 1.5 + hash(k + 1010) * 3.2;
      g.fillStyle = P.pebble; g.beginPath(); g.ellipse(x, 862 + hash(k + 1020) * 6, rr * 1.4, rr, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(20,18,16,0.6)'; g.lineWidth = 0.8; g.stroke();
    }
    g.strokeStyle = P.lichen; g.lineWidth = 1.2; g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      const x = 30 + hash(k + 1100) * (W - 60);
      for (let b = -1; b <= 1; b++) {
        g.beginPath(); g.moveTo(x + b * 1.5, 860); g.quadraticCurveTo(x + b * 3, 856, x + b * 4.5, 852 + hash(k + b) * 3); g.stroke();
      }
    }
    // stalactite lips along the ceiling edge (inside the ceiling band, never below y 24 by more than a few units)
    g.fillStyle = P.rockDark; g.strokeStyle = P.rockEdge; g.lineWidth = 1.2;
    for (let k = 0; k < 14; k++) {
      const x = 40 + hash(k + 1200) * (W - 80), w = 6 + hash(k + 1210) * 9, l = 4 + hash(k + 1220) * 5;
      g.beginPath(); g.moveTo(x - w, 24); g.quadraticCurveTo(x, 24 + l * 1.6, x + w, 24); g.closePath(); g.fill(); g.stroke();
    }
  }

  // ---------- the layers ----------
  function farLayer(scale) {
    const L = layer(scale), g = L.g;
    strata(g, -M, -M, W + M, H + M, 2000, { top: P.far, bottom: P.farDark, lip: '#8590a6', gap: '#1d2230', band: 110, contrast: 0.28, jitter: 0.12 });
    // haze: thicker low down, as cool air pools
    const hz = g.createLinearGradient(0, -M, 0, H + M);
    hz.addColorStop(0, 'rgba(120,135,165,0.0)'); hz.addColorStop(0.7, 'rgba(120,135,165,0.10)'); hz.addColorStop(1, 'rgba(120,135,165,0.22)');
    g.fillStyle = hz; g.fillRect(-M, -M, W + 2 * M, H + 2 * M);
    return L;
  }

  function midLayer(scale) {
    const L = layer(scale), g = L.g;
    g.fillStyle = P.mid;
    // stalactites from the ceiling
    for (let k = 0; k < 13; k++) {
      const x = -20 + hash(k + 3000) * (W + 40), w = 12 + hash(k + 3010) * 26, l = 50 + hash(k + 3020) * 130;
      g.beginPath(); g.moveTo(x - w, -M); g.lineTo(x - w, 20);
      g.quadraticCurveTo(x - w * 0.3, 20 + l * 0.7, x, 20 + l); g.quadraticCurveTo(x + w * 0.3, 20 + l * 0.7, x + w, 20);
      g.lineTo(x + w, -M); g.closePath(); g.fill();
    }
    // rock columns at both sides, and mounds on the floor
    for (const [x0, dir] of [[-M, 1], [W + M, -1]]) {
      g.beginPath(); g.moveTo(x0, -M);
      for (let y = -M; y <= H + M; y += 30) g.lineTo(x0 + dir * (60 + hash(y + (dir > 0 ? 1 : 2) * 77) * 40 + Math.sin(y * 0.01) * 20), y);
      g.lineTo(x0, H + M); g.closePath(); g.fill();
    }
    for (let k = 0; k < 6; k++) {
      const x = hash(k + 3100) * W, w = 50 + hash(k + 3110) * 70, h = 40 + hash(k + 3120) * 70;
      g.beginPath(); g.ellipse(x, 870, w, h, 0, Math.PI, Math.PI * 2); g.fill();
    }
    // hanging roots
    g.strokeStyle = P.mid; g.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      let x = hash(k + 3200) * W, y = 20;
      const l = 80 + hash(k + 3210) * 160;
      g.lineWidth = 2.5 + hash(k + 3220) * 2.5;
      g.beginPath(); g.moveTo(x, y);
      for (let t = 0; t < l; t += 16) { x += (hash(k * 31 + t) - 0.5) * 10; y += 16; g.lineTo(x, y); }
      g.stroke();
    }
    return L;
  }

  function roomLayer(scale) {
    const L = layer(scale), g = L.g;
    roomRock(g);
    const byId = (id) => RECTS[id];
    for (const r of RECTS) {
      if (r.kind === 'stone') stone(g, r, r.id * 17 + 3);
      else if (r.kind === 'shelf') shelf(g, r);
      else if (r.kind === 'plank') hung(g, r);
      else if (r.kind === 'log') log(g, r);
    }
    fungus(g, byId(9), byId(10));
    return L;
  }

  // Edges that face the lantern catch a warm line, drawn after lighting so it reads as light, not paint.
  function rims(g) {
    g.lineCap = 'round';
    for (const r of RECTS) {
      if (r.kind === 'wall' || r.kind === 'ceiling' || r.kind === 'stem') continue;
      const faces = [[0, -1, -r.hw, -r.hh, r.hw, -r.hh], [1, 0, r.hw, -r.hh, r.hw, r.hh], [-1, 0, -r.hw, -r.hh, -r.hw, r.hh]];
      for (const [nx, ny, x0, y0, x1, y1] of faces) {
        const wnx = nx * r.c - ny * r.s, wny = nx * r.s + ny * r.c;
        const mx = r.cx + ((x0 + x1) / 2) * r.c - ((y0 + y1) / 2) * r.s, my = r.cy + ((x0 + x1) / 2) * r.s + ((y0 + y1) / 2) * r.c;
        const lx = LANTERN.x - mx, ly = LANTERN.y - my, ld = Math.hypot(lx, ly) || 1;
        const facing = (wnx * lx + wny * ly) / ld;
        const I = lightAt(mx + wnx * 3, my + wny * 3);
        const a = Math.max(0, facing) * Math.min(1, I * 1.8);
        if (ny === -1) { // every top face gets a faint cool sky-rim, so landing places read even in shadow
          inRect(g, r, (g) => {
            g.strokeStyle = 'rgba(170,190,220,0.35)'; g.lineWidth = 1.2;
            g.beginPath(); g.moveTo(x0 + 3, y0 + 0.8); g.lineTo(x1 - 3, y1 + 0.8); g.stroke();
          });
        }
        if (a < 0.05) continue;
        inRect(g, r, (g) => {
          g.strokeStyle = `rgba(255,214,160,${(0.85 * a).toFixed(3)})`; g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(x0 + (nx === 0 ? 4 : 0) - nx * 1, y0 + (ny === 0 ? 4 : 0) - ny * 1);
          g.lineTo(x1 - (nx === 0 ? 4 : 0) - nx * 1, y1 - (ny === 0 ? 4 : 0) - ny * 1); g.stroke();
        });
      }
    }
    // the floor's top edge
    for (let x = 30; x < W - 30; x += 6) {
      const a = Math.min(1, lightAt(x, 856) * 1.8);
      g.strokeStyle = `rgba(255,214,160,${(0.5 * a).toFixed(3)})`; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, 860.5); g.lineTo(x + 6, 860.5); g.stroke();
    }
  }

  function fgLayer(scale) {
    const L = layer(scale), g = L.g;
    g.fillStyle = '#05070a'; g.strokeStyle = '#05070a'; g.lineCap = 'round';
    // ferns in the bottom corners
    const fern = (x, y, ang, len, k) => {
      g.save(); g.translate(x, y); g.rotate(ang);
      g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.25, -len * 0.55, len * 0.05, -len); g.stroke();
      for (let t = 0.12; t < 0.95; t += 0.09) {
        const px = len * 0.25 * 2 * t * (1 - t) + len * 0.05 * t * t, py = -len * t;
        const ll = len * 0.28 * (1 - t * 0.8);
        for (const sd of [-1, 1]) {
          g.beginPath(); g.ellipse(px + sd * ll * 0.5, py - ll * 0.12, ll * 0.5, ll * 0.14, sd * 0.35 - 0.2, 0, Math.PI * 2); g.fill();
        }
      }
      g.restore();
    };
    fern(-10, H + 20, 0.25, 130, 1); fern(30, H + 26, 0.55, 100, 2); fern(-30, H - 30, 0.05, 90, 3);
    fern(W + 10, H + 20, -0.3, 135, 4); fern(W - 26, H + 24, -0.6, 95, 5);
    // roots hanging into the top corners
    for (const [x, dir] of [[-M, 1], [W + M, -1]]) {
      g.beginPath(); g.moveTo(x, -M);
      g.quadraticCurveTo(x + dir * 90, -10, x + dir * 60, 60); g.quadraticCurveTo(x + dir * 40, 20, x, 70); g.closePath(); g.fill();
      for (let k = 0; k < 4; k++) {
        g.lineWidth = 2 + k * 0.4; g.beginPath(); g.moveTo(x + dir * (30 + k * 14), 0);
        g.quadraticCurveTo(x + dir * (40 + k * 16), 50 + k * 20, x + dir * (26 + k * 12), 90 + k * 26); g.stroke();
      }
    }
    return L;
  }

  // All static layers for a scale. Each canvas covers the room plus margin M on every side.
  function build(scale) {
    const lc = lightCanvas();
    const far = light(farLayer(scale), lc, 0.55, 'rgb(52,58,78)');
    const mid = light(midLayer(scale), lc, 0.7, 'rgb(60,66,86)');
    const roomL = roomLayer(scale);
    const room = light(roomL, lc, 0.72, 'rgb(96,102,122)');
    const rg = room.getContext('2d');
    rg.setTransform(scale, 0, 0, scale, M * scale, M * scale);
    rims(rg);
    const fg = fgLayer(scale).c;
    return { far, mid, room, fg, M };
  }

  const API = { build, lightAt, bake, PALETTE: P, M };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BlobWorld = API;
})(typeof self !== 'undefined' ? self : this);
