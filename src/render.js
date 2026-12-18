// BlobToy: the picture. Reads the sim state, never changes it. Canvas 2D, devicePixelRatio aware.
// The static grotto (back plane, beam, pieces, the cutaway below the floor, shade, foreground) comes from
// world.js; this file draws what moves: the swaying roots, the breathing beam, mist, motes, the stream, and the
// blob with its goo (wet trail, strands, webbing), face, splash, drops and the trajectory preview. Everything is
// a function of the sim state and its clock, so ./shot of any moment is repeatable. The blob is lit by the same
// light as the world (the crack in the roof), and its rim and highlight sit on that side.
(function (root) {
  'use strict';

  const SIM = typeof require === 'function' ? require('./sim.js') : root.BlobSim;
  const WORLD = typeof require === 'function' ? require('./world.js') : root.BlobWorld;
  const { W, H, R, RECTS, LANTERN } = SIM;

  const C = {
    text: '#e6edf7',
    blob: '#58e39a', blobDeep: '#147a52', blobMid: '#2fb878', blobLight: '#e6fff1', ink: '#0d2a1e',
  };
  const FONT = '600 15px BlobRound, ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif';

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

  // The outline as drawn: the ring with its sharpest corners rounded. A vertex that turns more than MAX_TURN
  // (about twice a round ring's turn per point) is pulled toward its neighbours' midpoint, and so is any concave
  // one (a jelly in the air has no dents), a few passes. So a stretch reads as a capsule and a squash against a corner as a blunt
  // pad: no lemon tip, horn or bitten notch. Drawing only: the sim's points are untouched.
  const MAX_TURN = (2 * Math.PI / SIM.N) * 1.4, MAX_DENT = 0.02;
  function smoothRing(pts) {
    let P = pts.map((p) => ({ x: p.x, y: p.y }));
    const n = P.length;
    for (let it = 0; it < 6; it++) {
      const Q = P.map((p) => ({ x: p.x, y: p.y }));
      let moved = false;
      for (let i = 0; i < n; i++) {
        const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
        const t1 = Math.atan2(b.y - a.y, b.x - a.x), t2 = Math.atan2(c.y - b.y, c.x - b.x);
        let turn = t2 - t1; while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
        const lim = turn >= 0 ? MAX_TURN : MAX_DENT, ex = Math.abs(turn) - lim;
        if (ex <= 0) continue;
        const f = turn >= 0 ? Math.min(0.6, ex / Math.abs(turn) + 0.1) : Math.min(1, ex / Math.abs(turn) + 0.3);
        Q[i].x = b.x + ((a.x + c.x) / 2 - b.x) * f; Q[i].y = b.y + ((a.y + c.y) / 2 - b.y) * f;
        moved = true;
      }
      P = Q;
      if (!moved) break;
    }
    // then four Taubin passes (shrink by LAMBDA, inflate by MU): a low-pass on the outline that takes the corners out
    // of a wobble without shrinking the body (Taubin 1995, "A signal processing approach to fair surface design")
    for (let it = 0; it < 4; it++) {
      for (const f of [0.5, -0.53]) {
        P = P.map((b, i) => { const a = P[(i - 1 + n) % n], c = P[(i + 1) % n]; return { x: b.x + f * ((a.x + c.x) / 2 - b.x), y: b.y + f * ((a.y + c.y) / 2 - b.y) }; });
      }
    }
    return P;
  }

  // In the air the drawn body leans toward its moment ellipse: the ellipse with the ring's own centroid and second
  // moments (axes from the covariance's eigenvectors, a = sqrt(2 * lambda) for points spread along an ellipse).
  // Each point keeps its angle in that frame and moves toward the ellipse by w. So a hit reads as one squash along
  // one axis and the spin after a ricochet never bends the outline into a bean. Drawing only.
  function towardEllipse(pts, w) {
    if (w <= 0) return pts;
    const n = pts.length; let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; } cx /= n; cy /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of pts) { const dx = p.x - cx, dy = p.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    sxx /= n; syy /= n; sxy /= n;
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), si = Math.sin(th);
    const l1 = sxx * c * c + 2 * sxy * c * si + syy * si * si, l2 = sxx * si * si - 2 * sxy * c * si + syy * c * c;
    const a = Math.sqrt(2 * Math.max(l1, 1e-6)), b = Math.sqrt(2 * Math.max(l2, 1e-6));
    return pts.map((p) => {
      const dx = p.x - cx, dy = p.y - cy, u = dx * c + dy * si, v = -dx * si + dy * c;
      const ph = Math.atan2(v / b, u / a), eu = a * Math.cos(ph), ev = b * Math.sin(ph);
      const ex = cx + eu * c - ev * si, ey = cy + eu * si + ev * c;
      return { x: p.x + (ex - p.x) * w, y: p.y + (ey - p.y) * w };
    });
  }
  // how far the drawn outline leans to that ellipse: none while stuck (it is flat where it holds), some in flight,
  // most while a hit's squash still rings
  function ellipseWeight(s) {
    if (s.stuck) return 0;
    const ringing = s.bounce || Math.abs(s.q - 1) > 0.03;
    return ringing ? 0.7 : 0.35;
  }
  // The sim's flight stretch is full only at launch speed (VMAX), so a fall after a ricochet (600 to 800) barely
  // stretches and reads as a rigid ball dropping. The drawing adds the rest, so the stretch is full by V_LOOK:
  // the extra scale along the velocity is the look's stretch over the sim's, area kept (1/k across). Drawing only:
  // the body that collides is the sim's, so no path changes.
  const V_LOOK = 760, STRETCH_LOOK = 0.3, VMAX_SIM = 1150;
  function lookStretch(s, pts) {
    if (s.stuck || s.bounce || Math.abs(s.q - 1) > 0.03) return pts;
    const v = SIM.velocity(s.pts), sp = Math.hypot(v.x, v.y);
    if (sp < 60) return pts;
    const k = (1 + STRETCH_LOOK * Math.min(1, sp / V_LOOK)) / (1 + STRETCH_LOOK * Math.min(1, sp / VMAX_SIM));
    if (k <= 1.001) return pts;
    const nx = v.x / sp, ny = v.y / sp, c = SIM.centroid(pts);
    return pts.map((p) => { const dx = p.x - c.x, dy = p.y - c.y, a = dx * nx + dy * ny, tx = dx - nx * a, ty = dy - ny * a;
      return { x: c.x + tx / k + nx * a * k, y: c.y + ty / k + ny * a * k }; });
  }
  // How much of that shaping applies: all of it in the air, none on a settled body. Resting, the drawn outline is the
  // sim's ring as it is (the approved gumdrop: straight sides, wide base); after a hit it fades back to that over
  // 0.9 s, and a squash still ringing keeps it on. A blend, so the shape never pops between the two.
  function motionWeight(s) {
    if (!s.stuck || s.stuck.ny > -0.5) return 1;   // the resting shape that must match is the one on the floor
    const since = s.t - s.landed.t, recent = since < 0.9 ? 1 - (since / 0.9) ** 2 : 0;
    return Math.max(recent, Math.min(1, Math.abs(s.q - 1) / 0.04));
  }
  function bodyOutline(s) {
    const w = motionWeight(s);
    let P = s.pts;
    if (w > 0) {
      const M = smoothRing(lookStretch(s, towardEllipse(s.pts, ellipseWeight(s))));
      P = w >= 1 ? M : M.map((p, i) => ({ x: s.pts[i].x + (p.x - s.pts[i].x) * w, y: s.pts[i].y + (p.y - s.pts[i].y) * w }));
    }
    return seatOnFace(s, P);
  }
  // On a wall or ceiling the points that hold the face sit a particle radius off it (the collision keeps PR), which
  // shows as a dark band between rock and body: draw those points on the face itself, so the gel touches the stone.
  // The floor is left as the approved build drew it (its root mat covers that band).
  function seatOnFace(s, P) {
    const st = s.stuck;
    if (!st || st.ny < -0.5) return P;
    const r = SIM.RECTS[st.rect], reach = 2.5;          // faceDist is measured from the PR skin, so d = 0 is touching
    return P.map((p) => {
      const f = SIM.faceDist(p, r, st.axis, st.sign);
      if (!f.over || f.d > reach) return p;
      const k = 1 - Math.max(0, f.d) / reach;            // full at the contact, easing out over the next 2.5 units
      const m = (f.d + SIM.PR + 0.4) * k;
      return { x: p.x - st.nx * m, y: p.y - st.ny * m };
    });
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
      g.addColorStop(0, `rgba(4,6,10,${(0.55 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(4,6,10,0)');
      ctx.fillStyle = g;
      ctx.scale(1, hgt / w);
      ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawBlob(s, cen) {
      const pts = bodyOutline(s), c = s.charge, web = webShape(s);
      const shape = () => { blobPath(ctx, pts); addWeb(web, pts); };
      // tremble near full charge (a readout, drawn only: it never touches the sim)
      const tr = c > 0.6 ? ((c - 0.6) / 0.4) ** 2 * 1.4 : 0;
      const jx = tr * Math.sin(s.steps * 2.7), jy = tr * Math.cos(s.steps * 3.3);
      // light direction: from the blob toward the crack in the roof
      let lx = LANTERN.x - cen.x, ly = LANTERN.y - cen.y; const ll = Math.hypot(lx, ly) || 1; lx /= ll; ly /= ll;
      const lit = Math.min(1, WORLD.lightAt(cen.x, cen.y) * 1.9);   // 0 in deep shadow, 1 in the shaft
      const near = 0.35 + 0.65 * lit;

      ctx.save();
      ctx.translate(jx, jy);
      // body: a deep base, then a lit core offset toward the light (light passing through jelly)
      shape();
      const body = ctx.createRadialGradient(cen.x + lx * R * 0.45, cen.y + ly * R * 0.45, R * 0.1, cen.x, cen.y, R * 1.6);
      body.addColorStop(0, '#8ef2bd'); body.addColorStop(0.5, C.blob); body.addColorStop(1, C.blobMid);
      ctx.fillStyle = body; ctx.fill();
      // light carried through the jelly: a soft bright core, so the hero is the first read even in shadow
      const core = ctx.createRadialGradient(cen.x + lx * R * 0.2, cen.y + ly * R * 0.2, 0, cen.x, cen.y, R * 1.1);
      core.addColorStop(0, 'rgba(170,255,205,0.42)'); core.addColorStop(1, 'rgba(170,255,205,0)');
      ctx.fillStyle = core; shape(); ctx.fill();
      // squish reads as a hotter, paler core
      if (c > 0) {
        const hot = ctx.createRadialGradient(cen.x, cen.y, 0, cen.x, cen.y, R * 1.3);
        hot.addColorStop(0, `rgba(230,255,241,${(0.28 * c).toFixed(3)})`); hot.addColorStop(1, 'rgba(230,255,241,0)');
        ctx.fillStyle = hot; shape(); ctx.fill();
      }
      ctx.save();
      shape(); ctx.clip();
      // occlusion on the side away from the light
      const occ = ctx.createLinearGradient(cen.x + lx * R, cen.y + ly * R, cen.x - lx * R * 1.2, cen.y - ly * R * 1.2);
      occ.addColorStop(0, 'rgba(13,42,30,0)'); occ.addColorStop(1, 'rgba(13,42,30,0.38)');
      ctx.fillStyle = occ; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
      // rim light: the skin facing the light, a stroke clipped to the inside so only its inner half shows
      ctx.lineWidth = 3.5;
      const rimG = ctx.createLinearGradient(cen.x + lx * R, cen.y + ly * R, cen.x - lx * R * 0.2, cen.y - ly * R * 0.2);
      rimG.addColorStop(0, `rgba(230,255,241,${(0.75 * near).toFixed(3)})`); rimG.addColorStop(1, 'rgba(230,255,241,0)');
      ctx.strokeStyle = rimG; blobPath(ctx, pts); ctx.stroke();
      // bounce light from the surface it sits on, on the underside
      if (s.stuck) {
        const bx = cen.x - s.stuck.nx * R, by = cen.y - s.stuck.ny * R;
        const bg = ctx.createRadialGradient(bx, by, 0, bx, by, R * 1.1);
        bg.addColorStop(0, 'rgba(190,206,230,0.10)'); bg.addColorStop(1, 'rgba(190,206,230,0)');
        ctx.fillStyle = bg; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
      }
      // in shadow the jelly dims, but never below a readable floor: the hero always reads
      ctx.fillStyle = `rgba(8,20,30,${(0.14 * (1 - lit)).toFixed(3)})`; ctx.fillRect(cen.x - R * 3, cen.y - R * 3, R * 6, R * 6);
      ctx.restore();
      // outline, dark, thin
      blobPath(ctx, pts); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(13,42,30,0.85)'; ctx.stroke();
      strokeWeb(web);
      // specular: a soft window highlight toward the light and a sharp dot. It sits halfway out to the body's
      // own edge toward the light (not a fixed R out), so on a body flattened against a ceiling it stays inside
      // the top of the body and never rides the contact edge; it shrinks with the body's depth there.
      let hl = 0; for (const p of pts) hl = Math.max(hl, (p.x - cen.x) * lx + (p.y - cen.y) * ly);
      const hs = Math.max(0.45, Math.min(1, hl / R)), hd = Math.min(R * 0.5, Math.max(0, hl - R * 0.15 * hs - 4));
      const hx = cen.x + lx * hd - ly * R * 0.12, hy = cen.y + ly * hd + lx * R * 0.12;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(ly, lx) + Math.PI / 2);
      ctx.fillStyle = 'rgba(230,255,241,0.55)';
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.36 * (0.6 + 0.4 * hs), R * 0.15 * hs, 0, 0, Math.PI * 2); ctx.fill();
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
      const gap = R * 0.5 * Math.min(1.5, wide);
      const rx = R * 0.21, ry = R * 0.29 * Math.max(0.6, tall);
      // keep the eyes clear of the face it holds: on a wall the flattened body is thin, and eyes on the contact
      // edge read as the blob sinking into the stone
      let off = (maxA + minA) * 0.5 + R * 0.14 * deep;
      if (s.stuck) {
        const reach = Math.abs(side.x * away.x + side.y * away.y) * gap * 0.5 + Math.max(rx, ry * Math.abs(up.x * away.x + up.y * away.y)) + 3;
        off = Math.max(off, Math.min(maxA - 4, minA + reach));
      }
      let fx = cen.x + away.x * off, fy = cen.y + away.y * off;
      // and against the held face itself (s.face turns toward it over a tenth of a second, so check along the
      // face's own normal too): no eye may reach past the flattened contact side
      if (s.stuck) {
        const nx = s.stuck.nx, ny = s.stuck.ny;
        let minN = Infinity;
        for (const p of s.pts) minN = Math.min(minN, (p.x - cen.x) * nx + (p.y - cen.y) * ny);
        const e = Math.abs(side.x * nx + side.y * ny) * gap * 0.5 + Math.max(rx, ry) + 3;
        const deficit = minN + e - ((fx - cen.x) * nx + (fy - cen.y) * ny);
        if (deficit > 0) { fx += nx * deficit; fy += ny * deficit; }
      }
      // aim: pupils look toward the aim point (or along "up" with no aim), from the face
      let ax = up.x, ay = up.y;
      if (s.aim) { ax = s.aim.x - fx; ay = s.aim.y - fy; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l; }
      if (!s.stuck) { const v = SIM.velocity(s.pts), l = Math.hypot(v.x, v.y); if (l > 60) { ax = v.x / l; ay = v.y / l; } }
      // sliding: the eyes follow the way it slides; a slipping grip on a wall or ceiling reads as strain
      const sliding = s.stuck && !s.holding && Math.abs(s.slideV || 0) > 6;
      if (sliding) { const d = Math.sign(s.slideV); ax = -s.stuck.ny * d; ay = s.stuck.nx * d; }
      const strain = s.stuck && !s.holding && s.stuck.ny > -0.7 ? Math.max(0, Math.min(1, (0.45 - SIM.liveGrip(s)) / 0.3)) : 0;
      // eyes squeeze shut as the charge builds, and blink shut for a moment on a hard landing
      const since = s.t - s.landed.t;
      // a blink is shut or opening, never half-shut (half-shut reads as sleepy)
      const hard = Math.min(1, Math.max(0, (s.landed.impact - 200) / 400));
      const shutFor = hard > 0.1 ? 0.06 + 0.1 * hard : 0;
      const blink = since < shutFor ? 0 : since < shutFor + 0.07 ? (since - shutFor) / 0.07 : 1;
      const open = blink === 0 ? 0 : Math.max(0, 1 - c * 1.35) * (0.4 + 0.6 * blink) * (1 - 0.3 * strain);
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
      if (c > 0.15 || strain > 0.3) {
        const cc = Math.max(c, strain * 0.6), w = R * 0.22 * (1 + cc * 0.4);
        ctx.beginPath(); ctx.moveTo(-w, 0);
        for (let i = 1; i <= 4; i++) ctx.lineTo(-w + (i * w) / 2, (i % 2 ? 1.4 : -1.4) * cc);
        ctx.stroke();
      } else if (!s.stuck || sliding || blink < 1) {   // in the air, sliding, or the eyes still shut from a hit: the "o"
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
      // only while it holds the face it hit: after a ricochet the flicks would float in the air beside the body
      if (L.impact < 200 || age >= life || !s.stuck) return;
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

    // The blob's shadow on the back wall: its silhouette, pushed away from the light and softened with
    // distance. Drawn under the room layer, so slabs in front of it hide it, as they would.
    function drawWallShadow(s, cen) {
      const dx = cen.x - LANTERN.x, dy = cen.y - LANTERN.y, d = Math.hypot(dx, dy) || 1;
      const push = 10 + d * 0.05, k = Math.min(1, WORLD.lightAt(cen.x, cen.y) * 2.2);
      if (k < 0.05) return;
      ctx.save();
      ctx.filter = `blur(${(2 + d * 0.008).toFixed(1)}px)`;
      ctx.fillStyle = `rgba(4,6,10,${(0.5 * k).toFixed(3)})`;
      blobPath(ctx, bodyOutline(s), (dx / d) * push, (dy / d) * push);
      ctx.fill();
      ctx.restore();
    }

    // The jump preview: a few dots along the arc, shrinking and fading, and a small ring where it ends.
    function drawPreview(s) {
      const pts = SIM.preview(s);
      if (!pts.length) return;
      const a = Math.min(1, s.charge * 5);
      // dots at even spacing along the path (not even time), tinted toward the blob's lit core and ringed in its
      // ink, so a dust mote can never pass for one of them
      const end = pts.find((p) => p.end), path = pts.filter((p) => !p.end), dots = [];
      const GAP = 17;
      let carry = GAP * 0.6;
      for (let i = 1; i < path.length; i++) {
        const p0 = path[i - 1], p1 = path[i], d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        while (carry <= d) { const t = carry / d; dots.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t }); carry += GAP; }
        carry -= d;
      }
      ctx.save();
      const nd = dots.length;
      for (let i = 0; i < nd; i++) {
        const p = dots[i], f = 1 - i / (nd + 2), r = 1.9 + 2 * f;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200,250,222,${(0.92 * a * f).toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = `rgba(13,42,30,${(0.55 * a * f).toFixed(3)})`; ctx.lineWidth = 0.9; ctx.stroke();
      }
      if (end) {
        const f = 1 - nd / (nd + 2);
        ctx.strokeStyle = `rgba(200,250,222,${(0.75 * a * Math.max(0.5, f)).toFixed(3)})`; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(end.x, end.y, 6, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    // ---------- the grotto's motion: every term is a function of the sim clock, so a shot is repeatable ----------
    // roots: a polyline hung from its first point; each point sways more the further it is from the anchor
    function swayRoot(root, t, amp, rate) {
      const n = root.pts.length - 1;
      return root.pts.map((p, k) => {
        const f = (k / n) ** 1.5;
        return { x: p.x + amp * f * (Math.sin(t * rate + root.phase + k * 0.45) + 0.4 * Math.sin(t * rate * 2.3 + root.phase * 1.7)), y: p.y };
      });
    }
    function drawBackRoots(s) {
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const root of WORLD.ROOTS_BACK) {
        const P = swayRoot(root, s.t, 2.2, 0.55);
        let w = root.w;
        for (let k = 0; k + 1 < P.length; k++) {
          const a = P[k], b = P[k + 1];
          ctx.strokeStyle = WORLD.litColour(root.alb, (a.x + b.x) / 2, (a.y + b.y) / 2, undefined, 0.3);
          ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          w *= 0.78;
        }
      }
      ctx.restore();
    }
    function drawFgRoots(s, roots) {
      ctx.save(); ctx.strokeStyle = '#241b1a'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const root of roots) {
        const P = swayRoot(root, s.t, 4, 0.42);
        ctx.lineWidth = root.w; ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y);
        for (let k = 1; k < P.length; k++) ctx.lineTo(P[k].x, P[k].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // the shaft of daylight breathes a little, the way light through moving leaves does
    function beamAlpha(t) { return 0.9 + 0.06 * Math.sin(t * 0.7) + 0.04 * Math.sin(t * 1.9 + 1.1); }
    // mist: the still low layer from the mock, plus soft banks drifting across the floor
    function drawMist(s) {
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      const mist = ctx.createLinearGradient(0, 700, 0, 870); mist.addColorStop(0, 'rgba(150,170,200,0)'); mist.addColorStop(1, 'rgba(150,170,200,0.16)');
      ctx.fillStyle = mist; ctx.fillRect(24, 700, 552, 170);
      for (let i = 0; i < 5; i++) {
        const span = 900, sp = 5 + hash(i + 300) * 6;
        const x = ((hash(i + 310) * span + s.t * sp * (i % 2 ? 1 : -1)) % span + span) % span - 150;
        const y = 790 + hash(i + 320) * 60, rx = 150 + hash(i + 330) * 90;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
        g.addColorStop(0, 'rgba(160,180,210,0.10)'); g.addColorStop(1, 'rgba(160,180,210,0)');
        ctx.fillStyle = g; ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.28); ctx.translate(-x, -y);
        ctx.beginPath(); ctx.arc(x, y, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.restore();
    }
    // dust in the shaft: drifting slowly down and across, seen only where the light reaches
    function drawMotes(s) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 110; i++) {
        const span = 840, sp = 4 + hash(i + 50) * 7;
        const x = 30 + hash(i * 3 + 77) * 540 + Math.sin(s.t * (0.25 + hash(i + 30) * 0.35) + i) * 12;
        const y = 30 + ((hash(i * 7 + 77) * span + s.t * sp) % span);
        const k = Math.min(1, WORLD.lightAt(x, y) * 0.9);
        if (k < 0.12) continue;
        const tw = 0.6 + 0.4 * Math.sin(s.t * (1.1 + hash(i) * 1.8) + i * 2);
        ctx.fillStyle = `rgba(230,240,255,${((0.25 + 0.6 * k) * (0.4 + hash(i) * 0.6) * tw).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, 0.8 + hash(77 + i) * 1.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    // the stream under the floor: the beam's reflection broken by ripples, glints carried downstream, drips
    function drawStream(s) {
      const Y = WORLD.WATER_Y, L = WORLD.LIGHT, t = s.t;
      ctx.save();
      for (let k = 0; k < 14; k++) {
        const y = Y + 6 + k * 7, w = 70 - k * 3.5;
        const dx = Math.sin(k * 1.7 + t * 1.6) * 6 + Math.sin(k * 0.9 - t * 2.3) * 3;
        ctx.fillStyle = `rgba(200,218,245,${((0.32 - k * 0.02) * (0.85 + 0.15 * Math.sin(t * 3 + k))).toFixed(3)})`;
        ctx.fillRect(L.x - w / 2 + dx, y, w, 1.6);
      }
      ctx.fillStyle = 'rgba(200,218,245,0.25)'; ctx.fillRect(-200, Y, 1000, 1.2);
      for (let i = 0; i < 24; i++) {
        const x = ((hash(i + 400) * 900 + t * (14 + hash(i + 410) * 10)) % 900) - 150, y = Y + 4 + hash(i + 420) * 70;
        const a = 0.1 + 0.12 * Math.max(0, Math.sin(t * 2 + i * 1.3));
        ctx.fillStyle = `rgba(190,208,236,${a.toFixed(3)})`; ctx.fillRect(x, y, 6 + hash(i) * 10, 1);
      }
      // drips off the roots under the floor, each with its ring
      for (let i = 0; i < 4; i++) {
        const per = 2.1 + hash(i + 430) * 1.4, ph = ((t + hash(i + 440) * per) % per) / per;
        const x = 70 + i * 150 + hash(i + 450) * 40, fall = 0.35;
        if (ph < fall) {
          const y = 905 + (Y - 905) * (ph / fall) ** 2;
          ctx.fillStyle = 'rgba(200,218,245,0.55)'; ctx.beginPath(); ctx.ellipse(x, y, 1.1, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          const k = (ph - fall) / (1 - fall), r = 3 + 26 * k;
          ctx.strokeStyle = `rgba(200,218,245,${(0.4 * (1 - k)).toFixed(3)})`; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.ellipse(x, Y + 3, r, r * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // ---------- the goo: the wet trail it leaves, the strands it pulls, the webbing where it holds ----------
    function drawSmears(s) {
      ctx.save(); ctx.lineCap = 'round';
      for (const m of s.smears) {
        // a stain on an underside cannot hold its water: it fades in a second and a half, not six
        const life = m.ny > 0.5 ? 1.5 : 6, age = s.t - m.born, a = Math.max(0, 1 - age / life);
        if (a <= 0) continue;
        const e = a * a, tx = -m.ny, ty = m.nx;
        // under a ceiling the stain is only the neck the body hung from, and has no sheen line along the rock
        const under = m.ny > 0.5, mw = under ? Math.min(m.w, R * 0.3) : m.w;
        // the wet stain: darker and faintly green where the jelly wet the surface
        ctx.strokeStyle = `rgba(28,70,58,${(0.32 * e).toFixed(3)})`; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(m.x - tx * mw + m.nx, m.y - ty * mw + m.ny); ctx.lineTo(m.x + tx * mw + m.nx, m.y + ty * mw + m.ny); ctx.stroke();
        // the sheen: a thin highlight on its lit edge, stronger where the daylight reaches
        if (under) continue;
        const k = Math.min(1, WORLD.lightAt(m.x, m.y) * 1.6);
        ctx.strokeStyle = `rgba(214,240,228,${(0.45 * e * (0.3 + 0.7 * k)).toFixed(3)})`; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(m.x - tx * mw * 0.7 + m.nx * 2, m.y - ty * mw * 0.7 + m.ny * 2); ctx.lineTo(m.x + tx * mw * 0.7 + m.nx * 2, m.y + ty * mw * 0.7 + m.ny * 2); ctx.stroke();
      }
      ctx.restore();
    }
    // a strand: jelly drawn out from the blob to where it touched. Thick at the blob, tapering to almost nothing at
    // the surface, necking in the middle as it stretches, and never straight: it sags under gravity and bows a
    // little to one side. A peel strand (the long ones) leaves a bead where it was anchored.
    function drawStrands(s) {
      for (let n = 0; n < s.strands.length; n++) {
        const g = s.strands[n], p = s.pts[g.i], dx = p.x - g.ax, dy = p.y - g.ay, d = Math.hypot(dx, dy);
        if (d < 1) continue;
        // a strand whose blob end still holds the face lies along the rock as a sickle: it is part of the contact, not drawn
        if (s.stuck && SIM.faceDist(p, SIM.RECTS[s.stuck.rect], s.stuck.axis, s.stuck.sign).d < 3) continue;
        const k = Math.min(1, d / g.len), nx = -dy / d, ny = dx / d, bow = (g.i % 2 ? 1 : -1) * d * 0.14;
        const wB = 2.4 * (1 - 0.55 * k) + 0.6, wA = 0.25 + 0.55 * (1 - k), wM = Math.max(0.18, 1.3 * (1 - k) ** 1.5);
        const cx = (g.ax + p.x) / 2 + nx * bow, cy = (g.ay + p.y) / 2 + ny * bow + d * 0.22 * (1 - 0.4 * k);
        ctx.beginPath();
        ctx.moveTo(g.ax + nx * wA, g.ay + ny * wA);
        ctx.quadraticCurveTo(cx + nx * wM, cy + ny * wM, p.x + nx * wB, p.y + ny * wB);
        ctx.lineTo(p.x - nx * wB, p.y - ny * wB);
        ctx.quadraticCurveTo(cx - nx * wM, cy - ny * wM, g.ax - nx * wA, g.ay - ny * wA);
        ctx.closePath();
        ctx.fillStyle = C.blobMid; ctx.fill();
        ctx.strokeStyle = 'rgba(230,255,241,0.5)'; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(g.ax, g.ay); ctx.quadraticCurveTo(cx - nx * wM * 0.4, cy - ny * wM * 0.4, p.x, p.y); ctx.stroke();
        if (g.len > R) { ctx.fillStyle = C.blobMid; ctx.beginPath(); ctx.ellipse(g.ax, g.ay, 2.2, 1.6, Math.atan2(dy, dx), 0, Math.PI * 2); ctx.fill(); }
      }
    }
    // the meniscus where the jelly meets the face it holds: a fillet each side of the contact patch, wider
    // right after landing (suction) and drawn out on the trailing side while it slides
    function webShape(s) {
      const st = s.stuck; if (!st) return null;
      const r = RECTS[st.rect];
      let lo = Infinity, hi = -Infinity, base = null, n = 0;
      const tx = -st.ny, ty = st.nx;
      for (const p of s.pts) {
        const f = SIM.faceDist(p, r, st.axis, st.sign);
        if (f.d > SIM.PR + 2.5) continue;
        const fx = p.x - st.nx * f.d, fy = p.y - st.ny * f.d;
        if (!base) base = { x: fx, y: fy };
        const u = (fx - base.x) * tx + (fy - base.y) * ty;
        lo = Math.min(lo, u); hi = Math.max(hi, u); n++;
      }
      if (n < 2) return null;
      const dir = Math.sign(s.slideV || 0), drag = Math.min(1, Math.abs(s.slideV || 0) / 60);
      const reach = 3 + 5 * (s.suck || 0);
      const fl = reach + (dir < 0 ? 7 * drag : 0), fr = reach + (dir > 0 ? 7 * drag : 0);  // trailing side drawn out
      const h = 4 + 3 * (s.suck || 0);
      // on a wall or ceiling the fillets meet the stone itself (the body is drawn seated on it), not the PR skin
      const sink = st.ny < -0.5 ? 0 : SIM.PR + 0.4;
      const at = (u, v) => ({ x: base.x + tx * u + st.nx * (v - sink), y: base.y + ty * u + st.ny * (v - sink) });
      // each fillet ends in a short rounded lip on the face (a bead of the gel), never a thorn
      const lipL = at(lo - fl, 0.9), lipR = at(hi + fr, 0.9);
      return { a0: at(lo - fl, 0), a1: at(lo, h), b1: at(hi, h), b0: at(hi + fr, 0), c0: at(lo, 0), c1: at(hi, 0), lipL, lipR,
        e0: at(lo - fl - 1.2, 0.45), e1: at(hi + fr + 1.2, 0.45) };
    }
    // the meniscus where the jelly meets the face it holds, added to the body's own path so it takes the body's fill,
    // core, occlusion and dimming: the gel spreading onto the surface, not a flat plate under it
    // wound the same way as the body ring (sign of the area), so a nonzero fill of the two is their union, never a hole
    function addWeb(w, pts) {
      if (!w) return;
      const poly = [w.a1, w.a0, w.lipL, w.lipR, w.b0, w.b1];
      const sa = (P) => { let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p.x * q.y - q.x * p.y; } return A; };
      if (Math.sign(sa(poly)) === Math.sign(sa(pts))) {
        ctx.moveTo(w.a1.x, w.a1.y); ctx.quadraticCurveTo(w.c0.x, w.c0.y, w.a0.x, w.a0.y);
        ctx.quadraticCurveTo(w.e0.x, w.e0.y, w.lipL.x, w.lipL.y);
        ctx.lineTo(w.lipR.x, w.lipR.y);
        ctx.quadraticCurveTo(w.e1.x, w.e1.y, w.b0.x, w.b0.y);
        ctx.quadraticCurveTo(w.c1.x, w.c1.y, w.b1.x, w.b1.y);
      } else {
        ctx.moveTo(w.b1.x, w.b1.y); ctx.quadraticCurveTo(w.c1.x, w.c1.y, w.b0.x, w.b0.y);
        ctx.quadraticCurveTo(w.e1.x, w.e1.y, w.lipR.x, w.lipR.y);
        ctx.lineTo(w.lipL.x, w.lipL.y);
        ctx.quadraticCurveTo(w.e0.x, w.e0.y, w.a0.x, w.a0.y);
        ctx.quadraticCurveTo(w.c0.x, w.c0.y, w.a1.x, w.a1.y);
      }
      ctx.closePath();
    }
    function strokeWeb(w) {
      if (!w) return;
      ctx.strokeStyle = 'rgba(13,42,30,0.4)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(w.a1.x, w.a1.y); ctx.quadraticCurveTo(w.c0.x, w.c0.y, w.a0.x, w.a0.y);
      ctx.moveTo(w.b1.x, w.b1.y); ctx.quadraticCurveTo(w.c1.x, w.c1.y, w.b0.x, w.b0.y); ctx.stroke();
    }

    // ---------- camera kick: a directional punch on a damped spring, from the last hard hit ----------
    // x(t) = A e^(-zeta w t) cos(w_d t) along the direction of travel into the face, A = 6 (impact / VMAX)^2
    // world units; zeta 0.4, f 7 Hz (feel-timing research: f 6 to 8 Hz, zeta about 0.4). Off with reduced motion.
    function cameraKick(s, view) {
      if (view.reduced) return { x: 0, y: 0 };
      const L = s.landed, t = s.t - L.t;
      if (L.impact < 300 || t < 0 || t > 0.6) return { x: 0, y: 0 };
      const A = 6 * Math.min(1, L.impact / SIM.VMAX) ** 2, w = 2 * Math.PI * 7, z = 0.4, wd = w * Math.sqrt(1 - z * z);
      const x = A * Math.exp(-z * w * t) * Math.cos(wd * t);
      return { x: -L.nx * x, y: -L.ny * x };
    }

    // view: { scale, ox, oy, reduced?, freeze? } maps world units to canvas pixels
    return function draw(s, view) {
      const sc = view.scale;
      const mx = Math.ceil(view.ox / sc) + 40, my = Math.ceil(view.oy / sc) + 40;
      const key = `${sc}|${mx}|${my}`;
      if (key !== layersKey) { layers = WORLD.build(sc, mx, my); layersKey = key; }
      const cen = SIM.centroid(s.pts);
      const kick = cameraKick(s, view);
      const ox0 = view.ox + kick.x * sc, oy0 = view.oy + kick.y * sc;
      // parallax: the back plane shifts a little with the blob's offset from the room's centre, the front against it
      const px = cen.x - W / 2, py = cen.y - H / 2;
      const put = (img, k, alpha = 1) => {
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, ox0 + (-layers.mx - px * k) * sc, oy0 + (-layers.my - py * k) * sc);
        ctx.globalAlpha = 1;
      };
      const world = (k = 0) => ctx.setTransform(sc, 0, 0, sc, ox0 - px * k * sc, oy0 - py * k * sc);
      const pixels = () => ctx.setTransform(1, 0, 0, 1, 0, 0);
      pixels();
      ctx.fillStyle = WORLD.OUTSIDE; ctx.fillRect(0, 0, canvas.width, canvas.height);
      // the back plane: limestone, the far chamber, roots, then the daylight through the air
      put(layers.back, 0.02);
      world(0.02); drawBackRoots(s);
      pixels(); ctx.globalCompositeOperation = 'screen'; put(layers.beam, 0.01, beamAlpha(s.t)); ctx.globalCompositeOperation = 'source-over';
      world(); drawMist(s);
      drawWallShadow(s, cen);
      pixels(); put(layers.surf, 0);
      put(layers.below, 0);
      world(); drawStream(s);
      let span = 0; for (const p of s.pts) span = Math.max(span, Math.hypot(p.x - cen.x, p.y - cen.y));
      drawSmears(s);
      drawSplats(s);
      drawShadow(s, cen, span * 1.6);
      drawHint(s, view);               // behind the blob: the blob always wins
      drawStrands(s);
      drawDrops(s);                    // behind the body: drops leave from under it
      // hit-stop: while the sim is held on an impact, the blob shivers along the hit (a frame or two)
      if (view.freeze && !view.reduced) { const j = (view.freeze % 2 ? 1 : -1) * 1.2; ctx.translate(-s.landed.nx * j, -s.landed.ny * j); }
      drawBlob(s, cen);
      world();
      drawRing(s);
      drawMotes(s);
      // the room is the stage: outside it falls into shadow and the corners vignette (the mock's order)
      pixels(); put(layers.shade, 0);
      world(); drawPreview(s);
      // the near plane: ferns and hanging roots, out of focus
      pixels(); ctx.filter = `blur(${(1.4 * sc).toFixed(1)}px)`;
      put(layers.fg, -0.03);
      world(-0.03); drawFgRoots(s, layers.fgRoots);
      pixels(); ctx.filter = 'none';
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
