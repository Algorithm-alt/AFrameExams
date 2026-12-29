/*
 * ALGORITHM OASIS RESORT - tour sound (v4.9.8).
 *
 * 
 * 
 * Every sound is synthesised with the Web Audio API from noise and oscillators, so
 * there are no recordings to load or license. The engine starts after the visitor
 * enters the tour (browsers only allow sound after a click), stops while the tour is
 * closed or the tab is hidden, and M or the speaker button mutes it (saved in this
 * browser).
 *
 *  - Beds (continuous, positional): the two garden fountains, the pool, the spa, a
 *    running air conditioner, the Garden Villa ceiling fan, a bath, shower or tap in
 *    use, a treadmill or bike in use, swimming, and the drone's rotors.
 *  - Ambience: a light breeze, birdsong by day and crickets at night, quieter indoors.
 *  - Cues (one-shots, positional): footsteps (by floor: timber, stone, soft or path)
 *    and landings, doors, switches, the air conditioner's beep, wardrobe doors,
 *    curtains, a towel, a served drink, splashes and swimming strokes, and the brass
 *    service bell at reception.
 *
 * Levels fall off with distance from the active camera (guest or drone) and pan left
 * or right; walls between the listener's building and the source muffle it.
 * R.audio.state() reports the computed levels for the QA suite.
 */
