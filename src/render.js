// BlobToy: the picture. Reads the sim state, never changes it. Canvas 2D, devicePixelRatio aware.
// Light comes from one lantern (SIM.LANTERN): slabs are lit on the faces that see it, the blob's highlight and
// rim sit on the side facing it, and shadows fall away from it. The blob is the only saturated colour.
(function (root) {
  'use strict';

  const SIM = typeof require === 'function' ? require('./sim.js') : root.BlobSim;
  const { W, H, R, RECTS, LANTERN } = SIM;

  const C = {
    deep: '#140f0d', cave: '#1f1714', caveLit: '#33261f', stone: '#3a2c25', stoneDark: '#2a201b',
    stoneLit: '#6b5446', lamp: '#e9c9a0', text: '#efe4d6',
    blob: '#58e39a', blobDeep: '#147a52', blobMid: '#2fb878', blobLight: '#e6fff1', ink: '#0d2a1e',
  };
  const FONT = '600 15px ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif';

  // deterministic speckle for the back wall
  function hash(i) { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

  function rectPath(ctx, r, pad = 0, rad = 5) {
    ctx.save();
    ctx.translate(r.cx, r.cy); ctx.rotate(r.ang);
    ctx.beginPath();
    ctx.roundRect(-r.hw - pad, -r.hh - pad, 2 * (r.hw + pad), 2 * (r.hh + pad), rad);
    ctx.restore();
  }

  // Closed smooth curve through the ring (Catmull-Rom as cubic Beziers)
  function blobPath(ctx, pts, ox = 0, oy = 0) {
    const n = pts.length;
    ctx.beginPath();
    ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      ctx.bezierCurveTo(
        p1.x + (p2.x - p0.x) / 6 + ox, p1.y + (p2.y - p0.y) / 6 + oy,
        p2.x - (p3.x - p1.x) / 6 + ox, p2.y - (p3.y - p1.y) / 6 + oy,
        p2.x + ox, p2.y + oy);
    }
    ctx.closePath();
  }

  function makeRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    let room = null, roomKey = '';

    // The static room, drawn once per canvas size into an offscreen canvas.
    function buildRoom(scale) {
      const c = document.createElement('canvas');
      c.width = Math.round(W * scale); c.height = Math.round(H * scale);
      const g = c.getContext('2d');
      g.scale(scale, scale);
      // back wall: dark, warmer near the lantern
      g.fillStyle = C.cave; g.fillRect(0, 0, W, H);
      const pool = g.createRadialGradient(LANTERN.x, LANTERN.y, 10, LANTERN.x, LANTERN.y, 620);
      pool.addColorStop(0, 'rgba(233,201,160,0.16)'); pool.addColorStop(0.35, 'rgba(233,201,160,0.06)'); pool.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = pool; g.fillRect(0, 0, W, H);
      // rock texture: soft irregular blotches, a few cracks
      for (let i = 0; i < 260; i++) {
        const x = hash(i) * W, y = hash(i + 999) * H, r = 2 + hash(i + 77) * 18;
        g.fillStyle = hash(i + 5) < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(233,201,160,0.015)';
        g.beginPath(); g.ellipse(x, y, r * 1.6, r, hash(i + 3) * 3, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        let x = hash(i + 400) * W, y = hash(i + 500) * H;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += (hash(i * 9 + k) - 0.5) * 40; y += 8 + hash(i * 7 + k + 50) * 22; g.lineTo(x, y); }
        g.stroke();
      }
      // background rock: stalactites off the ceiling and humps on the floor, drawn only (they never collide)
      g.fillStyle = 'rgba(10,7,6,0.45)';
      for (let i = 0; i < 11; i++) {
        const x = 40 + hash(i + 700) * (W - 80), w = 10 + hash(i + 710) * 22, l = 30 + hash(i + 720) * 90;
        g.beginPath(); g.moveTo(x - w, 24); g.quadraticCurveTo(x - w * 0.3, 24 + l * 0.6, x, 24 + l);
        g.quadraticCurveTo(x + w * 0.3, 24 + l * 0.6, x + w, 24); g.closePath(); g.fill();
      }
      for (let i = 0; i < 7; i++) {
        const x = 30 + hash(i + 800) * (W - 60), w = 24 + hash(i + 810) * 50, hgt = 14 + hash(i + 820) * 40;
        g.beginPath(); g.ellipse(x, 860, w, hgt, 0, Math.PI, Math.PI * 2); g.fill();
      }
      // vignette into the corners
      const vig = g.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 0.8);
      vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(8,5,4,0.55)');
      g.fillStyle = vig; g.fillRect(0, 0, W, H);

      // the lantern's chain
      g.strokeStyle = '#4a3a31'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(LANTERN.x, 24); g.lineTo(LANTERN.x, LANTERN.y - 14); g.stroke();

      // slabs: soft contact shadow on the wall behind, body, lit faces
      for (const r of RECTS) {
        g.save(); g.translate(5, 7);
        g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,0.45)';
        rectPath(g, r, 1); g.fill();
        g.restore();
      }
      for (const r of RECTS) {
        const body = g.createLinearGradient(r.cx, r.cy - r.hh - 20, r.cx, r.cy + r.hh + 20);
        body.addColorStop(0, C.stone); body.addColorStop(1, C.stoneDark);
        g.fillStyle = body; rectPath(g, r); g.fill();
        // each face: lit by how much it faces the lantern and how close it is
        g.save(); g.translate(r.cx, r.cy); g.rotate(r.ang);
        const faces = [
          { nx: 0, ny: -1, x0: -r.hw, y0: -r.hh, x1: r.hw, y1: -r.hh },
          { nx: 0, ny: 1, x0: -r.hw, y0: r.hh, x1: r.hw, y1: r.hh },
          { nx: -1, ny: 0, x0: -r.hw, y0: -r.hh, x1: -r.hw, y1: r.hh },
          { nx: 1, ny: 0, x0: r.hw, y0: -r.hh, x1: r.hw, y1: r.hh },
        ];
        for (const f of faces) {
          const wnx = f.nx * r.c - f.ny * r.s, wny = f.nx * r.s + f.ny * r.c;
          const mx = r.cx + ((f.x0 + f.x1) / 2) * r.c - ((f.y0 + f.y1) / 2) * r.s;
          const my = r.cy + ((f.x0 + f.x1) / 2) * r.s + ((f.y0 + f.y1) / 2) * r.c;
          const lx = LANTERN.x - mx, ly = LANTERN.y - my, ld = Math.hypot(lx, ly) || 1;
          const facing = (wnx * lx + wny * ly) / ld;
          const lit = Math.max(0, facing) * Math.max(0.25, 1 - ld / 700);
          if (lit < 0.04) continue;
          g.strokeStyle = `rgba(233,201,160,${(0.15 + 0.55 * lit).toFixed(3)})`;
          g.lineWidth = 2; g.lineCap = 'round';
          const inset = 3;
          g.beginPath();
          g.moveTo(f.x0 - f.nx * 1 + (f.nx === 0 ? inset : 0), f.y0 - f.ny * 1 + (f.ny === 0 ? inset : 0));
          g.lineTo(f.x1 - f.nx * 1 - (f.nx === 0 ? inset : 0), f.y1 - f.ny * 1 - (f.ny === 0 ? inset : 0));
          g.stroke();
        }
        g.restore();
        // a couple of chips in the stone
        g.save(); rectPath(g, r); g.clip();
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;
        for (let k = 0; k < Math.max(2, Math.floor((r.hw + r.hh) / 40)); k++) {
          const u = hash(r.id * 31 + k) * 2 - 1, v = hash(r.id * 17 + k + 3) * 2 - 1;
          const x = r.cx + u * r.hw * r.c - v * r.hh * r.s, y = r.cy + u * r.hw * r.s + v * r.hh * r.c;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + hash(k + r.id) * 8, y + 3); g.stroke();
        }
        g.restore();
      }

      // the lantern itself: a small cage with a warm, desaturated flame
      g.save(); g.translate(LANTERN.x, LANTERN.y);
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, 60);
      glow.addColorStop(0, 'rgba(233,201,160,0.35)'); glow.addColorStop(1, 'rgba(233,201,160,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2a201b'; g.beginPath(); g.roundRect(-9, -15, 18, 4, 2); g.fill(); g.beginPath(); g.roundRect(-9, 11, 18, 4, 2); g.fill();
      g.fillStyle = 'rgba(233,201,160,0.85)'; g.beginPath(); g.roundRect(-7, -11, 14, 22, 4); g.fill();
      g.fillStyle = '#fff6e8'; g.beginPath(); g.ellipse(0, 1, 3, 6, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#2a201b'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-7, -11); g.lineTo(-7, 11); g.moveTo(7, -11); g.lineTo(7, 11); g.moveTo(0, -11); g.lineTo(0, -5); g.stroke();
      g.restore();
      return c;
    }

    // Shadow of the blob: on the face it holds, or straight down onto whatever is under it.
    function drawShadow(s, cen, span) {
      let sx, sy, nx, ny, dist;
      if (s.stuck) {
        nx = s.stuck.nx; ny = s.stuck.ny;
        let d = Infinity; // nearest point to the face
        for (const p of s.pts) { const f = SIM.faceDist(p, RECTS[s.stuck.rect], s.stuck.axis, s.stuck.sign); d = Math.min(d, f.d); }
        const cd = SIM.faceDist(cen, RECTS[s.stuck.rect], s.stuck.axis, s.stuck.sign).d;
        sx = cen.x - nx * (cd + SIM.PR); sy = cen.y - ny * (cd + SIM.PR); dist = Math.max(0, d);
      } else {
        // march down to the first surface below
        nx = 0; ny = -1; sx = cen.x; sy = null;
        for (let y = cen.y; y < H; y += 2) {
          const r = RECTS.find((q) => SIM.insideRect(cen.x, y, q));
          if (r) { sy = y; break; }
        }
        if (sy === null) return;
        dist = sy - cen.y - R;
      }
      const k = Math.max(0, 1 - dist / 260);
      if (k <= 0) return;
      ctx.save();
      ctx.translate(sx, sy); ctx.rotate(Math.atan2(nx, -ny));
      const w = span * (0.55 + 0.25 * (1 - k)), hgt = 4 + 3 * (1 - k);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
      g.addColorStop(0, `rgba(5,3,2,${(0.55 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(5,3,2,0)');
      ctx.fillStyle = g;
      ctx.scale(1, hgt / w);
      ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawBlob(s, cen) {
      const pts = s.pts, c = s.charge;
      // tremble near full charge (a readout, drawn only: it never touches the sim)
      const tr = c > 0.6 ? ((c - 0.6) / 0.4) ** 2 * 1.4 : 0;
      const jx = tr * Math.sin(s.steps * 2.7), jy = tr * Math.cos(s.steps * 3.3);
      // light direction: from the blob toward the lantern
      let lx = LANTERN.x - cen.x, ly = LANTERN.y - cen.y; const ll = Math.hypot(lx, ly) || 1; lx /= ll; ly /= ll;
      const near = Math.max(0.35, 1 - ll / 900);

      ctx.save();
      ctx.translate(jx, jy);
      // body: a deep base, then a lit core offset toward the light (light passing through jelly)
      blobPath(ctx, pts);
      const body = ctx.createRadialGradient(cen.x + lx * R * 0.45, cen.y + ly * R * 0.45, R * 0.1, cen.x, cen.y, R * 1.6);
      body.addColorStop(0, C.blob); body.addColorStop(0.55, C.blobMid); body.addColorStop(1, C.blobDeep);
      ctx.fillStyle = body; ctx.fill();
      // squish reads as a hotter, paler core
      if (c > 0) {
        const hot = ctx.createRadialGradient(cen.x, cen.y, 0, cen.x, cen.y, R * 1.3);
        hot.addColorStop(0, `rgba(230,255,241,${(0.28 * c).toFixed(3)})`); hot.addColorStop(1, 'rgba(230,255,241,0)');
        ctx.fillStyle = hot; blobPath(ctx, pts); ctx.fill();
      }
      ctx.save();
      blobPath(ctx, pts); ctx.clip();
      // occlusion on the side away from the light
      const occ = ctx.createLinearGradient(cen.x + lx * R, cen.y + ly * R, cen.x - lx * R * 1.2, cen.y - ly * R * 1.2);
      occ.addColorStop(0, 'rgba(13,42,30,0)'); occ.addColorStop(1, 'rgba(13,42,30,0.55)');
      ctx.fillStyle = occ; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
      // rim light: the skin facing the lantern, a stroke clipped to the inside so only its inner half shows
      ctx.lineWidth = 3.5;
      const rimG = ctx.createLinearGradient(cen.x + lx * R, cen.y + ly * R, cen.x - lx * R * 0.2, cen.y - ly * R * 0.2);
      rimG.addColorStop(0, `rgba(230,255,241,${(0.75 * near).toFixed(3)})`); rimG.addColorStop(1, 'rgba(230,255,241,0)');
      ctx.strokeStyle = rimG; blobPath(ctx, pts); ctx.stroke();
      // bounce light from the surface it sits on, on the underside
      if (s.stuck) {
        const bx = cen.x - s.stuck.nx * R, by = cen.y - s.stuck.ny * R;
        const bg = ctx.createRadialGradient(bx, by, 0, bx, by, R * 1.1);
        bg.addColorStop(0, 'rgba(233,201,160,0.10)'); bg.addColorStop(1, 'rgba(233,201,160,0)');
        ctx.fillStyle = bg; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
      }
      ctx.restore();
      // outline, dark, thin
      blobPath(ctx, pts); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(13,42,30,0.85)'; ctx.stroke();
      // specular: a soft window highlight toward the light and a sharp dot
      const hx = cen.x + lx * R * 0.5 - ly * R * 0.12, hy = cen.y + ly * R * 0.5 + lx * R * 0.12;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(ly, lx) + Math.PI / 2);
      ctx.fillStyle = 'rgba(230,255,241,0.55)';
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.36, R * 0.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(R * 0.22, R * 0.02, 1.9, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      drawFace(s, cen);
      ctx.restore();
    }

    function drawFace(s, cen) {
      const c = s.charge, away = s.face;               // away: out from the face it holds, smoothed
      // The face sits toward the open side but stays near upright: it tilts only a third of the way toward
      // "away", at most 30 degrees, so a blob on a wall or ceiling still looks at you, not sideways.
      const tilt = Math.max(-0.52, Math.min(0.52, Math.atan2(away.x, -away.y) * 0.33));
      const up = { x: Math.sin(tilt), y: -Math.cos(tilt) };
      const side = { x: -up.y, y: up.x };
      let minS = Infinity, maxS = -Infinity, minU = Infinity, maxU = -Infinity, minA = Infinity, maxA = -Infinity;
      for (const p of s.pts) {
        const dx = p.x - cen.x, dy = p.y - cen.y;
        const a = dx * side.x + dy * side.y, b = dx * up.x + dy * up.y, d = dx * away.x + dy * away.y;
        minS = Math.min(minS, a); maxS = Math.max(maxS, a); minU = Math.min(minU, b); maxU = Math.max(maxU, b);
        minA = Math.min(minA, d); maxA = Math.max(maxA, d);
      }
      const wide = (maxS - minS) / (2 * R), tall = (maxU - minU) / (2 * R), deep = (maxA - minA) / (2 * R);
      // centre of the body along "away", then a little further out
      const off = (maxA + minA) * 0.5 + R * 0.14 * deep;
      const fx = cen.x + away.x * off, fy = cen.y + away.y * off;
      const gap = R * 0.5 * Math.min(1.5, wide);
      // aim: pupils look toward the aim point (or along "up" with no aim), from the face
      let ax = up.x, ay = up.y;
      if (s.aim) { ax = s.aim.x - fx; ay = s.aim.y - fy; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l; }
      if (!s.stuck) { const v = SIM.velocity(s.pts), l = Math.hypot(v.x, v.y); if (l > 60) { ax = v.x / l; ay = v.y / l; } }
      // eyes squeeze shut as the charge builds, and blink shut for a moment on a hard landing
      const since = s.t - s.landed.t;
      // a blink is shut or opening, never half-shut (half-shut reads as sleepy)
      const hard = Math.min(1, Math.max(0, (s.landed.impact - 200) / 400));
      const shutFor = hard > 0.1 ? 0.06 + 0.1 * hard : 0;
      const blink = since < shutFor ? 0 : since < shutFor + 0.07 ? (since - shutFor) / 0.07 : 1;
      const open = blink === 0 ? 0 : Math.max(0, 1 - c * 1.35) * (0.4 + 0.6 * blink);
      const rx = R * 0.21, ry = R * 0.29 * Math.max(0.6, tall);
      const ang = Math.atan2(side.y, side.x);
      for (const k of [-1, 1]) {
        const ex = fx + side.x * gap * k * 0.5, ey = fy + side.y * gap * k * 0.5;
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
        if (open > 0.12) {
          const h = ry * open;
          ctx.fillStyle = '#f4fff8';
          ctx.beginPath(); ctx.ellipse(0, 0, rx, h, 0, 0, Math.PI * 2); ctx.fill();
          ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(13,42,30,0.8)'; ctx.stroke();
          ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, rx, h, 0, 0, Math.PI * 2); ctx.clip();
          // pupil, in the eye's own frame
          const pax = ax * Math.cos(-ang) - ay * Math.sin(-ang), pay = ax * Math.sin(-ang) + ay * Math.cos(-ang);
          ctx.fillStyle = C.ink;
          ctx.beginPath(); ctx.ellipse(pax * rx * 0.45, pay * h * 0.45, rx * 0.55, Math.min(h, ry) * 0.6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(pax * rx * 0.45 - rx * 0.2, pay * h * 0.45 - h * 0.25, 1.3, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else {
          // squeezed shut: a strained chevron, pointing in toward the nose (> <)
          ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.moveTo(k * rx, -ry * 0.55); ctx.lineTo(-k * rx * 0.7, 0); ctx.lineTo(k * rx, ry * 0.55); ctx.stroke();
        }
        ctx.restore();
      }
      // mouth: a small smile at rest, a gritted line while charging, an "o" in the air
      const mx = fx - up.x * R * 0.36 * tall, my = fy - up.y * R * 0.36 * tall;
      ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      if (c > 0.15) {
        const w = R * 0.22 * (1 + c * 0.4);
        ctx.beginPath(); ctx.moveTo(-w, 0);
        for (let i = 1; i <= 4; i++) ctx.lineTo(-w + (i * w) / 2, (i % 2 ? 1.4 : -1.4) * c);
        ctx.stroke();
      } else if (!s.stuck) {
        ctx.fillStyle = C.ink; ctx.beginPath(); ctx.ellipse(0, 1, 2.4, 3, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(0, -R * 0.08, R * 0.16, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
      }
      ctx.restore();
    }

    function drawSplats(s) {
      for (const sp of s.splats) {
        const age = s.t - sp.born, a = Math.max(0, 1 - age / 5);
        if (a <= 0) continue;
        ctx.fillStyle = `rgba(47,184,120,${(0.55 * a).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y, sp.r * 1.5, sp.r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      }
    }

    function drawRing(s) {
      // the landing splash: a flick of jelly running out along the face from each side of the contact
      const L = s.landed, age = s.t - L.t, life = 0.2;
      if (L.impact < 200 || age >= life) return;
      const k = age / life, e = 1 - (1 - k) * (1 - k);
      const size = Math.min(1.4, L.impact / 700);
      ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(Math.atan2(L.nx, -L.ny));
      ctx.strokeStyle = `rgba(88,227,154,${(0.9 * (1 - k) * (1 - k)).toFixed(3)})`; ctx.lineCap = 'round';
      ctx.lineWidth = (3.2 * (1 - k) + 0.6) * size;
      for (const sg of [-1, 1]) {
        const x0 = sg * R * (0.7 + 0.5 * e), x1 = sg * R * (0.95 + 1.3 * e) * size;
        ctx.beginPath(); ctx.moveTo(x0, -1);
        ctx.quadraticCurveTo((x0 + x1) / 2, -2, x1, -(3 + 9 * e) * size * (1 - 0.5 * k));
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawDrops(s) {
      for (const d of s.drops) {
        const sp = Math.hypot(d.vx, d.vy) || 1, st = Math.min(2.2, 1 + sp / 500);
        ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(Math.atan2(d.vy, d.vx));
        ctx.fillStyle = C.blob; ctx.beginPath(); ctx.ellipse(0, 0, d.r * st, d.r / Math.sqrt(st), 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(230,255,241,0.8)'; ctx.beginPath(); ctx.arc(d.r * 0.3, -d.r * 0.3, d.r * 0.35, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }

    function drawHint(s, view) {
      const a = s.launches === 0 ? 1 : Math.max(0, 1 - (s.t - s.lastLaunch.t) / 0.6);
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.text;
      ctx.fillText('hold to squish, let go to jump', W / 2, 772);
      ctx.restore();
    }

    // view: { scale, ox, oy } maps world units to canvas pixels
    return function draw(s, view) {
      const key = `${canvas.width}x${canvas.height}@${view.scale}`;
      if (key !== roomKey) { room = buildRoom(view.scale); roomKey = key; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.deep; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(room, view.ox, view.oy);
      ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      const cen = SIM.centroid(s.pts);
      let span = 0; for (const p of s.pts) span = Math.max(span, Math.hypot(p.x - cen.x, p.y - cen.y));
      drawSplats(s);
      drawShadow(s, cen, span * 1.6);
      drawHint(s, view);               // behind the blob: the blob always wins
      drawDrops(s);                    // behind the body: drops leave from under it
      drawBlob(s, cen);
      drawRing(s);
      ctx.restore();
    };
  }

  // Fit the playfield inside a w x h pixel canvas, centred.
  function fitView(w, h) {
    const scale = Math.min(w / W, h / H);
    return { scale, ox: Math.round((w - W * scale) / 2), oy: Math.round((h - H * scale) / 2) };
  }

  const API = { makeRenderer, fitView, FONT, COLOURS: C };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BlobRender = API;
})(typeof self !== 'undefined' ? self : this);
