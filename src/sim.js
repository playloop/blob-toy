// BlobToy: the rules. A pure simulation with a fixed time step (1/120 s). No DOM, no clock, no Math.random:
// the same seed and the same inputs always give the same state, at any frame rate, with or without a window.
//
// THE BODY. A pressure soft body solved with position based dynamics (PBD; Mueller et al. 2007,
// "Position Based Dynamics"; Jakobsen 2001 for the Verlet form):
//   - a ring of N point masses, Verlet integrated: x' = x + (x - x_prev) * damping + g * dt^2
//   - edge constraints between neighbours (the skin)
//   - one area constraint (the pressure term): C = A - A0, A = 1/2 sum(x_i y_i+1 - x_i+1 y_i),
//     grad_i = 1/2 (y_i+1 - y_i-1, x_i-1 - x_i+1), every point moves by k * (A0 - A) / sum|grad|^2 * grad_i
//   - light shape matching (Mueller et al. 2005, "Meshless Deformations Based on Shape Matching"), the 2D
//     form: the best rotation of the rest shape is theta = atan2(sum q x p, sum q . p); each point is pulled
//     a fraction alpha toward centroid + R(theta) q_i. Small alpha keeps the form and leaves the wobble.
//   - wobble damping only on velocity RELATIVE to the centroid, so it does not slow the flight.
//   - collisions: each point is pushed out of oriented rectangles along the least penetration axis.
// Squash and stretch come only from this: charging deforms the shape-matching target (an area preserving
// scale, flatter along the surface normal, wider along it), and the constraints do the rest.
//
// THE GRIP. While stuck to a face, grip h in [0, 1] does three things:
//   - adhesion: points within reach of the face are pulled back onto it, with stiffness and reach scaled by h
//   - slide: the centroid's velocity along the face (and away from it) is damped by exp(-MU * h * dt), so gravity's along-face
//     pull g_t reaches a terminal slide speed g_t / (MU * h): slow at full grip, quick when loose
//   - drain: where gravity pulls the blob AWAY from the face (ceilings, overhangs), h drains at
//     DRAIN * (n . g_hat) per second, and the blob drops when h falls under H_MIN. Walls do not drain.
// Grip on landing is 1 - GRIP_K * heat, and heat is the charge of the launch that got you there (it cools
// only while you sit on a floor). While charging, grip is also capped at 1 - GRIP_K * charge. So a long
// squish gives a bigger jump AND a looser grip, on the way out and on arrival.
(function (root) {
  'use strict';

  const DT = 1 / 120;
  const W = 600, H = 900;          // the playfield, world units
  const N = 20;                    // points on the ring
  const R = 29;                    // rest radius (the blob is about a tenth of the room's width)
  const PR = 2;                    // skin thickness for collisions
  const GRAV = 1400;               // world units per second squared, down is +y
  const ITER = 8;                  // constraint passes per step
  const EDGE_K = 0.35;             // skin stiffness per pass
  const AREA_K = 0.9;              // pressure stiffness per pass
  const SHAPE_ALPHA = 0.12;        // shape matching per step (spread over the passes)
  const REL_DAMP = 0.018;          // wobble damping per step (on velocity relative to the centroid)
  const AIR = 0.0004;              // air drag per step

  const CHARGE_T = 1.1;            // seconds from nothing to a full squish
  const VMIN = 260, VMAX = 1150;   // launch speed from a tap to a full squish
  const SQUASH = 0.4;              // full squish flattens the target shape to 1 - SQUASH along the normal
  const WIND = 0.22;               // wind-up: the target leans away from the aim by this many radii at full charge
  const MIN_DOT = 0.22;            // a launch never points closer than this to the surface (cos of the angle to it)
  const NEAR_AIM = 3;              // a pointer within this many radii of the blob launches along the normal...
  const LEAN = 0.5;                // ...leaning toward the pointer's side by up to this (tangent part, about 27 degrees)

  const GRIP_K = 0.8;              // grip = 1 - GRIP_K * charge
  const MU = 56;                   // slide damping at full grip: a wall slide settles near g / MU = 25 units/s
  const DRAIN = 0.65;              // grip lost per second under a ceiling at full overhang
  const H_MIN = 0.08;              // below this grip the blob lets go
  const HEAT_COOL = 0.5;           // heat lost per second while sitting on a floor
  const ADH_K = 0.6;               // adhesion stiffness per pass at full grip
  const ADH_REACH0 = 1.5, ADH_REACH1 = 4.5; // adhesion reach: REACH0 + REACH1 * grip (the pull fades to 0 at the reach)
  const IGNORE_T = 0.12;           // seconds after a launch before the launch face can catch you again
  const REST_MAX = 0.55;           // restitution at full heat: e = REST_MAX * heat^2 (about 0 for a small hop)
  const BOUNCE_MIN = 120;          // a hit rebounds only if e * impact is at least this (units/s); otherwise it sticks
  const BOUNCE_COOL = 0.6;         // heat kept after each ricochet, so a big launch pings once or twice, then sticks
  const BOUNCE_SLIP = 0.85;        // along-face speed kept through a ricochet
  const LOST_STEPS = 4;            // steps with no point on the face before the blob counts as off it

  // FEEL. One squash scalar q drives the impact deformation (research: 2026-07-squash-stretch-math.md): every hit
  // sets q = 1 - SPLAT * min(1, impact / V_HARD) along the hit normal and an underdamped spring (zeta, f) brings it
  // back through an overshoot. The perpendicular axis gets q^-P (P = 1: the area law, which reads as goo and is
  // what the pressure constraint conserves anyway). In flight the target stretches along the velocity by
  // 1 + STRETCH * min(1, |v| / VMAX), with the same area law. Sliding bends the target into a teardrop: the leading
  // edge bulges, the trailing edge stretches out behind.
  const V_HARD = 1100;             // impact speed that earns the deepest splat
  const SPLAT = 0.45;              // deepest splat: q = 0.55 (the canon hard-impact band is 30 to 50 percent)
  const SQ_ZETA = 0.4, SQ_F = 6;   // the squash spring: settles in 3.9 / (zeta * omega) = 0.26 s
  const P_AREA = 1;                // perpendicular compensation exponent (1 = conserve 2D area, goo)
  const STRETCH = 0.3;             // flight stretch at full launch speed (canon cap 1.3)
  const POP = 0.14;                // the launch pop: q starts this far past 1 along the launch
  const DRAG = 0.38;               // slide teardrop at full drag
  const V_DRAG = 70;               // slide speed (units/s) for full drag
  const SUCK = 0.07;               // suction after contact: extra adhesion that decays with this time constant (s)
  const SUCK_REACH = 9;            // ...reaching this much further at the moment of contact
  const IMPACT_FLAT = 0.2;         // depth (in radii, at a hard hit) of the round side pressed flat on the contact step
  const IMPACT_POSE = 0.8;         // share of a hit's squash the body takes at once, on the contact step
  const STRETCH_CAP = 1.3;         // flight stretch and launch pop together never elongate past this (no spindle tips)
  const RECOIL_T = 0.12, RECOIL_DAMP = 0.45; // after a launch: seconds of raised wobble damping, and how much per step
  const SAG = 0.07;                // a stuck body droops along gravity, more the further from the face and the looser the grip
  const SAG_WOB = 0.22, SAG_F = 1.4; // ...and the slide's bulge breathes slowly while it slides (Hz)
  const TAPER = 0.9;               // a rebound (q > 1) is a dome, wide at the contact side and narrow away from it: never a straight-sided capsule
  const DROP_STRETCH = 1.18;       // the stretch a body drops off a ceiling with (it then rings back to round)
  const HANG = 0.16;               // hanging from a ceiling the body droops into a pear (neck at the face, heavy bottom), more as the grip loosens
  const DRAG_IN = 0.2;             // the slide drag eases in over this long after a landing, so the hit stays one clean squash along the normal
  const ANTIC_STEPS = 3;           // anticipation: after release the squash deepens for 3 steps (25 ms), then the launch
  const ANTIC = 0.25;              // ...by this much extra charge-squash
  const STRAND_MAX = 10;           // goo strands alive at once
  const STRAND_EVERY = 0.12;       // a sliding blob leaves a strand behind this often (s)
  const SMEAR_STEP = 4;            // a sliding blob leaves a smear mark every this many units

  const A0 = 0.5 * N * R * R * Math.sin((2 * Math.PI) / N); // area of the rest polygon
  const REST = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    REST.push({ x: R * Math.cos(a), y: R * Math.sin(a) });
  }

  // ---------- the room: oriented rectangles {cx, cy, hw, hh, ang} ----------
  function rect(id, cx, cy, hw, hh, ang = 0, kind = 'slab') {
    return { id, cx, cy, hw, hh, ang, c: Math.cos(ang), s: Math.sin(ang), kind };
  }
  // Collision stays simple (oriented rectangles); render.js dresses each one as its material.
  const RECTS = [
    rect(0, 300, 880, 320, 20, 0, 'floor'),      // the grotto floor, top at y 860 (stone and a root mat)
    rect(1, 12, 450, 12, 470, 0, 'wall'),        // left wall, x 0..24
    rect(2, 588, 450, 12, 470, 0, 'wall'),       // right wall, x 576..600
    rect(3, 300, 12, 320, 12, 0, 'ceiling'),     // ceiling, y 0..24
    rect(4, 105, 711, 81, 11, 0, 'shelf'),       // a bracket fungus off the left wall, top y 700
    rect(5, 448, 606, 78, 22, 0, 'stone'),       // a limestone boulder, mid right, top y 584
    rect(6, 468, 378, 92, 14, -0.3, 'log'),      // a fallen branch, tilted, upper right
    rect(7, 112, 472, 74, 19, 0.42, 'stone'),    // a tilted boulder, left; an overhang underneath
    rect(8, 206, 250, 96, 11, 0, 'plank'),       // a root bridge hung from the roof on two roots
    rect(9, 500, 742, 66, 12, 0, 'cap'),         // a pale mushroom cap, right
    rect(10, 500, 806, 15, 52, 0, 'stem'),       // its stem, down to the floor
  ];
  const LANTERN = { x: 372, y: 10 };           // the one light: daylight through a crack in the roof
  const START = { x: 300, y: 860 - R - PR };

  // ---------- small deterministic generator (mulberry32), state kept in s so s stays plain data ----------
  function rand(s) {
    const a = (s.rng + 0x6d2b79f5) | 0;
    s.rng = a;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ---------- the state ----------
  function newGame(seed = 1, at = START) {
    const pts = REST.map((q) => ({ x: at.x + q.x, y: at.y + q.y, ox: at.x + q.x, oy: at.y + q.y }));
    const s = {
      seed: seed | 0, rng: (seed | 0) * 2654435761 | 0, t: 0, steps: 0,
      pts,
      stuck: null,           // { rect, axis, sign, nx, ny } the face it holds
      grip: 1,               // h
      heat: 0,               // charge of the launch that brought it here
      holding: false, chargeT: 0, charge: 0,
      aim: null,             // world point, or null to launch along the surface normal
      lastLaunch: { t: -9, charge: 0 },
      landed: { t: -9, impact: 0, x: 0, y: 0, nx: 0, ny: -1 },
      ignore: { rect: -1, until: -1 },
      lost: 0,
      face: { x: 0, y: -1 },  // which way the face looks, smoothed
      drops: [], splats: [],
      launches: 0, bounces: 0,
      bounce: null,          // { rect, nx, ny, speed, t } a ricochet waiting for its squash to finish
      q: 1, qv: 0, qn: { x: 0, y: -1 }, recoil: 0,  // the squash scalar, its rate, and the axis it acts along
      drag: 0, slideV: 0,    // slide teardrop amount (smoothed) and signed slide speed along the face
      suck: 0,               // suction after contact, 1 at the moment of contact, decaying
      antic: null,           // { left, charge } a release waiting out its anticipation
      strands: [],           // goo between the blob and a surface: { ax, ay, i, len, born }
      smears: [],            // the wet trail: { x, y, nx, ny, w, born }
      events: [],            // what happened this step, for sound: { type, mag }
      _att: [],              // indices of the points touching the held face (last pass)
      _lastAtt: [],          // the last non-empty _att: where it was holding before it started to drop away
      _strandT: 0, _smear: null,
    };
    // start sitting on the floor
    s.stuck = { rect: 0, axis: 1, sign: -1, nx: 0, ny: -1 };
    return s;
  }

  function centroid(pts) {
    let x = 0, y = 0;
    for (const p of pts) { x += p.x; y += p.y; }
    return { x: x / pts.length, y: y / pts.length };
  }
  function area(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return 0.5 * a;
  }
  function velocity(pts) { // centroid velocity, units per second
    let x = 0, y = 0;
    for (const p of pts) { x += p.x - p.ox; y += p.y - p.oy; }
    return { x: x / pts.length / DT, y: y / pts.length / DT };
  }

  function chargeOf(t) { // ease out, capped: fast at first, then it fills slowly to 1
    const u = Math.min(1, Math.max(0, t / CHARGE_T));
    return 1 - (1 - u) * (1 - u);
  }
  const launchSpeed = (c) => VMIN + (VMAX - VMIN) * c;
  const gripFor = (c) => 1 - GRIP_K * c;

  // grip in force right now: the stored grip, capped by the charge being held
  function liveGrip(s) { return Math.min(s.grip, gripFor(s.charge)); }

  // ---------- geometry ----------
  // Push a point out of a rectangle (inflated by PR). Returns {axis, sign} of the face it left by, or null.
  function pushOut(p, r) {
    const dx = p.x - r.cx, dy = p.y - r.cy;
    let lx = dx * r.c + dy * r.s, ly = -dx * r.s + dy * r.c;
    const ex = r.hw + PR - Math.abs(lx), ey = r.hh + PR - Math.abs(ly);
    if (ex <= 0 || ey <= 0) return null;
    let axis, sign;
    if (ex < ey) { sign = lx < 0 ? -1 : 1; lx = sign * (r.hw + PR); axis = 0; }
    else { sign = ly < 0 ? -1 : 1; ly = sign * (r.hh + PR); axis = 1; }
    p.x = r.cx + lx * r.c - ly * r.s;
    p.y = r.cy + lx * r.s + ly * r.c;
    return { axis, sign };
  }
  function faceNormal(r, axis, sign) {
    return axis === 0 ? { x: sign * r.c, y: sign * r.s } : { x: -sign * r.s, y: sign * r.c };
  }
  // Signed distance from a point to a face plane (positive outside), and whether it is over the face.
  function faceDist(p, r, axis, sign) {
    const dx = p.x - r.cx, dy = p.y - r.cy;
    const lx = dx * r.c + dy * r.s, ly = -dx * r.s + dy * r.c;
    if (axis === 0) return { d: sign * lx - r.hw - PR, over: Math.abs(ly) <= r.hh + PR + 1 };
    return { d: sign * ly - r.hh - PR, over: Math.abs(lx) <= r.hw + PR + 1 };
  }
  function insideRect(x, y, r, pad = 0) {
    const dx = x - r.cx, dy = y - r.cy;
    const lx = dx * r.c + dy * r.s, ly = -dx * r.s + dy * r.c;
    return Math.abs(lx) < r.hw + pad && Math.abs(ly) < r.hh + pad;
  }

  // ---------- the shape-matching target ----------
  // Fills goal[i] (relative to the centroid) and returns nothing. Squash is an area preserving scale in the
  // world frame: 1 - SQUASH * c along the stuck normal, its inverse along the face. Wind-up is a shear (zero mean,
  // so it bends the body and never moves it): the side away from the face leans away from the aim.
  function targetShape(s, cen, goal) {
    let a = 0, b = 0;
    for (let i = 0; i < N; i++) {
      const px = s.pts[i].x - cen.x, py = s.pts[i].y - cen.y, q = REST[i];
      a += q.x * px + q.y * py;
      b += q.x * py - q.y * px;
    }
    const th = Math.atan2(b, a), co = Math.cos(th), si = Math.sin(th);
    const c = s.charge, st = s.stuck;
    const sn = 1 - SQUASH * c, stn = 1 / sn;
    let lean = 0;
    if (st && c > 0) {
      const d = aimDir(s, cen);
      lean = -WIND * c * (d.x * -st.ny + d.y * st.nx) / R; // shear per unit of height off the face
    }
    // flight stretch along the velocity (not during a ricochet's squash)
    let sv = 1, vx = 0, vy = -1;
    if (!st && !s.bounce) {
      const v = velocity(s.pts), sp = Math.hypot(v.x, v.y);
      if (sp > 1) { vx = v.x / sp; vy = v.y / sp; sv = 1 + STRETCH * Math.min(1, sp / VMAX); }
      if (s.q > 1) sv = Math.max(1, Math.min(sv, STRETCH_CAP / s.q));
      // while a hit's squash is still ringing, that one axis owns the shape: a second stretch along the velocity
      // on a different axis shears it into a bean (one scalar, two axes)
      else if (s.q < 0.97) sv = 1 + (sv - 1) * Math.max(0, (s.q - 0.85) / 0.12);
    }
    // slide teardrop frame: t points the way it slides
    const easeIn = Math.min(1, Math.max(0, (s.t - s.landed.t) / DRAG_IN));
    const dg = st ? s.drag * (1 + SAG_WOB * Math.sin(2 * Math.PI * SAG_F * s.t)) * easeIn * easeIn : 0, dir = s.slideV >= 0 ? 1 : -1;
    // hanging: how far the pear has developed (0 on a wall or floor)
    const hang = st && st.ny > 0.5 ? HANG * st.ny * Math.min(1, (1.25 - liveGrip(s)) / 0.9) * easeIn : 0;
    // sag: gravity's pull along the face, applied in proportion to the height off the face
    let sgx = 0, sgy = 0;
    if (st) {
      const tx = -st.ny, ty = st.nx, gt = ty;            // g_hat = (0, 1): its part along the face
      const k = SAG * gt * (1.25 - liveGrip(s)) * easeIn;
      sgx = tx * k; sgy = ty * k;
    }
    let mx = 0, my = 0;
    for (let i = 0; i < N; i++) {
      const q = REST[i];
      let rx = q.x * co - q.y * si, ry = q.x * si + q.y * co;
      if (st && c > 0) {
        const tx = -st.ny, ty = st.nx;
        const hn = rx * st.nx + ry * st.ny;
        const dn = hn * sn, dt = (rx * tx + ry * ty) * stn + lean * hn * R;
        rx = dn * st.nx + dt * tx; ry = dn * st.ny + dt * ty;
      }
      if (s.q !== 1) {
        [rx, ry] = dirScale(rx, ry, s.qn.x, s.qn.y, s.q);
        if (s.q > 1) {
          // dome taper: across-width grows toward the contact side (-qn) and shrinks away from it
          const h = (rx * s.qn.x + ry * s.qn.y) / R, w = 1 - TAPER * (s.q - 1) * Math.max(-1, Math.min(0.55, h)); // capped high up: the top stays a round cap, never a cone
          const ax = rx - s.qn.x * (h * R), ay = ry - s.qn.y * (h * R);
          rx = s.qn.x * h * R + ax * w; ry = s.qn.y * h * R + ay * w;
        }
      }
      if (hang > 0) {
        // pear: longer along gravity, narrow near the face (h < 0 there), full at the hanging bottom
        const h = (rx * st.nx + ry * st.ny) / R, w = 1 + hang * 1.6 * Math.max(-0.6, Math.min(1, h)), l = 1 + hang;
        const ax = rx - st.nx * h * R, ay = ry - st.ny * h * R;
        rx = st.nx * h * R * l + ax * w; ry = st.ny * h * R * l + ay * w;
      }
      if (sv !== 1) [rx, ry] = dirScale(rx, ry, vx, vy, sv);
      if (dg > 0.001) {
        const tx = -st.ny * dir, ty = st.nx * dir;
        let ut = rx * tx + ry * ty, un = rx * st.nx + ry * st.ny;
        const u = ut / R;                                   // -1 trailing .. 1 leading
        if (u > 0) { un *= 1 + DRAG * dg * 0.45 * u; ut *= 1 - DRAG * dg * 0.2 * u; }
        else { ut *= 1 + DRAG * dg * -u * 0.9; un *= 1 - DRAG * dg * -u * 0.35; }
        rx = ut * tx + un * st.nx; ry = ut * ty + un * st.ny;
      }
      if (st) { const hn = rx * st.nx + ry * st.ny + R; rx += sgx * hn; ry += sgy * hn; }
      goal[i].x = rx; goal[i].y = ry; mx += rx; my += ry;
    }
    // zero mean: a deformation bends the body, it never moves it
    mx /= N; my /= N;
    for (let i = 0; i < N; i++) { goal[i].x -= mx; goal[i].y -= my; }
  }
  // Scale by k along the unit axis (nx, ny) and by k^-P_AREA across it: M = k^-P (I - n n^T) + k n n^T.
  function dirScale(x, y, nx, ny, k) {
    const a = x * nx + y * ny, kp = Math.pow(k, -P_AREA);
    const px = x - nx * a, py = y - ny * a;
    return [px * kp + nx * a * k, py * kp + ny * a * k];
  }
  // A hit sets the squash scalar along the hit normal (the spring takes it from there), and puts the body into
  // most of that squash at once, flattened against the contact plane, so the frame that shows the hit (and the
  // hit-stop that holds it) is the impact pose, never the round body still arriving. The scale is about the
  // contact side (k along n, 1/k across: area kept), and every point keeps its velocity.
  function splat(s, nx, ny, impact, scale = 1) {
    const q = 1 - SPLAT * scale * Math.min(1, impact / V_HARD);
    if (q < s.q || s.qn.x !== nx || s.qn.y !== ny) { s.q = q; s.qv = 0; s.qn = { x: nx, y: ny }; }
    const cen = centroid(s.pts);
    let amin = Infinity, amax = -Infinity;
    for (const p of s.pts) { const a = (p.x - cen.x) * nx + (p.y - cen.y) * ny; amin = Math.min(amin, a); amax = Math.max(amax, a); }
    // the thickness along n becomes (1 - IMPACT_POSE (1 - q)) of round, whatever flight stretch it arrived with
    const k = Math.max(0.3, Math.min(1, (1 - IMPACT_POSE * (1 - q)) * 2 * R / Math.max(1, amax - amin)));
    // ...and the contact side is a flush face, not a round side touching at a point: the cap below a plane FLAT
    // deep is pressed onto that plane (a cut at depth f across a round side leaves a face sqrt(2 R f) wide each
    // way), then the body moves back by f so the face sits on the surface. On a floor the collision does this a
    // step later anyway; on a wall a body that arrives thin along n would otherwise freeze round.
    // (only on a hit that sticks: a ricochet leaves on the next steps and keeps its round side)
    const f = scale < 1 ? 0 : R * IMPACT_FLAT * Math.sqrt(Math.min(1, impact / V_HARD));
    for (const p of s.pts) {
      const dx = p.x - cen.x, dy = p.y - cen.y, a = dx * nx + dy * ny, tx = dx - nx * a, ty = dy - ny * a;
      const na = Math.max(amin, amin + (a - amin) * k - f);
      const x = cen.x + tx / k + nx * na, y = cen.y + ty / k + ny * na;
      p.ox += x - p.x; p.oy += y - p.y; p.x = x; p.y = y;
    }
  }

  // Launch direction from the centroid: toward the aim point, or along the surface normal with no aim.
  // Never closer to the surface than MIN_DOT.
  function aimDir(s, cen) {
    const st = s.stuck, n = st ? { x: st.nx, y: st.ny } : { x: 0, y: -1 };
    let dx, dy;
    if (s.aim) { dx = s.aim.x - cen.x; dy = s.aim.y - cen.y; } else { dx = n.x; dy = n.y; }
    // Forgiving aim: a press on or beside the blob means "up off this surface", not "skim along it". Inside
    // NEAR_AIM radii the launch is the normal, leaning toward the pointer's side in proportion to how far
    // along the face the pointer is.
    if (s.aim && Math.hypot(dx, dy) < NEAR_AIM * R) {
      const tx = -n.y, ty = n.x;
      const side = Math.max(-1, Math.min(1, (dx * tx + dy * ty) / (NEAR_AIM * R)));
      dx = n.x + tx * side * LEAN; dy = n.y + ty * side * LEAN;
    }
    let l = Math.hypot(dx, dy);
    if (l < 1e-6) { dx = n.x; dy = n.y; l = 1; }
    dx /= l; dy /= l;
    const dn = dx * n.x + dy * n.y;
    if (dn < MIN_DOT) {
      let tx = dx - n.x * dn, ty = dy - n.y * dn;
      const tl = Math.hypot(tx, ty);
      if (tl < 1e-6) { tx = -n.y; ty = n.x; } else { tx /= tl; ty /= tl; }
      const k = Math.sqrt(1 - MIN_DOT * MIN_DOT);
      dx = n.x * MIN_DOT + tx * k; dy = n.y * MIN_DOT + ty * k;
    }
    return { x: dx, y: dy };
  }

  function launch(s) {
    peel(s, true);
    const cen = centroid(s.pts), d = aimDir(s, cen), c = s.charge, v = launchSpeed(c);
    // The charge squash is let go here. Undamped, the stored squash recoils far past round (measured 3 : 1 along
    // the launch) and reads as a spindle, so for RECOIL_T after a launch the wobble damping is raised to
    // RECOIL_DAMP: the body springs to round and pops a little past it, and STRETCH_CAP holds the rest.
    s.recoil = RECOIL_T;
    for (const p of s.pts) {
      // keep the wobble it has, replace the travel with the launch
      p.ox = p.x - d.x * v * DT;
      p.oy = p.y - d.y * v * DT;
    }
    s.ignore = { rect: s.stuck.rect, until: s.t + IGNORE_T };
    s.stuck = null;
    s.heat = c;
    s.lastLaunch = { t: s.t, charge: c, dx: d.x, dy: d.y };
    s.launches++;
    s.q = 1 + POP * (0.4 + 0.6 * c); s.qv = 0; s.qn = { x: d.x, y: d.y };
    s.events.push({ type: 'launch', mag: c });
  }

  function letGo(s) {
    s.ignore = { rect: s.stuck.rect, until: s.t + IGNORE_T };
    // dropping off a ceiling: the pear does not snap round. The squash spring takes it as a stretch along gravity
    // (q > 1 about the vertical, so the dome taper keeps it narrow at the top where the strand pulls) and rings
    // down from there over the next frames
    if (s.stuck.ny > 0.5) { s.q = Math.max(s.q, DROP_STRETCH); s.qv = 0; s.qn = { x: 0, y: -1 }; }
    peel(s);
    s.stuck = null;
    s.events.push({ type: 'peel', mag: 1 });
  }
  // Leaving a face: up to three strands of goo from the points that were touching it, anchored where they touched.
  // A launch pulls at most two short ones from the edges of the contact, which neck and snap within a few steps.
  function peel(s, launching = false) {
    const att = s._att.length ? s._att : s._lastAtt;
    if (!att.length) return;
    if (launching) {
      const ends = att.length === 1 ? [att[0]] : [att[0], att[att.length - 1]];
      for (const i of ends) addStrand(s, i, R * (0.45 + rand(s) * 0.25));
      return;
    }
    const pick = att.length <= 3 ? att : [att[0], att[Math.floor(att.length / 2)], att[att.length - 1]];
    for (const i of pick) addStrand(s, i, R * (1.1 + rand(s) * 0.7));
  }
  function addStrand(s, i, len) {
    const st = s.stuck, r = RECTS[st.rect], p = s.pts[i];
    const f = faceDist(p, r, st.axis, st.sign);
    s.strands.push({ ax: p.x - st.nx * f.d, ay: p.y - st.ny * f.d, i, len, born: s.t });
    while (s.strands.length > STRAND_MAX) s.strands.shift();
  }

  function land(s, hit, impact) {
    s.stuck = hit;
    s._lastAtt = [];
    s.grip = gripFor(s.heat);
    s.lost = 0;
    s.suck = 1;
    splash(s, hit, impact);
    s.smears.push({ x: hit.cx, y: hit.cy, nx: hit.nx, ny: hit.ny, w: R * (hit.ny > 0.5 ? 0.45 : 0.5 + 0.3 * Math.min(1, impact / V_HARD)), born: s.t }); // half-width: never wider than the body (on an underside, the hanging neck)
    s._smear = { x: hit.cx, y: hit.cy };
    s.events.push({ type: 'land', mag: impact });
  }

  // Every hit, stuck or ricochet: record it (the face blinks, the splash flicks) and throw droplets.
  function splash(s, hit, impact, light = false) {
    s.landed = { t: s.t, impact, x: hit.cx, y: hit.cy, nx: hit.nx, ny: hit.ny };
    splat(s, hit.nx, hit.ny, impact, light ? 0.8 : 1);
    // splash: droplets thrown off the contact, more for a harder hit (a ricochet throws half as many)
    const n = Math.min(8, Math.floor(impact / 90)) >> (light ? 1 : 0);
    const tx = -hit.ny, ty = hit.nx;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;                        // alternate sides, so the splash is even
      const spread = 0.55 + rand(s) * 0.7;                // angle off the normal, outward
      const sp = (0.38 + rand(s) * 0.4) * impact;
      const dx = hit.nx * Math.cos(spread) + tx * side * Math.sin(spread);
      const dy = hit.ny * Math.cos(spread) + ty * side * Math.sin(spread);
      const edge = R * (1.0 + rand(s) * 0.25);           // from the rim of the flattened contact
      s.drops.push({ x: hit.cx + tx * side * edge + hit.nx * 2, y: hit.cy + ty * side * edge + hit.ny * 2,
        vx: dx * sp, vy: dy * sp, r: 1.5 + rand(s) * 1.8, born: s.t });
    }
    while (s.drops.length > 40) s.drops.shift();
  }

  // ---------- one fixed step ----------
  // inp: { hold: boolean, aim: {x, y} | null }
  function step(s, inp = {}) {
    const hold = !!inp.hold;
    if (inp.aim !== undefined) s.aim = inp.aim ? { x: inp.aim.x, y: inp.aim.y } : null;
    s.events.length = 0;

    // input: press starts a charge; release starts the anticipation (the squash deepens for ANTIC_STEPS), then
    // the launch. The charge is taken at the release, so the anticipation costs no power.
    if (s.antic) {
      if (!s.stuck) s.antic = null;
      else if (--s.antic.left <= 0) { s.charge = s.antic.charge; s.antic = null; launch(s); }
    }
    if (hold && !s.holding && !s.antic) { s.holding = true; s.chargeT = 0; if (s.stuck) s.events.push({ type: 'charge', mag: 0 }); }
    if (!hold && s.holding) {
      s.holding = false;
      if (s.stuck) s.antic = { left: ANTIC_STEPS, charge: chargeOf(s.chargeT) };
      s.chargeT = 0;
    }
    if (s.holding && s.stuck) s.chargeT += DT;
    s.charge = s.antic ? Math.min(1, s.antic.charge + ANTIC) : s.holding && s.stuck ? chargeOf(s.chargeT) : 0;

    // the squash spring: q'' = -w^2 (q - 1) - 2 zeta w q' (semi-implicit Euler, stable at w dt = 0.31)
    const w = 2 * Math.PI * SQ_F;
    s.qv += (-w * w * (s.q - 1) - 2 * SQ_ZETA * w * s.qv) * DT;
    s.q += s.qv * DT;
    if (Math.abs(s.q - 1) < 1e-4 && Math.abs(s.qv) < 1e-3) { s.q = 1; s.qv = 0; }
    s.suck *= Math.exp(-DT / SUCK);

    // grip bookkeeping
    if (s.stuck) {
      const pull = Math.max(0, s.stuck.ny);           // n . g_hat with g_hat = (0, 1)
      s.grip = Math.max(0, s.grip - DRAIN * pull * DT);
      if (s.stuck.ny < -0.7) s.heat = Math.max(0, s.heat - HEAT_COOL * DT);
      if (liveGrip(s) < H_MIN) { letGo(s); s.holding && (s.chargeT = 0); s.charge = 0; }
    }

    // integrate (Verlet), with wobble damping relative to the centroid and the grip's slide damping
    const pts = s.pts;
    const vel = velocity(pts);
    const cvx = vel.x * DT, cvy = vel.y * DT;
    let gx = cvx, gy = cvy; // the centroid displacement after grip
    if (s.stuck) {
      const tx = -s.stuck.ny, ty = s.stuck.nx;
      const vt = cvx * tx + cvy * ty;
      s.slideV = vt / DT;
      const want = Math.min(1, Math.abs(s.slideV) / V_DRAG);
      s.drag += (want - s.drag) * (1 - Math.exp(-DT / 0.06));
      const keep = Math.exp(-MU * liveGrip(s) * DT);
      gx -= tx * vt * (1 - keep); gy -= ty * vt * (1 - keep);
      // and away from the face: the same viscous grip, so a hard landing does not bounce off and a ceiling
      // hang creeps rather than drops. Letting go is the grip running out (H_MIN), never a rebound.
      const va = cvx * s.stuck.nx + cvy * s.stuck.ny;
      if (va > 0) { gx -= s.stuck.nx * va * (1 - keep); gy -= s.stuck.ny * va * (1 - keep); }
    }
    if (!s.stuck) { s.drag *= Math.exp(-DT / 0.06); s.slideV = 0; }
    const rd = s.recoil > 0 ? REL_DAMP + (RECOIL_DAMP - REL_DAMP) * (s.recoil / RECOIL_T) : REL_DAMP;
    if (s.recoil > 0) s.recoil = Math.max(0, s.recoil - DT);
    for (const p of pts) {
      let vx = p.x - p.ox, vy = p.y - p.oy;
      vx = gx + (vx - cvx) * (1 - rd);
      vy = gy + (vy - cvy) * (1 - rd);
      vx *= 1 - AIR; vy *= 1 - AIR;
      p.ox = p.x; p.oy = p.y;
      p.x += vx;
      p.y += vy + GRAV * DT * DT;
    }

    // constraints
    const goal = s._goal || (s._goal = REST.map(() => ({ x: 0, y: 0 })));
    const alpha = 1 - Math.pow(1 - SHAPE_ALPHA, 1 / ITER);
    const counts = new Map(); // "rect:axis:sign" -> contacts in the last pass
    let attached = 0;
    for (let it = 0; it < ITER; it++) {
      const last = it === ITER - 1;
      // shape matching
      const cen = centroid(pts);
      targetShape(s, cen, goal);
      for (let i = 0; i < N; i++) {
        pts[i].x += (cen.x + goal[i].x - pts[i].x) * alpha;
        pts[i].y += (cen.y + goal[i].y - pts[i].y) * alpha;
      }
      // skin: rest lengths follow the target shape, so a squish is not fought by the skin
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, a = pts[i], b = pts[j];
        const L0 = Math.hypot(goal[j].x - goal[i].x, goal[j].y - goal[i].y);
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9;
        const k = (EDGE_K * (L - L0)) / L / 2;
        a.x += dx * k; a.y += dy * k; b.x -= dx * k; b.y -= dy * k;
      }
      // pressure
      let w = 0;
      const A = area(pts);
      for (let i = 0; i < N; i++) {
        const n1 = pts[(i + 1) % N], p1 = pts[(i - 1 + N) % N];
        const gxi = 0.5 * (n1.y - p1.y), gyi = 0.5 * (p1.x - n1.x);
        w += gxi * gxi + gyi * gyi;
      }
      const lam = (AREA_K * (A0 - A)) / (w || 1e-9);
      const grads = [];
      for (let i = 0; i < N; i++) {
        const n1 = pts[(i + 1) % N], p1 = pts[(i - 1 + N) % N];
        grads.push(0.5 * (n1.y - p1.y), 0.5 * (p1.x - n1.x));
      }
      for (let i = 0; i < N; i++) { pts[i].x += lam * grads[2 * i]; pts[i].y += lam * grads[2 * i + 1]; }
      // adhesion to the held face
      if (s.stuck) {
        const r = RECTS[s.stuck.rect], h = liveGrip(s), reach = ADH_REACH0 + ADH_REACH1 * h + SUCK_REACH * s.suck;
        const kk = ADH_K * Math.min(1, h + s.suck);
        let n = 0;
        if (last) s._att.length = 0;
        for (let i = 0; i < N; i++) {
          const p = pts[i];
          const f = faceDist(p, r, s.stuck.axis, s.stuck.sign);
          if (f.over && f.d < reach) {
            n++;
            if (last && f.d < ADH_REACH0 + 1) s._att.push(i);
            if (f.d > 0) { const k = f.d * kk * (1 - f.d / reach); p.x -= s.stuck.nx * k; p.y -= s.stuck.ny * k; }
          }
        }
        if (last) { attached = n; if (s._att.length) s._lastAtt = s._att.slice(); }
      }
      // collisions
      for (const p of pts) {
        for (const r of RECTS) {
          const hit = pushOut(p, r);
          if (hit && last) {
            const key = `${r.id}:${hit.axis}:${hit.sign}`;
            const e = counts.get(key) || { rect: r.id, axis: hit.axis, sign: hit.sign, n: 0, x: 0, y: 0 };
            e.n++; e.x += p.x; e.y += p.y;
            counts.set(key, e);
          }
        }
      }
      // a last line of defence: the playfield
      for (const p of pts) { p.x = Math.min(W, Math.max(0, p.x)); p.y = Math.min(H, Math.max(0, p.y)); }
    }

    // contacts: landing, moving onto a floor, sliding off
    let best = null;
    for (const e of counts.values()) {
      if (!s.stuck && e.rect === s.ignore.rect && s.t < s.ignore.until) continue;
      if (!best || e.n > best.n) best = e;
    }
    const asHit = (e) => {
      const n = faceNormal(RECTS[e.rect], e.axis, e.sign);
      return { rect: e.rect, axis: e.axis, sign: e.sign, nx: n.x, ny: n.y, cx: e.x / e.n, cy: e.y / e.n };
    };
    if (s.bounce) {
      // A ricochet in progress: the body squashes into the face first (the collisions do that), and the
      // rebound is applied once it has stopped moving in, so every bounce shows its squash.
      const b = s.bounce, v = velocity(pts), vn = v.x * b.nx + v.y * b.ny;
      if (vn > -30 || s.t - b.t > 0.12) {
        const vt = v.x * -b.ny + v.y * b.nx;
        const add = b.speed - vn, slip = -vt * (1 - BOUNCE_SLIP);
        const ax = b.nx * add - b.ny * slip, ay = b.ny * add + b.nx * slip;
        for (const p of pts) { p.ox -= ax * DT; p.oy -= ay * DT; }
        s.heat *= BOUNCE_COOL;
        s.ignore = { rect: b.rect, until: s.t + 0.06 };
        s.bounce = null;
        s.bounces++;
        s.events.push({ type: 'rebound', mag: b.speed });
      }
    } else if (!s.stuck) {
      if (best) {
        const hit = asHit(best);
        const impact = Math.max(0, -(vel.x * hit.nx + vel.y * hit.ny));
        const e = REST_MAX * s.heat * s.heat;
        if (e * impact >= BOUNCE_MIN) {
          s.bounce = { rect: hit.rect, nx: hit.nx, ny: hit.ny, speed: e * impact, t: s.t };
          splash(s, hit, impact, true);
          s.events.push({ type: 'bounce', mag: impact });
        } else land(s, hit, impact);
      }
    } else {
      // slid onto something that holds you up better (a wall slide reaching the floor): move onto it
      for (const e of counts.values()) {
        const h = asHit(e);
        if (h.ny < s.stuck.ny - 0.3 && e.n >= 2) { s.stuck = h; s.grip = Math.max(s.grip, gripFor(s.heat)); s.lost = 0; break; }
      }
      if (attached === 0) { if (++s.lost >= LOST_STEPS) letGo(s); } else s.lost = 0;
    }
    if (s.stuck && s.stuck.cx !== undefined) { delete s.stuck.cx; delete s.stuck.cy; }

    // the wet trail and the webbing a slide leaves behind
    if (s.stuck && s._att.length) {
      const st = s.stuck, r = RECTS[st.rect];
      let x = 0, y = 0, lo = Infinity, hi = -Infinity, trail = -1, tmin = Infinity;
      const tx = -st.ny * (s.slideV >= 0 ? 1 : -1), ty = st.nx * (s.slideV >= 0 ? 1 : -1);
      for (const i of s._att) {
        const p = pts[i], f = faceDist(p, r, st.axis, st.sign);
        const fx = p.x - st.nx * f.d, fy = p.y - st.ny * f.d;
        x += fx; y += fy;
        const u = fx * tx + fy * ty; lo = Math.min(lo, u); hi = Math.max(hi, u);
        if (u < tmin) { tmin = u; trail = i; }
      }
      x /= s._att.length; y /= s._att.length;
      const last = s._smear;
      if (!last || Math.hypot(x - last.x, y - last.y) >= SMEAR_STEP) {
        if (last && Math.abs(s.slideV) > 4) s.smears.push({ x, y, nx: st.nx, ny: st.ny, w: Math.max(4, (hi - lo) / 2), born: s.t });
        s._smear = { x, y };
      }
      while (s.smears.length > 90) s.smears.shift();
      s._strandT += DT;
      if (Math.abs(s.slideV) > 6 && s._strandT >= STRAND_EVERY && trail >= 0) {
        s._strandT = 0;
        addStrand(s, trail, R * (0.45 + rand(s) * 0.4));
      }
    } else { s._smear = null; }
    for (let i = s.strands.length - 1; i >= 0; i--) {
      const g = s.strands[i], p = pts[g.i];
      const d = Math.hypot(p.x - g.ax, p.y - g.ay);
      if (d > g.len || s.t - g.born > 1.6) {
        // snap: the strand breaks a little way from the surface and throws a droplet back toward it
        if (d > g.len) {
          const k = 0.35 + rand(s) * 0.3, mx = g.ax + (p.x - g.ax) * k, my = g.ay + (p.y - g.ay) * k;
          s.drops.push({ x: mx, y: my, vx: (g.ax - p.x) * 1.2 + (rand(s) - 0.5) * 40, vy: (g.ay - p.y) * 1.2, r: 1.2 + rand(s), born: s.t });
          s.events.push({ type: 'snap', mag: Math.min(1, d / (R * 1.8)) });
        }
        s.strands.splice(i, 1);
      }
    }

    // where the face looks: away from the held face, or up while flying
    const want = s.stuck ? { x: s.stuck.nx, y: s.stuck.ny } : { x: 0, y: -1 };
    const k = 1 - Math.exp(-10 * DT);
    s.face.x += (want.x - s.face.x) * k; s.face.y += (want.y - s.face.y) * k;
    const fl = Math.hypot(s.face.x, s.face.y) || 1; s.face.x /= fl; s.face.y /= fl;

    // droplets: ballistic, they leave a splat where they land
    for (let i = s.drops.length - 1; i >= 0; i--) {
      const d = s.drops[i];
      d.vy += GRAV * DT; d.x += d.vx * DT; d.y += d.vy * DT;
      const hitRect = RECTS.find((r) => insideRect(d.x, d.y, r));
      if (hitRect || s.t - d.born > 1.5) {
        if (hitRect) { s.splats.push({ x: d.x, y: d.y, r: d.r * 1.6, born: s.t, rect: hitRect.id }); s.events.push({ type: 'drip', mag: d.r }); }
        s.drops.splice(i, 1);
      }
    }
    while (s.splats.length > 30) s.splats.shift();

    s.t += DT; s.steps++;
    return s;
  }

  // ---------- the trajectory preview (what render.js draws while charging) ----------
  // The centroid's ballistic path for a launch now: dots every `every` seconds until it would touch a surface.
  // Pure: reads s, never changes it.
  function preview(s, every = 0.055, maxT = 1.1) {
    if (!s.holding || !s.stuck) return [];
    const cen = centroid(s.pts), d = aimDir(s, cen), v = launchSpeed(s.charge);
    const out = [], h = 1 / 240;
    let x = cen.x, y = cen.y, vx = d.x * v, vy = d.y * v, t = 0, next = every;
    const skip = s.stuck.rect;
    while (t < maxT) {
      vy += GRAV * h; x += vx * h; y += vy * h; t += h;
      const hit = RECTS.find((r) => (r.id !== skip || t > 0.15) && insideRect(x, y, r, R * 0.75));
      if (hit || x < 0 || x > W || y < 0 || y > H) { out.push({ x, y, t, end: true }); break; }
      if (t >= next) { out.push({ x, y, t, end: false }); next += every; }
    }
    return out;
  }

  // ---------- scripted input (what ./shot and the tests use) ----------
  // script: { holds: [{ t0, t1, aim: {x, y} | null }], aim: {x, y} | null }
  function inputAt(script, t) {
    for (const h of script.holds || []) {
      if (t >= h.t0 - 1e-9 && t < h.t1 - 1e-9) return { hold: true, aim: h.aim !== undefined ? h.aim : (script.aim || null) };
    }
    // just released: keep that hold's aim, so the release launches where that hold pointed
    const prev = (script.holds || []).filter((h) => h.t1 - 1e-9 <= t && t < h.t1 + 0.1).pop();
    if (prev) return { hold: false, aim: prev.aim !== undefined ? prev.aim : (script.aim || null) };
    // between holds: the aim of the next hold if it has one (the eyes look where it goes next), else unchanged
    const next = (script.holds || []).find((h) => h.t0 > t);
    if (next && next.aim !== undefined) return { hold: false, aim: next.aim };
    if (script.aim) return { hold: false, aim: script.aim };
    return { hold: false };
  }
  function runTo(t, script = {}, seed = 1) {
    const s = newGame(seed);
    while (s.t < t - 1e-9) step(s, inputAt(script, s.t));
    return s;
  }
  // "0.5:1.2,2:2.3@400/300" -> holds; an @x/y after a hold aims that hold
  function parseHolds(str) {
    if (!str) return [];
    return str.split(',').filter(Boolean).map((part) => {
      const [span, at] = part.split('@');
      const [t0, t1] = span.split(':').map(Number);
      const h = { t0, t1 };
      if (at) { const [x, y] = at.split('/').map(Number); h.aim = { x, y }; }
      if (!(Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0)) throw new Error(`bad hold: ${part}`);
      return h;
    });
  }

  const SIM = {
    DT, W, H, N, R, PR, GRAV, A0, NEAR_AIM, REST_MAX, BOUNCE_MIN, CHARGE_T, VMIN, VMAX, GRIP_K, MU, DRAIN, H_MIN, RECTS, LANTERN, START, REST,
    V_HARD, SPLAT, SQ_ZETA, SQ_F, STRETCH, STRETCH_CAP, ANTIC_STEPS, IMPACT_POSE, liveGrip,
    newGame, step, preview, centroid, area, velocity, chargeOf, launchSpeed, gripFor, liveGrip, aimDir, faceDist,
    insideRect, inputAt, runTo, parseHolds,
  };
  if (typeof module === 'object' && module.exports) module.exports = SIM;
  else root.BlobSim = SIM;
})(typeof self !== 'undefined' ? self : this);
