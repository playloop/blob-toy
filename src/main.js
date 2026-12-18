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
  const reduced = q.get('reduced') === '1' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Hit-stop: on a hard hit the sim holds still for 2 to 4 frames (at 60 per second), more for a harder hit and
  // one fewer for a ricochet, so the impact reads. It only delays the sim: the outcome is the same state.
  const HS_FPS = 60, HS_MIN = 300;
  function hitStop(events) {
    let n = 0;
    for (const e of events) {
      if ((e.type !== 'land' && e.type !== 'bounce') || e.mag < HS_MIN) continue;
      const k = Math.min(1, (e.mag - HS_MIN) / (SIM.V_HARD - HS_MIN));
      n = Math.max(n, Math.round(2 + 2 * k) - (e.type === 'bounce' ? 1 : 0));
    }
    return n / HS_FPS;
  }
  // The fixed-step driver: wall time in, sim steps out, holding still through a hit-stop.
  function makeDriver(s, input, onEvents) {
    let acc = 0, freeze = 0;
    return {
      advance(dt) {
        if (freeze > 0) { freeze -= dt; if (freeze > 0) return; dt = -freeze; freeze = 0; }
        acc += dt;
        while (acc >= SIM.DT) {
          SIM.step(s, input());
          acc -= SIM.DT;
          if (s.events.length) {
            onEvents(s.events);
            const hs = hitStop(s.events);
            if (hs > 0) { freeze = hs; acc = 0; break; }
          }
        }
      },
      get freeze() { return Math.ceil(freeze * HS_FPS - 1e-6); },
    };
  }

  if (q.has('shot')) {
    document.body.classList.add('shot');
    const scale = parseFloat(q.get('scale') || '1.2');
    const w = parseInt(q.get('w') || String(Math.round(SIM.W * scale)), 10), h = parseInt(q.get('h') || String(Math.round(SIM.H * scale)), 10);
    canvas.width = w; canvas.height = h;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const view = RENDER.fitView(w, h);
    const aim = q.get('aim') ? q.get('aim').split(',').map(Number) : null;
    const script = { holds: SIM.parseHolds(q.get('hold') || ''), aim: aim ? { x: aim[0], y: aim[1] } : null };
    const s = SIM.newGame(parseInt(q.get('seed') || '1', 10));
    const only = q.get('layer');   // back | beam | surf | below | shade | fg: one static layer alone (art checks)
    // The first call plays the script straight to sim time t (so the documented moments hold). Later calls (a
    // --frames sequence) advance wall time through the same driver as play, hit-stops included.
    const driver = makeDriver(s, () => SIM.inputAt(script, s.t), () => {});
    let wall = null;
    window.shotAt = (t) => {
      if (wall === null) { while (s.t < t - 1e-9) SIM.step(s, SIM.inputAt(script, s.t)); }
      else driver.advance(t - wall);
      wall = t;
      if (only) {
        const L = window.BlobWorld.build(view.scale, 40, 40), g = canvas.getContext('2d');
        g.fillStyle = '#ff00ff'; g.fillRect(0, 0, w, h);
        g.drawImage(L[only], view.ox - L.mx * view.scale, view.oy - L.my * view.scale);
      } else draw(s, Object.assign({}, view, { reduced, freeze: driver.freeze }));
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
  const audio = window.BlobAudio.makeAudio('audio/');
  const driver = makeDriver(s, () => ({ hold: holding, aim }), (ev) => audio.events(ev));

  // the mute toggle: Lucide volume-2 / volume-x, and M on the keyboard
  const muteBtn = document.getElementById('mute');
  function showMute() {
    muteBtn.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', audio.muted ? 'Sound off. Turn sound on' : 'Sound on. Turn sound off');
    muteBtn.querySelector('.on').style.display = audio.muted ? 'none' : '';
    muteBtn.querySelector('.off').style.display = audio.muted ? '' : 'none';
  }
  muteBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); showMute(); });
  showMute();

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
    audio.unlock();
    aim = toWorld(e); holding = true;
  });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || holding) aim = toWorld(e); });
  const up = () => { holding = false; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // Space aims along the surface normal: drop the pointer aim when it is used
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); audio.unlock(); if (!e.repeat) { holding = true; aim = null; } }
    if (e.code === 'KeyM' && !e.repeat) { audio.unlock(); audio.setMuted(!audio.muted); showMute(); }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); holding = false; } });
  window.addEventListener('blur', up);

  // Fixed step: the sim always moves in SIM.DT, however fast or slow the display refreshes.
  let last = null;
  function frame(now) {
    if (last === null) last = now;
    fit();
    driver.advance(Math.min(0.25, (now - last) / 1000));
    last = now;
    // the slide loop follows how fast the blob is creeping down its face
    const sv = s.stuck ? Math.abs(s.slideV || 0) : 0;
    audio.level('slide', sv > 6 ? Math.min(1, (sv - 6) / 60) : 0);
    draw(s, Object.assign({}, view, { reduced, freeze: driver.freeze }));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