(function (R, A) {
  'use strict';
  const T = A.THREE;
  const KEY = 'ah-sound';
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const store = (v) => { try { localStorage.setItem(KEY, v); } catch { /* storage unavailable */ } };
  const clamp = T.MathUtils.clamp, smooth = T.MathUtils.smoothstep;

  let ctx = null, master = null, analyser = null, noise = null, failed = false;
  // Output loudness (RMS of the last ~43 ms), for state().
  function rms() {
    if (!analyser) return 0;
    const d = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(d);
    let s = 0;
    for (const v of d) s += v * v;
    return Math.sqrt(s / d.length);
  }
  let muted = stored() === 'off';
  let quietSince = 0, time = 0;
  const counts = {};
  const beds = new Map();      // name -> bed
  const targets = {};          // name -> computed level (state())
  const L = { p: new T.Vector3(), last: new T.Vector3(), right: new T.Vector3(1, 0, 0), dir: new T.Vector3(),
    room: null, speed: 0, day: 1, high: 0, ready: false };

  // --- context ----------------------------------------------------------------------
  const touring = () => document.body.classList.contains('touring') && !document.getElementById('hud')?.hidden;
  function ensure() {
    if (ctx || failed) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { failed = true; return null; }
    try { ctx = new AC({ latencyHint: 'playback' }); } catch { failed = true; return null; }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 6;
    limiter.attack.value = 0.004; limiter.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(limiter).connect(ctx.destination);
    // A tap on the output, read only by state() (QA: is anything actually audible?).
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    limiter.connect(analyser);
    noise = makeNoise();
    staticBeds();
    return ctx;
  }
  // A suspended context (no click yet in this page) resumes on the next gesture.
  const wake = () => { if (ctx && ctx.state === 'suspended' && wanted()) ctx.resume().catch(() => {}); };
  for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, wake, { passive: true });
  const wanted = () => !muted && touring() && !document.hidden;
  // Leaving the tour pauses the scene (no ticks), so sound follows the page state here.
  let lastOn = null;
  function sync() {
    if (!ctx) return;
    const on = wanted();
    if (on && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (on === lastOn) return;   // fade only when sound turns on or off
    lastOn = on;
    master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, on ? 0.25 : 0.08);
    if (on) quietSince = 0;
    else { quietSince = performance.now(); hush(); }
  }
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);

  // --- sources ----------------------------------------------------------------------
  // Four seconds each of white, pink and brown noise, looped from random offsets.
  function makeNoise() {
    const n = ctx.sampleRate * 4, make = () => ctx.createBuffer(1, n, ctx.sampleRate);
    const white = make(), pink = make(), brown = make();
    const w = white.getChannelData(0), p = pink.getChannelData(0), b = brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const r = Math.random() * 2 - 1;
      w[i] = r;
      b0 = 0.99886 * b0 + r * 0.0555179; b1 = 0.99332 * b1 + r * 0.0750759; b2 = 0.969 * b2 + r * 0.153852;
      b3 = 0.8665 * b3 + r * 0.3104856; b4 = 0.55 * b4 + r * 0.5329522; b5 = -0.7616 * b5 - r * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + r * 0.5362) * 0.11; b6 = r * 0.115926;
      last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5;
    }
    return { white, pink, brown };
  }
  // Sources started while a bed is being built are kept with it, to stop with it.
  let building = null;
  const loop = (kind) => {
    const s = ctx.createBufferSource();
    s.buffer = noise[kind]; s.loop = true;
    s.start(0, Math.random() * 3.9);
    building?.push(s);
    return s;
  };
  const filter = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); building?.push(o); return o; };
  const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  // An LFO swinging a gain between (1 - depth) and 1.
  function wobble(rate, depth, type = 'sine') {
    const g = gain(1 - depth / 2), o = osc(type, rate), d = gain(depth / 2);
    o.connect(d).connect(g.gain);
    return { node: g, stop: () => o.stop(), osc: o };
  }

  // A bed: `build()` returns {out, stop}; `level()` its base level (0 = silent), `at()`
  // its world point (null: all around the listener), heard out to `far` metres.
  function bed(name, o) {
    if (beds.has(name)) return beds.get(name);
    const g = gain(0), pan = ctx.createStereoPanner();
    building = [];
    const src = o.build();
    const sources = building;
    building = null;
    src.out.connect(g).connect(pan).connect(master);
    const b = { ...o, name, g, pan, src, sources, dying: 0 };
    beds.set(name, b);
    return b;
  }
  function drop(name) {
    const b = beds.get(name);
    if (!b || b.dying) return;
    b.dying = time + 0.6;
    b.g.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  const POOL = [15.07, 36.93, -0.45, 10.45];
  const at = (x, y, z) => () => ({ x, y, z });
  function staticBeds() {
    for (const [i, x, z] of [[0, 0, 43], [1, 0, -14]]) {
      bed('fountain:' + i, {
        // Follows the fountain's show (js/fountains.js): louder as the jets leap, a
        // last trickle as it rests.
        at: at(x, 1.2, z), ref: 2.5, far: 34, level: () => 0.5 * clamp(R.fountains?.flow(i) ?? 1, 0, 1.4),
        build() {
          const body = loop('pink').connect(filter('bandpass', 1300, 0.45));
          const spark = loop('white').connect(filter('highpass', 4200)).connect(gain(0.25));
          const w = wobble(0.4 + i * 0.13, 0.25);
          body.connect(w.node); spark.connect(w.node);
          return { out: w.node, stop: w.stop };
        },
      });
    }
    bed('pool', {
      at: () => {
        const p = L.p;
        return { x: clamp(p.x, POOL[0], POOL[1]), y: 0.15, z: clamp(p.z, POOL[2], POOL[3]) };
      },
      ref: 3, far: 24, level: () => 0.32,
      build() {
        const w = wobble(0.22, 0.55);
        loop('brown').connect(filter('lowpass', 420)).connect(w.node);
        return { out: w.node, stop: w.stop };
      },
    });
    bed('spa', {
      at: at(37.6, 1.0, 12.3), ref: 2, far: 17, level: () => 0.34,
      build() {
        const a = wobble(3.1, 0.6), b = wobble(4.7, 0.5);
        loop('brown').connect(filter('bandpass', 650, 1.1)).connect(a.node).connect(b.node);
        return { out: b.node, stop: () => { a.stop(); b.stop(); } };
      },
    });
    // Breeze (stronger aloft), and crickets at night: two voices, pulse trains gated
    // into chirps.
    bed('breeze', {
      at: null, level: () => (L.room ? 0.03 : 0.07) + 0.12 * L.high,
      build() {
        const w = wobble(0.07, 0.7);
        loop('brown').connect(filter('lowpass', 480)).connect(w.node);
        return { out: w.node, stop: w.stop };
      },
    });
    bed('crickets', {
      at: null, level: () => (1 - L.day) * (L.room ? 0.012 : 0.04) * (1 - L.high),
      build() {
        const mix = gain(1), parts = [];
        for (const [f, rate, chirp] of [[4450, 21, 0.8], [5120, 26, 0.53]]) {
          const pulse = wobble(rate, 1, 'square'), gate = wobble(chirp, 1, 'square');
          const tone = osc('sine', f);
          tone.connect(pulse.node).connect(gate.node).connect(mix);
          parts.push(tone, pulse, gate);
        }
        return { out: mix, stop: () => parts.forEach((p) => p.stop()) };
      },
    });
  }

  // Beds that come and go with what is running.
  function dynamicBeds() {
    const acts = R.activities, live = new Set();
    // Air conditioners that are on.
    acts?.anchors.forEach((a, i) => {
      if (a.toggle !== 'airCon' || !a.on) return;
      const name = 'ac:' + i;
      live.add(name);
      bed(name, {
        at: at(a.kit.x, a.kit.y + 0.1, a.kit.z), room: roomOf(a.kit.x, a.kit.y, a.kit.z), ref: 2, far: 12, level: () => 0.22,
        build() {
          const out = gain(1);
          loop('pink').connect(filter('lowpass', 1100)).connect(out);
          const hum = osc('sine', 118); hum.connect(gain(0.04)).connect(out);
          return { out, stop: () => hum.stop() };
        },
      });
    });
    // The Garden Villa fan, while its blades turn.
    const fan = document.getElementById('garden-villa-fan')?.components?.['rotating-object'];
    if (fan && Math.abs(fan.rate || 0) > 2) {
      live.add('fan');
      const b = bed('fan', {
        at: at(-29.5, 3.75, -66.0), room: 'gardenVilla', ref: 1.5, far: 10, level: () => 0.18 * clamp(Math.abs(fan.rate) / 95, 0, 1),
        build() {
          const w = wobble(1.06, 0.7);
          loop('pink').connect(filter('bandpass', 420, 0.8)).connect(w.node);
          return { out: w.node, stop: w.stop, lfo: w.osc };
        },
      });
      b.src.lfo.frequency.setTargetAtTime(Math.abs(fan.rate) / 90, ctx.currentTime, 0.2);   // four blades
    }
    // Activities: running water, machines, swimming.
    const s = acts?.state?.();
    if (s?.active && s.ready) {
      const kind = s.kind, p = s.seat;
      const water = { bathe: ['bath', 0.3, 950, 'pink'], shower: ['shower', 0.42, 2900, 'white'], wash: ['tap', 0.24, 2300, 'white'] }[kind];
      if (water && s.effect) {
        const [name, lvl, f, src] = water;
        live.add(name);
        bed(name, {
          at: at(p.x, p.y + 1, p.z), room: roomOf(p.x, p.y, p.z), ref: 1.5, far: 11, level: () => lvl,
          build() { const out = gain(1); loop(src).connect(filter('bandpass', f, 0.6)).connect(out); return { out, stop() {} }; },
        });
      }
      if (kind === 'run' || kind === 'cycle') {
        const name = kind === 'run' ? 'treadmill' : 'bike';
        live.add(name);
        bed(name, {
          at: at(p.x, p.y + 0.4, p.z), room: roomOf(p.x, p.y, p.z), ref: 1.5, far: 11, level: () => 0.16,
          build() {
            const w = wobble(kind === 'run' ? 2.6 : 1.66, 0.35), out = gain(1);
            loop(kind === 'run' ? 'pink' : 'white').connect(filter(kind === 'run' ? 'lowpass' : 'bandpass', kind === 'run' ? 320 : 900, kind === 'run' ? 0.7 : 3)).connect(w.node).connect(out);
            const whine = osc('sine', kind === 'run' ? 182 : 260); whine.connect(gain(0.03)).connect(out);
            return { out, stop: () => { w.stop(); whine.stop(); } };
          },
        });
      }
      if (s.swim) {
        live.add('swim');
        const m = acts.motion?.() || { speed: 0 };
        bed('swim', {
          at: () => { const w = acts.state().swim; return w ? { x: w.x, y: 0.1, z: w.z } : L.p; },
          ref: 1.5, far: 12, level: () => 0.08 + 0.3 * clamp((acts.motion?.()?.speed || 0) / 2.4, 0, 1),
          build() { const out = gain(1); loop('pink').connect(filter('bandpass', 800, 0.7)).connect(out); return { out, stop() {} }; },
        });
        // A stroke splash about every 0.45 s while swimming.
        if (s.swim.w > 0.5 && m.speed > 0.4 && time > (L.stroke || 0)) {
          L.stroke = time + 0.45 / clamp(m.speed / 1.3, 0.8, 1.8);
          cue('stroke', { x: s.swim.x, y: 0.1, z: s.swim.z });
        }
      }
    }
    // The drone's rotors, rising in pitch with its speed.
    if (R.drone?.active) {
      live.add('drone');
      const b = bed('drone', {
        at: null, level: () => 0.035 + 0.03 * clamp(L.speed / 30, 0, 1),
        build() {
          const out = gain(1), lp = filter('lowpass', 950);
          const a = osc('sawtooth', 164), c = osc('sawtooth', 166.5);
          a.connect(lp); c.connect(lp); lp.connect(gain(0.5)).connect(out);
          loop('white').connect(filter('highpass', 4200)).connect(gain(0.25)).connect(out);
          return { out, stop: () => { a.stop(); c.stop(); }, oscs: [a, c] };
        },
      });
      const k = 1 + 0.35 * clamp(L.speed / 30, 0, 1);
      b.src.oscs.forEach((o, i) => o.frequency.setTargetAtTime((i ? 166.5 : 164) * k, ctx.currentTime, 0.3));
    }
    for (const name of beds.keys()) {
      if (/^(ac:|fan$|bath$|shower$|tap$|treadmill$|bike$|swim$|drone$)/.test(name) && !live.has(name)) drop(name);
    }
  }

  // --- placement --------------------------------------------------------------------
  const INT = () => R.builders?.INTERIORS || {};
  function roomOf(x, y, z) {
    for (const [id, { walls: [x0, x1, z0, z1], bounds }] of Object.entries(INT())) {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && y < bounds[3] - 1) return id;
    }
    return null;
  }
  // Open-sided pavilions let more through than glazed rooms.
  const OPEN = { reception: 0.8, dining: 0.7 };
  function through(src) {
    const a = L.room, b = src ?? null;
    if (a === b) return 1;
    if (!a) return 0.3 * (OPEN[b] ? 2.4 : 1);
    if (!b) return OPEN[a] || 0.45;
    return 0.12;
  }
  // Level and pan for a world point (null: ambient).
  function place(p, ref = 2, far = 30, room = null) {
    if (!p) return { g: 1, pan: 0 };
    const dx = p.x - L.p.x, dy = p.y - L.p.y, dz = p.z - L.p.z, d = Math.hypot(dx, dy, dz);
    let g = ref / (ref + Math.max(0, d - ref));
    g *= 1 - smooth(d, far * 0.65, far);
    g *= through(room);
    const h = Math.hypot(dx, dz) || 1;
    const pan = clamp((dx * L.right.x + dz * L.right.z) / h, -1, 1) * clamp(h / 1.5, 0, 1) * 0.75;
    return { g, pan };
  }

  // --- cues -------------------------------------------------------------------------
  // Envelope helper: a gain that rises in `a` s to `peak` and decays with time constant `d`.
  function env(t, peak, a, d, len = d * 6) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(0, t + a, d);
    return { g, end: t + a + len };
  }
  function burst(kind, t, len) {
    const s = ctx.createBufferSource();
    s.buffer = noise[kind];
    s.start(t, Math.random() * 3.5, len + 0.05);
    return s;
  }
  function tone(type, f, t, len, f1) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    o.start(t); o.stop(t + len + 0.05);
    return o;
  }
  // Each cue builds its sound into `out` at time t (scaled by `v`).
  const CUES = {
    step(out, t, v, o) {
      const surf = o.surface || 'path', r = 0.85 + Math.random() * 0.3;
      const S = { timber: [1150, 1.1, 0.07, 140], stone: [2300, 0.9, 0.045, 0], soft: [700, 0.8, 0.05, 90], path: [1700, 0.5, 0.075, 0] }[surf];
      const e = env(t, 0.5 * v, 0.004, S[2] / 3);
      burst(surf === 'path' ? 'white' : 'pink', t, S[2] * 3).connect(filter('bandpass', S[0] * r, S[1])).connect(e.g).connect(out);
      if (S[3]) { const k = env(t, 0.5 * v, 0.003, 0.03); tone('sine', S[3] * r, t, 0.12, S[3] * 0.6).connect(k.g).connect(out); }
    },
    land(out, t, v) {
      const k = env(t, 0.7 * v, 0.004, 0.05);
      tone('sine', 95, t, 0.2, 48).connect(k.g).connect(out);
      const n = env(t, 0.4 * v, 0.003, 0.04);
      burst('brown', t, 0.2).connect(filter('lowpass', 700)).connect(n.g).connect(out);
    },
    click(out, t, v) {
      for (const dt of [0, 0.028]) {
        const e = env(t + dt, 0.55 * v, 0.001, 0.006);
        burst('white', t + dt, 0.05).connect(filter('bandpass', 3800, 2.5)).connect(e.g).connect(out);
      }
    },
    beep(out, t, v, o) {
      CUES.click(out, t, v);
      (o.down ? [1760, 1320] : [1760]).forEach((f, i) => {
        const e = env(t + 0.06 + i * 0.12, 0.16 * v, 0.006, 0.035, 0.12);
        tone('sine', f, t + 0.06 + i * 0.12, 0.12).connect(e.g).connect(out);
      });
    },
    door(out, t, v, o) {
      CUES.click(out, t, v * 0.8);
      if (o.open) {
        // A soft hinge sigh as the leaf swings.
        const e = env(t + 0.08, 0.05 * v, 0.25, 0.25, 0.9);
        const c = tone('sawtooth', 150, t + 0.08, 0.9, 118);
        c.connect(filter('bandpass', 900, 4)).connect(e.g).connect(out);
      } else {
        const k = env(t + 1.05, 0.6 * v, 0.004, 0.05);
        tone('sine', 82, t + 1.05, 0.22, 52).connect(k.g).connect(out);
        const n = env(t + 1.05, 0.25 * v, 0.002, 0.03);
        burst('pink', t + 1.05, 0.15).connect(filter('bandpass', 600, 0.8)).connect(n.g).connect(out);
      }
    },
    wardrobe(out, t, v, o) {
      if (o.open) {
        CUES.click(out, t, v * 0.7);
        const e = env(t + 0.05, 0.04 * v, 0.2, 0.2, 0.6);
        tone('sawtooth', 210, t + 0.05, 0.6, 170).connect(filter('bandpass', 1100, 5)).connect(e.g).connect(out);
      } else {
        const k = env(t + 0.75, 0.45 * v, 0.003, 0.04);
        tone('sine', 130, t + 0.75, 0.15, 80).connect(k.g).connect(out);
        CUES.click(out, t + 0.78, v * 0.6);
      }
    },
    curtain(out, t, v) {
      const e = env(t, 0.22 * v, 0.25, 0.5, 1.6);
      const f = filter('bandpass', 1400, 0.9);
      f.frequency.setValueAtTime(1400, t); f.frequency.linearRampToValueAtTime(3200, t + 1.4);
      burst('white', t, 1.8).connect(f).connect(e.g).connect(out);
    },
    cloth(out, t, v) {
      const e = env(t, 0.18 * v, 0.05, 0.09);
      burst('pink', t, 0.5).connect(filter('lowpass', 1800)).connect(e.g).connect(out);
    },
    serve(out, t, v, o) {
      const fs = o.coffee ? [2050, 3350, 5100] : [3150, 4720, 6900];
      fs.forEach((f, i) => { const e = env(t, (0.12 / (i + 1)) * v, 0.002, o.coffee ? 0.06 : 0.13); tone('sine', f, t, 0.6).connect(e.g).connect(out); });
      CUES.click(out, t, v * 0.35);
    },
    splash(out, t, v) {
      const e = env(t, 0.55 * v, 0.01, 0.16, 0.9);
      const f = filter('bandpass', 1300, 0.6);
      f.frequency.setValueAtTime(1300, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.7);
      burst('white', t, 1).connect(f).connect(e.g).connect(out);
      const k = env(t, 0.35 * v, 0.004, 0.07);
      tone('sine', 140, t, 0.25, 60).connect(k.g).connect(out);
    },
    // A fountain changing its show: water rushing up through the nozzles.
    surge(out, t, v) {
      const e = env(t, 0.3 * v, 0.35, 0.35, 1.6);
      const f = filter('bandpass', 500, 0.6);
      f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.8);
      burst('pink', t, 1.8).connect(f).connect(e.g).connect(out);
    },
    stroke(out, t, v) {
      const e = env(t, 0.22 * v, 0.02, 0.08, 0.4);
      burst('white', t, 0.45).connect(filter('bandpass', 1100 + Math.random() * 500, 0.7)).connect(e.g).connect(out);
    },
    // A struck brass bell: inharmonic partials with their own decays, a beating pair on
    // the fundamental, and a short bright strike.
    bell(out, t, v) {
      const f0 = 2350;
      [[1, 1, 1.15], [1.0013, 0.6, 1.1], [2.32, 0.5, 0.65], [4.25, 0.3, 0.38], [6.63, 0.18, 0.22], [9.38, 0.08, 0.13]].forEach(([k, a, d]) => {
        const e = env(t, 0.32 * a * v, 0.002, d, d * 7);
        tone('sine', f0 * k, t, d * 7).connect(e.g).connect(out);
      });
      const s = env(t, 0.4 * v, 0.0008, 0.004);
      burst('white', t, 0.04).connect(filter('highpass', 5000)).connect(s.g).connect(out);
    },
    // A short phrase of birdsong (ambient: positioned by pan only).
    bird(out, t, v) {
      const base = 2600 + Math.random() * 2400, n = 2 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        const t0 = t + i * (0.09 + Math.random() * 0.07), len = 0.05 + Math.random() * 0.07;
        const f = base * (0.85 + Math.random() * 0.35), up = Math.random() < 0.5;
        const e = env(t0, 0.09 * v, 0.008, len / 3, len);
        tone('sine', up ? f * 0.8 : f * 1.2, t0, len, up ? f * 1.25 : f * 0.75).connect(e.g).connect(out);
      }
    },
  };
  // Play a cue at a world point (or around the listener with `pan`).
  function cue(name, p = null, o = {}) {
    counts[name] = (counts[name] || 0) + 1;
    if (!ctx || !wanted() || ctx.state !== 'running') return false;
    const pl = p ? place(p, o.ref || 2, o.far || 28, o.room !== undefined ? o.room : roomOf(p.x, p.y ?? 1, p.z)) : { g: 1, pan: o.pan || 0 };
    if (pl.g < 0.005) return false;
    const out = ctx.createGain(), pan = ctx.createStereoPanner();
    out.gain.value = pl.g; pan.pan.value = pl.pan;
    out.connect(pan).connect(master);
    CUES[name](out, ctx.currentTime + 0.01, o.v ?? 1, o);
    setTimeout(() => { out.disconnect(); pan.disconnect(); }, 9000);
    return true;
  }

  // --- speech -----------------------------------------------------------------------
  // A spoken line in the browser's own voice (Web Speech API), e.g. the receptionist's
  // welcome after the bell. Silent when muted or outside the tour; cut off on mute.
  const speech = window.speechSynthesis || null;
  function voice() {
    const all = speech?.getVoices?.() || [];
    const en = all.filter((v) => /^en[-_]/i.test(v.lang));
    return en.find((v) => /female|zira|samantha|serena|libby|sonia|aria|jenny|google uk english female/i.test(v.name))
      || en.find((v) => /en[-_]GB/i.test(v.lang)) || en[0] || null;
  }
  function say(text, o = {}) {
    counts.say = (counts.say || 0) + 1;
    if (!speech || !window.SpeechSynthesisUtterance || muted || !touring() || document.hidden) return false;
    const u = new SpeechSynthesisUtterance(text);
    const v = voice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
    u.rate = o.rate ?? 0.95; u.pitch = o.pitch ?? 1.05; u.volume = o.volume ?? 0.9;
    speech.cancel();
    const go = () => { if (!muted && touring()) speech.speak(u); };
    if (o.delay) setTimeout(go, o.delay); else go();
    L.spoken = text;
    return true;
  }
  const hush = () => { try { speech?.cancel(); } catch { /* unavailable */ } };

  // --- footsteps --------------------------------------------------------------------
  const FLOOR = { reception: 'stone', dining: 'stone', conference: 'soft', fitness: 'soft', gardenVilla: 'timber', lagoonVilla: 'timber' };
  function surface(x, y, z) {
    const room = roomOf(x, y, z);
    if (room === 'lagoonVilla' && y < 2) return 'stone';   // marble downstairs
    if (room) return FLOOR[room];
    if (Math.abs(x) < 4.5 && z > -36.5 && z < -29.5) return 'timber';   // the garden deck
    if (x > 12 && x < 40 && z > -3 && z < 14) return 'stone';           // the pool deck
    return 'path';
  }
  let stride = null, airborne = 0;
  function steps(dt) {
    const rig = document.getElementById('camera-rig'), walk = rig?.components['resort-walk'];
    const gm = document.getElementById('guest')?.components['guest-motion'];
    if (!walk || !gm) return;
    const act = R.activities?.state?.();
    const busy = act?.active && act.kind !== 'run';
    // Landing after a jump.
    if (!walk.grounded && !busy && !R.drone?.active) airborne += dt;
    else { if (airborne > 0.25 && walk.grounded) { const p = rig.object3D.position; cue('land', { x: p.x, y: p.y, z: p.z }, { ref: 3 }); } airborne = 0; }
    const half = Math.floor(gm.phase * 2);
    if (stride === null || busy || R.drone?.active || gm.state === 'Idle' || !walk.grounded) { stride = half; return; }
    if (half !== stride) {
      stride = half;
      const p = rig.object3D.position, running = gm.state === 'Run';
      const s = act?.active ? act.seat : p;
      // Kept soft (a little under half their first level), under the ambience.
      cue('step', { x: s.x, y: (s.y ?? p.y) + 0.05, z: s.z }, { v: running ? 0.36 : 0.24, surface: surface(p.x, p.y + 0.5, p.z), ref: 3 });
    }
  }

  // --- per frame --------------------------------------------------------------------
  // Levels, pans and beds are recomputed about 20 times a second (they glide between
  // updates); the listener and footsteps follow every frame.
  const tmpQ = new T.Quaternion();
  let sceneEl = null, slow = 1;
  function update(dt) {
    time += dt;
    const scene = sceneEl?.isConnected ? sceneEl : (sceneEl = document.querySelector('a-scene'));
    if (!scene?.camera || !touring()) return;
    if (!ensure()) return;
    slow += dt;
    const levels = slow >= 0.045, step = slow;
    if (levels) {
      slow = 0;
      sync();
      if (quietSince && performance.now() - quietSince > 1500 && ctx.state === 'running') ctx.suspend().catch(() => {});
    }
    // The listener: the guest's head (in third person too, so what the guest stands
    // next to is what is heard), or the drone; turned with the active camera.
    const cam = scene.camera, rig = document.getElementById('camera-rig');
    if (!R.drone?.active && rig) L.p.copy(rig.object3D.position).y += 1.6;
    else cam.getWorldPosition(L.p);
    cam.getWorldQuaternion(tmpQ);
    L.right.set(1, 0, 0).applyQuaternion(tmpQ); L.right.y = 0; L.right.normalize();
    if (L.ready && dt > 0) L.speed += (L.p.distanceTo(L.last) / dt - L.speed) * clamp(dt * 4, 0, 1);
    L.last.copy(L.p); L.ready = true;
    if (!levels) { steps(dt); return; }
    L.room = roomOf(L.p.x, L.p.y, L.p.z);
    L.high = clamp((L.p.y - 8) / 40, 0, 1);
    const h = R.animations?.getCycle?.()?.hours ?? 13;
    L.day = smooth(Math.sin(((h - 6) / 12) * Math.PI), -0.05, 0.22);
    dynamicBeds();
    const now = ctx.currentTime;
    for (const [name, b] of beds) {
      if (b.dying) {
        if (time > b.dying) {
          for (const s of b.sources) { try { s.stop(); } catch { /* already stopped */ } s.disconnect(); }
          b.g.disconnect(); b.pan.disconnect(); beds.delete(name); delete targets[name];
        }
        continue;
      }
      const pl = place(b.at ? b.at() : null, b.ref, b.far, b.room ?? null);
      const level = Math.max(0, b.level() * pl.g);
      targets[name] = level;
      b.g.gain.setTargetAtTime(level, now, 0.12);
      b.pan.pan.setTargetAtTime(pl.pan, now, 0.1);
    }
    // Birdsong by day, from the trees around the listener.
    const birds = L.day * (L.room ? (OPEN[L.room] || 0.25) : 1) * (1 - L.high);
    if (birds > 0.05 && Math.random() < step * 0.55 * birds) cue('bird', null, { pan: Math.random() * 1.6 - 0.8, v: birds * (0.5 + Math.random() * 0.5) });
    steps(dt);
  }

  A.registerComponent('resort-audio', { tick(t, dt) { update(Math.min(Math.max(dt || 16, 0), 100) / 1000); } });

  // --- mute -------------------------------------------------------------------------
  function setMuted(on, persist = true) {
    muted = !!on;
    if (muted) hush();
    if (persist) store(muted ? 'off' : 'on');
    const b = document.getElementById('sound');
    if (b) {
      b.setAttribute('aria-pressed', String(muted));
      b.setAttribute('aria-label', muted ? 'Sound off. Select to turn it on' : 'Sound on. Select to mute');
      b.classList.toggle('muted', muted);
    }
    sync();
    if (!muted) wake();
  }
  const button = document.getElementById('sound');
  if (button) button.addEventListener('click', () => { setMuted(!muted); R.ui?.toast?.(muted ? 'Sound off' : 'Sound on'); });
  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName || '';
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !touring() || R.ui?.blocked?.()) return;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    setMuted(!muted);
    R.ui?.toast?.(muted ? 'Sound off · M to turn it on' : 'Sound on');
  });
  setMuted(muted, false);

  R.audio = {
    cue, say, update, setMuted, surface,
    get muted() { return muted; },
    state: () => ({
      ready: !!ctx, failed, running: ctx?.state || null, muted, touring: touring(), master: master ? +master.gain.value.toFixed(3) : 0,
      rms: +rms().toFixed(5),
      room: L.room, day: +L.day.toFixed(2), beds: Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, +v.toFixed(4)])),
      counts: { ...counts }, spoken: L.spoken || null, speech: !!speech,
    }),
  };
})(window.Resort, window.AFRAME);
