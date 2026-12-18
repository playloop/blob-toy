// BlobToy: the sound. Web Audio, driven only by the events the sim emits each step (s.events). Never changes
// the state, and the sim never waits on it.
//
// audio/sounds.json maps each event type to a few CC0 files and how to play them:
//   { "events": { "land": { "files": ["land-1.ogg", ...], "gain": 0.8, "pitch": [0.92, 1.08], "gap": 0.06,
//                           "voices": 3, "magMin": 120, "magRef": 1100, "low": 0.25, "duck": 0.5 }, ... },
//     "ambience": { "file": "cave-room.ogg", "gain": 0.18 } }
//   gain      base gain at full magnitude          pitch   playback-rate range, picked per play
//   gap       seconds before the same type may sound again (no machine-gunning on rapid events)
//   voices    the most copies of this type sounding at once (the oldest is cut)
//   magMin    events weaker than this make no sound (a graze, a creep)
//   magRef    the magnitude that earns full gain; gain grows with sqrt(mag / magRef)
//   low       how far a full-magnitude hit drops the pitch (heavier sounds lower), 0 to 1
//   duck      a hit at full magnitude pulls everything else down to this level for a moment
//   loop      true: the sound loops from its event until one of "stop" (e.g. the charge creak until launch)
// Each play varies pitch and gain a little and never repeats the file it played last for that type.
// The context starts on the first input (browsers block audio before a gesture), and the mute state is kept.
(function (root) {
  'use strict';

  const KEY = 'blobtoy.muted';

  function makeAudio(base = 'audio/') {
    let ctx = null, master = null, sfx = null, amb = null, conf = null, loading = null;
    const buffers = {}, last = {}, lastFile = {}, live = {}, loops = {};
    let muted = false;
    try { muted = root.localStorage && root.localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }

    function load() {
      if (loading) return loading;
      loading = fetch(base + 'sounds.json').then((r) => (r.ok ? r.json() : null)).then((c) => {
        conf = c;
        if (!c) return;
        const names = new Set();
        for (const ev of Object.values(c.events || {})) for (const f of ev.files || []) names.add(f);
        if (c.ambience && c.ambience.file) names.add(c.ambience.file);
        return Promise.all([...names].map((f) => fetch(base + f).then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[f] = buf; }).catch(() => {})));
      }).then(startAmbience).catch(() => { conf = null; });
      return loading;
    }

    // Call from an input handler: creates and resumes the context the first time.
    function unlock() {
      if (!ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
        // a gentle limiter so a pile of hits never clips
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
        comp.connect(master);
        sfx = ctx.createGain(); sfx.connect(comp);
        amb = ctx.createGain(); amb.connect(comp);
        load();
      }
      if (ctx.state === 'suspended') ctx.resume();
    }

    function startAmbience() {
      const a = conf && conf.ambience;
      if (!a || !buffers[a.file]) return;
      const src = ctx.createBufferSource(); src.buffer = buffers[a.file]; src.loop = true;
      const g = ctx.createGain(); g.gain.value = a.gain == null ? 0.15 : a.gain;
      src.connect(g).connect(amb); src.start();
    }

    function duck(level) {
      const now = ctx.currentTime;
      for (const bus of [amb, sfx]) {
        const p = bus.gain;
        p.cancelScheduledValues(now);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(Math.min(p.value, level), now + 0.015);
        p.setTargetAtTime(1, now + 0.08, 0.12);
      }
    }

    function pick(type, files) {
      if (files.length === 1) return files[0];
      let f; do { f = files[Math.floor(Math.random() * files.length)]; } while (f === lastFile[type]);
      lastFile[type] = f;
      return f;
    }

    function play(type, mag) {
      if (!ctx || !conf || ctx.state !== 'running') return;
      const ev = conf.events && conf.events[type];
      if (ev && ev.stops) for (const t of ev.stops) stopLoop(t);
      if (!ev || !ev.files || !ev.files.length) return;
      if (mag < (ev.magMin || 0)) return;
      const now = ctx.currentTime;
      if (now - (last[type] || -1) < (ev.gap == null ? 0.05 : ev.gap)) return;
      const f = pick(type, ev.files), buf = buffers[f];
      if (!buf) return;
      last[type] = now;
      const k = Math.min(1, Math.sqrt(Math.max(0, mag) / (ev.magRef || 1)));
      const [p0, p1] = ev.pitch || [0.94, 1.06];
      const rate = (p0 + Math.random() * (p1 - p0)) * (1 - (ev.low || 0) * k * 0.5);
      const gain = (ev.gain == null ? 0.7 : ev.gain) * (ev.magRef ? 0.35 + 0.65 * k : 1) * (0.85 + Math.random() * 0.3);
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; src.loop = !!ev.loop;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g).connect(sfx);
      if (ev.duck != null && k > 0.5) duck(1 - (1 - ev.duck) * k);
      // voice cap: the oldest copy of this type is cut short with a quick fade
      const list = live[type] || (live[type] = []);
      list.push({ src, g });
      while (list.length > (ev.voices || 3)) { const o = list.shift(); o.g.gain.setTargetAtTime(0, now, 0.01); o.src.stop(now + 0.05); }
      src.onended = () => { const i = list.findIndex((v) => v.src === src); if (i >= 0) list.splice(i, 1); };
      if (ev.loop) { stopLoop(type); loops[type] = { src, g }; }
      src.start();
    }

    function stopLoop(type) {
      const l = loops[type]; if (!l || !ctx) return;
      const now = ctx.currentTime;
      l.g.gain.setTargetAtTime(0, now, 0.03); l.src.stop(now + 0.15);
      delete loops[type];
    }

    function setMuted(m) {
      muted = !!m;
      try { root.localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
    }

    return {
      unlock, play, stopLoop, setMuted,
      get muted() { return muted; },
      // every event the sim emitted in one step
      events(list) { for (const e of list) play(e.type, e.mag); },
    };
  }

  const API = { makeAudio };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BlobAudio = API;
})(typeof self !== 'undefined' ? self : this);
