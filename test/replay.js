// Replays a recorded play run ({ seed, steps, inputs: [[step, {hold, aim}], ...] }) through the sim.
'use strict';
const S = require('../src/sim.js');
function replay(run, onStep) {
  const s = S.newGame(run.seed || 1);
  let k = 0, inp = { hold: false, aim: null };
  for (let i = 0; i < run.steps; i++) {
    while (k < run.inputs.length && run.inputs[k][0] <= i) { inp = run.inputs[k][1]; k++; }
    S.step(s, inp);
    if (onStep) onStep(s, i, inp);
  }
  return s;
}
module.exports = { replay };
