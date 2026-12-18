// BlobToy: the page. Two ways in:
//   index.html                                  play: hold (mouse, touch or Space) to squish, let go to jump
//   index.html?shot=1&at=..&hold=..&aim=x,y     no loop, no input: play a script to one moment, draw it once
// In shot mode window.shotAt(t) plays on to a later moment and redraws (what ./shot --frames uses).
(function () {
  'use strict';

  const SIM = window.BlobSim, RENDER = window.BlobRender;
  const canvas = document.getElementById('game');
  const q = new URLSearchParams(location.search);
  const draw = RENDER.makeRenderer(canvas);

  if (q.has('shot')) {
    document.body.classList.add('shot');
    const scale = parseFloat(q.get('scale') || '1.2');
    const w = Math.round(SIM.W * scale), h = Math.round(SIM.H * scale);
    canvas.width = w; canvas.height = h;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const view = RENDER.fitView(w, h);
    const aim = q.get('aim') ? q.get('aim').split(',').map(Number) : null;
    const script = { holds: SIM.parseHolds(q.get('hold') || ''), aim: aim ? { x: aim[0], y: aim[1] } : null };
    const s = SIM.newGame(parseInt(q.get('seed') || '1', 10));
    const only = q.get('layer');   // far | mid | room | fg: draw one static layer alone (art checks)
    window.shotAt = (t) => {
      while (s.t < t - 1e-9) SIM.step(s, SIM.inputAt(script, s.t));
      if (only) {
        const L = window.BlobWorld.build(view.scale), g = canvas.getContext('2d');
        g.fillStyle = '#ff00ff'; g.fillRect(0, 0, w, h);
        g.drawImage(L[only], view.ox - L.M * view.scale, view.oy - L.M * view.scale);
      } else draw(s, view);
      return s.t;
    };
    document.fonts.load(RENDER.FONT).catch(() => []).then(() => {
      window.shotAt(parseFloat(q.get('at') || '0'));
      document.title = 'shot ready';
    });
    return;
  }

  // ---------- play ----------
  const s = SIM.newGame(parseInt(q.get('seed') || '1', 10));
  let view = null, dpr = 1, fitKey = '';
  let holding = false, aim = null;

  // Fit to the window. Checked every frame as well as on resize: a phone can settle its viewport after load
  // without a resize event, and a stale fit crops the playfield.
  function fit() {
    const key = `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;
    if (key === fitKey) return;
    fitKey = key;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cw = window.innerWidth, ch = window.innerHeight;
    canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    view = RENDER.fitView(canvas.width, canvas.height);
  }
  window.addEventListener('resize', fit);
  fit();

  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) * dpr, py = (e.clientY - r.top) * dpr;
    return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    aim = toWorld(e); holding = true;
  });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || holding) aim = toWorld(e); });
  const up = () => { holding = false; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // Space aims along the surface normal: drop the pointer aim when it is used
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { holding = true; aim = null; } }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); holding = false; } });
  window.addEventListener('blur', up);

  // Fixed step: the sim always moves in SIM.DT, however fast or slow the display refreshes.
  let last = null, acc = 0;
  function frame(now) {
    if (last === null) last = now;
    fit();
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (acc >= SIM.DT) {
      SIM.step(s, { hold: holding, aim });
      acc -= SIM.DT;
    }
    draw(s, view);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
