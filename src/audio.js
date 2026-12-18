// BlobToy: the sound. Web Audio, driven only by the events the sim emits each step (s.events) plus one level
// main.js reads off the state (how fast the blob is sliding). Never changes the state; the sim never waits on it.
//
// audio/sounds.json (all files CC0, credits in audio/CREDITS.md):
//   sets      named groups of files: { "files": ["land/mud-splat.ogg", ["x.ogg", 0.6], ...], "gain", "pitch",
//             "maxLen" }. A file can carry its own gain trim (["file", 0.6]) for the noisy ones.
//   events    sim event -> sound: { "tiers": [[maxMag, "set"], ...] (the first tier the magnitude fits),
//             "with": [{ "set", "delay", "gain" }] (layers under it), "magMin", "magRef", "gap", "voices",
//             "low", "duck", "loop" (start this loop), "stops": [loops to fade out] }
//   loops     { "set", "gain", "xfade", "attack", "release" }: played as back-to-back takes of the files with
//             an equal-power crossfade, so segments that are not seamless still join without a click
//   ambience  { "loop": "name" }: started on the first input
//   ui        { "tick": "set" }: the mute button's click
// Per play: a little pitch and gain variation, never the same file twice running, a per-event minimum gap and
// voice cap (no machine-gunning), a duck of everything else on a hard hit, a limiter on the master.
(function (root) {
  'use strict';

  const KEY = 'blobtoy.muted';

  function makeAudio(base = 'audio/') {
    let ctx = null, master = null, sfx = null, amb = null, conf = null, loading = null;
    const buffers = {}, last = {}, lastFile = {}, live = {}, loops = {};
    let muted = false;
    try { muted = root.localStorage && root.localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }

    const fileOf = (f) => (Array.isArray(f) ? f[0] : f);
    const trimOf = (f) => (Array.isArray(f) ? f[1] : 1);

    function load() {
      if (loading) return loading;
      loading = fetch(base + 'sounds.json').then((r) => (r.ok ? r.json() : null)).then((c) => {
        conf = c;
        if (!c) return null;
        const names = new Set();
        for (const set of Object.values(c.sets || {})) for (const f of set.files || []) names.add(fileOf(f));
        return Promise.all([...names].map((f) => fetch(base + f).then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[f] = buf; }).catch(() => {})));
      }).then(() => { if (conf && conf.ambience) startLoop(conf.ambience.loop); }).catch(() => { conf = null; });
      return loading;
    }

    // Call from an input handler: creates and resumes the context the first time.
    function unlock() {
      if (!ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
        const comp = ctx.createDynamicsCompressor();      // a gentle limiter, so a pile of hits never clips
        comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
        comp.connect(master);
        sfx = ctx.createGain(); sfx.connect(comp);
        amb = ctx.createGain(); amb.connect(comp);
        load();
      }
      if (ctx.state === 'suspended') ctx.resume();
    }
    const ready = () => ctx && conf && ctx.state === 'running';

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

    function pick(key, files) {
      if (files.length === 1) return files[0];
      let f, n = 0;
      do { f = files[Math.floor(Math.random() * files.length)]; } while (fileOf(f) === lastFile[key] && ++n < 8);
      lastFile[key] = fileOf(f);
      return f;
    }

    // one take of a set: returns the source, or null when nothing loaded
    function playSet(name, gainMul, rateMul, when, bus, cap) {
      const set = conf.sets && conf.sets[name];
      if (!set || !set.files || !set.files.length) return null;
      const f = pick(name, set.files), buf = buffers[fileOf(f)];
      if (!buf) return null;
      const [p0, p1] = set.pitch || [0.94, 1.06];
      const src = ctx.createBufferSource(); src.buffer = buf;
      src.playbackRate.value = (p0 + Math.random() * (p1 - p0)) * rateMul;
      const g = ctx.createGain(); g.gain.value = (set.gain == null ? 0.7 : set.gain) * trimOf(f) * gainMul * (0.88 + Math.random() * 0.24);
      src.connect(g).connect(bus || sfx);
      const t = ctx.currentTime + (when || 0);
      if (set.maxLen) { src.start(t, 0, set.maxLen); g.gain.setTargetAtTime(0, t + set.maxLen - 0.03, 0.01); } else src.start(t);
      if (cap) {
        const list = live[cap.key] || (live[cap.key] = []);
        list.push({ src, g });
        while (list.length > cap.voices) { const o = list.shift(); o.g.gain.setTargetAtTime(0, ctx.currentTime, 0.01); try { o.src.stop(ctx.currentTime + 0.05); } catch (e) { /* ended */ } }
        src.onended = () => { const i = list.findIndex((v) => v.src === src); if (i >= 0) list.splice(i, 1); };
      }
      return src;
    }

    function play(type, mag) {
      if (!ready()) return;
      const ev = conf.events && conf.events[type];
      if (!ev) return;
      if (ev.stops) for (const l of ev.stops) stopLoop(l);
      if (ev.loop) { startLoop(ev.loop); setLoop(ev.loop, 1); }
      if (!ev.tiers || mag < (ev.magMin || 0)) return;
      const now = ctx.currentTime;
      if (now - (last[type] == null ? -1 : last[type]) < (ev.gap == null ? 0.05 : ev.gap)) return;
      last[type] = now;
      const tier = ev.tiers.find(([max]) => mag <= max) || ev.tiers[ev.tiers.length - 1];
      const k = ev.magRef ? Math.min(1, Math.sqrt(Math.max(0, mag) / ev.magRef)) : 1;
      const gain = ev.magRef ? 0.4 + 0.6 * k : 1, rate = 1 - (ev.low || 0) * k * 0.5;
      if (ev.duck != null && k > 0.6) duck(1 - (1 - ev.duck) * (k - 0.6) / 0.4);
      playSet(tier[1], gain, rate, 0, sfx, { key: type, voices: ev.voices || 3 });
      for (const w of ev.with || []) playSet(w.set, gain * (w.gain == null ? 1 : w.gain), rate, w.delay || 0, sfx, { key: type + ':' + w.set, voices: ev.voices || 3 });
    }

    // ---------- loops: back-to-back takes with an equal-power crossfade ----------
    const RISE = new Float32Array(32).map((_, i) => Math.sin((i / 31) * Math.PI / 2));
    const FALL = new Float32Array(32).map((_, i) => Math.cos((i / 31) * Math.PI / 2));
    function startLoop(name) {
      if (!ctx || !conf || loops[name]) return;
      const L = conf.loops && conf.loops[name];
      if (!L) return;
      const out = ctx.createGain(); out.gain.value = 0; out.connect(name === (conf.ambience && conf.ambience.loop) ? amb : sfx);
      const st = { out, next: ctx.currentTime + 0.02, srcs: [], timer: null, L };
      const xf = L.xfade || 0.3;
      const schedule = () => {
        while (st.next < ctx.currentTime + 1.5) {
          const set = conf.sets[L.set], f = pick('loop:' + name, set.files), buf = buffers[fileOf(f)];
          if (!buf) return;
          const d = Math.max(xf * 2 + 0.05, buf.duration), t0 = st.next;
          const src = ctx.createBufferSource(); src.buffer = buf;
          const g = ctx.createGain(); const peak = (set.gain == null ? 1 : set.gain) * trimOf(f);
          g.gain.value = 0;
          g.gain.setValueCurveAtTime(RISE.map((v) => v * peak), t0, xf);
          g.gain.setValueAtTime(peak, t0 + d - xf);
          g.gain.setValueCurveAtTime(FALL.map((v) => v * peak), t0 + d - xf, xf);
          src.connect(g).connect(out); src.start(t0); src.stop(t0 + d + 0.02);
          st.srcs.push(src); src.onended = () => { const i = st.srcs.indexOf(src); if (i >= 0) st.srcs.splice(i, 1); };
          st.next = t0 + d - xf;
        }
      };
      schedule();
      st.timer = setInterval(schedule, 300);
      loops[name] = st;
      if (name === (conf.ambience && conf.ambience.loop)) setLoop(name, 1);
    }
    function setLoop(name, level) {
      const st = loops[name]; if (!st) return;
      st.out.gain.setTargetAtTime((st.L.gain == null ? 1 : st.L.gain) * level, ctx.currentTime, level > 0 ? (st.L.attack || 0.04) : (st.L.release || 0.08));
    }
    function stopLoop(name) {
      const st = loops[name]; if (!st) return;
      delete loops[name];
      const now = ctx.currentTime, rel = st.L.release || 0.08;
      st.out.gain.cancelScheduledValues(now); st.out.gain.setValueAtTime(st.out.gain.value, now);
      st.out.gain.setTargetAtTime(0, now, rel);
      clearInterval(st.timer);
      for (const s of st.srcs) { try { s.stop(now + rel * 5); } catch (e) { /* ended */ } }
    }
    // A loop whose level main.js reads off the state each frame (the slide): starts when it rises above zero,
    // and is let go after it has sat at zero for a moment.
    const idle = {};
    function level(name, k) {
      if (!ready()) return;
      if (k > 0.02) { idle[name] = 0; if (!loops[name]) startLoop(name); setLoop(name, Math.min(1, k)); }
      else if (loops[name]) { setLoop(name, 0); if ((idle[name] = (idle[name] || 0) + 1) > 30) stopLoop(name); }
    }

    function setMuted(m) {
      muted = !!m;
      try { root.localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
      if (!muted && ready() && conf.ui && conf.ui.tick) playSet(conf.ui.tick, 1, 1, 0.03, sfx, null);
    }

    return {
      unlock, play, level, setMuted,
      get muted() { return muted; },
      events(list) { for (const e of list) play(e.type, e.mag); },   // every event the sim emitted in one step
    };
  }

  const API = { makeAudio };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BlobAudio = API;
})(typeof self !== 'undefined' ? self : this);
