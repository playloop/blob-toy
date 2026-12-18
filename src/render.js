// BlobToy: the picture. Reads the sim state, never changes it. Canvas 2D, devicePixelRatio aware.
// The static world (light bake, far, mid, room and foreground layers) comes from world.js; this file draws
// what moves: the blob, its face, splash, drops, splats, the trajectory preview, motes and the lantern's glow,
// and composites the layers with a little parallax driven by where the blob is. The blob is lit by the same
// baked light as the world, and its rim and highlight sit on the lantern's side.
(function (root) {
  'use strict';

  const SIM = typeof require === 'function' ? require('./sim.js') : root.BlobSim;
  const WORLD = typeof require === 'function' ? require('./world.js') : root.BlobWorld;
  const { W, H, R, RECTS, LANTERN } = SIM;

  const C = {
    deep: '#07090d', lamp: '#ffd29a', text: '#efe6da',
    blob: '#58e39a', blobDeep: '#147a52', blobMid: '#2fb878', blobLight: '#e6fff1', ink: '#0d2a1e',
  };
  const FONT = '600 15px ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif';

  // deterministic speckle for the back wall
  function hash(i) { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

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
    let layers = null, layersKey = '';

    // The static room, drawn once per canvas size into an offscreen canvas.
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
      const lit = Math.min(1, WORLD.lightAt(cen.x, cen.y) * 1.9);   // 0 in deep shadow, 1 near the lantern
      const near = 0.35 + 0.65 * lit;

      ctx.save();
      ctx.translate(jx, jy);
      // body: a deep base, then a lit core offset toward the light (light passing through jelly)
      blobPath(ctx, pts);
      const body = ctx.createRadialGradient(cen.x + lx * R * 0.45, cen.y + ly * R * 0.45, R * 0.1, cen.x, cen.y, R * 1.6);
      body.addColorStop(0, '#8ef2bd'); body.addColorStop(0.5, C.blob); body.addColorStop(1, C.blobMid);
      ctx.fillStyle = body; ctx.fill();
      // light carried through the jelly: a soft bright core, so the hero is the first read even in shadow
      const core = ctx.createRadialGradient(cen.x + lx * R * 0.2, cen.y + ly * R * 0.2, 0, cen.x, cen.y, R * 1.1);
      core.addColorStop(0, 'rgba(170,255,205,0.42)'); core.addColorStop(1, 'rgba(170,255,205,0)');
      ctx.fillStyle = core; blobPath(ctx, pts); ctx.fill();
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
      occ.addColorStop(0, 'rgba(13,42,30,0)'); occ.addColorStop(1, 'rgba(13,42,30,0.38)');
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
      // in shadow the jelly dims, but never below a readable floor: the hero always reads
      ctx.fillStyle = `rgba(8,20,30,${(0.14 * (1 - lit)).toFixed(3)})`; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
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
      // gone once the first squish starts, so it never sits under the preview arc
      const a = s.launches === 0 ? Math.max(0, 1 - s.charge * 6) : 0;
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a * 0.55;
      ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.text;
      ctx.fillText('hold to squish, let go to jump', W / 2, 760);
      ctx.restore();
    }

    // The blob's shadow on the back wall: its silhouette, pushed away from the lantern and softened with
    // distance. Drawn under the room layer, so slabs in front of it hide it, as they would.
    function drawWallShadow(s, cen) {
      const dx = cen.x - LANTERN.x, dy = cen.y - LANTERN.y, d = Math.hypot(dx, dy) || 1;
      const push = 10 + d * 0.05, k = Math.min(1, WORLD.lightAt(cen.x, cen.y) * 2.2);
      if (k < 0.05) return;
      ctx.save();
      ctx.filter = `blur(${(2 + d * 0.008).toFixed(1)}px)`;
      ctx.fillStyle = `rgba(4,6,10,${(0.5 * k).toFixed(3)})`;
      blobPath(ctx, s.pts, (dx / d) * push, (dy / d) * push);
      ctx.fill();
      ctx.restore();
    }

    // The jump preview: a few dots along the arc, shrinking and fading, and a small ring where it ends.
    function drawPreview(s) {
      const pts = SIM.preview(s);
      if (!pts.length) return;
      const a = Math.min(1, s.charge * 5);
      ctx.save();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], f = 1 - i / (pts.length + 2);
        if (p.end) {
          ctx.strokeStyle = `rgba(230,255,241,${(0.7 * a * f).toFixed(3)})`; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(230,255,241,${(0.9 * a * f).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.4 + 2.4 * f, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    // The lantern's flame, glow and the faint shaft of light under it. The flicker is a sum of sines of the
    // sim clock, so a shot of any moment is repeatable.
    function drawLantern(s) {
      const fl = 1 + 0.05 * Math.sin(s.t * 9.1) + 0.03 * Math.sin(s.t * 23.7 + 1.3);
      const { x, y } = LANTERN;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const shaft = ctx.createLinearGradient(x, y, x, y + 520);
      shaft.addColorStop(0, `rgba(255,200,140,${(0.07 * fl).toFixed(3)})`); shaft.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = shaft;
      ctx.beginPath(); ctx.moveTo(x - 10, y + 10); ctx.lineTo(x + 10, y + 10); ctx.lineTo(x + 170, y + 520); ctx.lineTo(x - 170, y + 520); ctx.closePath(); ctx.fill();
      const halo = ctx.createRadialGradient(x, y, 4, x, y, 120 * fl);
      halo.addColorStop(0, 'rgba(255,210,150,0.42)'); halo.addColorStop(0.25, 'rgba(255,190,120,0.12)'); halo.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, 120 * fl, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // chain and cage
      ctx.strokeStyle = '#2b2620'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, y - 17); ctx.stroke();
      ctx.fillStyle = '#ffe7c2'; ctx.beginPath(); ctx.roundRect(x - 8, y - 12, 16, 24, 5); ctx.fill();
      ctx.fillStyle = '#fff8ea'; ctx.beginPath(); ctx.ellipse(x, y + 1, 3.2 * fl, 6.5 * fl, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b2620';
      ctx.beginPath(); ctx.roundRect(x - 10, y - 17, 20, 5, 2); ctx.fill();
      ctx.beginPath(); ctx.roundRect(x - 10, y + 12, 20, 5, 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 19, 3, Math.PI, Math.PI * 2); ctx.lineWidth = 1.4; ctx.stroke();
      ctx.strokeStyle = '#2b2620'; ctx.lineWidth = 1.6;
      ctx.beginPath(); for (const ox of [-8, 0, 8]) { ctx.moveTo(x + ox, y - 12); ctx.lineTo(x + ox, y + 12); } ctx.stroke();
    }

    // Dust in the air, seen only where the light is: drifting slowly, lit by the baked light at its spot.
    function drawMotes(s) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 46; i++) {
        const span = 760, sp = 6 + hash(i + 50) * 10;
        const x = 30 + hash(i + 10) * (W - 60) + Math.sin(s.t * (0.3 + hash(i + 30) * 0.4) + i) * 14;
        const y = 30 + ((hash(i + 20) * span - s.t * sp) % span + span) % span;
        const I = WORLD.lightAt(x, y);
        if (I < 0.06) continue;
        const tw = 0.6 + 0.4 * Math.sin(s.t * (1.3 + hash(i) * 2) + i * 2);
        ctx.fillStyle = `rgba(255,220,170,${Math.min(0.75, I * 0.9 * tw).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, 0.8 + hash(i + 40) * 1.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // view: { scale, ox, oy } maps world units to canvas pixels
    return function draw(s, view) {
      const key = `${view.scale}`;
      if (key !== layersKey) { layers = WORLD.build(view.scale); layersKey = key; }
      const { M } = layers, sc = view.scale;
      const cen = SIM.centroid(s.pts);
      // parallax: the back layers shift with the blob's offset from the room's centre, the foreground against it
      const ox = cen.x - W / 2, oy = cen.y - H / 2;
      const put = (img, k) => ctx.drawImage(img, view.ox + (-M - ox * k) * sc, view.oy + (-M - oy * k) * sc);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.deep; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath(); ctx.rect(view.ox, view.oy, W * sc, H * sc); ctx.clip();
      put(layers.far, 0.035);
      put(layers.mid, 0.018);
      ctx.setTransform(sc, 0, 0, sc, view.ox, view.oy);
      drawWallShadow(s, cen);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      put(layers.room, 0);
      ctx.setTransform(sc, 0, 0, sc, view.ox, view.oy);
      let span = 0; for (const p of s.pts) span = Math.max(span, Math.hypot(p.x - cen.x, p.y - cen.y));
      drawSplats(s);
      drawShadow(s, cen, span * 1.6);
      drawLantern(s);
      drawHint(s, view);               // behind the blob: the blob always wins
      drawDrops(s);                    // behind the body: drops leave from under it
      drawBlob(s, cen);
      drawRing(s);
      drawMotes(s);
      drawPreview(s);
      ctx.restore();
      // the foreground frame may overhang the room's edge a little, into the letterbox
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.save(); ctx.beginPath(); ctx.rect(view.ox - 24 * sc, view.oy - 24 * sc, (W + 48) * sc, (H + 48) * sc); ctx.clip();
      ctx.filter = `blur(${(1.2 * sc).toFixed(1)}px)`;
      put(layers.fg, -0.03);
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
