// Rules tests. Run: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/sim.js');
const { replay } = require('./replay.js');

const { DT, R, PR, RECTS } = S;
const steps = (s, seconds, inp = {}) => { const n = Math.round(seconds / DT); for (let i = 0; i < n; i++) S.step(s, inp); return s; };
const size = (s) => {
  const xs = s.pts.map((p) => p.x), ys = s.pts.map((p) => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
// Put the blob against a face, holding it with the grip a launch of charge `heat` would leave.
function heldOn(rectId, axis, sign, at, heat = 0) {
  const s = S.newGame(1, at);
  const r = RECTS[rectId];
  const n = axis === 0 ? { x: sign * r.c, y: sign * r.s } : { x: -sign * r.s, y: sign * r.c };
  s.stuck = { rect: rectId, axis, sign, nx: n.x, ny: n.y };
  s.heat = heat; s.grip = S.gripFor(heat);
  return s;
}
// When does a scripted run first land after its first launch, and on what?
function firstLanding(script, limit = 5) {
  const s = S.newGame(1);
  let launched = false;
  while (s.t < limit) {
    S.step(s, S.inputAt(script, s.t));
    if (!s.stuck) launched = true;
    else if (launched) return { t: s.t, rect: s.stuck.rect, s };
  }
  return null;
}
// Release: the launch comes ANTIC_STEPS after the release step (the anticipation), so step through it.
function release(s, aim) {
  const n = s.launches;
  for (let k = 0; k <= S.ANTIC_STEPS && s.launches === n; k++) S.step(s, aim === undefined ? { hold: false } : { hold: false, aim });
  return s;
}
const insideAny = (p) => RECTS.some((r) => S.insideRect(p.x, p.y, r, PR - 0.5));

test('the same seed and inputs give the same state, step for step', () => {
  const script = { holds: S.parseHolds('0.3:0.9@100/400,2:2.6@500/200,3.5:4.5') };
  const a = S.runTo(6, script, 7), b = S.runTo(6, script, 7);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('at rest on the floor: still, round-ish, area kept, nothing inside the stone', () => {
  const s = steps(S.newGame(1), 2);
  const v = S.velocity(s.pts);
  assert.ok(Math.hypot(v.x, v.y) < 1, `still (speed ${Math.hypot(v.x, v.y).toFixed(2)})`);
  const { w, h } = size(s);
  assert.ok(h / w > 0.7 && h / w < 1, `sags a little, not a puddle (h/w ${(h / w).toFixed(2)})`);
  assert.ok(Math.abs(S.area(s.pts) / S.A0 - 1) < 0.02, 'the pressure term keeps the area');
  assert.ok(!s.pts.some(insideAny));
  assert.equal(s.stuck.rect, 0);
});

test('holding squashes the body against the face it holds, and the squash comes from the physics', () => {
  const s = steps(S.newGame(1), 1);
  const before = size(s);
  steps(s, 0.8, { hold: true });
  const after = size(s);
  assert.ok(s.charge > 0.8);
  assert.ok(after.h < before.h * 0.75, `flatter (${before.h.toFixed(1)} -> ${after.h.toFixed(1)})`);
  assert.ok(after.w > before.w * 1.2, `wider (${before.w.toFixed(1)} -> ${after.w.toFixed(1)})`);
  assert.ok(Math.abs(S.area(s.pts) / S.A0 - 1) < 0.03, 'still the same amount of jelly');
});

test('charging does not move the blob along the floor', () => {
  const s = steps(S.newGame(1), 1);
  const x0 = S.centroid(s.pts).x;
  steps(s, 1.2, { hold: true, aim: { x: 0, y: 500 } });
  assert.ok(Math.abs(S.centroid(s.pts).x - x0) < 12, `drift ${(S.centroid(s.pts).x - x0).toFixed(1)}`);
});

test('a longer squish jumps higher (straight up from the start, open air above)', () => {
  const rise = (hold) => {
    const s = steps(S.newGame(1), 0.5);
    const y0 = S.centroid(s.pts).y;
    steps(s, hold, { hold: true });
    let top = y0;
    for (let i = 0; i < 240; i++) { S.step(s, {}); top = Math.min(top, S.centroid(s.pts).y); }
    return y0 - top;
  };
  const r = [0.05, 0.2, 0.4, 0.8].map(rise);
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1] + 10, `rises ${r.map((x) => x.toFixed(0)).join(', ')}`);
});

test('the launch goes toward the aim, and never into the surface it leaves', () => {
  let s = steps(S.newGame(1), 0.5);
  steps(s, 0.4, { hold: true, aim: { x: 40, y: 860 - 300 } });
  release(s);
  steps(s, 0.05);
  let v = S.velocity(s.pts);
  assert.ok(v.x < -200 && v.y < -200, 'up and to the left');
  s = steps(S.newGame(1), 0.5);
  steps(s, 0.4, { hold: true, aim: { x: 600, y: 900 } }); // aimed down into the floor
  release(s);
  v = S.velocity(s.pts);
  assert.ok(v.y < -100, 'still leaves the floor upward');
});

test('a longer squish lands with a looser grip', () => {
  const grip = (hold) => {
    const l = firstLanding({ holds: [{ t0: 0.3, t1: 0.3 + hold, aim: { x: 450, y: 560 } }] }); // both reach the fungus cap
    assert.ok(l, 'it lands');
    assert.ok(Math.abs(l.s.grip - S.gripFor(l.s.heat)) < 1e-9, 'grip is 1 - K * heat, after any ricochets');
    return l.s.grip;
  };
  const a = grip(0.2), b = grip(0.8);
  assert.ok(b < a - 0.15, `grip ${a.toFixed(2)} after a short squish, ${b.toFixed(2)} after a long one`);
});

test('it sticks to a wall and slides down slowly; a loose grip slides faster', () => {
  const slide = (heat) => {
    const s = heldOn(1, 0, 1, { x: 24 + R + PR, y: 250 }, heat); // a clear run of wall down to the slab at y 472
    steps(s, 0.3);
    const y0 = S.centroid(s.pts).y;
    steps(s, 0.5);
    assert.equal(s.stuck && s.stuck.rect, 1, 'still on the wall');
    return (S.centroid(s.pts).y - y0) / 0.5;
  };
  const firm = slide(0), loose = slide(1);
  assert.ok(firm > 3 && firm < 40, `a firm grip creeps (${firm.toFixed(1)} units/s)`);
  assert.ok(loose > firm * 2.5, `a loose grip slides (${loose.toFixed(1)} vs ${firm.toFixed(1)})`);
});

test('a wall does not drain the grip; a ceiling does, and drops the blob sooner when the grip is loose', () => {
  const wall = heldOn(1, 0, 1, { x: 24 + R + PR, y: 300 }, 0);
  steps(wall, 1);
  assert.equal(wall.grip, 1);
  const hang = (heat) => {
    const r = RECTS[5];
    const s = heldOn(5, 1, 1, { x: r.cx, y: r.cy + r.hh + PR + R }, heat);
    let t = 0;
    while (s.stuck && t < 5) { S.step(s, {}); t += DT; }
    return t;
  };
  const firm = hang(0), loose = hang(1);
  assert.ok(firm > 1 && firm < 2, `a firm grip hangs about a second (${firm.toFixed(2)} s)`);
  assert.ok(loose < 0.3, `a loose grip lets go almost at once (${loose.toFixed(2)} s)`);
});

test('a small hop sticks where it lands (no ricochet), squashes, and throws droplets that leave splats', () => {
  const l = firstLanding({ holds: [{ t0: 0.5, t1: 0.8 }] });
  assert.ok(l && l.rect === 0, 'lands back on the floor');
  const s = l.s;
  assert.equal(s.bounces, 0);
  assert.ok(s.landed.impact > 400);
  assert.ok(s.drops.length >= 4);
  let flattest = Infinity;
  for (let i = 0; i < 30; i++) { S.step(s, {}); assert.ok(s.stuck, 'stays stuck through the squash'); flattest = Math.min(flattest, size(s).h); }
  assert.ok(flattest < 2 * R * 0.8, `squashed on impact (h ${flattest.toFixed(1)})`);
  steps(s, 1.5);
  assert.equal(s.drops.length, 0);
  assert.ok(s.splats.length >= 2);
});

test('it can slide off the end of a face and fall', () => {
  // on the side face of the low ledge, with a loose grip: the face is only 28 units tall
  const r = RECTS[4];
  const s = heldOn(4, 0, 1, { x: r.cx + r.hw + PR + R, y: r.cy }, 1);
  let left = false;
  for (let i = 0; i < 240 && !left; i++) { S.step(s, {}); if (!s.stuck || s.stuck.rect !== 4) left = true; }
  assert.ok(left, 'slid off the ledge');
});

test('ten seconds of busy input stays finite, in the room and the same size', () => {
  const s = S.newGame(3);
  for (let i = 0; i < 1200; i++) {
    const ph = Math.floor(i / 70) % 3;
    S.step(s, { hold: ph === 0, aim: { x: (i * 37) % 600, y: (i * 53) % 900 } });
    for (const p of s.pts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  }
  assert.ok(s.launches >= 4);
  assert.ok(Math.abs(S.area(s.pts) / S.A0 - 1) < 0.05);
  const c = S.centroid(s.pts);
  assert.ok(c.x > 24 && c.x < 576 && c.y > 24 && c.y < 860);
});

test('scripted holds parse, aims carry, and bad ones are refused', () => {
  const h = S.parseHolds('0.5:1.2,2:2.3@400/300');
  assert.deepEqual(h, [{ t0: 0.5, t1: 1.2 }, { t0: 2, t1: 2.3, aim: { x: 400, y: 300 } }]);
  assert.throws(() => S.parseHolds('1:0.5'));
  assert.deepEqual(S.inputAt({ holds: h }, 1.9), { hold: false, aim: { x: 400, y: 300 } });
  assert.deepEqual(S.inputAt({ holds: h }, 3), { hold: false });
});

test('a big launch ricochets: it squashes into a surface, pings off, and sticks once the heat is spent', () => {
  // full squish straight up from the start: up into open air, back down onto the floor, hard
  const s = S.newGame(1);
  steps(s, 0.5);
  steps(s, 1.2, { hold: true });
  S.step(s, {});
  let firstHit = null, squashed = Infinity, rose = false;
  for (let i = 0; i < 6 * 120; i++) {
    S.step(s, {});
    if (s.bounce && !firstHit) firstHit = s.t;
    if (s.bounce) squashed = Math.min(squashed, size(s).h);
    if (s.bounces >= 1 && S.velocity(s.pts).y < -150) rose = true;
    if (s.stuck && s.bounces >= 1) break;
  }
  assert.ok(firstHit, 'the hit turned into a ricochet, not a stick');
  assert.ok(squashed < 2 * R * 0.85, `it squashed before it rebounded (h ${squashed.toFixed(1)})`);
  assert.ok(rose, 'it went back up off the floor');
  assert.ok(s.stuck, 'and stuck in the end');
  assert.ok(s.bounces >= 1 && s.bounces <= 3, `pinged ${s.bounces} times`);
  assert.ok(s.heat <= 0.6 + 1e-9, `each ricochet spends heat (${s.heat.toFixed(2)} left)`);
});

test('restitution scales with heat: none for a cool blob, up to REST_MAX for a hot one', () => {
  const hit = (heat) => {
    const s = S.newGame(1, { x: 300, y: 700 });
    s.stuck = null; s.heat = heat;
    for (const p of s.pts) { p.oy = p.y - 900 * DT; p.ox = p.x; } // falling at 900 units/s
    for (let i = 0; i < 240 && !s.stuck; i++) S.step(s, {});
    return s.bounces;
  };
  assert.equal(hit(0), 0);
  assert.equal(hit(0.3), 0);
  assert.ok(hit(1) >= 1);
});

test('a press on or beside the blob launches up off the surface, leaning toward the press', () => {
  const dirFor = (aim) => {
    const s = steps(S.newGame(1), 0.5);
    steps(s, 0.6, { hold: true, aim });
    release(s, aim);
    return s.lastLaunch;
  };
  const c = S.centroid(steps(S.newGame(1), 0.5).pts);
  const on = dirFor({ x: c.x, y: c.y });
  assert.ok(on.dy < -0.99, 'a press dead centre goes straight up');
  const right = dirFor({ x: c.x + 2 * R, y: c.y + 4 }); // beside it, at its own height
  assert.ok(right.dy < -0.85 && right.dx > 0.15, `beside: up and a little right (${right.dx.toFixed(2)}, ${right.dy.toFixed(2)})`);
  const far = dirFor({ x: c.x + 260, y: c.y - 260 }); // well away: toward the pointer, as before
  assert.ok(Math.abs(far.dx + far.dy) < 0.05, 'far: along the pointer');
});

test('the preview arc is where the blob actually goes', () => {
  const s = steps(S.newGame(1), 0.5);
  const aim = { x: 520, y: 520 };
  steps(s, 0.5, { hold: true, aim });
  const dots = S.preview(s);
  assert.ok(dots.length >= 5, 'a few dots');
  release(s, aim);
  const t0 = s.lastLaunch.t;
  const at = dots[3];
  while (s.t - t0 < at.t - 1e-9) S.step(s, {});
  const c = S.centroid(s.pts);
  assert.ok(Math.hypot(c.x - at.x, c.y - at.y) < 12, `the 4th dot is within 12 units of the blob then (${Math.hypot(c.x - at.x, c.y - at.y).toFixed(1)})`);
});

test("Andrew's first play (2026-12-18): his presses on the blob get him off the floor section", () => {
  // He pressed on or right beside the blob; in round 1 that skimmed along the floor and his best height all
  // run was y = 606. Leaving the floor section means the centroid gets above y = 500 at least once.
  const run = require('./runs/2026-12-18-first-play.json');
  let best = Infinity;
  replay(run, (s) => { best = Math.min(best, S.centroid(s.pts).y); });
  assert.ok(best < 500, `highest point y = ${best.toFixed(0)}`);
});

test('a scripted release launches toward its own hold, not the next one', () => {
  const one = S.parseHolds('0.5:1.3@30/300'), two = S.parseHolds('0.5:1.3@30/300,2.2:2.6@600/100');
  const a = S.runTo(1.35, { holds: one }), b = S.runTo(1.35, { holds: two });
  assert.deepEqual(a.lastLaunch, b.lastLaunch);
});

// ---------- feel ----------
// the principal axis of the body (unit vector) and its aspect ratio, from the second moments of the ring
function axis(s) {
  const c = S.centroid(s.pts); let xx = 0, yy = 0, xy = 0;
  for (const p of s.pts) { const x = p.x - c.x, y = p.y - c.y; xx += x * x; yy += y * y; xy += x * y; }
  const th = 0.5 * Math.atan2(2 * xy, xx - yy), tr = xx + yy, d = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy);
  return { x: Math.cos(th), y: Math.sin(th), ratio: Math.sqrt((tr + d) / Math.max(1e-9, tr - d)) };
}

test('a hit sets one squash scalar that springs back through an overshoot and settles in about a quarter second', () => {
  const s = S.newGame(1, { x: 300, y: 600 });
  s.stuck = null;
  for (const p of s.pts) { p.oy = p.y - 1000 * DT; p.ox = p.x; } // falling at 1000 units/s
  let hitT = null, low = 1, high = 1;
  for (let i = 0; i < 240; i++) {
    S.step(s, {});
    if (s.events.some((e) => e.type === 'land') && hitT === null) { hitT = s.t; low = s.q; }
    if (hitT !== null) { low = Math.min(low, s.q); high = Math.max(high, s.q); if (s.t - hitT > 0.5) break; }
  }
  assert.ok(hitT !== null, 'it landed');
  const want = 1 - S.SPLAT * Math.min(1, s.landed.impact / S.V_HARD);
  assert.ok(Math.abs(low - want) < 0.02, `splat depth q = ${low.toFixed(3)} (want ${want.toFixed(3)})`);
  assert.ok(high > 1.05, `it overshoots past round (${high.toFixed(3)})`);
  assert.equal(s.q, 1, 'and settles back to exactly 1');
});

test('in flight the body stretches along its velocity, also on a diagonal launch', () => {
  const s = steps(S.newGame(1), 0.5);
  steps(s, 0.7, { hold: true, aim: { x: 560, y: 560 } });
  release(s, { x: 560, y: 560 });
  steps(s, 0.08);
  const v = S.velocity(s.pts), sp = Math.hypot(v.x, v.y), a = axis(s);
  const cos = Math.abs((a.x * v.x + a.y * v.y) / sp);
  assert.ok(Math.abs(v.x) > 200 && v.y < -200, 'a diagonal flight');
  assert.ok(cos > Math.cos((15 * Math.PI) / 180), `long axis within 15 degrees of the velocity (cos ${cos.toFixed(3)})`);
  assert.ok(a.ratio > 1.15, `visibly stretched (${a.ratio.toFixed(2)} : 1)`);
});

test('a release winds up for ANTIC_STEPS steps (deeper squash), then launches with the charge it was released at', () => {
  const s = steps(S.newGame(1), 0.5);
  steps(s, 0.6, { hold: true });
  const c = s.charge, h0 = axis(s).ratio, n = s.launches;
  let k = 0;
  S.step(s, { hold: false }); k++;
  let deeper = 0;
  while (s.launches === n && k < 10) { deeper = Math.max(deeper, axis(s).ratio); S.step(s, { hold: false }); k++; }
  assert.equal(k, S.ANTIC_STEPS + 1, 'the launch comes on the step after the wind-up');
  assert.ok(Math.abs(s.lastLaunch.charge - c) < 1e-9, 'no power lost to the wind-up');
  assert.ok(deeper >= h0, 'the squash deepens during the wind-up');
  assert.ok(s.q > 1, 'and the launch pops (stretch along the launch)');
});

test('leaving a surface pulls goo strands that stretch and snap, throwing droplets', () => {
  const s = steps(S.newGame(1), 0.5);
  steps(s, 0.3, { hold: true });
  release(s);
  assert.ok(s.strands.length >= 2, `strands on take-off (${s.strands.length})`);
  let snaps = 0, drops = 0;
  for (let i = 0; i < 60; i++) { const before = s.drops.length; S.step(s, {}); snaps += s.events.filter((e) => e.type === 'snap').length; drops += Math.max(0, s.drops.length - before); }
  assert.ok(snaps >= 2, `they snap (${snaps})`);
  assert.equal(s.strands.length, 0, 'all gone within half a second');
  assert.ok(drops >= 2, 'with droplets');
});

test('sliding drags the body into a teardrop and leaves a wet trail and webbing behind', () => {
  const s = heldOn(1, 0, 1, { x: 24 + R + PR, y: 200 }, 1); // loose: a quick slide down the left wall
  let strands = 0;
  for (let i = 0; i < 60; i++) { S.step(s, {}); strands = Math.max(strands, s.strands.length); }
  assert.equal(s.stuck && s.stuck.rect, 1);
  assert.ok(s.drag > 0.5, `drag ${s.drag.toFixed(2)}`);
  const c = S.centroid(s.pts);
  let lead = 0, trail = 0;
  for (const p of s.pts) { lead = Math.max(lead, p.y - c.y); trail = Math.max(trail, c.y - p.y); }
  assert.ok(trail > lead * 1.1, `the trailing edge (up) stretches past the leading edge (${trail.toFixed(1)} vs ${lead.toFixed(1)})`);
  assert.ok(s.smears.length >= 3, `a wet trail (${s.smears.length} marks)`);
  assert.ok(strands >= 1, 'webbing behind it');
});

test('contact pulls the blob in (suction) for a moment, then lets the grip take over', () => {
  const l = firstLanding({ holds: [{ t0: 0.5, t1: 0.8 }] });
  assert.ok(l && l.s.suck > 0.9, 'full suction at contact');
  const s = l.s;
  for (let i = 0; i < 30; i++) S.step(s, {});
  assert.ok(s.suck < 0.05, `gone a quarter second later (${s.suck.toFixed(3)})`);
});

test('every landing, ricochet and launch is reported once as an event, for sound', () => {
  const s = S.newGame(1);
  const seen = {};
  const script = { holds: S.parseHolds('0.5:1.4@100/100') };
  let catches = 0, was = true;
  while (s.t < 3.2) {
    S.step(s, S.inputAt(script, s.t));
    for (const e of s.events) seen[e.type] = (seen[e.type] || 0) + 1;
    if (s.stuck && !was) catches++; was = !!s.stuck;
  }
  assert.equal(seen.launch, 1);
  assert.equal(seen.land, catches, 'one land event per catch');
  assert.equal(seen.bounce, s.bounces);
  assert.equal(seen.rebound, s.bounces);
  assert.ok(seen.charge === 1 && seen.snap >= 1 && seen.drip >= 1);
});

test('dropping off a ceiling pulls a strand from where it held, which stretches and snaps', () => {
  // under the boulder at 1.37 s, the grip drains and it drops at about 1.83 s
  const s = S.newGame(1), sc = { holds: S.parseHolds('0.5:1.0@420/600') };
  let peeled = false, stretched = 0, snaps = 0;
  while (s.t < 2.4) {
    const was = s.stuck && s.stuck.ny > 0.5;
    S.step(s, S.inputAt(sc, s.t));
    if (was && !s.stuck) { peeled = true; assert.ok(s.strands.some((g) => s.t - g.born <= S.DT + 1e-9), 'a strand is born on the peel'); }
    if (peeled) for (const g of s.strands) { const p = s.pts[g.i]; stretched = Math.max(stretched, Math.hypot(p.x - g.ax, p.y - g.ay)); }
    if (peeled) snaps += s.events.filter((e) => e.type === 'snap').length;
  }
  assert.ok(peeled, 'it dropped off the ceiling');
  assert.ok(stretched > S.R * 0.6, `the strand stretched (${stretched.toFixed(1)})`);
  assert.ok(snaps >= 1, 'and snapped');
});

test('the step that detects a hit already shows the impact pose: flat against the face, not the round body arriving', () => {
  const s = S.newGame(1, { x: 300, y: 600 });
  s.stuck = null;
  for (const p of s.pts) { p.oy = p.y - 1000 * DT; p.ox = p.x; } // falling at 1000 units/s
  let pose = null;
  for (let i = 0; i < 240 && !pose; i++) {
    S.step(s, {});
    if (s.events.some((e) => e.type === 'land')) pose = size(s);
  }
  assert.ok(pose, 'it landed');
  const want = 1 - S.IMPACT_POSE * S.SPLAT * Math.min(1, s.landed.impact / S.V_HARD);
  assert.ok(pose.h / (2 * R) < want + 0.05, `height ${(pose.h / (2 * R)).toFixed(2)} of round on the contact step (want about ${want.toFixed(2)})`);
  assert.ok(pose.w > pose.h * 1.3, `wider than tall (${pose.w.toFixed(1)} x ${pose.h.toFixed(1)})`);
});

test('flight stretch and the launch pop together stay under the cap (no spindle tips)', () => {
  const s = steps(S.newGame(1), 0.5);
  steps(s, 1.1, { hold: true, aim: { x: 300, y: 30 } });   // a full squish straight up
  release(s, { x: 300, y: 30 });
  let worst = 1;
  for (let i = 0; i < 40; i++) {
    S.step(s, {});
    if (s.stuck || s.bounce || s.events.some((e) => e.type === 'land' || e.type === 'bounce')) break;   // flight only
    const v = S.velocity(s.pts), sp = Math.hypot(v.x, v.y), c = S.centroid(s.pts);
    let lo = Infinity, hi = -Infinity, lo2 = Infinity, hi2 = -Infinity;
    for (const p of s.pts) {
      const a = ((p.x - c.x) * v.x + (p.y - c.y) * v.y) / sp, b = ((p.x - c.x) * -v.y + (p.y - c.y) * v.x) / sp;
      lo = Math.min(lo, a); hi = Math.max(hi, a); lo2 = Math.min(lo2, b); hi2 = Math.max(hi2, b);
    }
    worst = Math.max(worst, (hi - lo) / (hi2 - lo2));   // length along the velocity over width across it
  }
  // the cap is a scale along the velocity with its inverse across (area kept), so the aspect it allows is cap^2
  assert.ok(worst < S.STRETCH_CAP ** 2 + 0.25, `longest elongation ${worst.toFixed(2)} : 1 (cap ${S.STRETCH_CAP} each way)`);
});

test('a launch pulls at most two short strands, which snap within a few steps', () => {
  const s = steps(S.newGame(1), 0.5);
  steps(s, 0.6, { hold: true, aim: { x: 300, y: 300 } });
  release(s, { x: 300, y: 300 });
  const born = s.strands.filter((g) => s.t - g.born <= (S.ANTIC_STEPS + 1) * DT);
  assert.ok(born.length >= 1 && born.length <= 2, `${born.length} strands on the launch`);
  steps(s, 8 * DT);
  assert.equal(s.strands.filter((g) => born.includes(g)).length, 0, 'all snapped within 8 steps');
});

test('a body held on a wall sags along gravity: the side away from the wall hangs lower', () => {
  const s = heldOn(1, 0, 1, { x: 24 + R + PR, y: 400 }, 0);
  steps(s, 0.4);
  const c = S.centroid(s.pts);
  let far = 0, nf = 0, near = 0, nn = 0;
  for (const p of s.pts) { if (p.x - c.x > R * 0.5) { far += p.y - c.y; nf++; } else if (p.x - c.x < -R * 0.5) { near += p.y - c.y; nn++; } }
  assert.ok(far / nf > near / nn + 5, `far side ${(far / nf).toFixed(1)} below the wall side ${(near / nn).toFixed(1)}`);
});

test('a body hanging from a ceiling droops into a pear: narrow at the face, full at the bottom', () => {
  // the real hang under the right boulder, part way through the hold
  const holds = [{ t0: 0.5, t1: 1.0, aim: { x: 420, y: 600 } }];
  const s = S.newGame(1);
  while (s.t < 1.7) S.step(s, S.inputAt({ holds }, s.t));
  assert.ok(s.stuck && s.stuck.ny > 0.5, 'hanging under a face');
  const c = S.centroid(s.pts);
  let top = 0, bot = 0, y0 = Infinity, y1 = -Infinity;
  for (const p of s.pts) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const band = (lo, hi) => { let a = Infinity, b = -Infinity; for (const p of s.pts) if (p.y >= lo && p.y <= hi) { a = Math.min(a, p.x); b = Math.max(b, p.x); } return b - a; };
  const h = y1 - y0;
  top = band(y0 + h * 0.1, y0 + h * 0.35); bot = band(y0 + h * 0.6, y0 + h * 0.85);
  assert.ok(bot > top + 4, `bottom width ${bot.toFixed(1)} vs width near the face ${top.toFixed(1)} (centre ${c.y.toFixed(0)})`);
});

test('a rebound off the floor is a dome, never a straight-sided capsule', () => {
  const s = heldOn(0, 1, -1, { x: 300, y: 860 - R - PR }, 0);
  steps(s, 0.2);
  // the squash spring overshoots past 1 after a hit: put it there and let the shape settle on it
  s.q = 1.25; s.qv = 0; s.qn = { x: 0, y: -1 };
  steps(s, 0.04);
  const c = S.centroid(s.pts);
  const band = (lo, hi) => { let a = Infinity, b = -Infinity; for (const p of s.pts) { const u = c.y - p.y; if (u >= lo && u <= hi) { a = Math.min(a, p.x); b = Math.max(b, p.x); } } return b - a; };
  const low = band(-R * 0.6, -R * 0.2), high = band(R * 0.2, R * 0.6);
  assert.ok(low > high + 3, `width near the floor ${low.toFixed(1)} vs high up ${high.toFixed(1)}`);
});

test('a wall hit freezes on a flush contact face, not a round side touching at a point', () => {
  // the real wall landing: the step it sticks is the pose the hit-stop holds
  const holds = [{ t0: 0.5, t1: 0.9, aim: { x: 20, y: 600 } }];
  const s = S.newGame(1);
  while (!(s.stuck && s.stuck.rect === 1)) S.step(s, S.inputAt({ holds }, s.t));
  let minX = Infinity; for (const p of s.pts) minX = Math.min(minX, p.x);
  const flush = s.pts.filter((p) => p.x < minX + 1.5).length;
  assert.ok(flush >= 4, `${flush} points on the contact face`);
});
