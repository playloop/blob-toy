// Rules tests. Run: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/sim.js');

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

test('a longer squish jumps higher (straight up, clear of the shelf)', () => {
  const rise = (hold) => {
    const s = steps(S.newGame(1, { x: 205, y: 860 - R - PR }), 0.5);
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
  steps(s, 0.4, { hold: true, aim: { x: 0, y: 860 - 300 } });
  S.step(s, { hold: false });
  steps(s, 0.05);
  let v = S.velocity(s.pts);
  assert.ok(v.x < -200 && v.y < -200, 'up and to the left');
  s = steps(S.newGame(1), 0.5);
  steps(s, 0.4, { hold: true, aim: { x: 600, y: 900 } }); // aimed down into the floor
  S.step(s, { hold: false });
  v = S.velocity(s.pts);
  assert.ok(v.y < -100, 'still leaves the floor upward');
});

test('a longer squish lands with a looser grip', () => {
  const grip = (hold) => {
    const l = firstLanding({ holds: [{ t0: 0.3, t1: 0.3 + hold, aim: { x: 30, y: 300 } }] });
    assert.ok(l, 'it lands');
    return l.s.grip;
  };
  const a = grip(0.2), b = grip(0.8);
  assert.ok(b < a - 0.3, `grip ${a.toFixed(2)} after a short squish, ${b.toFixed(2)} after a long one`);
  assert.ok(Math.abs(b - S.gripFor(S.chargeOf(0.8))) < 1e-9);
});

test('it sticks to a wall and slides down slowly; a loose grip slides faster', () => {
  const slide = (heat) => {
    const s = heldOn(1, 0, 1, { x: 24 + R + PR, y: 480 }, heat);
    steps(s, 0.5);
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

test('a hard landing sticks (no rebound), squashes, and throws droplets that leave splats', () => {
  const l = firstLanding({ holds: [{ t0: 0.5, t1: 0.85 }] });
  assert.ok(l && l.rect === 0, 'lands back on the floor');
  const s = l.s;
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
