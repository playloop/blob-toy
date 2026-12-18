// BlobToy: the world's picture, direction B, "the root grotto" (approved mock: mock/look-directions.html, B).
// Cool limestone, tree roots and pale fungus, lit by daylight through a crack in the roof. Built once per view
// (scale and margins); never reads or changes the sim state. Everything that moves (the swaying roots, the beam's
// shimmer, the mist, the motes, the stream) is drawn by render.js each frame from the clock, so a shot of any
// moment is repeatable.
//
// LIGHT. One source: the crack in the roof (SIM.LANTERN), treated as a disc of radius 22 (an area light).
//   - Falloff I = GAIN / (1 + (d / D0)^2), capped at CAP, coloured COL over a cool ambient AMB.
//   - Soft shadows: every piece's shadow volume (its edges extruded away from each of 28 golden-angle samples on
//     the 60-unit crack) is averaged and fades along its length, so the penumbra widens with distance from the piece.
//   - Every layer is painted as albedo (its colour fully lit) and multiplied by the light, so light never adds
//     brightness that is not there.
//   - lightAt(x, y) is the same light with visibility from a baked grid (segment against every oriented
//     rectangle), for the blob, the motes and the swaying roots.
// TEXTURE. Painted, not flat: each material gets brush strokes along its grain, then a two-octave value-noise
// grain (dark and light speckle) laid over only the pixels already painted (source-atop).
(function (root) {
  'use strict';

  const SIM = typeof require === 'function' ? require('./sim.js') : root.BlobSim;
  const { W, H, RECTS, LANTERN } = SIM;

  const LIGHT = { x: LANTERN.x, y: LANTERN.y, r: 22, col: [214, 230, 255], amb: [38, 46, 64], D0: 340, gain: 1.5, cap: 0.9, shadow: 0.85 };
  const PIECES = RECTS.slice(4);
  const OUTSIDE = '#0a0d12';

  // ---------- small deterministic helpers ----------
  function hash(i) { let x = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
  function hex(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  function rgb(a, al) { const v = a.map((x) => Math.max(0, Math.min(255, Math.round(x)))).join(','); return al == null ? `rgb(${v})` : `rgba(${v},${al})`; }
  function wave(x, seed, amp, len) { return amp * (Math.sin(x / len + seed) * 0.6 + Math.sin(x / (len * 0.43) + seed * 2.1) * 0.3 + Math.sin(x / (len * 0.19) + seed * 3.7) * 0.1); }
  function inRect(g, r, fn) { g.save(); g.translate(r.cx, r.cy); g.rotate(r.ang); fn(g, r); g.restore(); }
  function corners(r) {
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ x: r.cx + u * r.hw * r.c - v * r.hh * r.s, y: r.cy + u * r.hw * r.s + v * r.hh * r.c }));
  }
  function intensity(x, y) { const d = Math.hypot(x - LIGHT.x, y - LIGHT.y); return Math.min(LIGHT.cap, LIGHT.gain / (1 + (d / LIGHT.D0) ** 2)); }

  // ---------- visibility grid for lightAt ----------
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
  const GM = 40, CELL = 6, NS = 8;
  const GW = Math.ceil((W + 2 * GM) / CELL), GH = Math.ceil((H + 2 * GM) / CELL);
  let grid = null;
  function bake() {
    if (grid) return grid;
    grid = new Float32Array(GW * GH);
    const samples = [];
    for (let k = 0; k < NS; k++) { const a = k * 2.39996, rr = LIGHT.r * Math.sqrt((k + 0.5) / NS); samples.push([LIGHT.x + Math.cos(a) * rr, LIGHT.y + Math.sin(a) * rr]); }
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = i * CELL - GM + CELL / 2, y = j * CELL - GM + CELL / 2;
      const own = PIECES.filter((r) => !SIM.insideRect(x, y, r));
      let vis = 0;
      for (const [sx, sy] of samples) { let hit = false; for (const r of own) if (segHitsRect(sx, sy, x, y, r)) { hit = true; break; } if (!hit) vis++; }
      grid[j * GW + i] = vis / NS;
    }
    return grid;
  }
  function visAt(x, y) {
    const b = bake();
    const fx = Math.max(0, Math.min(GW - 1.001, (x + GM) / CELL - 0.5)), fy = Math.max(0, Math.min(GH - 1.001, (y + GM) / CELL - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = b[j * GW + i], c = b[j * GW + i + 1], d = b[(j + 1) * GW + i], e = b[(j + 1) * GW + i + 1];
    return (a * (1 - u) + c * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  }
  // light at a world point, 0..CAP, with soft shadows
  function lightAt(x, y) { return intensity(x, y) * (1 - LIGHT.shadow * (1 - visAt(x, y))); }
  // an albedo colour as lit at a world point (what applyLight does to a pixel)
  function litColour(alb, x, y, alpha, minK = 0) {
    const k = Math.max(minK, lightAt(x, y)), a = hex(alb);
    return rgb(a.map((v, i) => v * Math.min(1, (LIGHT.amb[i] + LIGHT.col[i] * k) / 255)), alpha);
  }

  // ---------- the frame: world units -> pixels, with margins around the room ----------
  function frame(scale, mx, my) {
    const w = Math.ceil((W + 2 * mx) * scale), h = Math.ceil((H + 2 * my) * scale);
    const make = () => {
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d'); g.setTransform(scale, 0, 0, scale, mx * scale, my * scale);
      return [c, g];
    };
    const px = (g) => g.setTransform(1, 0, 0, 1, 0, 0);
    const wd = (g) => g.setTransform(scale, 0, 0, scale, mx * scale, my * scale);
    const outside = (g) => g.rect(-mx - 10, -my - 10, W + 2 * mx + 20, H + 2 * my + 20);
    return { scale, mx, my, w, h, make, px, wd, outside };
  }
  function roomHole(g) { g.rect(24, 24, 552, 836); }

  // ---------- light layers ----------
  function shadowCanvas(F, colour) {
    // area light: samples over the whole crack (SHADOW_R), so the penumbra widens with distance from the piece
    // the way a real one does (width ~ crack size x receiver distance / occluder distance), sharp at the contact
    const [c, g] = F.make(), [t, tg] = F.make(), n = 28;
    for (let i = 0; i < n; i++) {
      const ang = i * 2.39996, rr = SHADOW_R * Math.sqrt((i + 0.5) / n);
      const lx = LIGHT.x + Math.cos(ang) * rr, ly = LIGHT.y + Math.sin(ang) * rr;
      F.px(tg); tg.clearRect(0, 0, F.w, F.h); F.wd(tg);
      for (const r of PIECES) {
        const P = corners(r);
        // the shadow fades along its length (fill light from the cave walls reaches into it): full at the piece,
        // SHADOW_FAR of that at SHADOW_LEN units beyond it
        const dx = r.cx - lx, dy = r.cy - ly, dl = Math.hypot(dx, dy) || 1;
        const fade = tg.createLinearGradient(r.cx, r.cy, r.cx + (dx / dl) * SHADOW_LEN, r.cy + (dy / dl) * SHADOW_LEN);
        fade.addColorStop(0, rgb(colour)); fade.addColorStop(1, rgb(colour, SHADOW_FAR));
        tg.fillStyle = fade;
        for (let j = 0; j < 4; j++) {
          const a = P[j], b = P[(j + 1) % 4];
          tg.beginPath(); tg.moveTo(a.x, a.y); tg.lineTo(b.x, b.y);
          tg.lineTo(b.x + (b.x - lx) * 40, b.y + (b.y - ly) * 40); tg.lineTo(a.x + (a.x - lx) * 40, a.y + (a.y - ly) * 40);
          tg.closePath(); tg.fill();
        }
      }
      F.px(g); g.globalAlpha = 1 / n; g.drawImage(t, 0, 0);
    }
    const [b, bg] = F.make(); F.px(bg); bg.filter = `blur(${(3 * F.scale).toFixed(1)}px)`; bg.drawImage(c, 0, 0);
    return b;
  }
  function lightCanvas(F, withShadows) {
    const [c, g] = F.make();
    g.fillStyle = rgb(LIGHT.amb); g.fillRect(-F.mx - 10, -F.my - 10, W + 2 * F.mx + 20, H + 2 * F.my + 20);
    g.globalCompositeOperation = 'lighter';
    const maxD = 1600, gr = g.createRadialGradient(LIGHT.x, LIGHT.y, 0, LIGHT.x, LIGHT.y, maxD);
    for (let i = 0; i <= 28; i++) { const d = (i / 28) * maxD; gr.addColorStop(i / 28, rgb(LIGHT.col.map((v) => v * Math.min(LIGHT.cap, LIGHT.gain / (1 + (d / LIGHT.D0) ** 2))))); }
    g.fillStyle = gr; g.fillRect(-F.mx - 10, -F.my - 10, W + 2 * F.mx + 20, H + 2 * F.my + 20);
    g.globalCompositeOperation = 'source-over';
    if (withShadows) { F.px(g); g.globalAlpha = LIGHT.shadow; g.drawImage(shadowCanvas(F, LIGHT.amb), 0, 0); g.globalAlpha = 1; }
    return c;
  }
  function applyLight(F, albedo, light) {
    const [c, g] = F.make(); F.px(g);
    g.drawImage(albedo, 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(light, 0, 0);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(albedo, 0, 0);
    g.globalCompositeOperation = 'source-over';
    return c;
  }

  // ---------- painted texture ----------
  // A periodic two-octave value noise tile (lattice wraps at the tile edge), as dark and light speckle.
  const tiles = {};
  function noiseTiles(seed) {
    if (tiles[seed]) return tiles[seed];
    const S = 96, mk = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(S, S) : Object.assign(document.createElement('canvas'), { width: S, height: S }));
    const lat = (n, i, j) => hash(seed * 7919 + ((i % n) + n) % n * 131 + ((j % n) + n) % n * 977);
    const val = (n, x, y) => {
      const fx = (x / S) * n, fy = (y / S) * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      return (lat(n, i, j) * (1 - su) + lat(n, i + 1, j) * su) * (1 - sv) + (lat(n, i, j + 1) * (1 - su) + lat(n, i + 1, j + 1) * su) * sv;
    };
    const dark = mk(), light = mk(), dg = dark.getContext('2d'), lg = light.getContext('2d');
    const di = dg.createImageData(S, S), li = lg.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = val(6, x, y) * 0.6 + val(16, x, y) * 0.4;
      const k = (y * S + x) * 4;
      di.data[k + 3] = Math.max(0, (n - 0.52) * 2.2) * 255;
      li.data[k] = li.data[k + 1] = li.data[k + 2] = 255; li.data[k + 3] = Math.max(0, (0.46 - n) * 2.2) * 255;
    }
    dg.putImageData(di, 0, 0); lg.putImageData(li, 0, 0);
    return (tiles[seed] = { dark, light });
  }
  // grain over what is already painted on a canvas; `size` is the tile's size in world units
  function grain(F, c, seed, strength, size) {
    const g = c.getContext('2d'), t = noiseTiles(seed);
    F.px(g); g.globalCompositeOperation = 'source-atop';
    for (const [img, a] of [[t.dark, strength], [t.light, strength * 0.55]]) {
      const p = g.createPattern(img, 'repeat');
      const k = (size / 96) * F.scale;
      p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      g.globalAlpha = a; g.fillStyle = p; g.fillRect(0, 0, F.w, F.h);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; F.wd(g);
  }
  // brush strokes along a direction, inside the current clip
  function strokes(g, x0, y0, x1, y1, seed, n, cols, ang, len, width) {
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = x0 + hash(seed + i * 3) * (x1 - x0), y = y0 + hash(seed + i * 5 + 1) * (y1 - y0);
      const a = ang + (hash(seed + i * 7) - 0.5) * 0.5, l = len * (0.5 + hash(seed + i * 11));
      g.strokeStyle = cols[i % cols.length]; g.lineWidth = width * (0.5 + hash(seed + i * 13));
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (hash(i) - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (hash(i + 1) - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  }
  function strata(g, x0, x1, y0, y1, seed, cols, band, amp) {
    let y = y0, k = 0;
    while (y < y1 + band) {
      g.fillStyle = cols[k % cols.length];
      g.beginPath(); g.moveTo(x0, y1 + 200);
      for (let x = x0; x <= x1; x += 6) g.lineTo(x, y + wave(x, seed + k * 1.7, amp, 70));
      g.lineTo(x1, y1 + 200); g.closePath(); g.fill();
      y += band * (0.7 + hash(seed + k) * 0.6); k++;
    }
  }

  // ---------- the back plane: limestone, flowstone, the far chamber, life on the floor ----------
  function back(F, g) {
    const X0 = -F.mx - 10, X1 = W + F.mx + 10;
    strata(g, X0, X1, -F.my, H + F.my, 7, ['#7d8ba0', '#73829a', '#8794a8', '#6c7a90'], 90, 24);
    // painted: long soft strokes along the bedding, a little warmer and cooler than the stone
    g.save(); g.beginPath(); roomHole(g); g.clip();
    strokes(g, 24, 24, 576, 860, 101, 360, ['rgba(150,162,184,0.07)', 'rgba(70,82,104,0.09)', 'rgba(140,132,146,0.05)'], 0.05, 46, 5);
    g.restore();
    // flowstone drapes from the roof
    for (let i = 0; i < 16; i++) {
      const x = 20 + i * 37 + hash(i) * 14, len = 40 + hash(i + 7) * 120, w = 10 + hash(i + 3) * 16;
      g.fillStyle = i % 2 ? '#8996aa' : '#7a879c';
      g.beginPath(); g.moveTo(x - w, 0); g.quadraticCurveTo(x - w * 0.3, len * 0.6, x, len); g.quadraticCurveTo(x + w * 0.3, len * 0.6, x + w, 0); g.closePath(); g.fill();
    }
    // the far chamber behind: a ragged opening, misty and paler (farther is closer to the fog)
    g.fillStyle = '#909fb6'; g.beginPath(); g.moveTo(170, 780);
    for (let k = 0; k <= 14; k++) { const a = Math.PI + (k / 14) * Math.PI; g.lineTo(255 + Math.cos(a) * (90 + hash(k) * 26), 690 + Math.sin(a) * (130 + hash(k + 5) * 30)); }
    g.lineTo(340, 780); g.closePath(); g.fill();
    g.fillStyle = '#a3b0c4'; g.beginPath(); g.moveTo(200, 780); g.quadraticCurveTo(255, 600, 310, 780); g.closePath(); g.fill();
    // stalagmites rising off the floor
    const mite = (x, h, w, c) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(x - w, 860); g.quadraticCurveTo(x - w * 0.3, 860 - h * 0.5, x - 2, 860 - h);
      g.quadraticCurveTo(x + 3, 860 - h - 4, x + 4, 860 - h + 6); g.quadraticCurveTo(x + w * 0.35, 860 - h * 0.45, x + w, 860); g.closePath(); g.fill();
      g.save(); g.clip(); strokes(g, x - w, 860 - h, x + w, 860, x * 3, 14, ['rgba(190,200,215,0.25)', 'rgba(60,70,90,0.2)'], -Math.PI / 2, h * 0.5, 2); g.restore();
    };
    mite(64, 130, 30, '#8c99ae'); mite(104, 80, 22, '#97a3b6'); mite(170, 54, 18, '#8c99ae'); mite(560, 150, 34, '#8794a8'); mite(526, 70, 20, '#97a3b6'); mite(402, 46, 16, '#8c99ae');
    // a still pool on the floor, catching the light
    g.fillStyle = '#9fb1ca'; g.beginPath(); g.ellipse(330, 858, 70, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d8e3f4'; g.fillRect(300, 856, 30, 1.6); g.fillRect(346, 857, 20, 1.2);
    // grey-blue fern fronds and pale mushrooms at the back
    g.strokeStyle = '#5d6b80'; g.fillStyle = '#5d6b80'; g.lineWidth = 2;
    for (const [x0, dir, len] of [[210, 1, 60], [214, -1, 52], [470, -1, 56], [466, 1, 44]]) {
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + dir * (0.25 + k * 0.28), ex = x0 + Math.cos(a) * len * (1 - k * 0.12), ey = 858 + Math.sin(a) * len * (1 - k * 0.12);
        g.beginPath(); g.moveTo(x0, 858); g.quadraticCurveTo((x0 + ex) / 2 - dir * 8, (858 + ey) / 2 - 6, ex, ey); g.stroke();
        for (let j = 1; j < 7; j++) { const t = j / 7; g.beginPath(); g.ellipse(x0 + (ex - x0) * t, 858 + (ey - 858) * t, 5 * (1 - t) + 1.5, 1.6, a + 1.2, 0, Math.PI * 2); g.fill(); }
      }
    }
    for (const [x, h, w] of [[250, 20, 11], [262, 14, 8], [440, 18, 10]]) { g.fillStyle = '#d9d0c2'; g.fillRect(x - 2, 858 - h, 4, h); g.beginPath(); g.ellipse(x, 858 - h, w, w * 0.55, 0, Math.PI, 0); g.fill(); }
  }

  // ---------- the pieces and the frame rock ----------
  const INK = 'rgba(40,34,40,0.8)';
  const SHADOW_LEN = 520, SHADOW_FAR = 0.2, SHADOW_R = 60;
  function surfaces(F, g) {
    g.fillStyle = '#56627a'; g.beginPath(); F.outside(g); roomHole(g); g.fill('evenodd');
    g.save(); g.beginPath(); F.outside(g); roomHole(g); g.clip('evenodd');
    strata(g, -F.mx - 10, W + F.mx + 10, -F.my, H + F.my, 21, ['#5b6880', '#525e75', '#64718a'], 52, 14);
    strokes(g, -F.mx, -F.my, W + F.mx, H + F.my, 211, Math.round((W + 2 * F.mx) * (H + 2 * F.my) / 900), ['rgba(130,142,166,0.07)', 'rgba(40,48,64,0.08)'], 0.08, 40, 5);
    // the crack of daylight in the roof
    g.fillStyle = '#e8eefb'; g.beginPath(); g.moveTo(358, 0); g.lineTo(364, 24); g.lineTo(384, 24); g.lineTo(388, 0); g.closePath(); g.fill();
    g.restore();
    // floor: a limestone ledge with a lit lip, bedding lines, a few roots lying across it and pebbles
    g.fillStyle = '#76839a'; g.fillRect(24, 860, 552, 14);
    g.fillStyle = '#65718a'; g.fillRect(24, 867, 552, 7);
    g.save(); g.beginPath(); g.rect(24, 860, 552, 14); g.clip();
    strokes(g, 24, 861, 576, 873, 401, 90, ['rgba(160,172,192,0.18)', 'rgba(50,60,80,0.2)'], 0, 26, 1.4);
    g.restore();
    g.fillStyle = '#a7b2c3'; g.fillRect(24, 860, 552, 1.6);
    g.strokeStyle = '#6a5653'; g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const x = 40 + i * 62 + hash(i + 90) * 30, l = 26 + hash(i + 91) * 40;
      g.lineWidth = 2.2 + hash(i + 92) * 1.4;
      g.beginPath(); g.moveTo(x, 860.5); g.quadraticCurveTo(x + l * 0.5, 858.6 - hash(i) * 1.5, x + l, 861); g.stroke();
    }
    for (let i = 0; i < 30; i++) { g.fillStyle = hash(i) < 0.5 ? '#8f9bb0' : '#7d899e'; g.beginPath(); g.ellipse(30 + hash(i + 50) * 540, 860, 3 + hash(i) * 4, 2 + hash(i + 1) * 2, 0, Math.PI, 0); g.fill(); }
    // the inner faces of the walls and the roof: a lit lip, so the blob reads as pressed against stone
    g.fillStyle = '#76839a'; g.fillRect(20, 24, 4, 836); g.fillRect(576, 24, 4, 836); g.fillRect(24, 20, 552, 4);
    g.fillStyle = '#a7b2c3'; g.fillRect(24, 24, 1.3, 836); g.fillRect(574.7, 24, 1.3, 836); g.fillRect(24, 24, 552, 1.3);
    // 4: a bracket fungus growing from the left wall: a half disc with growth rings
    inRect(g, RECTS[4], (g, r) => {
      g.beginPath(); g.moveTo(-r.hw - 2, -r.hh); g.lineTo(r.hw - 10, -r.hh); g.quadraticCurveTo(r.hw + 2, -r.hh, r.hw, -r.hh + 8);
      g.bezierCurveTo(r.hw * 0.7, r.hh + 8, -r.hw * 0.5, r.hh + 10, -r.hw - 2, r.hh + 4); g.closePath();
      g.fillStyle = '#c4bba9'; g.fill();
      g.save(); g.clip();
      g.strokeStyle = 'rgba(150,120,100,0.45)'; g.lineWidth = 1;
      for (let k = 1; k < 5; k++) { g.beginPath(); g.ellipse(-r.hw, -r.hh, r.hw * 2 - k * 22, r.hh * 2 + 6 - k * 4, 0, 0, Math.PI / 2); g.stroke(); }
      strokes(g, -r.hw, -r.hh, r.hw, r.hh + 8, 41, 60, ['rgba(255,250,240,0.14)', 'rgba(150,120,100,0.1)'], 0, 10, 1.2);
      g.fillStyle = 'rgba(110,85,80,0.35)'; g.fillRect(-r.hw, r.hh - 2, r.hw * 2, 14);
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
    });
    // 5 and 7: limestone boulders with pale lichen and a root over them
    const boulder = (r, seed) => inRect(g, r, (g) => {
      const hw = r.hw, hh = r.hh;
      g.beginPath(); g.moveTo(-hw + 6, -hh); g.lineTo(hw - 6, -hh); g.lineTo(hw, -hh + 7); g.lineTo(hw - 2, hh * 0.5);
      g.lineTo(hw - 12, hh + 1); g.lineTo(hw * 0.2, hh + 1); g.lineTo(-hw * 0.4, hh - 1); g.lineTo(-hw + 6, hh + 1); g.lineTo(-hw, hh * 0.3); g.lineTo(-hw, -hh + 7); g.closePath();
      g.fillStyle = '#8c96a7'; g.fill();
      g.save(); g.clip();
      strokes(g, -hw, -hh, hw, hh, seed * 17, 70, ['rgba(200,210,224,0.16)', 'rgba(80,90,110,0.14)', 'rgba(150,140,150,0.1)'], 0.1, 22, 3);
      g.fillStyle = '#a7b0bd'; g.fillRect(-hw, -hh, hw * 2, 5);
      g.fillStyle = 'rgba(60,70,90,0.3)'; g.beginPath(); g.moveTo(-hw * 0.1, -hh + 5); g.lineTo(hw * 0.25, hh + 2); g.lineTo(-hw * 0.5, hh + 2); g.closePath(); g.fill();
      g.fillStyle = 'rgba(60,70,90,0.25)'; g.fillRect(-hw, hh * 0.35, hw * 2, hh);
      for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(214,200,150,0.75)'; g.beginPath(); g.arc(-hw * 0.8 + hash(seed + k) * hw * 1.6, -hh + 2 + hash(seed + k * 5) * 6, 1.5 + hash(k + seed) * 2.5, 0, Math.PI * 2); g.fill(); }
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
      g.strokeStyle = '#6a5653'; g.lineWidth = 3.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-hw * 0.3, -hh - 1); g.bezierCurveTo(-hw * 0.1, -hh + 6, hw * 0.2, hh * 0.2, hw * 0.1, hh + 18); g.stroke();
      g.strokeStyle = 'rgba(160,140,130,0.5)'; g.lineWidth = 1; g.stroke();
    });
    boulder(RECTS[5], 5); boulder(RECTS[7], 7);
    // 6: a fallen branch, bark and a broken end
    inRect(g, RECTS[6], (g, r) => {
      g.fillStyle = '#7d6a62'; g.beginPath(); g.moveTo(-r.hw, -r.hh + 2); g.lineTo(r.hw - 4, -r.hh); g.lineTo(r.hw + 4, -r.hh + 6); g.lineTo(r.hw - 2, -2); g.lineTo(r.hw + 3, r.hh - 3); g.lineTo(r.hw - 6, r.hh); g.lineTo(-r.hw, r.hh - 1); g.quadraticCurveTo(-r.hw - 6, 0, -r.hw, -r.hh + 2); g.closePath(); g.fill();
      g.save(); g.clip();
      strokes(g, -r.hw, -r.hh, r.hw, r.hh, 61, 60, ['rgba(160,140,128,0.2)', 'rgba(50,38,36,0.18)'], 0, 30, 1.6);
      g.fillStyle = '#a08a7c'; g.fillRect(-r.hw, -r.hh, r.hw * 2, 4);
      g.strokeStyle = 'rgba(40,30,30,0.45)'; g.lineWidth = 1.1;
      for (let k = 0; k < 9; k++) { const x = -r.hw + 8 + k * 20; g.beginPath(); g.moveTo(x, -r.hh + 4); g.quadraticCurveTo(x + 6, 0, x + 2, r.hh); g.stroke(); }
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
      g.strokeStyle = '#7d6a62'; g.lineWidth = 3; g.beginPath(); g.moveTo(-20, -r.hh); g.quadraticCurveTo(-26, -r.hh - 14, -38, -r.hh - 20); g.stroke();
    });
    // 8: a root bridge, hung from the roof by two root strands
    g.strokeStyle = '#6a5653'; g.lineWidth = 3; g.lineCap = 'round';
    for (const x of [126, 286]) { g.beginPath(); g.moveTo(x - 10, 24); g.bezierCurveTo(x + 8, 90, x - 10, 170, x, 240); g.stroke(); }
    inRect(g, RECTS[8], (g, r) => {
      g.fillStyle = '#6f5b57'; g.beginPath(); g.moveTo(-r.hw - 4, -r.hh + 2); g.bezierCurveTo(-30, -r.hh - 2, 30, -r.hh - 1, r.hw + 4, -r.hh + 2);
      g.lineTo(r.hw, r.hh); g.bezierCurveTo(30, r.hh + 3, -30, r.hh + 4, -r.hw, r.hh); g.closePath(); g.fill();
      g.save(); g.clip(); strokes(g, -r.hw, -r.hh, r.hw, r.hh, 81, 50, ['rgba(160,140,132,0.18)', 'rgba(40,30,30,0.18)'], 0, 34, 1.4);
      g.fillStyle = '#93807a'; g.fillRect(-r.hw - 4, -r.hh - 2, r.hw * 2 + 8, 4);
      g.strokeStyle = 'rgba(30,24,24,0.5)'; g.lineWidth = 1.2; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(-r.hw, -r.hh + 6 + k * 5); g.bezierCurveTo(-20, -r.hh + 2 + k * 6, 30, -r.hh + 10 + k * 4, r.hw, -r.hh + 5 + k * 5); g.stroke(); }
      g.restore(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
    });
    // 9/10: a big pale mushroom, a hanging skirt on the stem, gills under the cap
    inRect(g, RECTS[10], (g, r) => {
      g.fillStyle = '#bdb3a4'; g.beginPath(); g.moveTo(-r.hw + 5, -r.hh); g.lineTo(r.hw - 5, -r.hh); g.quadraticCurveTo(r.hw - 2, r.hh * 0.6, r.hw + 10, r.hh); g.lineTo(-r.hw - 10, r.hh); g.quadraticCurveTo(-r.hw + 2, r.hh * 0.6, -r.hw + 5, -r.hh); g.closePath(); g.fill();
      g.save(); g.clip(); strokes(g, -r.hw - 10, -r.hh, r.hw + 10, r.hh, 101, 30, ['rgba(255,250,240,0.14)', 'rgba(140,120,110,0.1)'], Math.PI / 2, 20, 1.2); g.restore();
      g.fillStyle = 'rgba(80,70,80,0.3)'; g.fillRect(r.hw * 0.2, -r.hh, r.hw, r.hh * 2);
      g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
      g.fillStyle = '#c4baa9'; g.beginPath(); g.moveTo(-r.hw - 1, -r.hh + 10); g.lineTo(r.hw + 1, -r.hh + 10);
      g.quadraticCurveTo(r.hw + 9, -r.hh + 20, r.hw + 7, -r.hh + 28);
      for (let k = 0; k <= 6; k++) { const x = r.hw + 7 - k * ((r.hw * 2 + 14) / 6); g.lineTo(x + 2, -r.hh + 24 + (k % 2) * 4); }
      g.quadraticCurveTo(-r.hw - 9, -r.hh + 20, -r.hw - 1, -r.hh + 10); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(120,100,95,0.5)'; g.lineWidth = 0.8; g.stroke();
    });
    inRect(g, RECTS[9], (g, r) => {
      g.beginPath(); g.moveTo(-r.hw + 10, -r.hh); g.lineTo(r.hw - 10, -r.hh); g.bezierCurveTo(r.hw + 6, -r.hh, r.hw + 8, r.hh + 6, r.hw - 2, r.hh + 8);
      g.quadraticCurveTo(0, r.hh + 1, -r.hw + 2, r.hh + 8); g.bezierCurveTo(-r.hw - 8, r.hh + 6, -r.hw - 6, -r.hh, -r.hw + 10, -r.hh); g.closePath();
      g.fillStyle = '#cfc6b8'; g.fill();
      g.save(); g.clip();
      strokes(g, -r.hw - 8, -r.hh, r.hw + 8, r.hh + 8, 91, 40, ['rgba(255,252,246,0.16)', 'rgba(170,150,135,0.12)'], 0.05, 18, 1.4);
      g.fillStyle = '#dcd5ca'; g.fillRect(-r.hw, -r.hh, r.hw * 2, 4);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(190,170,150,0.7)'; g.beginPath(); g.ellipse(-r.hw + 14 + k * 22 + hash(k) * 6, -r.hh + 9 + hash(k + 2) * 4, 4, 2.5, 0, 0, Math.PI * 2); g.fill(); }
      g.restore(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
      g.strokeStyle = 'rgba(140,115,110,0.8)'; g.lineWidth = 1;
      for (let x = -r.hw + 6; x <= r.hw - 6; x += 5) { g.beginPath(); g.moveTo(x, r.hh + 6); g.lineTo(x * 0.25, r.hh + 2); g.stroke(); }
    });
  }

  // cool rims along every face that looks at the light
  function rims(g) {
    for (const r of PIECES) {
      const P = corners(r);
      for (let j = 0; j < 4; j++) {
        const a = P[j], b = P[(j + 1) % 4], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const nx = b.y - a.y, ny = -(b.x - a.x), nl = Math.hypot(nx, ny);
        const lx = LIGHT.x - mx, ly = LIGHT.y - my, ll = Math.hypot(lx, ly);
        const facing = (nx * lx + ny * ly) / (nl * ll);
        if (facing <= 0.1) continue;
        const k = facing * 0.55;
        const gr = g.createLinearGradient(a.x, a.y, b.x, b.y);
        gr.addColorStop(0, rgb([236, 244, 255], k * lightAt(a.x, a.y))); gr.addColorStop(1, rgb([236, 244, 255], k * lightAt(b.x, b.y)));
        g.strokeStyle = gr; g.lineWidth = 1.6; g.lineCap = 'round';
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
    }
  }

  // ---------- below the floor: roots through the rock into a dark stream (the water itself moves: render.js) ----------
  const WATER_Y = 990;
  function below(F, g) {
    g.save(); g.beginPath(); g.rect(-F.mx - 10, 874, W + 2 * F.mx + 20, F.my + 40); g.clip();
    g.fillStyle = '#232c3d'; g.fillRect(-F.mx - 10, 874, W + 2 * F.mx + 20, F.my + 40);
    strokes(g, -F.mx, 880, W + F.mx, WATER_Y, 301, 160, ['rgba(70,82,104,0.25)', 'rgba(20,26,38,0.3)'], 0.06, 40, 4);
    g.fillStyle = '#2a3344'; g.beginPath(); g.moveTo(-F.mx - 10, 874); for (let x = -F.mx - 10; x <= W + F.mx + 10; x += 10) g.lineTo(x, 900 + wave(x, 4, 10, 40)); g.lineTo(W + F.mx + 10, 874); g.closePath(); g.fill();
    g.strokeStyle = '#3b3036'; g.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      let x = 50 + i * 85 + hash(i + 70) * 30, y = 890, w = 5;
      for (let k = 0; k < 4; k++) { const nx = x + (hash(i * 9 + k) - 0.5) * 22, ny = y + 22 + hash(k + i) * 18; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; w *= 0.7; }
    }
    const water = g.createLinearGradient(0, WATER_Y, 0, WATER_Y + 120); water.addColorStop(0, '#1f2a3c'); water.addColorStop(1, '#0d121b');
    g.fillStyle = water; g.fillRect(-F.mx - 10, WATER_Y, W + 2 * F.mx + 20, F.my + 40);
    for (let i = -2; i < 9; i++) { g.fillStyle = '#323c4e'; g.beginPath(); g.ellipse(40 + i * 110 + hash(i + 9) * 40, WATER_Y + 2, 16 + hash(i + 3) * 12, 6, 0, Math.PI, 0); g.fill(); }
    g.restore();
  }

  // ---------- shade: everything outside the room falls into shadow, the corners vignette ----------
  function shade(F, g) {
    g.fillStyle = rgb(hex(OUTSIDE), 0.7); g.beginPath(); F.outside(g); g.rect(24, 24, 552, 850); g.fill('evenodd');
    const lowDim = g.createLinearGradient(0, 874, 0, 1100); lowDim.addColorStop(0, rgb(hex(OUTSIDE), 0.05)); lowDim.addColorStop(1, rgb(hex(OUTSIDE), 0.4));
    g.fillStyle = lowDim; g.fillRect(-F.mx - 10, 874, W + 2 * F.mx + 20, F.my + 40);
    const v = g.createRadialGradient(300, 560, 300, 300, 560, 820); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, rgb(hex(OUTSIDE), 0.6));
    g.fillStyle = v; g.fillRect(-F.mx - 10, -F.my - 10, W + 2 * F.mx + 20, H + 2 * F.my + 20);
  }

  // ---------- the light beam through the air, cut where the pieces block it ----------
  function beam(F) {
    const [c, g] = F.make(), len = 900, spread = 170;
    const gr = g.createLinearGradient(LIGHT.x, LIGHT.y, LIGHT.x, LIGHT.y + len);
    gr.addColorStop(0, rgb([220, 232, 255], 0.22)); gr.addColorStop(1, rgb([220, 232, 255], 0));
    g.fillStyle = gr; g.beginPath(); g.moveTo(LIGHT.x - LIGHT.r, LIGHT.y); g.lineTo(LIGHT.x + LIGHT.r, LIGHT.y);
    g.lineTo(LIGHT.x + spread, LIGHT.y + len); g.lineTo(LIGHT.x - spread, LIGHT.y + len); g.closePath(); g.fill();
    F.px(g); g.globalCompositeOperation = 'destination-out'; g.drawImage(shadowCanvas(F, [10, 11, 14]), 0, 0);
    const [b, bg] = F.make(); F.px(bg); bg.filter = `blur(${(6 * F.scale).toFixed(0)}px)`; bg.drawImage(c, 0, 0);
    return b;
  }

  // ---------- the foreground: ferns at the front corners (the hanging roots sway: render.js) ----------
  function fg(F, g) {
    g.fillStyle = '#06080b'; g.strokeStyle = '#06080b'; g.lineCap = 'round';
    const fern = (x, y, dir, s) => {
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + dir * (0.2 + k * 0.22), len = s * (1 - k * 0.08);
        g.lineWidth = 3; g.beginPath(); g.moveTo(x, y);
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        g.quadraticCurveTo(x + Math.cos(a - dir * 0.3) * len * 0.6, y + Math.sin(a - dir * 0.3) * len * 0.6, ex, ey); g.stroke();
        for (let j = 1; j < 9; j++) { const t = j / 9, qx = x + (ex - x) * t, qy = y + (ey - y) * t; g.beginPath(); g.ellipse(qx, qy, 7 * (1 - t) + 2, 2, a + 1.2, 0, Math.PI * 2); g.fill(); }
      }
    };
    fern(-6, 905, 1, 110); fern(606, 905, -1, 100);
  }

  // ---------- things that sway, as polylines (render.js bends them with the clock) ----------
  // back-wall roots: tapered, hanging from the roof; fg roots: dark, hanging into the frame from above
  const ROOTS_BACK = [70, 180, 470, 530, 250].map((x0, i) => {
    let x = x0, y = 24; const pts = [{ x, y }];
    for (let k = 0; k < 7; k++) { x += (hash(i * 31 + k) - 0.5) * 26; y += 34 + hash(i + k) * 30; pts.push({ x, y }); }
    return { pts, w: 7, alb: '#5b4a47', phase: i * 1.3 };
  });
  function fgRoots(my) {
    const out = [];
    for (let i = 0; i < 7; i++) {
      let x = -10 + i * 18 + (i > 3 ? 470 : 0), y = -my - 10; const pts = [{ x, y }];
      for (let k = 0; k < 7; k++) { x += (hash(i * 7 + k) - 0.5) * 16; y += 30 + hash(i + k * 3) * 30; pts.push({ x, y }); }
      out.push({ pts, w: 6 - i * 0.5, phase: i * 0.9 });
    }
    return out;
  }

  // ---------- build ----------
  // scale: pixels per world unit; mx, my: world units of margin drawn around the room (to fill the view)
  function build(scale, mx = 30, my = 30) {
    const F = frame(scale, Math.max(30, mx), Math.max(30, my));
    const [bA, bg] = F.make(); back(F, bg);
    grain(F, bA, 3, 0.16, 160);
    const [sA, sg] = F.make(); surfaces(F, sg);
    const backL = applyLight(F, bA, lightCanvas(F, true));
    const surfL = applyLight(F, sA, lightCanvas(F, false));
    const sgl = surfL.getContext('2d'); F.wd(sgl); rims(sgl);
    const [bw, bwg] = F.make(); below(F, bwg); grain(F, bw, 9, 0.18, 120);
    const [sh, shg] = F.make(); shade(F, shg);
    const [f, fgg] = F.make(); fg(F, fgg);
    return { back: backL, surf: surfL, below: bw, shade: sh, beam: beam(F), fg: f, mx: F.mx, my: F.my, scale, fgRoots: fgRoots(F.my) };
  }

  const API = { build, lightAt, litColour, intensity, LIGHT, ROOTS_BACK, WATER_Y, OUTSIDE, hash };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BlobWorld = API;
})(typeof self !== 'undefined' ? self : this);
