/*
 * ALGORITHM OASIS RESORT - furniture kits (v4.9).
 *
 * Each piece is modelled once, in metres, from rounded boxes, tapered legs, rods,
 * lathed and pleated parts, grouped by finish ("slot"). js/builders.js places pieces
 * with furn(); its resort-architecture component then merges every placed part of one
 * finish within one facility into a single mesh (R.furniture.merge), so a facility's
 * furniture costs about one draw call per finish however many pieces it holds. Every
 * vertex carries its part's extents (aoExt), so world-space timber grain still runs
 * along each leg and rail (see js/materials.js).
 *
 * Local axes: origin on the floor at the piece's centre; -z is the front (where a
 * guest sits or stands), +z the back.
 */
(function (R, A) {
  'use strict';
  const T = A.THREE;
  const rad = Math.PI / 180;
  const sides = [-1, 1];
  const Y = new T.Vector3(0, 1, 0);
  const euler = new T.Euler(), quat = new T.Quaternion(), mat4 = new T.Matrix4();
  const at = new T.Vector3(), one = new T.Vector3(1, 1, 1), extent = new T.Vector3();

  // A positioned part: non-indexed, position/normal/uv, plus its own extents.
  function part(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    euler.set(rx * rad, ry * rad, rz * rad, 'YXZ');
    g.applyMatrix4(mat4.compose(at.set(x, y, z), quat.setFromEuler(euler), one));
    g.computeBoundingBox();
    g.boundingBox.getSize(extent);
    const n = g.attributes.position.count, ext = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ext[i * 3] = extent.x; ext[i * 3 + 1] = extent.y; ext[i * 3 + 2] = extent.z; }
    g.setAttribute('aoExt', new T.BufferAttribute(ext, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  }

  // Rounded box: a sphere's octants pushed out to the corners of the inner box, so
  // edges and corners are true quarter-rounds with smooth normals.
  // Tessellation follows the corner radius: a 1 cm round needs far fewer facets than
  // a soft 8 cm cushion edge.
  function roundBox(w, h, d, r, seg) {
    r = Math.max(0.002, Math.min(r, w / 2, h / 2, d / 2));
    seg = seg || (r <= 0.03 ? 8 : r <= 0.065 ? 10 : 12);
    const g = new T.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 2 / 3)));
    const p = g.attributes.position, n = g.attributes.normal;
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, s = (t) => (Math.abs(t) < 1e-5 ? 0 : Math.sign(t));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      n.setXYZ(i, x, y, z);
      p.setXYZ(i, s(x) * hx + x * r, s(y) * hy + y * r, s(z) * hz + z * r);
    }
    return g;
  }

  // Gathered curtain: a strip of soft folds across x, hanging down from y = h.
  function pleatGeometry(w, h, folds, depth) {
    const cols = folds * 8, pos = [], nrm = [], uv = [];
    const k = 2 * Math.PI * folds / w;
    const z = (x) => (depth / 2) * Math.sin(k * (x + w / 2));
    const n = (x) => { const dz = (depth / 2) * k * Math.cos(k * (x + w / 2)), l = Math.hypot(dz, 1); return [-dz / l, 0, 1 / l]; };
    for (let i = 0; i < cols; i++) {
      const x0 = -w / 2 + (w * i) / cols, x1 = x0 + w / cols;
      const a = [x0, 0, z(x0)], b = [x1, 0, z(x1)], c = [x1, h, z(x1)], d = [x0, h, z(x0)];
      const na = n(x0), nb = n(x1);
      for (const [p, q] of [[a, na], [b, nb], [c, nb], [a, na], [c, nb], [d, na]]) { pos.push(...p); nrm.push(...q); uv.push(0, 0); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return g;
  }

  // Part constructors (metres, degrees).
  const P = {
    box: (w, h, d, x, y, z, rx, ry, rz) => part(new T.BoxGeometry(w, h, d), x, y, z, rx, ry, rz),
    rbox: (w, h, d, r, x, y, z, rx, ry, rz) => part(roundBox(w, h, d, r), x, y, z, rx, ry, rz),
    cyl: (r0, r1, h, x, y, z, seg = 16, rx, ry, rz) => part(new T.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz),
    // Half-round flute standing on y, rounded face towards -z.
    flute: (r, h, x, y, z) => part(new T.CylinderGeometry(r, r, h, 8, 1, true, Math.PI / 2, Math.PI), x, y + h / 2, z),
    // Square tapered leg standing on y: section a at the top, b at the foot.
    leg: (a, b, h, x, y, z) => part(new T.CylinderGeometry(a * Math.SQRT1_2, b * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4), x, y + h / 2, z),
    // Rod between two points; its ends meet other parts, so they are left open.
    rod: (a, b, r, seg = 6) => {
      const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
      const g = new T.CylinderGeometry(r, r, len, seg, 1, true);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y, d.normalize()));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      return part(g);
    },
    lathe: (pts, x, y, z, seg = 18) => part(new T.LatheGeometry(pts.map(([r, h]) => new T.Vector2(r, h)), seg), x, y, z),
    ring: (R0, r, x, y, z, rx = 90, ry = 0) => part(new T.TorusGeometry(R0, r, 6, 28), x, y, z, rx, ry),
    ball: (r, x, y, z, sx = 1, sy = 1, sz = 1, seg = r < 0.05 ? 6 : 10) =>
      part(new T.SphereGeometry(r, seg, Math.max(5, Math.round(seg * 0.7))).scale(sx, sy, sz), x, y, z),
    pleat: (w, h, folds, depth, x, y, z, ry = 0) => part(pleatGeometry(w, h, folds, depth), x, y, z, 0, ry),
  };

  // Profiles (radius, height) for lathed glassware and ceramics.
  const WINE = [[0.032, 0], [0.032, 0.004], [0.005, 0.012], [0.0035, 0.09], [0.02, 0.1], [0.036, 0.13], [0.033, 0.175]];
  const TUMBLER = [[0, 0], [0.03, 0], [0.033, 0.006], [0.035, 0.1]];
  const BUD_VASE = [[0, 0], [0.035, 0], [0.045, 0.05], [0.03, 0.12], [0.019, 0.16], [0.023, 0.18]];

  /* ------------------------------------------------------------------ kits */
  const K = {};

  // --- seating -------------------------------------------------------------
  // Dining chair: tapered front legs, raked back legs running up into the posts,
  // aprons, an upholstered seat and a woven cane back panel under a top rail.
  K.diningChair = () => {
    const frame = [], seat = [], back = [];
    for (const s of sides) {
      frame.push(P.leg(0.04, 0.03, 0.45, s * 0.2, 0, -0.19));
      frame.push(P.rod([s * 0.2, 0, 0.2], [s * 0.195, 0.9, 0.265], 0.018, 4));
      frame.push(P.box(0.022, 0.06, 0.36, s * 0.2, 0.42, 0.005));
    }
    frame.push(P.box(0.38, 0.06, 0.022, 0, 0.42, -0.19), P.box(0.38, 0.06, 0.022, 0, 0.42, 0.2));
    frame.push(P.rbox(0.45, 0.07, 0.035, 0.014, 0, 0.865, 0.265, 8));
    seat.push(P.rbox(0.47, 0.075, 0.46, 0.032, 0, 0.485, -0.005));
    back.push(P.rbox(0.36, 0.3, 0.018, 0.006, 0, 0.665, 0.245, 8));
    return { mats: { frame: 'walnut', seat: 'fabricTeal', back: 'rattan' }, slots: { frame, seat, back } };
  };

  // Conference chair: slim chrome four-leg frame with an upholstered seat and back.
  K.confChair = () => {
    const frame = [], shell = [];
    for (const s of sides) {
      frame.push(P.rod([s * 0.215, 0, -0.21], [s * 0.2, 0.45, -0.17], 0.011));
      frame.push(P.rod([s * 0.215, 0, 0.23], [s * 0.2, 0.45, 0.17], 0.011));
      frame.push(P.rod([s * 0.2, 0.45, 0.17], [s * 0.185, 0.92, 0.25], 0.011));
      frame.push(P.rod([s * 0.2, 0.44, -0.17], [s * 0.2, 0.44, 0.17], 0.01, 6));
    }
    shell.push(P.rbox(0.48, 0.075, 0.46, 0.034, 0, 0.49, -0.01));
    shell.push(P.rbox(0.45, 0.4, 0.06, 0.028, 0, 0.74, 0.225, 10));
    return { mats: { frame: 'chrome', shell: 'fabricTeal' }, slots: { frame, shell } };
  };

  // Lounge armchair: plinth on tapered legs, rounded arms, loose seat and back
  // cushions and a scatter cushion.
  K.armchair = () => {
    const base = [], up = [], pillow = [];
    for (const sx of sides) for (const sz of sides) base.push(P.leg(0.045, 0.03, 0.14, sx * 0.36, 0, sz * 0.33));
    up.push(P.rbox(0.84, 0.22, 0.8, 0.04, 0, 0.25, 0));
    for (const s of sides) up.push(P.rbox(0.14, 0.5, 0.8, 0.055, s * 0.35, 0.39, 0));
    up.push(P.rbox(0.84, 0.74, 0.16, 0.06, 0, 0.51, 0.32, 5));
    up.push(P.rbox(0.56, 0.13, 0.62, 0.05, 0, 0.42, -0.07));
    up.push(P.rbox(0.56, 0.4, 0.15, 0.07, 0, 0.67, 0.19, 12));
    pillow.push(P.rbox(0.4, 0.3, 0.1, 0.05, 0.02, 0.67, 0.09, 16, 0, 6));
    return { mats: { base: 'walnut', upholstery: 'fabricIvory', pillow: 'fabricGold' }, loose: ['pillow'], slots: { base, upholstery: up, pillow } };
  };

  // Sofa (2 or 3 seats by width): seat and back cushions, rounded arms, scatter cushions.
  K.sofa = (w = 2.4) => {
    const n = w > 2 ? 3 : 2, arm = 0.16, inner = w - 2 * arm, cw = inner / n;
    const base = [], up = [], pa = [], pb = [];
    for (const sx of sides) for (const sz of sides) base.push(P.leg(0.05, 0.035, 0.14, sx * (w / 2 - 0.09), 0, sz * 0.34));
    if (w > 2) for (const sz of sides) base.push(P.leg(0.05, 0.035, 0.14, 0, 0, sz * 0.34));
    up.push(P.rbox(w - 0.02, 0.22, 0.86, 0.04, 0, 0.25, 0));
    for (const s of sides) up.push(P.rbox(arm, 0.5, 0.86, 0.06, s * (w / 2 - arm / 2), 0.39, 0));
    up.push(P.rbox(w - 0.02, 0.74, 0.17, 0.06, 0, 0.51, 0.345, 4));
    for (let i = 0; i < n; i++) {
      const x = -inner / 2 + cw * (i + 0.5);
      up.push(P.rbox(cw - 0.012, 0.13, 0.64, 0.05, x, 0.425, -0.08));
      up.push(P.rbox(cw - 0.02, 0.42, 0.16, 0.075, x, 0.67, 0.2, 12));
    }
    pa.push(P.rbox(0.42, 0.4, 0.12, 0.06, -inner / 2 + 0.26, 0.69, 0.08, 15, 10, -5));
    pb.push(P.rbox(0.42, 0.4, 0.12, 0.06, inner / 2 - 0.26, 0.69, 0.08, 15, -10, 5));
    return {
      mats: { base: 'walnut', upholstery: 'fabricIvory', pillowA: 'fabricTeal', pillowB: 'fabricGold' },
      loose: ['pillowA', 'pillowB'], slots: { base, upholstery: up, pillowA: pa, pillowB: pb },
    };
  };

  // Outdoor lounge chair: slatted teak frame with weatherproof cushions.
  K.outdoorChair = () => {
    const frame = [], cushion = [];
    for (const s of sides) {
      frame.push(P.leg(0.05, 0.045, 0.55, s * 0.31, 0, -0.3), P.leg(0.05, 0.045, 0.55, s * 0.31, 0, 0.3));
      frame.push(P.rbox(0.09, 0.035, 0.74, 0.01, s * 0.31, 0.57, 0));
      frame.push(P.box(0.03, 0.05, 0.6, s * 0.31, 0.16, 0));
      frame.push(P.rod([s * 0.3, 0.2, 0.32], [s * 0.3, 0.84, 0.42], 0.022, 4));
    }
    for (let i = 0; i < 6; i++) frame.push(P.box(0.56, 0.018, 0.075, 0, 0.28, -0.26 + i * 0.105));
    for (let i = 0; i < 4; i++) { const y = 0.42 + i * 0.12; frame.push(P.box(0.58, 0.06, 0.018, 0, y, 0.32 + 0.16 * (y - 0.2), 9)); }
    cushion.push(P.rbox(0.56, 0.1, 0.62, 0.04, 0, 0.34, -0.02));
    cushion.push(P.rbox(0.54, 0.44, 0.1, 0.05, 0, 0.62, 0.31, 12));
    return { mats: { frame: 'teak', cushion: 'fabricIvory' }, slots: { frame, cushion } };
  };

  // Sun lounger (head at -z), the proportions of assets/models/lounger.glb (0.71 x 1.95 m):
  // teak legs, rails and slats, an ivory seat cushion, a raised back and a towel roll.
  // As merged furniture it shares its finishes' draw calls with the rest of the zone.
  K.lounger = () => {
    const frame = [], cushion = [], towel = [], bt = 55, n = 0.06 * Math.cos(bt * rad), m = 0.06 * Math.sin(bt * rad);
    for (const z of [-0.86, 0.88]) for (const s of sides) frame.push(P.box(0.07, 0.28, 0.07, s * 0.3, 0.14, z));
    for (const s of sides) frame.push(P.box(0.07, 0.08, 1.9, s * 0.32, 0.31, 0.02), P.box(0.05, 0.05, 0.44, s * 0.33, 0.46, -0.34));
    for (let i = 0; i < 5; i++) frame.push(P.box(0.62, 0.035, 0.1, 0, 0.34, -0.8 + i * 0.4));
    frame.push(P.box(0.66, 0.055, 0.86, 0, 0.75, -0.54, bt));
    cushion.push(P.rbox(0.59, 0.085, 1.22, 0.03, 0, 0.405, 0.36));
    cushion.push(P.rbox(0.59, 0.075, 0.8, 0.03, 0, 0.75 + n, -0.54 + m, bt));
    cushion.push(P.rbox(0.52, 0.085, 0.26, 0.035, 0, 0.96 + n, -0.68 + m, bt + 8));
    towel.push(P.cyl(0.075, 0.075, 0.46, 0, 0.75 + 0.43 * Math.sin(bt * rad) + 0.12, -0.54 - 0.43 * Math.cos(bt * rad), 10, 0, 0, 90));
    return { mats: { frame: 'teak', cushion: 'fabricIvory', towel: 'towelTeal' }, loose: ['towel'], slots: { frame, cushion, towel } };
  };

  // Outdoor daybed (back at -z): a teak plinth on block feet with a back rail and low
  // arms, a deep mattress, a bolster against the back and two scatter cushions.
  K.daybed = (w = 2.0, d = 1.4) => {
    const frame = [], mattress = [], pillow = [];
    for (const sx of sides) for (const sz of sides) frame.push(P.box(0.1, 0.12, 0.1, sx * (w / 2 - 0.08), 0.06, sz * (d / 2 - 0.08)));
    frame.push(P.rbox(w, 0.16, d, 0.02, 0, 0.2, 0));
    frame.push(P.rbox(w, 0.42, 0.07, 0.02, 0, 0.49, -d / 2 + 0.035));
    for (const s of sides) frame.push(P.rbox(0.07, 0.24, d - 0.07, 0.02, s * (w / 2 - 0.035), 0.4, 0.035));
    mattress.push(P.rbox(w - 0.14, 0.14, d - 0.12, 0.05, 0, 0.35, 0.025));
    mattress.push(P.rbox(w - 0.2, 0.3, 0.18, 0.08, 0, 0.55, -d / 2 + 0.17, -8));
    for (const s of sides) pillow.push(P.rbox(0.44, 0.36, 0.12, 0.06, s * 0.45, 0.58, -d / 2 + 0.34, -14, s * 8));
    return { mats: { frame: 'teak', mattress: 'fabricIvory', pillow: 'fabricTeal' }, loose: ['pillow'], slots: { frame, mattress, pillow } };
  };

  // Bar stool: splayed legs, brass foot ring, upholstered round seat, optional low back.
  // `h` is the height of the seat base (seat top = h + 0.08).
  K.barStool = (back = 1, h = 0.74) => {
    const frame = [], seat = [], ring = [];
    const at = (y) => 0.19 - (0.05 * y) / h;
    for (const sx of sides) for (const sz of sides) frame.push(P.rod([sx * 0.19, 0, sz * 0.19], [sx * 0.14, h, sz * 0.14], 0.014, 6));
    ring.push(P.ring(at(h * 0.4) * Math.SQRT2, 0.011, 0, h * 0.4, 0));
    seat.push(P.lathe([[0, 0], [0.19, 0], [0.205, 0.02], [0.205, 0.05], [0.19, 0.075], [0, 0.08]], 0, h, 0));
    if (back) {
      for (const s of sides) frame.push(P.rod([s * 0.13, h + 0.06, 0.13], [s * 0.12, h + 0.28, 0.17], 0.012, 6));
      seat.push(P.rbox(0.36, 0.13, 0.045, 0.02, 0, h + 0.26, 0.175, 10));
    }
    return { mats: { frame: 'metalDark', seat: 'leather', ring: 'gold' }, slots: { frame, seat, ring } };
  };

  // Garden bench (length along x, back at +z): cast end frames with armrests,
  // teak seat and back slats.
  K.parkBench = (len = 1.85) => {
    const frame = [], slats = [];
    for (const s of sides) {
      const x = s * (len / 2 - 0.04);
      frame.push(P.box(0.05, 0.45, 0.05, x, 0.225, -0.2), P.box(0.05, 0.86, 0.05, x, 0.43, 0.2, -8));
      frame.push(P.box(0.05, 0.05, 0.46, x, 0.42, 0.0), P.box(0.04, 0.04, 0.44, x, 0.1, 0.0));
      frame.push(P.rbox(0.07, 0.035, 0.5, 0.012, x, 0.66, -0.02));
      frame.push(P.box(0.05, 0.2, 0.04, x, 0.55, -0.22));
    }
    for (let i = 0; i < 5; i++) slats.push(P.rbox(len - 0.02, 0.028, 0.075, 0.008, 0, 0.465, -0.19 + i * 0.088));
    for (let i = 0; i < 3; i++) slats.push(P.rbox(len - 0.02, 0.085, 0.024, 0.008, 0, 0.6 + i * 0.12, 0.25 + i * 0.017, -8));
    return { mats: { frame: 'metalDark', slats: 'teak' }, slots: { frame, slats } };
  };

  // Upholstered bench (foot of the bed, gym wellness area).
  K.bench = (w = 1.4, d = 0.42) => {
    const legs = [], top = [];
    for (const sx of sides) for (const sz of sides) legs.push(P.leg(0.045, 0.035, 0.36, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06)));
    for (const s of sides) legs.push(P.box(0.03, 0.03, d - 0.14, s * (w / 2 - 0.06), 0.12, 0));
    legs.push(P.box(w - 0.12, 0.03, 0.03, 0, 0.12, 0));
    legs.push(P.box(w, 0.04, d, 0, 0.38, 0));
    top.push(P.rbox(w - 0.02, 0.1, d - 0.02, 0.04, 0, 0.45, 0));
    return { mats: { legs: 'walnut', top: 'fabricSand' }, slots: { legs, top } };
  };

  // --- tables ----------------------------------------------------------------
  K.diningTable = (w = 1.8, d = 0.9) => {
    const wood = [], brass = [];
    wood.push(P.rbox(w, 0.045, d, 0.012, 0, 0.7375, 0));
    for (const s of sides) {
      wood.push(P.box(w - 0.2, 0.08, 0.025, 0, 0.675, s * (d / 2 - 0.09)));
      wood.push(P.box(0.025, 0.08, d - 0.2, s * (w / 2 - 0.09), 0.675, 0));
    }
    for (const sx of sides) for (const sz of sides) {
      wood.push(P.leg(0.07, 0.045, 0.69, sx * (w / 2 - 0.1), 0.025, sz * (d / 2 - 0.1)));
      brass.push(P.box(0.05, 0.025, 0.05, sx * (w / 2 - 0.1), 0.0125, sz * (d / 2 - 0.1)));
    }
    return { mats: { wood: 'walnut', brass: 'gold' }, slots: { wood, brass } };
  };

  // Round pedestal table: lathed top with a softened edge on a brass column.
  K.cafeTable = (r = 0.35, h = 0.72) => {
    const top = [], base = [];
    top.push(P.lathe([[0, h - 0.03], [r - 0.012, h - 0.03], [r, h - 0.018], [r, h - 0.008], [r - 0.012, h], [0, h]], 0, 0, 0, 32));
    base.push(P.lathe([[0, 0], [0.2, 0], [0.2, 0.014], [0.06, 0.04], [0.03, 0.08], [0.026, h - 0.07], [0.07, h - 0.035], [0, h - 0.03]], 0, 0, 0, 20));
    return { mats: { top: 'marble', base: 'gold' }, slots: { top, base } };
  };

  // Low table (coffee table, side table): top, under-shelf and tapered legs.
  K.coffeeTable = (w = 1.2, d = 0.65, h = 0.42) => {
    const top = [], frame = [];
    top.push(P.rbox(w, 0.045, d, 0.012, 0, h - 0.0225, 0));
    frame.push(P.box(w - 0.12, 0.022, d - 0.12, 0, 0.12, 0));
    for (const sx of sides) for (const sz of sides) frame.push(P.leg(0.05, 0.04, h - 0.045, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05)));
    return { mats: { top: 'walnut', frame: 'walnut' }, slots: { top, frame } };
  };

  // Restaurant place settings for a 1.8 x 0.9 table seating four (covers at x = +-0.45),
  // with a candle pair and a bud vase in the middle. y = 0 is the table top.
  K.tableSetting = (d = 0.9) => {
    const ceramic = [], napkin = [], chrome = [], glass = [], brass = [], flame = [], flowers = [], leaves = [];
    for (const x of [-0.45, 0.45]) for (const s of sides) {
      const z = s * (d / 2 - 0.2), left = -s;
      ceramic.push(P.cyl(0.14, 0.11, 0.014, x, 0.007, z, 20));
      ceramic.push(P.cyl(0.1, 0.075, 0.012, x, 0.02, z, 16));
      napkin.push(P.rbox(0.13, 0.02, 0.085, 0.006, x, 0.036, z));
      chrome.push(P.box(0.014, 0.004, 0.19, x + left * 0.175, 0.002, z));
      chrome.push(P.box(0.012, 0.004, 0.2, x - left * 0.175, 0.002, z));
      chrome.push(P.box(0.012, 0.004, 0.16, x - left * 0.205, 0.002, z));
      glass.push(P.lathe(WINE, x - left * 0.17, 0, z - s * 0.17, 10));
      glass.push(P.lathe(TUMBLER, x - left * 0.07, 0, z - s * 0.2, 10));
    }
    for (const x of [-0.22, 0.22]) {
      brass.push(P.lathe([[0, 0], [0.04, 0], [0.04, 0.006], [0.012, 0.02], [0.01, 0.08], [0.026, 0.09], [0.0, 0.095]], x, 0, 0, 16));
      ceramic.push(P.cyl(0.011, 0.011, 0.1, x, 0.145, 0, 10));
      flame.push(P.ball(0.008, x, 0.205, 0, 1, 1.8, 1, 6));
    }
    glass.push(P.lathe(BUD_VASE, 0, 0, 0, 16));
    for (let i = 0; i < 5; i++) flowers.push(P.ball(0.03, Math.sin(i * 2.4) * 0.04, 0.2 + (i % 2) * 0.03, Math.cos(i * 2.4) * 0.04, 1, 0.8, 1, 6));
    for (const a of [0, 120, 240]) leaves.push(P.ball(0.045, Math.sin(a * rad) * 0.05, 0.18, Math.cos(a * rad) * 0.05, 1, 0.3, 0.5, 6));
    return {
      mats: { ceramic: 'ceramic', napkin: 'fabricWhite', chrome: 'chrome', glass: 'crystal', brass: 'gold', flame: 'lamp', flowers: 'flowerWhite', leaves: 'leaf' },
      loose: ['ceramic', 'napkin', 'chrome', 'glass', 'brass', 'flame', 'flowers', 'leaves'],
      slots: { ceramic, napkin, chrome, glass, brass, flame, flowers, leaves },
    };
  };

  // Coffee-table styling: two stacked books, a low bowl and a small vase of flowers.
  K.tableDecor = () => {
    const covers = [], pages = [], bowl = [], flowers = [];
    covers.push(P.rbox(0.3, 0.035, 0.22, 0.004, -0.25, 0.0175, 0.02, 0, 8));
    covers.push(P.rbox(0.26, 0.03, 0.19, 0.004, -0.24, 0.05, 0.02, 0, -6));
    pages.push(P.box(0.29, 0.027, 0.205, -0.248, 0.0175, 0.022, 0, 8), P.box(0.25, 0.022, 0.175, -0.238, 0.05, 0.022, 0, -6));
    bowl.push(P.lathe([[0, 0], [0.06, 0], [0.13, 0.04], [0.15, 0.07], [0.14, 0.07], [0.12, 0.045], [0.055, 0.01]], 0.22, 0, 0, 28));
    bowl.push(P.lathe(BUD_VASE, -0.24, 0.065, 0.02, 16));
    for (let i = 0; i < 5; i++) flowers.push(P.ball(0.028, -0.24 + Math.sin(i * 2.4) * 0.035, 0.27 + (i % 2) * 0.03, 0.02 + Math.cos(i * 2.4) * 0.035, 1, 0.8, 1, 6));
    return { mats: { covers: 'fabricTeal', pages: 'paper', bowl: 'ceramicDark', flowers: 'flowerWhite' }, loose: ['covers', 'pages', 'bowl', 'flowers'], slots: { covers, pages, bowl, flowers } };
  };

  // Vase of flowers on a stem cluster.
  // Larger vases (floor-standing) widen and carry a fuller arrangement.
  K.vase = (h = 0.34) => {
    const ceramic = [], flowers = [], leaves = [], k = Math.max(1, (h / 0.34) * 0.75);
    ceramic.push(P.lathe([[0, 0], [0.06 * k, 0], [0.09 * k, h * 0.35], [0.075 * k, h * 0.7], [0.045 * k, h * 0.9], [0.052 * k, h]], 0, 0, 0, 24));
    for (let i = 0; i < 7 + Math.round(k * 3); i++) {
      const a = i * 2.4, r = (0.04 + (i % 3) * 0.03) * k;
      flowers.push(P.ball(0.045 * Math.min(k, 1.4), Math.sin(a) * r, h + (0.12 + (i % 3) * 0.05) * k, Math.cos(a) * r, 1, 0.75, 1, 6));
      leaves.push(P.ball(0.07 * k, Math.sin(a + 1) * (r + 0.05), h + 0.05 * k, Math.cos(a + 1) * (r + 0.05), 1, 0.25, 0.45, 6));
    }
    return { mats: { ceramic: 'ceramic', flowers: 'flowerWhite', leaves: 'leaf' }, loose: ['ceramic', 'flowers', 'leaves'], slots: { ceramic, flowers, leaves } };
  };

  // Orchid in a ceramic pot (reception and spa desks).
  K.orchid = () => {
    const pot = [], stem = [], bloom = [], leaf = [];
    pot.push(P.lathe([[0, 0], [0.07, 0], [0.085, 0.13], [0.08, 0.14], [0, 0.135]], 0, 0, 0, 20));
    stem.push(P.rod([0, 0.13, 0], [0.02, 0.45, 0.01], 0.004, 5), P.rod([0.02, 0.45, 0.01], [0.13, 0.5, 0.02], 0.004, 5));
    for (let i = 0; i < 6; i++) bloom.push(P.ball(0.03, 0.03 + i * 0.02, 0.44 + Math.sin(i * 0.9) * 0.02 + i * 0.008, 0.015, 1, 0.9, 0.35, 6));
    for (const a of [0, 140, 250]) leaf.push(P.ball(0.1, Math.sin(a * rad) * 0.06, 0.16, Math.cos(a * rad) * 0.06, 1, 0.18, 0.4, 6));
    return { mats: { pot: 'ceramic', stem: 'metalDark', bloom: 'flowerWhite', leaf: 'leaf' }, loose: ['pot', 'stem', 'bloom', 'leaf'], slots: { pot, stem, bloom, leaf } };
  };

  // --- bedroom ---------------------------------------------------------------
  // King bed (foot at -z): timber frame and plinth, channel-tufted upholstered
  // headboard, mattress, turned-down duvet with soft drapes, pillows, a bolster,
  // scatter cushions and a throw.
  K.bed = () => {
    const frame = [], head = [], bedding = [], throwSlot = [], accent = [];
    frame.push(P.box(1.8, 0.1, 1.96, 0, 0.05, 0));
    frame.push(P.rbox(1.98, 0.2, 2.14, 0.015, 0, 0.2, 0));
    frame.push(P.rbox(2.2, 1.24, 0.08, 0.02, 0, 0.72, 1.12));
    for (let i = 0; i < 6; i++) head.push(P.rbox(0.33, 1.0, 0.09, 0.045, -0.85 + i * 0.34, 0.83, 1.05));
    bedding.push(P.rbox(1.84, 0.24, 2.0, 0.06, 0, 0.42, -0.02));
    bedding.push(P.rbox(1.94, 0.07, 1.5, 0.035, 0, 0.565, -0.27));
    for (const s of sides) bedding.push(P.rbox(0.035, 0.3, 1.5, 0.015, s * 0.965, 0.43, -0.27));
    bedding.push(P.rbox(1.94, 0.3, 0.035, 0.015, 0, 0.43, -1.03));
    bedding.push(P.rbox(1.92, 0.09, 0.3, 0.04, 0, 0.585, 0.52));
    for (const s of sides) bedding.push(P.rbox(0.74, 0.17, 0.46, 0.08, s * 0.43, 0.67, 0.8, 28));
    for (const s of sides) accent.push(P.rbox(0.5, 0.34, 0.13, 0.06, s * 0.3, 0.72, 0.56, 16));
    throwSlot.push(P.cyl(0.09, 0.09, 0.9, 0, 0.7, 0.42, 16, 0, 0, 90));
    throwSlot.push(P.rbox(1.98, 0.06, 0.5, 0.03, 0, 0.62, -0.65));
    for (const s of sides) throwSlot.push(P.rbox(0.03, 0.34, 0.5, 0.015, s * 0.99, 0.46, -0.65));
    return {
      mats: { frame: 'walnut', headboard: 'fabricSand', bedding: 'fabricWhite', throw: 'fabricTeal', accent: 'fabricGold' },
      loose: ['bedding', 'throw', 'accent'], slots: { frame, headboard: head, bedding, throw: throwSlot, accent },
    };
  };

  // Bedside table with two drawers and brass pulls.
  K.nightstand = () => {
    const wood = [], groove = [], brass = [];
    wood.push(P.rbox(0.55, 0.42, 0.42, 0.008, 0, 0.37, 0));
    wood.push(P.rbox(0.58, 0.03, 0.44, 0.008, 0, 0.595, 0));
    for (const sx of sides) for (const sz of sides) wood.push(P.leg(0.035, 0.025, 0.16, sx * 0.24, 0, sz * 0.17));
    groove.push(P.box(0.51, 0.006, 0.006, 0, 0.37, -0.211));
    for (const y of [0.47, 0.27]) brass.push(P.box(0.12, 0.012, 0.016, 0, y, -0.218));
    return { mats: { wood: 'walnut', groove: 'black', brass: 'gold' }, loose: ['groove', 'brass'], slots: { wood, groove, brass } };
  };

  // Wardrobe on a recessed plinth.
  // v4.9.7: a hollow carcass with two doors hinged at its outer edges, each with a
  // teak bar pull (`moving`: js/activities.js swings them open), an oak lining, a
  // shelf, a hanging rail and clothes inside.
  K.wardrobe = (w = 2.0, h = 2.3, d = 0.6) => {
    const body = [], kick = [], inner = [], rail = [], clothesA = [], clothesB = [], clothesC = [];
    const doorL = [], doorR = [], pullL = [], pullR = [];
    const t = 0.025, ht = h - 0.08, yc = 0.08 + ht / 2, fz = -d / 2;
    for (const s of sides) body.push(P.box(t, ht, d, s * (w / 2 - t / 2), yc, 0));
    body.push(P.box(w - 2 * t, t, d, 0, 0.08 + t / 2, 0), P.box(w - 2 * t, t, d, 0, h - 0.08 + 0.02 - t / 2, 0));
    body.push(P.box(w - 2 * t, ht, t, 0, yc, d / 2 - t / 2));
    body.push(P.rbox(w + 0.03, 0.04, d + 0.03, 0.01, 0, h, 0));
    kick.push(P.box(w - 0.06, 0.08, d - 0.06, 0, 0.04, 0.03));
    inner.push(P.box(w - 2 * t - 0.004, ht - 2 * t, 0.006, 0, yc, d / 2 - t - 0.004));
    inner.push(P.box(w - 2 * t, 0.022, d - t - 0.02, 0, h - 0.42, -0.01));
    rail.push(P.rod([-w / 2 + t, h - 0.56, -0.02], [w / 2 - t, h - 0.56, -0.02], 0.012, 8));
    const n = Math.max(4, Math.floor((w - 0.2) / 0.16));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.14 + i * ((w - 0.28) / (n - 1)), len = 0.85 + ((i * 7) % 4) * 0.08;
      [clothesA, clothesB, clothesC][i % 3].push(P.rbox(0.045, len, 0.4, 0.02, x, h - 0.6 - len / 2, -0.02));
    }
    for (const [door, pull, s] of [[doorL, pullL, -1], [doorR, pullR, 1]]) {
      const cx = s * w / 4;
      door.push(P.box(w / 2 - 0.004, ht - 0.01, 0.022, cx, yc, fz - 0.011));
      pull.push(P.rbox(0.022, 0.42, 0.03, 0.008, s * 0.06, 1.15, fz - 0.037));
    }
    return {
      mats: { body: 'walnut', kick: 'black', inner: 'oak', rail: 'chrome', clothesA: 'fabricSand', clothesB: 'fabricTeal', clothesC: 'fabricRust',
        doorL: 'walnut', doorR: 'walnut', pullL: 'teak', pullR: 'teak' },
      loose: ['kick', 'inner', 'rail', 'clothesA', 'clothesB', 'clothesC', 'doorL', 'doorR', 'pullL', 'pullR'],
      slots: { body, kick, inner, rail, clothesA, clothesB, clothesC, doorL, doorR, pullL, pullR },
      moving: { doorL: ['doorL', 'pullL'], doorR: ['doorR', 'pullR'] },
    };
  };

  // Writing desk with a shallow drawer, on slim tapered legs.
  K.desk = (w = 1.3, d = 0.6) => {
    const wood = [], brass = [];
    wood.push(P.rbox(w, 0.035, d, 0.008, 0, 0.7425, 0));
    wood.push(P.rbox(w - 0.14, 0.1, d - 0.08, 0.006, 0, 0.675, 0.02));
    for (const sx of sides) for (const sz of sides) wood.push(P.leg(0.045, 0.03, 0.725, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05)));
    brass.push(P.box(0.22, 0.012, 0.016, 0, 0.675, -d / 2 + 0.02));
    return { mats: { wood: 'walnut', brass: 'gold' }, loose: ['brass'], slots: { wood, brass } };
  };

  // Table lamp: ceramic base, brass stem, fabric shade.
  K.tableLamp = () => {
    const base = [], metal = [], shade = [];
    base.push(P.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.09, 0.13], [0.06, 0.24], [0.02, 0.27], [0, 0.28]], 0, 0, 0, 20));
    metal.push(P.cyl(0.008, 0.008, 0.2, 0, 0.37, 0, 8));
    shade.push(P.lathe([[0.17, 0.33], [0.12, 0.56]], 0, 0, 0, 28));
    return { mats: { base: 'ceramicDark', metal: 'gold', shade: 'lampShade' }, loose: ['base', 'metal', 'shade'], slots: { base, metal, shade }, moving: { shade: ['shade'] } };
  };

  // Floor lamp: weighted base, slim pole and a drum shade.
  K.floorLamp = () => {
    const metal = [], shade = [];
    metal.push(P.cyl(0.15, 0.16, 0.025, 0, 0.0125, 0, 24));
    metal.push(P.cyl(0.012, 0.012, 1.45, 0, 0.75, 0, 8));
    shade.push(P.lathe([[0.22, 1.38], [0.22, 1.7]], 0, 0, 0, 32));
    return { mats: { metal: 'gold', shade: 'lampShade' }, loose: ['metal', 'shade'], slots: { metal, shade }, moving: { shade: ['shade'] } };
  };

  // Pendant light hung from y = 0 (the ceiling): cord, woven dome and a glowing
  // diffuser underneath. `drop` is the distance to the dome's rim.
  K.pendant = (drop = 1.4, r = 0.3) => {
    const cord = [], dome = [], glow = [];
    cord.push(P.cyl(0.05, 0.05, 0.03, 0, -0.015, 0, 16));
    cord.push(P.cyl(0.005, 0.005, drop - r * 0.75, 0, -(drop - r * 0.75) / 2, 0, 6));
    const pts = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push([r * Math.cos(a) + 0.004, -drop + r * 0.75 * Math.sin(a)]); }
    dome.push(P.lathe(pts, 0, 0, 0, 24));
    glow.push(P.cyl(r * 0.82, r * 0.82, 0.01, 0, -drop + 0.02, 0, 24));
    glow.push(P.ball(0.06, 0, -drop + 0.1, 0, 1, 1, 1, 10));
    return { mats: { cord: 'metalDark', dome: 'rattan', glow: 'lampShade' }, loose: ['cord', 'dome', 'glow'], slots: { cord, dome, glow } };
  };

  // Gathered curtain panel (width along x) on a rod; hangs from y = h.
  // v4.9.7: `span` (signed, along x) is the width the panel draws to, from its outer
  // edge at x = -sign(span) * w / 2; the rod then runs the whole drawn width.
  K.curtain = (w = 1.0, h = 3.2, folds = 6, span = 0) => {
    const cloth = [], rod = [];
    cloth.push(P.pleat(w, h - 0.06, folds, 0.11, 0, 0.02, 0));
    const d = Math.sign(span) || 1, outer = -d * w / 2;
    const a = span ? outer - d * 0.13 : -w / 2 - 0.13, b = span ? outer + span + d * 0.08 : w / 2 + 0.13;
    rod.push(P.cyl(0.013, 0.013, Math.abs(b - a), (a + b) / 2, h, 0, 8, 0, 0, 90));
    for (const x of [a, b]) rod.push(P.ball(0.028, x, h, 0, 1, 1, 1, 8));
    return { mats: { cloth: 'curtain', rod: 'gold' }, loose: ['cloth', 'rod'], slots: { cloth, rod }, moving: span ? { cloth: ['cloth'] } : undefined };
  };

  // --- counters & kitchens -----------------------------------------------------
  // Service counter (guest side at -z): recessed plinth, half-round fluted front,
  // brass band and kick plate, and a stone top with a soft front edge. h = top height.
  K.counter = (w = 9, d = 0.8, h = 1.4) => {
    const body = [], flutes = [], brass = [], top = [], kick = [];
    kick.push(P.box(w - 0.1, 0.12, d - 0.12, 0, 0.06, 0.04));
    body.push(P.box(w, h - 0.2, d, 0, 0.12 + (h - 0.2) / 2, 0));
    const n = Math.floor((w - 0.1) / 0.11);
    for (let i = 0; i < n; i++) flutes.push(P.flute(0.05, h - 0.36, -((n - 1) * 0.11) / 2 + i * 0.11, 0.17, -d / 2));
    brass.push(P.box(w + 0.01, 0.035, 0.03, 0, h - 0.165, -d / 2 - 0.035));
    brass.push(P.box(w - 0.1, 0.05, 0.006, 0, 0.09, -d / 2 + 0.057));
    top.push(P.rbox(w + 0.12, 0.08, d + 0.2, 0.025, 0, h - 0.04, -0.05));
    return { mats: { body: 'walnut', flutes: 'oak', brass: 'gold', top: 'marble', kick: 'black' }, loose: ['kick', 'brass'], slots: { body, flutes, brass, top, kick } };
  };

  // Fitted kitchen run along a wall (wall at +z): tall larder unit, base cabinets with
  // shadow gaps and pulls, stone top and splashback, sink and tap, black-glass hob,
  // stainless hood and chimney, two floating shelves with jars.
  K.kitchenRun = (w = 4.4) => {
    const d = 0.62, fronts = [], kick = [], top = [], steel = [], hob = [], shelf = [], groove = [], jars = [];
    const tall = 0.64, x0 = -w / 2 + tall, bw = w - tall, bx = x0 + bw / 2;
    fronts.push(P.box(tall - 0.01, 2.25, d - 0.02, -w / 2 + tall / 2, 1.125 + 0.0, 0.01));
    groove.push(P.box(0.006, 2.1, 0.006, -w / 2 + tall / 2, 1.13, -d / 2 + 0.017));
    steel.push(P.box(0.016, 0.9, 0.02, -w / 2 + tall / 2 + 0.05, 1.1, -d / 2 + 0.002));
    kick.push(P.box(bw - 0.02, 0.1, d - 0.08, bx, 0.05, 0.04));
    fronts.push(P.box(bw, 0.76, d - 0.02, bx, 0.48, 0.01));
    top.push(P.rbox(bw + 0.02, 0.04, d + 0.02, 0.008, bx, 0.88, 0));
    top.push(P.box(bw, 0.55, 0.02, bx, 1.175, d / 2 - 0.01));
    const n = Math.round(bw / 0.6);
    for (let i = 1; i < n; i++) groove.push(P.box(0.006, 0.74, 0.006, x0 + (bw * i) / n, 0.48, -d / 2 + 0.017));
    groove.push(P.box(bw - 0.02, 0.006, 0.006, bx, 0.7, -d / 2 + 0.017));
    for (let i = 0; i < n; i++) steel.push(P.box(0.18, 0.012, 0.02, x0 + (bw * (i + 0.5)) / n, 0.79, -d / 2 + 0.006));
    const sx = x0 + bw * 0.28, hx = x0 + bw * 0.75;
    steel.push(P.box(0.62, 0.008, 0.44, sx, 0.902, -0.03));
    hob.push(P.box(0.44, 0.012, 0.3, sx, 0.9, -0.03));
    steel.push(P.rod([sx, 0.9, 0.2], [sx, 1.22, 0.2], 0.013, 10), P.rod([sx, 1.22, 0.2], [sx, 1.2, 0.02], 0.011, 10));
    hob.push(P.rbox(0.62, 0.012, 0.5, 0.004, hx, 0.906, -0.02));
    steel.push(P.leg(0.3, 0.68, 0.32, hx, 1.62, 0.0));
    steel.push(P.box(0.3, 1.0, 0.26, hx, 2.44, 0.17));
    for (const y of [1.6, 2.0]) {
      shelf.push(P.box(1.4, 0.04, 0.25, sx + 0.1, y, 0.18));
      for (let i = 0; i < 4; i++) jars.push(P.cyl(0.05, 0.05, 0.14 + (i % 2) * 0.05, sx - 0.4 + i * 0.27, y + 0.09 + (i % 2) * 0.025, 0.18, 14));
    }
    return {
      mats: { fronts: 'oak', kick: 'black', top: 'marble', steel: 'chrome', hob: 'black', shelf: 'walnut', groove: 'black', jars: 'ceramic' },
      loose: ['kick', 'steel', 'hob', 'shelf', 'groove', 'jars'], slots: { fronts, kick, top, steel, hob, shelf, groove, jars },
    };
  };

  // Kitchen island with stone waterfall ends; stools tuck under the -z overhang.
  K.island = (w = 3.2, d = 0.8) => {
    const top = [], body = [], kick = [];
    top.push(P.rbox(w, 0.05, d + 0.25, 0.01, 0, 0.895, -0.125));
    for (const s of sides) top.push(P.box(0.05, 0.87, d + 0.25, s * (w / 2 - 0.025), 0.435, -0.125));
    body.push(P.box(w - 0.1, 0.77, d - 0.02, 0, 0.485, 0.01));
    kick.push(P.box(w - 0.12, 0.1, d - 0.1, 0, 0.05, 0.04));
    return { mats: { top: 'marble', body: 'oak', kick: 'black' }, loose: ['kick'], slots: { top, body, kick } };
  };

  // Restaurant chef's station (pass): stainless base with doors, black hob, hood.
  K.chefStation = (w = 3.2) => {
    const steel = [], black = [];
    steel.push(P.box(w, 0.82, 0.8, 0, 0.49, 0));
    steel.push(P.rbox(w + 0.04, 0.04, 0.84, 0.006, 0, 0.92, 0));
    for (let i = 1; i < 4; i++) black.push(P.box(0.006, 0.7, 0.006, -w / 2 + (w * i) / 4, 0.48, -0.401));
    black.push(P.box(w - 0.04, 0.08, 0.76, 0, 0.04, 0.02));
    for (const x of [-0.9, 0, 0.9]) black.push(P.rbox(0.7, 0.012, 0.55, 0.004, x, 0.946, -0.02));
    steel.push(P.leg(0.6, 1.05, 0.34, 0, 2.62, 0.0));
    steel.push(P.box(0.5, 0.6, 0.4, 0, 3.25, 0.1));
    return { mats: { steel: 'chrome', black: 'black' }, loose: ['black'], slots: { steel, black } };
  };

  // Glass pastry case for the counter, with cake stands and pastries.
  K.displayCase = (w = 1.3) => {
    const glass = [], brass = [], ceramic = [], pastry = [], berry = [];
    glass.push(P.box(w, 0.42, 0.5, 0, 0.23, 0));
    for (const sx of sides) for (const sz of sides) brass.push(P.box(0.018, 0.44, 0.018, sx * w / 2, 0.23, sz * 0.25));
    brass.push(P.box(w + 0.02, 0.02, 0.52, 0, 0.01, 0), P.box(w + 0.02, 0.012, 0.52, 0, 0.446, 0));
    for (let i = 0; i < 3; i++) {
      const x = -w / 2 + w * (i + 0.5) / 3;
      ceramic.push(P.lathe([[0, 0.02], [0.05, 0.02], [0.02, 0.05], [0.02, 0.12], [0.15, 0.13], [0.15, 0.14], [0, 0.14]], x, 0, 0, 24));
      if (i === 1) {
        pastry.push(P.cyl(0.12, 0.12, 0.1, x, 0.19, 0, 24));
        for (let k = 0; k < 6; k++) berry.push(P.ball(0.014, x + Math.sin(k) * 0.07, 0.245, Math.cos(k) * 0.07, 1, 1, 1, 6));
      } else {
        for (let k = 0; k < 5; k++) pastry.push(P.ball(0.045, x + Math.sin(k * 1.3) * 0.08, 0.165, Math.cos(k * 1.3) * 0.08, 1, 0.6, 1, 6));
      }
    }
    return {
      mats: { glass: 'crystal', brass: 'gold', ceramic: 'ceramic', pastry: 'pastry', berry: 'flowerRed' },
      loose: ['glass', 'brass', 'ceramic', 'pastry', 'berry'], slots: { glass, brass, ceramic, pastry, berry },
    };
  };

  // Espresso machine with group heads, cup warmer and cups.
  K.coffeeMachine = () => {
    const steel = [], black = [], cups = [];
    steel.push(P.rbox(0.75, 0.42, 0.52, 0.03, 0, 0.21, 0));
    black.push(P.box(0.6, 0.06, 0.3, 0, 0.03, -0.18));
    black.push(P.rbox(0.77, 0.03, 0.54, 0.01, 0, 0.435, 0));
    for (const x of [-0.18, 0.18]) {
      steel.push(P.cyl(0.04, 0.035, 0.06, x, 0.28, -0.27, 14));
      black.push(P.rod([x, 0.27, -0.3], [x, 0.26, -0.45], 0.01, 6));
    }
    for (let i = 0; i < 6; i++) cups.push(P.lathe([[0, 0], [0.03, 0], [0.04, 0.06]], -0.25 + i * 0.1, 0.45, 0.05, 14));
    return { mats: { steel: 'chrome', black: 'black', cups: 'ceramic' }, loose: ['steel', 'black', 'cups'], slots: { steel, black, cups } };
  };

  // --- conference --------------------------------------------------------------
  // Row of training desks (seated side at +z): oak top, timber modesty panel on the
  // stage side with a brass edge, and panel legs.
  K.confDesk = (len = 15.8, d = 0.55) => {
    const top = [], panel = [], legs = [], brass = [];
    top.push(P.rbox(len, 0.035, d, 0.01, 0, 0.7425, 0));
    panel.push(P.box(len - 0.2, 0.42, 0.024, 0, 0.5, -d / 2 + 0.05));
    brass.push(P.box(len - 0.2, 0.012, 0.03, 0, 0.716, -d / 2 + 0.05));
    for (const x of [-len / 2 + 0.2, -2.7, 2.7, len / 2 - 0.2]) {
      legs.push(P.box(0.05, 0.69, 0.05, x, 0.37, -d / 2 + 0.1));
      legs.push(P.box(0.05, 0.03, d - 0.06, x, 0.015, 0));
      legs.push(P.box(0.05, 0.03, d - 0.08, x, 0.71, 0));
    }
    return { mats: { top: 'oak', panel: 'walnut', legs: 'metalDark', brass: 'gold' }, loose: ['brass'], slots: { top, panel, legs, brass } };
  };

  // Delegate stationery for each seat of a desk row: notepad, pen and a water glass.
  K.confSettings = (seats = 8, pitch = 2.14) => {
    const paper = [], pen = [], glass = [];
    for (let i = 0; i < seats; i++) {
      const x = -((seats - 1) * pitch) / 2 + i * pitch;
      paper.push(P.box(0.21, 0.008, 0.28, x, 0.004, 0.05, 0, 6));
      pen.push(P.cyl(0.005, 0.005, 0.14, x + 0.13, 0.006, 0.06, 6, 90, 10));
      glass.push(P.lathe(TUMBLER, x + 0.3, 0, -0.08, 10));
    }
    return { mats: { paper: 'paper', pen: 'black', glass: 'crystal' }, loose: ['paper', 'pen', 'glass'], slots: { paper, pen, glass } };
  };

  // Lectern (speaker at +z): tapered walnut body, slanted reading top, brass plaque
  // and a gooseneck microphone.
  K.lectern = () => {
    const wood = [], brass = [], mic = [];
    wood.push(P.leg(0.6, 0.48, 1.05, 0, 0, 0));
    wood.push(P.rbox(0.68, 0.04, 0.5, 0.01, 0, 1.08, 0.02, 14));
    wood.push(P.box(0.56, 0.05, 0.44, 0, 0.025, 0));
    brass.push(P.box(0.32, 0.09, 0.006, 0, 0.8, -0.265, -5));
    mic.push(P.rod([0.2, 1.1, -0.1], [0.15, 1.3, -0.2], 0.006, 6), P.cyl(0.014, 0.012, 0.05, 0.15, 1.33, -0.21, 10));
    return { mats: { wood: 'walnut', brass: 'gold', mic: 'metalDark' }, loose: ['brass', 'mic'], slots: { wood, brass, mic } };
  };

  // --- fitness -----------------------------------------------------------------
  // Treadmill (runner faces +z): rubber side rails, belt, motor hood, raked uprights,
  // handrails and a tilted console.
  // v4.9: a deep moulded console on a cross-bar (was a thin tilted slab), with a
  // teal bezel, recessed display and lit key strip; padded grips, cup holders and
  // roller end caps.
  K.treadmill = () => {
    const frame = [], pad = [], belt = [], accent = [], screen = [], steel = [], keys = [];
    // Point on the console's tilted top face: `n` above it, `t` along it (+ = away
    // from the runner). Housing centre (0, 1.28, 0.9), tilted 30 degrees to the runner.
    const face = (n, t) => [1.28 + n * 0.866 + t * 0.5, 0.9 - n * 0.5 + t * 0.866];
    for (const s of sides) {
      pad.push(P.rbox(0.12, 0.12, 1.9, 0.03, s * 0.36, 0.1, -0.05));
      frame.push(P.rbox(0.08, 0.02, 1.76, 0.008, s * 0.36, 0.17, -0.08));
      frame.push(P.rod([s * 0.34, 0.2, 0.72], [s * 0.31, 1.2, 0.84], 0.036, 10));
      frame.push(P.rod([s * 0.31, 1.05, 0.42], [s * 0.31, 1.12, 0.8], 0.018, 8));
      frame.push(P.rod([s * 0.31, 1.05, 0.42], [s * 0.31, 0.98, 0.38], 0.018, 8));
      pad.push(P.rod([s * 0.31, 1.06, 0.46], [s * 0.31, 1.1, 0.72], 0.027, 10));
      const [cy, cz] = face(0.07, 0.04);
      pad.push(P.cyl(0.045, 0.038, 0.07, s * 0.33, cy, cz, 12));
    }
    belt.push(P.box(0.56, 0.035, 1.62, 0, 0.16, -0.12));
    for (const z of [-0.93, 0.66]) steel.push(P.cyl(0.042, 0.042, 0.6, 0, 0.16, z, 12, 0, 0, 90));
    accent.push(P.rbox(0.84, 0.24, 0.36, 0.06, 0, 0.14, 0.77));
    frame.push(P.rbox(0.64, 0.06, 0.06, 0.02, 0, 1.17, 0.84));
    pad.push(P.rbox(0.8, 0.16, 0.42, 0.05, 0, 1.28, 0.9, -30));
    let [y, z] = face(0.09, 0.01);
    accent.push(P.rbox(0.62, 0.02, 0.32, 0.008, 0, y, z, -30));
    [y, z] = face(0.102, 0.03);
    screen.push(P.box(0.44, 0.006, 0.22, 0, y, z, -30));
    [y, z] = face(0.102, -0.125);
    keys.push(P.box(0.4, 0.006, 0.03, 0, y, z, -30));
    return {
      mats: { frame: 'gymFrame', pad: 'gymPad', belt: 'black', accent: 'gymAccent', screen: 'screen', steel: 'chrome', keys: 'lampCool' },
      loose: ['screen', 'steel', 'keys'], slots: { frame, pad, belt, accent, screen, steel, keys },
    };
  };

  // Indoor cycle (rider faces +z): stabilisers, frame tubes, raked seat post,
  // saddle, flywheel with hub and guard, cranks and pedals, bull-horn bars.
  K.spinBike = () => {
    const frame = [], pad = [], wheel = [], black = [];
    for (const z of [-0.5, 0.45]) frame.push(P.rbox(0.56, 0.06, 0.08, 0.02, 0, 0.04, z));
    frame.push(P.rod([0, 0.07, -0.48], [0, 0.42, -0.1], 0.035, 10));
    frame.push(P.rod([0, 0.42, -0.1], [0, 0.07, 0.43], 0.035, 10));
    frame.push(P.rod([0, 0.42, -0.1], [0, 0.76, 0.36], 0.03, 10));
    frame.push(P.rod([0, 0.42, -0.1], [0, 0.86, -0.3], 0.026, 10));
    frame.push(P.rod([0, 0.76, 0.36], [0, 1.02, 0.42], 0.026, 10));
    frame.push(P.rod([-0.24, 1.04, 0.42], [0.24, 1.04, 0.42], 0.016, 8));
    for (const s of sides) pad.push(P.rod([s * 0.24, 1.04, 0.42], [s * 0.12, 1.1, 0.62], 0.02, 8));
    pad.push(P.rbox(0.17, 0.06, 0.28, 0.03, 0, 0.89, -0.3, -4));
    wheel.push(P.cyl(0.25, 0.25, 0.05, 0, 0.36, 0.3, 32, 0, 0, 90));
    pad.push(P.cyl(0.27, 0.27, 0.035, 0.05, 0.36, 0.3, 32, 0, 0, 90));
    black.push(P.cyl(0.06, 0.06, 0.08, 0, 0.36, 0.3, 16, 0, 0, 90));
    black.push(P.cyl(0.04, 0.04, 0.12, 0, 0.42, -0.08, 12, 0, 0, 90));
    for (const s of sides) {
      black.push(P.rod([s * 0.07, 0.42, -0.08], [s * 0.07, 0.42 + s * 0.15, -0.08 + s * 0.07], 0.012, 6));
      black.push(P.box(0.1, 0.025, 0.07, s * 0.12, 0.42 + s * 0.15, -0.08 + s * 0.07));
    }
    // Ride console on the bar stem, facing the rider.
    const screen = [];
    pad.push(P.rbox(0.19, 0.045, 0.14, 0.015, 0, 1.085, 0.46, -40));
    screen.push(P.box(0.15, 0.006, 0.1, 0, 1.11, 0.445, -40));
    return {
      mats: { frame: 'gymFrame', pad: 'gymPad', wheel: 'chrome', black: 'black', screen: 'screen' },
      loose: ['black', 'screen'], slots: { frame, pad, wheel, black, screen },
    };
  };

  // Bench press (head at -z): padded bench, rack uprights with J-hooks, loaded bar.
  // v4.9.7: the loaded bar (barSteel, barPlates) is separate from the storage horns'
  // steel and plates, so js/activities.js can lift it with the guest's hands.
  K.benchPress = () => {
    const frame = [], pad = [], steel = [], plates = [], barSteel = [], barPlates = [];
    pad.push(P.rbox(0.3, 0.1, 1.2, 0.04, 0, 0.47, -0.05));
    frame.push(P.box(0.08, 0.06, 1.25, 0, 0.39, -0.05));
    for (const z of [-0.55, 0.5]) frame.push(P.rbox(0.5, 0.05, 0.07, 0.015, 0, 0.025, z), P.box(0.06, 0.36, 0.06, 0, 0.2, z));
    for (const s of sides) {
      frame.push(P.box(0.07, 1.45, 0.07, s * 0.55, 0.725, -0.78));
      frame.push(P.box(0.07, 0.05, 0.55, s * 0.55, 0.025, -0.78));
      frame.push(P.box(0.08, 0.035, 0.1, s * 0.55, 1.12, -0.71));
      for (let k = 0; k < 2; k++) barPlates.push(P.cyl(0.225 - k * 0.07, 0.225 - k * 0.07, 0.04, s * (0.7 + k * 0.045), 1.17, -0.71, 28, 0, 0, 90));
      barSteel.push(P.cyl(0.03, 0.03, 0.03, s * 0.79, 1.17, -0.71, 12, 0, 0, 90));
    }
    frame.push(P.box(1.17, 0.06, 0.06, 0, 1.42, -0.78));
    barSteel.push(P.cyl(0.014, 0.014, 1.95, 0, 1.17, -0.71, 10, 0, 0, 90));
    // Spotter arms (v4.9.7: set just under the lifter's chest, 0.74 m, so the bar
    // clears them at the bottom of a rep) and plate-storage horns with spare plates.
    for (const s of sides) {
      frame.push(P.box(0.05, 0.05, 0.36, s * 0.55, 0.74, -0.6));
      steel.push(P.cyl(0.025, 0.025, 0.2, s * 0.65, 0.45, -0.78, 10, 0, 0, 90));
      for (let k = 0; k < 2; k++) plates.push(P.cyl(0.2 - k * 0.04, 0.2 - k * 0.04, 0.035, s * (0.62 + k * 0.04), 0.45, -0.78, 24, 0, 0, 90));
    }
    return {
      mats: { frame: 'gymFrame', pad: 'gymPad', steel: 'chrome', plates: 'castIron', barSteel: 'chrome', barPlates: 'castIron' },
      slots: { frame, pad, steel, plates, barSteel, barPlates },
      moving: { bar: ['barSteel', 'barPlates'] },
    };
  };

  // Two-tier dumbbell rack (rack along z, user at -x) with ten pairs of hex dumbbells.
  K.dumbbellRack = (len = 3.0) => {
    const frame = [], heads = [], grips = [];
    for (const z of [-len / 2 + 0.06, 0, len / 2 - 0.06]) {
      frame.push(P.box(0.6, 0.05, 0.07, 0, 0.025, z));
      frame.push(P.box(0.06, 0.95, 0.06, 0.12, 0.5, z));
      frame.push(P.rod([-0.24, 0.05, z], [0.1, 0.62, z], 0.022, 4));
    }
    const tiers = [[-0.12, 0.5], [0.06, 0.88]];
    for (const [x, y] of tiers) {
      frame.push(P.box(0.34, 0.03, len, x, y, 0, 0, 0, 12));
      for (let i = 0; i < 10; i++) {
        const r = 0.045 + i * 0.005, z = -len / 2 + 0.18 + i * ((len - 0.36) / 9);
        for (const p of [-0.1, 0.1]) heads.push(P.cyl(r, r, 0.07, x + p, y + r + 0.02 - p * 0.21, z, 6, 0, 0, 90 + 12));
        grips.push(P.cyl(0.016, 0.016, 0.14, x, y + r + 0.02, z, 8, 0, 0, 90 + 12));
      }
    }
    return { mats: { frame: 'gymFrame', heads: 'castIron', grips: 'chrome' }, loose: ['heads', 'grips'], slots: { frame, heads, grips } };
  };

  // Wellness corner against a wall (wall at +z): rolled mats in a basket, stability
  // balls, foam rollers, a kettlebell row and a towel stack on a slatted shelf.
  K.wellness = () => {
    const basket = [], mats = [], balls = [], black = [], shelf = [], towels = [];
    basket.push(P.lathe([[0, 0], [0.2, 0], [0.24, 0.5], [0.22, 0.5], [0.18, 0.04], [0, 0.04]], -0.9, 0, 0.05, 20));
    for (let i = 0; i < 5; i++) mats.push(P.cyl(0.055, 0.055, 0.66, -0.9 + Math.sin(i * 1.3) * 0.09, 0.36, 0.05 + Math.cos(i * 1.3) * 0.09, 14));
    balls.push(P.ball(0.32, -0.25, 0.32, -0.05, 1, 1, 1, 14), P.ball(0.27, 0.35, 0.27, -0.12, 1, 1, 1, 14));
    for (let i = 0; i < 3; i++) black.push(P.cyl(0.075, 0.075, 0.45, 0.25 + i * 0.17, 0.075, 0.18, 16, 90, 0, 0));
    for (let i = 0; i < 4; i++) {
      const r = 0.08 + i * 0.012, x = 0.85 + i * 0.25;
      black.push(P.ball(r, x, r, -0.1, 1, 1, 1, 12));
      black.push(P.ring(r * 0.6, 0.014, x, r * 2.0, -0.1, 0, 0));
    }
    shelf.push(P.box(0.7, 0.03, 0.35, 1.25, 0.75, 0.1), P.box(0.03, 0.75, 0.3, 0.92, 0.375, 0.1), P.box(0.03, 0.75, 0.3, 1.58, 0.375, 0.1));
    for (let i = 0; i < 4; i++) towels.push(P.rbox(0.3, 0.06, 0.28, 0.025, 1.12 + (i % 2) * 0.28, 0.795 + Math.floor(i / 2) * 0.065, 0.1));
    return {
      mats: { basket: 'rattan', mats: 'fabricTeal', balls: 'gymAccent', black: 'gymPad', shelf: 'oak', towels: 'towel' },
      loose: ['mats', 'black', 'towels'], slots: { basket, mats, balls, black, shelf, towels },
    };
  };

  // Rolled poolside towels in a rattan basket.
  K.towelBasket = () => {
    const basket = [], white = [], teal = [];
    basket.push(P.lathe([[0, 0], [0.24, 0], [0.27, 0.22], [0.25, 0.22], [0.22, 0.03], [0, 0.03]], 0, 0, 0, 20));
    for (let i = 0; i < 5; i++) (i % 2 ? teal : white).push(P.cyl(0.06, 0.06, 0.42, -0.14 + (i % 3) * 0.14, 0.2 + Math.floor(i / 3) * 0.1, (i % 3 === 1 ? 0.03 : -0.02), 14, 90, 0, 0));
    return { mats: { basket: 'rattan', white: 'towel', teal: 'towelTeal' }, loose: ['basket', 'white', 'teal'], slots: { basket, white, teal } };
  };

  // --- villa bathrooms and tea station (Stage 3) -----------------------------
  // Fronts face -z like the other kits. Finishes are existing villa finishes
  // (ceramic, chrome, oak, walnut, marble), so they merge into the villa's meshes;
  // only the mirror glass is a finish of its own.
  // Freestanding bath, long axis x: thick rolled walls on a recessed plinth, an inner
  // floor and a deck mixer on the -x end.
  K.bathtub = (len = 1.7, w = 0.8, h = 0.58) => {
    const body = [], inner = [], tap = [];
    body.push(P.rbox(len - 0.12, 0.1, w - 0.12, 0.04, 0, 0.05, 0));
    for (const s of sides) body.push(P.rbox(len, h - 0.08, 0.08, 0.035, 0, 0.08 + (h - 0.08) / 2, s * (w / 2 - 0.04)));
    for (const s of sides) body.push(P.rbox(0.1, h - 0.08, w - 0.12, 0.04, s * (len / 2 - 0.05), 0.08 + (h - 0.08) / 2, 0));
    inner.push(P.rbox(len - 0.18, 0.05, w - 0.14, 0.02, 0, 0.2, 0));
    const tx = -len / 2 + 0.05;
    tap.push(P.cyl(0.022, 0.022, 0.14, tx, h + 0.07, 0, 12));
    tap.push(P.rod([tx, h + 0.13, 0], [tx + 0.17, h + 0.13, 0], 0.013, 8));
    tap.push(P.cyl(0.017, 0.017, 0.04, tx + 0.17, h + 0.11, 0, 10));
    return { mats: { body: 'ceramic', inner: 'ceramic', tap: 'chrome' }, loose: ['inner', 'tap'], slots: { body, inner, tap } };
  };

  // Floating oak vanity: drawer front with a shadow groove and pulls, marble top, a
  // vessel basin and a deck mixer behind it.
  K.vanity = (w = 1.2, d = 0.5) => {
    const wood = [], groove = [], top = [], basin = [], chrome = [];
    wood.push(P.rbox(w, 0.42, d - 0.02, 0.01, 0, 0.62, 0.01));
    groove.push(P.box(w - 0.04, 0.006, 0.006, 0, 0.62, -d / 2 + 0.008));
    for (const x of [-w / 4, w / 4]) chrome.push(P.box(0.16, 0.012, 0.018, x, 0.74, -d / 2 + 0.002));
    top.push(P.box(w + 0.02, 0.04, d, 0, 0.85, 0));
    basin.push(P.lathe([[0, 0], [0.14, 0], [0.19, 0.09], [0.2, 0.13], [0.18, 0.13], [0.16, 0.03], [0, 0.03]], 0, 0.87, -0.03, 24));
    chrome.push(P.cyl(0.02, 0.02, 0.26, 0, 1.0, d / 2 - 0.08, 12));
    chrome.push(P.rod([0, 1.12, d / 2 - 0.08], [0, 1.12, d / 2 - 0.25], 0.012, 8));
    return {
      mats: { wood: 'oak', groove: 'black', top: 'marble', basin: 'ceramic', chrome: 'chrome' },
      loose: ['groove', 'basin', 'chrome'], slots: { wood, groove, top, basin, chrome },
    };
  };

  // Close-coupled toilet: pedestal, bowl, seat and lid, cistern against the wall (+z)
  // with a flush button. Footprint 0.4 x 0.66.
  K.toilet = () => {
    const china = [], seat = [], chrome = [];
    china.push(P.rbox(0.24, 0.3, 0.38, 0.08, 0, 0.15, 0.03));
    china.push(P.rbox(0.38, 0.14, 0.52, 0.07, 0, 0.32, -0.06));
    china.push(P.rbox(0.38, 0.38, 0.17, 0.03, 0, 0.6, 0.245));
    seat.push(P.rbox(0.38, 0.025, 0.48, 0.05, 0, 0.405, -0.07));
    seat.push(P.rbox(0.37, 0.03, 0.46, 0.05, 0, 0.433, -0.07));
    chrome.push(P.cyl(0.03, 0.03, 0.012, 0, 0.795, 0.245, 16));
    return { mats: { china: 'ceramic', seat: 'ceramic', chrome: 'chrome' }, loose: ['seat', 'chrome'], slots: { china, seat, chrome } };
  };

  // Walk-in rain shower centred on its tray (tw x td), wall at +z: a stone tray with a
  // linear drain, a ceiling-height arm and round head, and a mixer plate on the wall.
  // The glass screens are architecture (js/builders.js).
  K.rainShower = (tw = 1.3, td = 1.5, h = 2.25) => {
    const tray = [], chrome = [];
    tray.push(P.box(tw, 0.03, td, 0, 0.015, 0));
    chrome.push(P.box(tw - 0.3, 0.005, 0.06, 0, 0.032, td / 2 - 0.12));
    const wz = td / 2 - 0.01;
    chrome.push(P.rod([0, h, wz], [0, h, 0.08], 0.012, 8));
    chrome.push(P.cyl(0.17, 0.17, 0.016, 0, h - 0.012, 0.08, 28));
    chrome.push(P.cyl(0.075, 0.075, 0.012, 0, 1.1, wz - 0.006, 20, 90, 0, 0));
    chrome.push(P.rod([0, 1.1, wz - 0.012], [0, 1.1, wz - 0.07], 0.012, 8));
    chrome.push(P.rod([0, 1.1, wz - 0.07], [0.08, 1.1, wz - 0.07], 0.01, 6));
    return { mats: { tray: 'marble', chrome: 'chrome' }, loose: ['chrome'], slots: { tray, chrome } };
  };

  // Round wall mirror, its centre at the origin, facing -z, in a slim brass ring.
  K.roundMirror = (r = 0.35) => {
    const glass = [], frame = [];
    glass.push(P.cyl(r, r, 0.012, 0, 0, 0, 40, 90, 0, 0));
    frame.push(P.ring(r + 0.01, 0.014, 0, 0, 0, 0, 0));
    return { mats: { glass: 'mirror', frame: 'gold' }, loose: ['glass', 'frame'], slots: { glass, frame } };
  };

  // Tea and coffee cabinet: walnut sideboard on a recessed plinth, two doors with brass
  // pulls; on top a teak tray with cups, a kettle and two canisters.
  K.teaCabinet = (w = 1.2, d = 0.45, h = 0.9) => {
    const body = [], kick = [], groove = [], brass = [], tray = [], kettle = [], cups = [], jars = [];
    body.push(P.rbox(w, h - 0.08, d, 0.01, 0, 0.08 + (h - 0.08) / 2, 0));
    body.push(P.rbox(w + 0.02, 0.03, d + 0.02, 0.008, 0, h + 0.015, 0));
    kick.push(P.box(w - 0.06, 0.08, d - 0.06, 0, 0.04, 0.03));
    groove.push(P.box(0.006, h - 0.16, 0.006, 0, 0.08 + (h - 0.08) / 2, -d / 2 - 0.002));
    for (const s of sides) brass.push(P.box(0.016, 0.22, 0.02, s * 0.05, h - 0.25, -d / 2 - 0.012));
    const y = h + 0.03;
    tray.push(P.rbox(0.5, 0.025, 0.3, 0.01, -0.24, y + 0.0125, 0));
    for (let i = 0; i < 4; i++) cups.push(P.lathe([[0, 0], [0.03, 0], [0.038, 0.072]], -0.36 + (i % 2) * 0.11, y + 0.025, -0.06 + Math.floor(i / 2) * 0.12, 14));
    kettle.push(P.lathe([[0, 0], [0.085, 0], [0.095, 0.08], [0.08, 0.17], [0.03, 0.2], [0, 0.2]], 0.3, y, 0, 20));
    kettle.push(P.rod([0.38, y + 0.08, 0], [0.45, y + 0.15, 0], 0.012, 6));
    kettle.push(P.rod([0.24, y + 0.2, 0], [0.22, y + 0.25, 0], 0.01, 6), P.rod([0.22, y + 0.25, 0], [0.36, y + 0.25, 0], 0.01, 6));
    for (const [x, hh] of [[0.06, 0.16], [0.15, 0.12]]) jars.push(P.cyl(0.042, 0.042, hh, x, y + hh / 2, 0.1, 16));
    return {
      mats: { body: 'walnut', kick: 'black', groove: 'black', brass: 'gold', tray: 'teak', kettle: 'chrome', cups: 'ceramic', jars: 'ceramicDark' },
      loose: ['kick', 'groove', 'brass', 'tray', 'kettle', 'cups', 'jars'], slots: { body, kick, groove, brass, tray, kettle, cups, jars },
    };
  };

  // --- air conditioning and hand-held props (v4.9.6) ---------------------------
  // Wall-mounted split air conditioner, wall at +z, its origin at the unit's bottom
  // centre on the wall face: a rounded gloss-white casing (0.92 x 0.3 x 0.22) with a
  // recessed front panel line, an intake grille on top, the outlet slot and its closed
  // louvre underneath, and a small dark display. Ceramic and black finishes merge
  // into the room's existing gloss and matte furniture meshes.
  K.airCon = () => {
    const shell = [], black = [];
    shell.push(P.rbox(0.92, 0.3, 0.2, 0.05, 0, 0.16, -0.1));
    shell.push(P.rbox(0.9, 0.22, 0.02, 0.01, 0, 0.18, -0.205));          // front panel
    shell.push(P.box(0.8, 0.012, 0.075, 0, 0.022, -0.155, -8));          // closed louvre
    black.push(P.box(0.86, 0.004, 0.004, 0, 0.295, -0.215));             // panel shadow line
    black.push(P.box(0.82, 0.006, 0.09, 0, 0.012, -0.12));               // outlet slot
    for (let i = 0; i < 9; i++) black.push(P.box(0.006, 0.004, 0.12, -0.36 + i * 0.09, 0.311, -0.09));
    black.push(P.rbox(0.1, 0.035, 0.006, 0.01, 0.32, 0.1, -0.216));      // display
    return { mats: { shell: 'ceramic', black: 'black' }, loose: ['black'], slots: { shell, black } };
  };
  // The louvre swung open (shown while the unit runs), on the same origin as airCon.
  // A teal running light comes on beside the display.
  K.airConFlap = () => ({
    mats: { flap: 'ceramic', led: 'gymAccent' }, loose: ['flap', 'led'],
    slots: { flap: [P.box(0.8, 0.012, 0.085, 0, -0.018, -0.205, 48)], led: [P.box(0.026, 0.012, 0.004, 0.23, 0.1, -0.219)] },
  });
  // A hex dumbbell held along x, its grip at the origin.
  K.dumbbell = (r = 0.055) => {
    const heads = [], grip = [];
    for (const s of sides) heads.push(P.cyl(r, r, 0.07, s * 0.1, 0, 0, 6, 0, 0, 90));
    grip.push(P.cyl(0.016, 0.016, 0.16, 0, 0, 0, 8, 0, 0, 90));
    return { mats: { heads: 'castIron', grip: 'chrome' }, loose: ['heads', 'grip'], slots: { heads, grip } };
  };
  // A tumbler of juice with a straw (origin at its base).
  K.drinkGlass = (juice = 'flowerGold') => ({
    mats: { glass: 'crystal', juice, straw: 'flowerRed' }, loose: ['glass', 'juice', 'straw'],
    slots: {
      glass: [P.lathe(TUMBLER, 0, 0, 0, 16)],
      juice: [P.cyl(0.03, 0.033, 0.075, 0, 0.042, 0, 14)],
      straw: [P.rod([0.01, 0.03, 0], [0.03, 0.15, 0.01], 0.004, 5)],
    },
  });
  // A cup of tea or coffee on a saucer (origin at its base).
  K.teaCup = () => ({
    mats: { china: 'ceramic', tea: 'walnut' }, loose: ['china', 'tea'],
    slots: {
      china: [P.cyl(0.07, 0.065, 0.01, 0, 0.005, 0, 18), P.lathe([[0, 0], [0.03, 0], [0.042, 0.065]], 0, 0.01, 0, 16),
        P.ring(0.018, 0.005, 0.045, 0.045, 0, 0, 0)],
      tea: [P.cyl(0.037, 0.037, 0.004, 0, 0.066, 0, 14)],
    },
  });
  // A towel draped round the neck (origin at the base of the neck, chest towards -z).
  K.towelDrape = () => {
    const towel = [];
    for (const s of sides) {
      towel.push(P.rbox(0.1, 0.03, 0.2, 0.012, s * 0.1, 0.02, 0.0, 0, 0, s * -18));
      towel.push(P.rbox(0.1, 0.42, 0.028, 0.012, s * 0.11, -0.19, -0.11, 4));
    }
    towel.push(P.rbox(0.18, 0.05, 0.03, 0.012, 0, 0.03, 0.1));
    return { mats: { towel: 'towelTeal' }, loose: ['towel'], slots: { towel } };
  };

  /* ------------------------------------------------------------------ cache */
  // Concatenate parts into one geometry (position, normal, uv, aoExt).
  function concat(parts) {
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const out = new T.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['aoExt', 3]]) {
      const arr = new Float32Array(n * size);
      let o = 0;
      for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new T.BufferAttribute(arr, size));
    }
    return out;
  }

  const cache = new Map();
  // kit('sofa') or kit(['sofa', 2.6]) -> {slots: {slot: {geometry, size, centre}}, mats, loose}
  function kit(spec) {
    const [name, ...args] = Array.isArray(spec) ? spec : [spec];
    const key = [name, ...args].join('|');
    if (cache.has(key)) return cache.get(key);
    if (!K[name]) throw new Error('Unknown furniture kit: ' + name);
    const def = K[name](...args), slots = {};
    for (const [slot, parts] of Object.entries(def.slots)) {
      if (!parts.length) continue;
      const geometry = concat(parts);
      geometry.computeBoundingBox();
      const b = geometry.boundingBox;
      slots[slot] = { geometry, size: b.getSize(new T.Vector3()).toArray(), centre: b.getCenter(new T.Vector3()).toArray() };
    }
    // `moving` (v4.9.7): named groups of slots that js/activities.js moves (doors,
    // curtains, lamp shades, a bar); js/builders.js keeps them out of the merge.
    const out = { slots, mats: def.mats, loose: def.loose || [], moving: def.moving || null };
    cache.set(key, out);
    return out;
  }

  // Merge placed pieces ({geometry, matrix, color?}) into one world-space geometry;
  // each vertex's part extents are carried into world axes for the grain direction,
  // and family members get their finish colour as a vertex colour.
  function merge(items) {
    let n = 0;
    for (const { geometry } of items) n += geometry.attributes.position.count;
    const P3 = new Float32Array(n * 3), N3 = new Float32Array(n * 3), U2 = new Float32Array(n * 2), E3 = new Float32Array(n * 3);
    const tinted = items.some((it) => it.color), C3 = tinted ? new Float32Array(n * 3) : null;
    const v = new T.Vector3(), nm = new T.Matrix3();
    let o = 0;
    for (const { geometry: g, matrix, color } of items) {
      if (C3) {
        const c = g.attributes.position.count, r = color ? color.r : 1, gg = color ? color.g : 1, b = color ? color.b : 1;
        for (let i = 0; i < c; i++) { C3[(o + i) * 3] = r; C3[(o + i) * 3 + 1] = gg; C3[(o + i) * 3 + 2] = b; }
      }
      nm.getNormalMatrix(matrix);
      const e = matrix.elements;
      const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, ex = g.attributes.aoExt;
      for (let i = 0; i < p.count; i++, o++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix);
        P3[o * 3] = v.x; P3[o * 3 + 1] = v.y; P3[o * 3 + 2] = v.z;
        v.fromBufferAttribute(nr, i).applyMatrix3(nm).normalize();
        N3[o * 3] = v.x; N3[o * 3 + 1] = v.y; N3[o * 3 + 2] = v.z;
        U2[o * 2] = uv.getX(i); U2[o * 2 + 1] = uv.getY(i);
        const ax = ex.getX(i), ay = ex.getY(i), az = ex.getZ(i);
        E3[o * 3] = Math.abs(e[0]) * ax + Math.abs(e[4]) * ay + Math.abs(e[8]) * az;
        E3[o * 3 + 1] = Math.abs(e[1]) * ax + Math.abs(e[5]) * ay + Math.abs(e[9]) * az;
        E3[o * 3 + 2] = Math.abs(e[2]) * ax + Math.abs(e[6]) * ay + Math.abs(e[10]) * az;
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(P3, 3));
    g.setAttribute('normal', new T.BufferAttribute(N3, 3));
    g.setAttribute('uv', new T.BufferAttribute(U2, 2));
    g.setAttribute('aoExt', new T.BufferAttribute(E3, 3));
    g.setAttribute('aoWrap', new T.BufferAttribute(new Float32Array(n), 1));
    if (C3) g.setAttribute('color', new T.BufferAttribute(C3, 3));
    g.computeBoundingSphere();
    return g;
  }

  R.furniture = { kit, merge, kits: Object.keys(K) };
})(window.Resort = window.Resort || {}, window.AFRAME);
