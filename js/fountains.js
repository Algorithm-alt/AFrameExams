/*
 * ALGORITHM OASIS RESORT - the garden fountains (v4.9.8).
 *
 * The two tiered fountains on the garden axis (arrival court and central garden):
 *  - a ring of eight jets arching in from the basin rim, a crown jet rising from the
 *    gilded finial and weeping back into the top bowl, and water spilling in sheets
 *    over both bowls;
 *  - droplets running along every stream, splashes and ripples where the water lands;
 *  - underwater lamps after dusk that light the basin, the bowls and the jets;
 *  - four shows, chosen at the fountain with E (or by selecting it): Garden flow,
 *    Dancing waters (chases, swaps, swells and waves, with the lamps changing colour at
 *    night), Grand plume, and Still water (the jets stop and the bowls drain).
 *
 * Each fountain is drawn with four meshes: the streams, droplets and ripples share
 * one geometry rewritten each frame near the fountain (no instancing, no new shader
 * programs), plus the two overflow sheets and the lamp glow. No lights are added.
 * js/audio.js follows each fountain's flow; R.fountains.state() reports it for QA.
 */
(function (R, A) {
  'use strict';
  const T = A.THREE, TAU = Math.PI * 2;
  const { clamp, smoothstep: smooth, lerp } = T.MathUtils;

  const SHOWS = [
    { id: 'flow', name: 'Garden flow', text: 'Garden flow · arching jets and a bubbling crown', next: 'Start the dancing waters' },
    { id: 'dance', name: 'Dancing waters', text: 'Dancing waters · the jets chase, swap, swell and leap', next: 'Raise the grand plume' },
    { id: 'plume', name: 'Grand plume', text: 'Grand plume · a tall jet rises over the bowls', next: 'Let the fountain rest' },
    { id: 'rest', name: 'Still water', text: 'The fountain rests · the bowls drain and the basin settles', next: 'Turn the fountain back on' },
  ];
  // Lamp colours after dusk: steady per show, cycling through the palette while dancing.
  const TONE = { flow: new T.Color('#9fe6ff'), plume: new T.Color('#ffe0a6'), rest: new T.Color('#9fe6ff') };
  const PALETTE = ['#4fd6ff', '#9b7dff', '#ff7fbf', '#ffc65e', '#68ffc6'].map((c) => new T.Color(c));
  const DAY_EMISSIVE = new T.Color('#86dcec'), SHEET_NIGHT = new T.Color('#a8ecff'), JET_DAY = new T.Color('#e6f9fe');

  const OUT = 8, CROWN = 6;                       // jets
  const STRANDS = [28, 18];                       // falling over the lower and upper bowl lips
  const SEG = 18, RAD = 6, CSEG = 12, CRAD = 5, COLSEG = 8, COLRAD = 8;
  const NOZZLE_R = 2.1, REST_H = 0.95, REST_D = 0.87;
  const rnd = (i) => { const s = Math.sin(i * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
  const frac = (v) => v - Math.floor(v);
  const list = [];

  // --- geometry layout ----------------------------------------------------------------
  // Slots in one indexed geometry: tubes (rings of M vertices along a stream), droplets
  // (octahedra) and ripples (flat rings). Indices are fixed; positions are rewritten.
  function layout() {
    let v = 0;
    const idx = [];
    const tube = (S, M) => {
      const o = v;
      for (let i = 0; i < S; i++) for (let k = 0; k < M; k++) {
        const a = o + i * M + k, b = o + i * M + (k + 1) % M, c = a + M, d = b + M;
        idx.push(a, b, c, b, d, c);
      }
      v += (S + 1) * M;
      return { o, S, M, cos: Array.from({ length: M }, (_, k) => Math.cos(k / M * TAU)), sin: Array.from({ length: M }, (_, k) => Math.sin(k / M * TAU)) };
    };
    const drop = () => {
      const o = v;
      // Vertices +x -x +y -y +z -z; one face per octant, wound outwards.
      for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
        const X = o + (sx > 0 ? 0 : 1), Y = o + (sy > 0 ? 2 : 3), Z = o + (sz > 0 ? 4 : 5);
        if (sx * sy * sz > 0) idx.push(X, Y, Z); else idx.push(X, Z, Y);
      }
      v += 6;
      return o;
    };
    const ring = (M) => {
      const o = v;
      for (let k = 0; k < M; k++) {
        const a = o + k * 2, b = a + 1, c = o + ((k + 1) % M) * 2, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      v += M * 2;
      return { o, M };
    };
    const L = {
      out: Array.from({ length: OUT }, () => tube(SEG, RAD)),
      col: tube(COLSEG, COLRAD),
      crown: Array.from({ length: CROWN }, () => tube(CSEG, CRAD)),
      strands: Array.from({ length: STRANDS[0] + STRANDS[1] }, () => tube(6, 4)),
      drops: { out: [], splash: [], col: [], crown: [], sheet: [] },
      rings: { out: [], crown: [], sheet: [] },
    };
    for (let j = 0; j < OUT; j++) for (let k = 0; k < 5; k++) L.drops.out.push(drop());
    for (let j = 0; j < OUT; j++) for (let k = 0; k < 3; k++) L.drops.splash.push(drop());
    for (let k = 0; k < 5; k++) L.drops.col.push(drop());
    for (let j = 0; j < CROWN; j++) for (let k = 0; k < 3; k++) L.drops.crown.push(drop());
    for (let k = 0; k < 24; k++) L.drops.sheet.push(drop());
    for (let j = 0; j < OUT; j++) for (let q = 0; q < 2; q++) L.rings.out.push(ring(12));
    for (let j = 0; j < CROWN; j++) L.rings.crown.push(ring(10));
    for (let q = 0; q < 3; q++) L.rings.sheet.push(ring(44));
    L.count = v;
    L.index = idx;
    return L;
  }

  // A parabolic stream from s along horizontal unit (dx, dz): reach D, rising A above its
  // start and ending E above it (A >= max(E, 0)): y(t) = a t - c t^2.
  function arc(o, sx, sy, sz, dx, dz, D, Aup, E) {
    Aup = Math.max(Aup, E, 0);
    const a = 2 * Aup + 2 * Math.sqrt(Math.max(0, Aup * (Aup - E)));
    Object.assign(o, { sx, sy, sz, dx, dz, D, a, c: a - E });
    return o;
  }
  function arcAt(o, t, out) {
    out.x = o.sx + o.dx * o.D * t; out.y = o.sy + o.a * t - o.c * t * t; out.z = o.sz + o.dz * o.D * t;
    return out;
  }
  // A tube along part of a stream (t0..t1), tapering from r0 to r1.
  function writeTube(pos, nrm, slot, o, r0, r1, t0 = 0, t1 = 1) {
    let v = slot.o * 3;
    const sx = -o.dz, sz = o.dx;
    for (let i = 0; i <= slot.S; i++) {
      const t = t0 + (t1 - t0) * i / slot.S;
      const cx = o.sx + o.dx * o.D * t, cy = o.sy + o.a * t - o.c * t * t, cz = o.sz + o.dz * o.D * t;
      let tx = o.dx * o.D, ty = o.a - 2 * o.c * t, tz = o.dz * o.D;
      const l = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (l < 1e-6) { tx = 0; ty = 1; tz = 0; } else { tx /= l; ty /= l; tz /= l; }
      const bx = ty * sz, by = tz * sx - tx * sz, bz = -ty * sx;   // t x s
      const r = lerp(r0, r1, i / slot.S);
      for (let k = 0; k < slot.M; k++) {
        const cs = slot.cos[k], sn = slot.sin[k];
        const nx = cs * sx + sn * bx, ny = sn * by, nz = cs * sz + sn * bz;
        pos[v] = cx + r * nx; pos[v + 1] = cy + r * ny; pos[v + 2] = cz + r * nz;
        nrm[v] = nx; nrm[v + 1] = ny; nrm[v + 2] = nz;
        v += 3;
      }
    }
  }
  // Droplet: the six octahedron points (+x -x +y -y +z -z). Normals never change, so
  // they are written once (build) and only positions here.
  const AX = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
  function writeDrop(pos, nrm, o, x, y, z, r, stretch = 1) {
    const v = o * 3, ry = r * stretch;
    pos[v] = x + r; pos[v + 1] = y; pos[v + 2] = z;
    pos[v + 3] = x - r; pos[v + 4] = y; pos[v + 5] = z;
    pos[v + 6] = x; pos[v + 7] = y + ry; pos[v + 8] = z;
    pos[v + 9] = x; pos[v + 10] = y - ry; pos[v + 11] = z;
    pos[v + 12] = x; pos[v + 13] = y; pos[v + 14] = z + r;
    pos[v + 15] = x; pos[v + 16] = y; pos[v + 17] = z - r;
  }
  const RING = {};
  const ringTable = (M) => RING[M] || (RING[M] = Array.from({ length: M * 2 }, (_, i) => (i & 1 ? Math.sin : Math.cos)((i >> 1) / M * TAU)));
  function writeRing(pos, nrm, slot, x, y, z, r, w) {
    let v = slot.o * 3;
    const tb = ringTable(slot.M), R2 = r + w;
    for (let k = 0; k < slot.M; k++) {
      const c = tb[k * 2], s = tb[k * 2 + 1];
      pos[v] = x + c * r; pos[v + 1] = y; pos[v + 2] = z + s * r;
      pos[v + 3] = x + c * R2; pos[v + 4] = y; pos[v + 5] = z + s * R2;
      v += 6;
    }
  }
  // Fixed normals: droplets (octahedron axes) and ripples (up).
  function staticNormals(L, nrm) {
    const drops = Object.values(L.drops).flat(), rings = Object.values(L.rings).flat();
    for (const o of drops) nrm.set(AX, o * 3);
    for (const { o, M } of rings) for (let i = 0; i < M * 2; i++) nrm[(o + i) * 3 + 1] = 1;
  }

  // --- build ----------------------------------------------------------------------------
  // `top`: the basin coping height (water at top + 0.055); bowls and finial as built by
  // builders.js fountain().
  function build(el, index, top) {
    const M = R.materials;
    const f = {
      el, index, show: 0, t: 0, time: rnd(index) * 10, flow: 1,
      WB: top + 0.055, W1: top + 0.9, W2: top + 1.75, NZ: top + 2.05,
      H: new Float32Array(OUT).fill(REST_H), col: 0.3, sheet: 1, filling: false, near: true,
      jetMat: M.get('fountainJet' + (index % 2)), glowMat: M.get('fountainGlow' + (index % 2)),
      tone: TONE.flow.clone(),
    };
    const L = (f.L = layout());
    const geo = new T.BufferGeometry();
    f.pos = new Float32Array(L.count * 3); f.nrm = new Float32Array(L.count * 3);
    staticNormals(L, f.nrm);
    geo.setAttribute('position', new T.BufferAttribute(f.pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('normal', new T.BufferAttribute(f.nrm, 3).setUsage(T.DynamicDrawUsage));
    geo.setIndex(L.index);
    geo.boundingSphere = new T.Sphere(new T.Vector3(0, top + 1.7, 0), 3.9);
    geo.boundingBox = new T.Box3(new T.Vector3(-2.5, top, -2.5), new T.Vector3(2.5, top + 5.5, 2.5));
    const water = (f.water = new T.Mesh(geo, f.jetMat));
    water.renderOrder = 1;
    water.name = 'fountain-water';
    // Overflow sheets (open cones, anchored at the foot so they can fill and drain).
    const sheetMat = M.get('fountainSheet');
    f.sheets = [[f.W1, f.WB, 1.0, 1.07], [f.W2, f.W1, 0.645, 0.7]].map(([t0, b0, rt, rb]) => {
      const h = t0 - b0, g = new T.CylinderGeometry(rt, rb, h, 44, 1, true).translate(0, h / 2, 0);
      const m = new T.Mesh(g, sheetMat);
      m.position.y = b0; m.renderOrder = 1;
      m.userData = { top: t0, foot: b0, h };
      return m;
    });
    // Lamp glow: the basin (a soft field and a spot by each nozzle) and both bowls.
    const planes = [[0, 0, f.WB + 0.004, 4.7]];
    for (let j = 0; j < OUT; j++) {
      const a = (j + 0.5) / OUT * TAU;
      planes.push([Math.sin(a) * (NOZZLE_R - 0.05), Math.cos(a) * (NOZZLE_R - 0.05), f.WB + 0.005, 0.95]);
    }
    planes.push([0, 0, f.W1 + 0.004, 1.95], [0, 0, f.W2 + 0.004, 1.3]);
    const gp = [], gu = [], gi = [];
    planes.forEach(([x, z, y, s], n) => {
      const h = s / 2;
      gp.push(x - h, y, z + h, x + h, y, z + h, x + h, y, z - h, x - h, y, z - h);
      gu.push(0, 0, 1, 0, 1, 1, 0, 1);
      gi.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
    });
    const gg = new T.BufferGeometry();
    gg.setAttribute('position', new T.Float32BufferAttribute(gp, 3));
    gg.setAttribute('uv', new T.Float32BufferAttribute(gu, 2));
    gg.setIndex(gi);
    // A single-instance batch with a white instance colour, as the resort's other
    // additive glows, so it shares their shader program.
    const glow = (f.glow = new T.InstancedMesh(gg, f.glowMat, 1));
    glow.setMatrixAt(0, new T.Matrix4());
    glow.instanceColor = new T.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
    glow.computeBoundingSphere();
    glow.renderOrder = 2;
    glow.visible = false;
    for (const m of [water, ...f.sheets, glow]) { m.castShadow = false; m.receiveShadow = false; el.object3D.add(m); }
    f.arcs = { out: Array.from({ length: OUT }, () => ({})), col: {}, crown: Array.from({ length: CROWN }, () => ({})), strands: [] };
    list[index] = f;
    step(f, 0, true);
    return f;
  }

  // --- shows ------------------------------------------------------------------------------
  // Targets for jet heights H[j], the crown column and the sheets at show time s.
  const target = { H: new Float32Array(OUT), col: 0, sheet: 1, k: 4 };
  function targets(f, s) {
    const id = SHOWS[f.show].id, H = target.H;
    target.sheet = 1; target.k = 4;
    if (id === 'flow') {
      for (let j = 0; j < OUT; j++) H[j] = REST_H + 0.04 * Math.sin(1.3 * s + j * 0.8);
      target.col = 0.3 + 0.05 * Math.sin(2.1 * s);
    } else if (id === 'plume') {
      for (let j = 0; j < OUT; j++) H[j] = 0.62 + 0.03 * Math.sin(1.1 * s + j);
      target.col = 2.35 + 0.12 * Math.sin(1.7 * s) + 0.06 * Math.sin(4.3 * s);
      target.k = 2.2;
    } else if (id === 'rest') {
      H.fill(0); target.col = 0; target.sheet = 0; target.k = 3;
    } else {
      // Dancing waters: four 7-second figures, repeating.
      const fig = Math.floor(s / 7) % 4, u = s % 7;
      target.k = 7;
      for (let j = 0; j < OUT; j++) {
        const a = (j + 0.5) / OUT * TAU;
        if (fig === 0) H[j] = 0.22 + 1.3 * Math.pow(Math.max(0, Math.cos(2.4 * u - j * TAU / OUT)), 3);       // chase
        else if (fig === 1) H[j] = (j % 2) === (Math.floor(u / 1.1) % 2) ? 1.5 : 0.18;                          // swap
        else if (fig === 2) H[j] = 0.3 + 1.2 * (0.5 + 0.5 * Math.sin(1.7 * u - 1.2));                           // swell
        else H[j] = 0.3 + 1.15 * (0.5 + 0.5 * Math.sin(3 * u + Math.cos(a) * 2.6));                             // wave
      }
      target.col = fig === 0 ? 0.45 : fig === 1 ? 0.5 + 0.7 * (Math.floor(u / 1.1) % 2)
        : fig === 2 ? 0.35 + 2.0 * Math.pow(Math.max(0, Math.sin(1.7 * u - 2.6)), 4) : 1.1 + 0.4 * Math.sin(2 * u);
    }
    return target;
  }

  // --- per frame --------------------------------------------------------------------------
  const P = new T.Vector3(), Q = new T.Vector3(), cam = new T.Vector3();
  function step(f, dt, force = false) {
    f.time += dt; f.t += dt;
    const tg = targets(f, f.t), e = 1 - Math.exp(-tg.k * dt);
    let sum = 0;
    for (let j = 0; j < OUT; j++) { f.H[j] += (tg.H[j] - f.H[j]) * (force ? 1 : e); sum += f.H[j]; }
    f.col += (tg.col - f.col) * (force ? 1 : e);
    const se = force ? 1 : 1 - Math.exp(-(tg.sheet > f.sheet ? 1.6 : 0.9) * dt);
    f.filling = tg.sheet > f.sheet + 0.001;
    f.sheet += (tg.sheet - f.sheet) * se;
    f.flow = clamp(0.5 * sum / OUT / REST_H + 0.35 * f.sheet + 0.15 * Math.min(1, f.col / 0.6) + 0.25 * Math.max(0, f.col - 0.6) / 1.8, 0, 1.6);

    // Lamps after dusk.
    const h = R.animations?.getCycle?.()?.hours ?? 13;
    const night = 1 - smooth(Math.sin(((h - 6) / 12) * Math.PI), -0.05, 0.22), dusk = smooth(night, 0.15, 0.75);
    const id = SHOWS[f.show].id;
    if (id === 'dance') {
      const p = f.time / 3.5, n = PALETTE.length, i = Math.floor(p) % n;
      f.tone.copy(PALETTE[i]).lerp(PALETTE[(i + 1) % n], smooth(frac(p), 0.55, 1));
    } else f.tone.lerp(TONE[id], force ? 1 : 1 - Math.exp(-3 * dt));
    f.jetMat.emissive.copy(DAY_EMISSIVE).lerp(f.tone, dusk);
    f.jetMat.emissiveIntensity = 0.38 + dusk * 0.95;
    f.jetMat.color.copy(JET_DAY).lerp(f.tone, dusk * (id === 'dance' ? 0.75 : 0.35));
    f.glowMat.color.copy(f.tone);
    f.glowMat.opacity = dusk * (0.42 + 0.3 * Math.min(1, f.flow));
    f.glow.visible = dusk > 0.01;
    if (f.index === 0) {
      const sm = f.sheets[0].material;
      sm.emissive.copy(DAY_EMISSIVE).lerp(SHEET_NIGHT, dusk);
      sm.emissiveIntensity = 0.28 + dusk * 0.75;
    }

    // Sheets fill from the lip down and drain from the lip down.
    for (const m of f.sheets) {
      const { top, foot, h: sh } = m.userData, k = Math.max(0.001, f.sheet);
      m.scale.y = k;
      m.position.y = f.filling ? top - sh * k : foot;
      m.visible = f.sheet > 0.01;
    }

    // The streams, droplets and ripples are rewritten only while the fountain is on
    // screen within 70 m of the active camera, every other frame beyond 30 m.
    const scene = f.el.sceneEl;
    if (!force && scene?.camera) {
      const c = scene.camera, p = f.el.object3D.position;
      c.getWorldPosition(cam);
      const d = Math.hypot(cam.x - p.x, cam.z - p.z);
      sphere.center.set(p.x, f.WB + 1.65, p.z);
      f.near = d < 70 && view(c).intersectsSphere(sphere);
      if (!f.near) return;
      f.skip = d > 30 && !f.skip;
      if (f.skip) return;
    }
    write(f);
  }
  const sphere = new T.Sphere(new T.Vector3(), 3.9), frustum = new T.Frustum(), viewProj = new T.Matrix4();
  function view(c) {
    c.updateMatrixWorld();
    viewProj.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    return frustum.setFromProjectionMatrix(viewProj);
  }

  function write(f) {
    const { pos, nrm, L, arcs, H, WB, W1, W2, NZ, time } = f;
    // Outer ring: from nozzles just inside the coping, arching in towards the bowls.
    for (let j = 0; j < OUT; j++) {
      const a = (j + 0.5) / OUT * TAU, sx = Math.sin(a), sz = Math.cos(a), hj = H[j], on = hj > 0.03;
      const D = REST_D * clamp(hj / REST_H, 0.35, 1.08);
      const o = arc(arcs.out[j], sx * NOZZLE_R, WB, sz * NOZZLE_R, -sx, -sz, D, hj, 0);
      const w = on ? clamp(hj / 0.25, 0, 1) : 0;
      writeTube(pos, nrm, L.out[j], o, 0.027 * w, 0.017 * w);
      // Droplets running along the stream, slightly off it.
      for (let k = 0; k < 5; k++) {
        const t = frac(time * 1.55 + k / 5 + j * 0.13), off = (rnd(j * 7 + k) - 0.5) * 0.07;
        arcAt(o, t, P);
        writeDrop(pos, nrm, L.drops.out[j * 5 + k], P.x - sz * off, P.y + off * 0.5, P.z + sx * off, on ? 0.017 : 0, 1.5);
      }
      // Splashes hopping up where it lands, and two ripples spreading.
      arcAt(o, 1, Q);
      for (let k = 0; k < 3; k++) {
        const s = frac(time * 1.9 + k / 3 + j * 0.37), ang = rnd(j * 3 + k + 40) * TAU, d = 0.04 + 0.17 * s;
        writeDrop(pos, nrm, L.drops.splash[j * 3 + k], Q.x + Math.cos(ang) * d, WB + 0.2 * Math.min(1.4, hj) * 4 * s * (1 - s) * (0.55 + rnd(j + k * 9)),
          Q.z + Math.sin(ang) * d, on ? 0.014 * (1 - 0.5 * s) : 0);
      }
      for (let q = 0; q < 2; q++) {
        const s = frac(time * 0.95 + q / 2 + j * 0.21);
        writeRing(pos, nrm, L.rings.out[j * 2 + q], Q.x, WB + 0.004, Q.z, 0.03 + 0.34 * s, 0.032 * (1 - s) * w);
      }
    }
    // The crown: a column from the finial, weeping back into the top bowl.
    const col = f.col, con = col > 0.03, big = Math.min(1, col / 2.4);
    const c = arc(arcs.col, 0, NZ, 0, 1, 0, 0, col, col);
    writeTube(pos, nrm, L.col, c, con ? 0.04 + 0.014 * big : 0, con ? 0.022 + 0.01 * big : 0);
    for (let k = 0; k < 5; k++) {
      const t = frac(time * 1.25 + k / 5);
      arcAt(c, t, P);
      writeDrop(pos, nrm, L.drops.col[k], P.x + (rnd(k + 70) - 0.5) * 0.06, P.y, P.z + (rnd(k + 80) - 0.5) * 0.06, con ? 0.02 : 0, 1.6);
    }
    for (let m = 0; m < CROWN; m++) {
      const b = (m / CROWN) * TAU + 0.3, dx = Math.sin(b), dz = Math.cos(b);
      const o = arc(arcs.crown[m], dx * 0.02, NZ + col, dz * 0.02, dx, dz, 0.36 + 0.14 * big, 0.05 + 0.06 * Math.min(1, col), W2 - (NZ + col));
      writeTube(pos, nrm, L.crown[m], o, con ? 0.014 : 0, con ? 0.008 : 0);
      for (let k = 0; k < 3; k++) {
        arcAt(o, frac(time * 1.4 + k / 3 + m * 0.29), P);
        writeDrop(pos, nrm, L.drops.crown[m * 3 + k], P.x, P.y, P.z, con ? 0.012 : 0, 1.5);
      }
      arcAt(o, 1, Q);
      const s = frac(time * 1.1 + m * 0.31);
      writeRing(pos, nrm, L.rings.crown[m], Q.x, W2 + 0.004, Q.z, 0.02 + 0.13 * s, con ? 0.02 * (1 - s) : 0);
    }
    // Strands of water falling from each bowl's lip over the sheets: they appear from
    // the lip down as the bowls fill, and drain away from the lip as the fountain rests.
    const sk = f.sheet, span = sk > 0.02 ? (f.filling ? [0, sk] : [1 - sk, 1]) : null;
    for (let k = 0; k < STRANDS[0] + STRANDS[1]; k++) {
      const upper = k >= STRANDS[0], n = upper ? STRANDS[1] : STRANDS[0], i = upper ? k - STRANDS[0] : k;
      const ang = (i + 0.5 + (upper ? 0.25 : 0)) / n * TAU, dx = Math.sin(ang), dz = Math.cos(ang);
      const r = upper ? 0.655 : 1.012, top = (upper ? W2 : W1) - 0.012, foot = upper ? W1 : WB;
      const o = arc(f.arcs.strands[k] || (f.arcs.strands[k] = {}), dx * r, top, dz * r, dx, dz,
        0.05 + 0.025 * rnd(k + 300) + 0.008 * Math.sin(time * 3.1 + k * 1.7), 0, foot - top);
      writeTube(pos, nrm, L.strands[k], o, span ? 0.0085 : 0, span ? 0.006 : 0, span ? span[0] : 0, span ? span[1] : 1);
    }
    // Drops sliding down the overflow sheets, and ripples spreading from their feet.
    const sheetOn = f.sheet > 0.5;
    for (let k = 0; k < 24; k++) {
      const upper = k >= 14, top = upper ? W2 : W1, foot = upper ? W1 : WB, r0 = upper ? 0.66 : 1.02, r1 = upper ? 0.71 : 1.09;
      const ang = rnd(k + 120) * TAU, t = frac(time * (0.9 + rnd(k + 130) * 0.5) + rnd(k + 140));
      const r = lerp(r0, r1, t) + 0.012;
      writeDrop(pos, nrm, L.drops.sheet[k], Math.sin(ang) * r, top - (top - foot) * t * t, Math.cos(ang) * r, sheetOn ? 0.011 : 0, 2.2);
    }
    for (let q = 0; q < 3; q++) {
      const upper = q === 2, s = frac(time * 0.55 + q * 0.5);
      const w = f.sheet > 0.05 ? 0.035 * (1 - s) * f.sheet : 0;
      writeRing(pos, nrm, L.rings.sheet[q], 0, (upper ? W1 : WB) + 0.004, 0, (upper ? 0.71 : 1.09) + (upper ? 0.18 : 0.42) * s, w);
    }
    const g = f.water.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;   // tube normals (droplet and ripple ones are fixed)
  }

  // --- control ----------------------------------------------------------------------------
  function control(i) { return document.querySelector(`[data-fountain="${i}"]`); }
  function set(i, show, announce = true) {
    const f = list[i];
    if (!f) return null;
    const n = typeof show === 'number' ? show : SHOWS.findIndex((s) => s.id === show);
    if (n < 0) return null;
    f.show = n; f.t = 0;
    const el = control(i);
    if (el) el.setAttribute('interactive-object', 'label', SHOWS[n].next);
    R.interactions?.refresh?.();
    if (announce) {
      R.ui?.toast?.(SHOWS[n].text);
      const p = f.el.object3D.position;
      R.audio?.cue?.('surge', { x: p.x, y: f.WB + 0.6, z: p.z }, { v: SHOWS[n].id === 'rest' ? 0.5 : 1, ref: 3, far: 30 });
    }
    return SHOWS[n].id;
  }

  A.registerComponent('resort-fountain', {
    schema: { index: { default: 0 }, top: { default: 0.64 } },
    init() { this.f = build(this.el, this.data.index, this.data.top); },
    tick(t, dt) { step(this.f, Math.min(Math.max(dt || 16, 0), 100) / 1000); },
  });

  R.fountains = {
    SHOWS: SHOWS.map((s) => s.id),
    list,
    set,
    next: (i) => set(i, ((list[i]?.show ?? -1) + 1) % SHOWS.length),
    flow: (i) => (list[i] ? list[i].flow : 1),
    tick(dt) { for (const f of list) if (f) step(f, dt); },
    state: () => list.map((f) => ({
      show: SHOWS[f.show].id, flow: +f.flow.toFixed(3), jets: +(f.H.reduce((a, b) => a + b, 0) / OUT).toFixed(3),
      tallest: +Math.max(...f.H).toFixed(3), shortest: +Math.min(...f.H).toFixed(3), col: +f.col.toFixed(3), sheet: +f.sheet.toFixed(3),
      glow: f.glow.visible ? +f.glowMat.opacity.toFixed(3) : 0, near: f.near, tone: '#' + f.tone.getHexString(),
      label: control(f.index)?.getAttribute('interactive-object')?.label,
    })),
  };
})(window.Resort, window.AFRAME);
