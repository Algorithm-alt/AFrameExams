/*
 * ALGORITHM OASIS RESORT - guest activities (v4.9.5, extended in v4.9.6).
 *
 * Near a bench, sofa, chair, bed, lounger, daybed or gym station, E (or the Interact
 * button, or a click on the object in third person) sits, lies, reclines or starts the
 * exercise; E again, any movement key, Space or V gets up. js/builders.js registers an
 * anchor for every such piece of furniture as it places it (register()), and adds the
 * ones that are not furniture kits (yoga mats, the pool, the spa, the water dispenser,
 * the ceiling fan) with add(). An activity runs in third person: from first person the
 * view switches out and returns when the guest gets up.
 *
 * v4.9.6 adds:
 *  - Fitness centre: dumbbell curls at the rack, stretching on the yoga mats, a glass
 *    of water at the dispenser (besides the treadmills, bikes and bench press).
 *  - Pool: swimming (the movement keys swim, Shift swims faster; standing in the
 *    shallows when still), soaking in the spa, bar stools with a drink served, and
 *    towels from the baskets.
 *  - Villas: a bath (it fills), the rain showers (running water), washing at the
 *    basins (the tap runs), tea at the tea cabinet, cooking at the hob, the counter
 *    stools, the ceiling fan, and the air conditioners (also in every other building).
 *  - Toggles (air conditioning, fan, towel) are one press: the guest reaches out and
 *    the object changes; nothing else moves.
 *
 * v4.9.7 adds wardrobes whose doors swing open, curtains that draw (pairs together),
 * table and floor lamps that switch, cool airflow from a running air conditioner, and
 * a bench-press bar that leaves its hooks in the guest's hands. Moving parts are drawn
 * here, per building (attach() / mount()), not in the merged furniture.
 *
 * guest.glb has only Idle / Walk / Run clips, so the poses are built here: joint
 * angles in the guest's sagittal plane (rotation about the bone x axes; the rig's
 * bones are axis-aligned at rest, facing -z), with a two-bone solver placing feet,
 * pedalling legs and hands. The guest stands back exactly where it was.
 */
(function (R, A) {
  'use strict';
  const T = A.THREE, rad = Math.PI / 180;

  // Rig measurements (metres): hip and shoulder joints, limb lengths, ankle height.
  const RIG = { pelvis: 0.958, spine: 0.072, shoulder: 0.366, thigh: 0.431, shin: 0.431, ankle: 0.096, upper: 0.295, fore: 0.29 };
  const SIT = 0.09;      // pelvis joint above the seat when sitting
  const BACK = 0.11;     // pelvis joint above the mattress or pad when lying
  const REACH = 1.5;     // the guest's distance to a seat point for E to offer it
  const RISE = 0.7;      // largest height difference between the guest's feet and the furniture
  const HAND = 0.27;     // the hand's grip along the forearm bone

  // Kit name -> spec. `seat` is the seat or mattress top above the kit base, `z` the
  // pelvis position along the kit's depth, `seats` x positions along it (or `pts`,
  // [x, z] kit positions), `face` the guest's yaw relative to the kit (0: facing the
  // kit's -z front), `work` a worktop height above the kit base for the hands.
  const spread = (len, each = 0.6) => {
    const n = Math.max(1, Math.floor(len / each));
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (len / n));
  };
  const SPECS = {
    bench: (w = 1.4) => ({ kind: 'sit', seat: 0.5, z: 0, seats: spread(w), either: true, recline: 0, label: 'Sit on the bench' }),
    parkBench: (len = 1.85) => ({ kind: 'sit', seat: 0.48, z: 0.04, seats: spread(len), recline: 8, label: 'Sit on the bench' }),
    sofa: (w = 2.4) => {
      const n = w > 2 ? 3 : 2, inner = w - 0.32;
      return { kind: 'sit', seat: 0.49, z: 0.02, seats: Array.from({ length: n }, (_, i) => -inner / 2 + inner / n * (i + 0.5)), recline: 12, label: 'Sit on the sofa' };
    },
    armchair: () => ({ kind: 'sit', seat: 0.485, z: 0.0, recline: 12, label: 'Sit in the armchair' }),
    outdoorChair: () => ({ kind: 'sit', seat: 0.39, z: 0.1, recline: 16, label: 'Sit down' }),
    diningChair: () => ({ kind: 'sit', seat: 0.52, z: 0.04, recline: 4, label: 'Sit down' }),
    confChair: () => ({ kind: 'sit', seat: 0.53, z: 0.04, recline: 6, label: 'Take a seat' }),
    lounger: () => ({ kind: 'recline', seat: 0.45, z: -0.2, face: 180, recline: 35, label: 'Lie on the lounger' }),
    daybed: (w = 2.0, d = 1.4) => ({ kind: 'recline', seat: 0.42, z: -d / 2 + 0.42, face: 180, seats: [-0.45, 0.45], recline: 28, label: 'Relax on the daybed' }),
    bed: () => ({ kind: 'lie', seat: 0.6, z: 0.14, seats: [-0.45, 0.45], label: 'Lie on the bed' }),
    treadmill: () => ({ kind: 'run', seat: 0.18, z: -0.2, face: 180, label: 'Run on the treadmill' }),
    spinBike: () => ({ kind: 'cycle', seat: 0.92, z: -0.3, face: 180, label: 'Ride the bike' }),
    benchPress: () => ({ kind: 'press', seat: 0.52, z: -0.15, face: 180, label: 'Use the bench press' }),
    // v4.9.6
    barStool: (back = 1, h = 0.74) => ({ kind: 'sit', seat: h + 0.08, z: 0.02, recline: 0, foot: [0.2, h * 0.4 + 0.05], label: 'Sit on the stool' }),
    dumbbellRack: () => ({ kind: 'curl', pts: [[-0.8, -0.75], [-0.8, 0.75]], face: -90, label: 'Lift the dumbbells', leave: 'Rack the dumbbells', hold: 'dumbbells' }),
    bathtub: (len = 1.7) => ({ kind: 'bathe', seat: 0.23, pts: [[len / 2 - 0.58, 0]], face: 90, recline: 48, label: 'Take a bath', leave: 'Get out of the bath', effect: 'bath' }),
    rainShower: () => ({ kind: 'shower', pts: [[0, -0.05]], face: 0, label: 'Take a shower', leave: 'Turn off the shower', effect: 'shower' }),
    vanity: (w = 1.2, d = 0.5) => ({ kind: 'wash', pts: [[0, -d / 2 - 0.3]], face: 180, work: 0.98, label: 'Wash your hands', leave: 'Turn off the tap', effect: 'tap' }),
    teaCabinet: (w = 1.2, d = 0.45, h = 0.9) => ({ kind: 'tea', pts: [[0, -d / 2 - 0.34]], face: 180, work: h + 0.03, label: 'Make a cup of tea', leave: 'Finish your tea', hold: 'cup' }),
    kitchenRun: (w = 4.4) => ({ kind: 'cook', pts: [[-w / 2 + 0.64 + (w - 0.64) * 0.75, -0.66]], face: 180, work: 0.92, label: 'Cook at the hob', leave: 'Turn off the hob' }),
    towelBasket: () => ({ kind: 'toggle', toggle: 'towel', reach: 1.6 }),
    airCon: () => ({ kind: 'toggle', toggle: 'airCon', pts: [[0, -1.3]], reach: 2.1 }),
    // Moving furniture (`pivots`: each moving part's hinge or fixed edge, kit coordinates;
    // `hit` and `tag`: the point a click aims at and the E tag's place, kit coordinates).
    wardrobe: (w = 2.0, h = 2.3, d = 0.6) => ({
      kind: 'toggle', toggle: 'wardrobe', pts: [[0, -d / 2 - 0.05]], reach: 1.8, hit: [0, 1.2, -d / 2], hitR: 0.85, tag: [0, h - 0.15, -d / 2 - 0.1],
      pivots: { doorL: [-w / 2, 0, -d / 2 - 0.022], doorR: [w / 2, 0, -d / 2 - 0.022] },
    }),
    tableLamp: () => ({ kind: 'toggle', toggle: 'lamp', reach: 1.6, hit: [0, 0.44, 0], hitR: 0.3, tag: [0, 0.8, 0], on: true }),
    floorLamp: () => ({ kind: 'toggle', toggle: 'lamp', reach: 1.6, hit: [0, 1.54, 0], hitR: 0.35, tag: [0, 1.95, 0], on: true }),
    // Only panels given a drawn width (`span`) can be drawn.
    curtain: (w = 1.0, h = 3.2, folds = 6, span = 0) => span ? {
      kind: 'toggle', toggle: 'curtain', reach: 1.5, span, cw: w, height: h,
      pivots: { cloth: [-Math.sign(span) * w / 2, 0, 0] },
    } : null,
  };

  const anchors = [];
  // One anchor per seat: world seat point (x, z), the floor under it (y), the guest's
  // yaw on it, and for benches without a back the yaw for the other side. `o` (from
  // furn()'s `act` option) overrides fields: the floor `y` for kits placed on a
  // counter or a wall, and `serve` for a drink brought to a counter stool.
  // Returns the anchors added (js/builders.js hands a kit's moving parts to the first).
  function register([name, ...args], x, y, z, yaw = 0, o = {}) {
    const make = SPECS[name];
    if (!make) return [];
    const s = make(...args);
    if (!s) return [];
    const c = Math.cos(yaw * rad), n = Math.sin(yaw * rad);
    const world = ([kx, ky, kz]) => [x + kx * c + kz * n, y + ky, z - kx * n + kz * c];
    const floor = o.y ?? y;
    const pts = s.pts || (s.seats || [0]).map((sx) => [sx, s.z || 0]);
    const out = [];
    for (const [sx, sz] of pts) {
      const a = add({
        name, kind: s.kind, label: s.label, leave: s.leave, recline: s.recline || 0, either: !!s.either,
        x: x + sx * c + sz * n, z: z - sx * n + sz * c, y: floor, seat: y + (s.seat || 0),
        yaw: (yaw + (s.face || 0)) * rad,
        // Crank and bar points for the bike, the bar for the press (kit z, measured from the pelvis).
        kz: sz,
        foot: s.foot, work: s.work !== undefined ? y - floor + s.work : undefined, hold: s.hold, effect: s.effect,
        toggle: s.toggle, reach: s.reach,
        kit: { x, y, z, yaw, args },
        pivots: s.pivots, hit: s.hit && world(s.hit), hitR: s.hitR, tag: s.tag && world(s.tag), on: s.on,
        ...o, y: floor,
      });
      if (s.span) {
        // A curtain: the cloth runs from its outer edge across its width (open) or the
        // drawn width (drawn). E and clicks find it anywhere along the cloth.
        const outer = -Math.sign(s.span) * s.cw / 2, edge = world([outer, 0, 0]);
        const open = world([outer + Math.sign(s.span) * s.cw, 0, 0]), drawn = world([outer + s.span, 0, 0]);
        Object.assign(a, { span: s.span, cw: s.cw, height: s.height, segs: [[edge[0], edge[2], open[0], open[2]], [edge[0], edge[2], drawn[0], drawn[2]]] });
        a.seg = a.segs[0];
      }
      out.push(a);
    }
    return out;
  }
  // Any anchor: {name, kind, label, x, z, y (floor), seat, yaw (radians), ...}.
  function add(a) {
    const anchor = { recline: 0, seat: a.y, yaw: 0, ...a };
    anchors.push(anchor);
    return anchor;
  }

  // --- two-bone solver in the sagittal plane -----------------------------------
  // Points are [forward, up] in the guest's frame. A bone at absolute angle t points
  // along (sin t, -cos t) (limbs, down at rest) or (-sin t, cos t) (the torso, up at
  // rest), so positive angles swing limbs forward and lean the torso back.
  const limb = (t) => [Math.sin(t), -Math.cos(t)];
  function solve(from, to, a, b, bend) {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(a - b) + 1e-3), a + b - 1e-3);
    const aim = Math.atan2(dx, -dy);
    const inner = Math.acos(T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const outer = Math.asin(T.MathUtils.clamp(a * Math.sin(inner) / b, -1, 1));
    // bend +1: the middle joint ahead of the line (knees); -1: behind it (elbows).
    return bend > 0 ? [aim + inner, aim - outer] : [aim - inner, aim + outer];
  }
  const add2 = (p, t, len, torso = false) => {
    const [f, u] = limb(t);
    return torso ? [p[0] - f * len, p[1] - u * len] : [p[0] + f * len, p[1] + u * len];
  };
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const pulse = (v) => T.MathUtils.clamp(v, 0, 1);

  // A pose: pelvis height above the floor and absolute angles (radians). Arms carry a
  // sideways spread `open`; the solver results are converted to local angles in tick().
  function pose(a, t, c = null) {
    const breathe = Math.sin(t * 1.6) * 0.012;
    const P = { y: 0, pelvis: 0, spine: 0, head: 0, legs: [[0, 0], [0, 0]], arms: [[0, 0], [0, 0]], open: 0.08, legOpen: 0.05, foot: 0.2 };
    const shoulder = () => add2(add2([0, P.y], P.pelvis, RIG.spine, true), P.pelvis + P.spine, RIG.shoulder, true);
    const reach = (hand) => solve(shoulder(), hand, RIG.upper, RIG.fore, -1);
    const stand = (lean = 0) => {
      P.y = RIG.pelvis; P.pelvis = lean; P.spine = breathe * 0.5; P.head = -lean * 0.3;
      P.legs = [[0, 0], [0, 0]]; P.foot = 0;
      P.arms = [[0.06, 0.12], [0.06, 0.12]];
    };
    const kind = a.kind;
    if (kind === 'sit' || kind === 'soak') {
      P.y = a.seat - a.y + SIT;
      P.pelvis = (kind === 'soak' ? 16 : a.recline) * rad;
      P.spine = -P.pelvis * 0.45 + breathe;
      P.head = -2 * rad;
      const foot = solve([0, P.y], a.foot || (kind === 'soak' ? [0.5, 0.12] : [0.46, RIG.ankle]), RIG.thigh, RIG.shin, 1);
      P.legs = [foot, foot];
      P.foot = 1;
      if (kind === 'soak') {
        // Arms out along the rim behind.
        P.arms = [[-0.45, -0.2], [-0.45, -0.2]];
        P.open = 1.05;
      } else if (a.work !== undefined && a.serve) {
        // At a counter: forearms on the top, the drink in front.
        const arm = reach([0.34, a.work + 0.05]);
        P.arms = [arm, arm];
        P.open = 0.22;
      } else {
        const hand = [0.3 - P.pelvis * 0.25, P.y + 0.06];
        const arm = reach(hand);
        P.arms = [arm, arm];
        P.open = 0.12;
      }
    } else if (kind === 'recline' || kind === 'bathe') {
      P.y = a.seat - a.y + SIT + 0.01;
      P.pelvis = a.recline * rad;
      P.spine = -6 * rad + breathe;
      P.head = (a.recline * 0.55) * rad;
      P.legs = kind === 'bathe' ? [[95 * rad, 88 * rad], [97 * rad, 86 * rad]] : [[97 * rad, 84 * rad], [100 * rad, 80 * rad]];
      const base = P.pelvis + P.spine;
      P.arms = kind === 'bathe' ? [[base + 0.25, base + 0.9], [base + 0.25, base + 0.9]] : [[base + 0.35, base + 1.2], [base + 0.25, base + 1.3]];
      P.open = kind === 'bathe' ? 0.42 : 0.16;
    } else if (kind === 'lie') {
      P.y = a.seat - a.y + BACK;
      P.pelvis = 90 * rad;
      P.spine = -5 * rad + breathe * 0.6;
      P.head = 76 * rad;
      P.legs = [[92 * rad, 89 * rad], [90 * rad, 88 * rad]];
      P.arms = [[P.pelvis + 0.06, P.pelvis + 0.5], [P.pelvis + 0.06, P.pelvis + 0.4]];
      P.open = 0.32;
      P.legOpen = 0.08;
    } else if (kind === 'cycle') {
      P.y = a.seat - a.y + 0.07;
      P.pelvis = -36 * rad;
      P.spine = -6 * rad + breathe;
      P.head = -4 * rad;
      // Crank centre (0.42 high, kit z -0.08) and pedals 0.165 m out, half a turn apart.
      const crank = [-0.08 - a.kz, 0.42], turn = t * 5.2;
      P.legs = [0, Math.PI].map((o) => {
        const pedal = [crank[0] + 0.165 * Math.sin(turn + o), crank[1] + 0.165 * Math.cos(turn + o)];
        return solve([0, P.y], [pedal[0] - 0.03, pedal[1] + 0.075], RIG.thigh, RIG.shin, 1);
      });
      const arm = reach([0.42 - a.kz - 0.02, 1.05]);
      P.arms = [arm, arm];
      P.open = 0.2;
      P.foot = 0.6;
    } else if (kind === 'press') {
      P.y = a.seat - a.y + BACK;
      P.pelvis = 90 * rad;
      P.spine = -3 * rad;
      P.head = 86 * rad;
      const foot = solve([0, P.y], [0.55, RIG.ankle], RIG.thigh, RIG.shin, 1);
      P.legs = [foot, foot];
      P.legOpen = 0.28;
      P.foot = 1;
      // v4.9.7: the bar moves with the hands. Over the first 0.8 s it comes off the
      // J-hooks (kit z -0.71, 1.17 m) to arm's length over the shoulders, then slow reps
      // lower it to the chest and press it back up. P.bar is its offset from the hooks.
      const out = T.MathUtils.smoothstep(t, 0, 0.8);
      const lift = t < 0.8 ? 1 : 0.5 + 0.5 * Math.cos((t - 0.8) * 1.9);
      const barZ = -0.71 + 0.11 * out + 0.15 * (1 - lift), barY = 1.17 - 0.33 * (1 - lift);
      const arm = reach([barZ - a.kz, barY - 0.02]);
      P.arms = [arm, arm];
      P.open = 0.42;
      P.bar = [barZ + 0.71, barY - 1.17];
    } else if (kind === 'curl') {
      stand();
      // Alternating curls: the upper arm stays by the side, the forearm lifts.
      P.arms = [0, Math.PI].map((o) => {
        const flex = 0.5 - 0.5 * Math.cos(t * 2.6 + o), upper = 0.1 + 0.14 * flex;
        return [upper, upper + 0.12 + flex * 2.0];
      });
      P.open = 0.13;
    } else if (kind === 'tea' || kind === 'cook' || kind === 'wash') {
      stand(kind === 'wash' ? -0.2 : -0.09);
      const w = a.work ?? 0.92, u = t * (kind === 'wash' ? 7 : kind === 'cook' ? 2.4 : 1.3);
      if (kind === 'wash') {
        P.arms = [0, Math.PI].map((o) => reach([0.38 + 0.03 * Math.sin(u + o), w + 0.02 + 0.02 * Math.cos(u + o)]));
        P.open = 0.3;
      } else if (kind === 'cook') {
        // Left hand on the pan handle, right hand stirring.
        P.arms = [reach([0.36, w + 0.1]), reach([0.42 + 0.06 * Math.cos(u), w + 0.14 + 0.02 * Math.sin(u)])];
        P.open = 0.24;
      } else {
        // Left hand holds the cup; the right pours from the kettle on the tray.
        P.arms = [reach([0.3, w + 0.12]), reach([0.4 + 0.03 * Math.sin(u), w + 0.2 + 0.05 * Math.sin(u)])];
        P.open = 0.22;
      }
    } else if (kind === 'shower') {
      stand(0.02);
      P.head = 0.28;
      const u = t * 3;
      P.arms = [0, Math.PI].map((o) => reach([0.06, 1.6 + 0.05 * Math.sin(u + o)]));
      P.open = 0.62;
    } else if (kind === 'drink') {
      stand();
      const sip = pulse(Math.sin(t * 1.1) * 1.6 - 0.5);
      P.head = 0.3 * sip;
      P.arms = [[0.05, 0.12], reach([0.24 - 0.12 * sip, 1.08 + 0.4 * sip])];
      P.open = 0.12;
    } else if (kind === 'stretch') {
      // Seated forward fold on the mat, legs long, reaching for the toes.
      const fold = 0.5 - 0.5 * Math.cos(t * 0.8);
      P.y = a.seat - a.y + SIT;
      P.pelvis = -(0.2 + 0.5 * fold);
      P.spine = -0.2 * fold + breathe;
      P.head = P.pelvis + P.spine + 0.35;
      P.legs = [[90 * rad, 90 * rad], [90 * rad, 90 * rad]];
      P.legOpen = 0.12;
      P.foot = 0.15;
      const arm = reach([0.42 + 0.38 * fold, P.y * 0.6 + 0.08]);
      P.arms = [arm, arm];
      P.open = 0.16;
    } else if (kind === 'swim') {
      // Front crawl, blended with standing in the water when the guest is still.
      const w = c?.swim?.w ?? 0;
      const S = { ...P };
      stand();
      const sculls = Math.sin(t * 2.4);
      P.arms = [[0.4 + 0.12 * sculls, 0.9 + 0.12 * sculls], [0.4 - 0.12 * sculls, 0.9 - 0.12 * sculls]];
      P.open = 0.6 + 0.12 * sculls;
      P.legs = [[0.08 * Math.sin(t * 1.4), 0.05], [-0.08 * Math.sin(t * 1.4), 0.05]];
      if (w > 0.001) {
        const stroke = t * 3.4, kick = t * 9;
        S.y = 0.02 * Math.sin(t * 3.4);
        S.pelvis = -86 * rad;
        S.spine = 4 * rad;
        S.head = -62 * rad;
        S.legs = [0, Math.PI].map((o) => {
          const th = -94 * rad + 0.16 * Math.sin(kick + o);
          return [th, th - 0.18 - 0.14 * (0.5 + 0.5 * Math.sin(kick + o - 0.6))];
        });
        S.arms = [0, Math.PI].map((o) => {
          const up = wrapAngle(Math.PI / 2 - stroke - o);
          return [up, up - 0.14];
        });
        S.open = 0.2; S.legOpen = 0.06; S.foot = -0.6;   // toes pointed
        const mix = (p, q) => p + (q - p) * w;
        for (const k of ['y', 'pelvis', 'spine', 'head', 'open', 'legOpen', 'foot']) P[k] = mix(P[k], S[k]);
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          P.legs[i][j] = mix(P.legs[i][j], S.legs[i][j]);
          P.arms[i][j] = P.arms[i][j] + wrapAngle(S.arms[i][j] - P.arms[i][j]) * w;
        }
      }
    }
    return P;
  }

  // --- props: held objects and running water -----------------------------------
  // Hand-held and effect props are built from furniture kits with the shared finish
  // materials (as one-instance meshes like the merged furniture), or from the existing
  // water finishes, so no new material or shader program is introduced.
  const ONE = new T.Vector3(1, 1, 1), IDENT = new T.Matrix4();
  function kitProp(list) {
    const groups = new Map();
    for (const it of list) {
      const k = R.furniture.kit(it.spec);
      const m = new T.Matrix4().compose(new T.Vector3(it.x || 0, it.y || 0, it.z || 0),
        new T.Quaternion().setFromEuler(new T.Euler((it.rx || 0) * rad, (it.yaw || 0) * rad, (it.rz || 0) * rad, 'YXZ')), ONE);
      for (const [slot, { geometry }] of Object.entries(k.slots)) {
        const mat = (it.mats && it.mats[slot]) || k.mats[slot];
        const fam = R.materials.family(mat), key = fam ? fam.material : mat;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ geometry, matrix: m, color: fam && fam.color });
      }
    }
    const g = new T.Group();
    for (const [key, items] of groups) {
      const mesh = new T.InstancedMesh(R.furniture.merge(items), R.materials.get(key), 1);
      mesh.setMatrixAt(0, IDENT);
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      g.add(mesh);
    }
    return g;
  }
  // Thin falling streaks in the water-jet finish (the fountains' own material).
  function streaks(count, radius, top, bottom, length) {
    const geos = [], rnd = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    const layers = Math.max(1, Math.round((top - bottom) / length));
    for (let i = 0; i < count; i++) {
      const r = radius * Math.sqrt(rnd(i)), a = rnd(i + 50) * Math.PI * 2, y0 = rnd(i + 90) * length;
      for (let l = 0; l < layers; l++) {
        const y = top - y0 - l * length;
        if (y - length * 0.4 < bottom) continue;
        const b = new T.BoxGeometry(0.006, length * 0.6, 0.006).toNonIndexed();
        b.translate(Math.cos(a) * r, y - length * 0.3, Math.sin(a) * r);
        geos.push(b);
      }
    }
    let n = 0;
    for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let o = 0;
    for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nrm, 3));
    const mesh = new T.Mesh(geo, R.materials.get('waterJet'));
    mesh.frustumCulled = false;
    mesh.userData.fall = length;
    return mesh;
  }
  function sceneRoot() { return document.querySelector('a-scene')?.object3D; }
  function place(obj, x, y, z, yaw) {
    obj.position.set(x, y, z);
    obj.rotation.set(0, yaw, 0);
    sceneRoot()?.add(obj);
    return obj;
  }
  // World effects for an anchor (built on first use, shown while it runs).
  function effect(a) {
    if (a.fx !== undefined) return a.fx;
    const k = a.kit || { x: a.x, y: a.y, z: a.z, yaw: 0, args: [] }, yaw = k.yaw * rad;
    let fx = null;
    if (a.effect === 'shower') {
      // Rain from the round head (kit z 0.08, 0.17 radius) down to the tray.
      const h = k.args[2] ?? 2.25;
      const rain = streaks(46, 0.15, h - 0.03, 0.05, 0.32);
      const g = new T.Group();
      rain.position.set(0, 0, 0.08);
      g.add(rain);
      fx = place(g, k.x, k.y, k.z, yaw);
      fx.userData.rain = rain;
    } else if (a.effect === 'tap') {
      const d = k.args[1] ?? 0.5;
      const g = new T.Group(), jet = streaks(5, 0.006, 1.115, 0.9, 0.11);
      jet.position.set(0, 0, d / 2 - 0.25);
      g.add(jet);
      fx = place(g, k.x, k.y, k.z, yaw);
      fx.userData.rain = jet;
    } else if (a.effect === 'bath') {
      const len = k.args[0] ?? 1.7, w = k.args[1] ?? 0.8;
      const water = new T.InstancedMesh(new T.BoxGeometry(len - 0.2, 0.02, w - 0.16), R.materials.get('waterSmall'), 1);
      water.setMatrixAt(0, IDENT);
      // As the resort's own water batches: a white instance colour, shadows received.
      water.instanceColor = new T.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
      water.receiveShadow = true;
      water.frustumCulled = false;
      const g = new T.Group(), tap = streaks(5, 0.008, k.args[2] ? k.args[2] + 0.1 : 0.68, 0.25, 0.12);
      tap.position.set(-len / 2 + 0.22, 0, 0);
      g.add(water, tap);
      fx = place(g, k.x, k.y, k.z, yaw);
      fx.userData.water = water; fx.userData.rain = tap; fx.userData.fill = 0;
    } else if (a.serve) {
      const [x, y, z, what] = a.serve;
      fx = place(kitProp([what === 'coffee' ? { spec: 'teaCup' } : { spec: 'drinkGlass' }]), x, y, z, 0);
    }
    if (fx) fx.visible = false;
    a.fx = fx;
    return fx;
  }
  function runEffect(c, dt) {
    const fx = c.anchor.fx;
    if (!fx) return;
    const rain = fx.userData.rain;
    if (rain) rain.position.y = -((c.t * 2.6) % rain.userData.fall);
    if (fx.userData.water) {
      // The bath fills over about six seconds (to 0.42 m), then the tap stops.
      const fill = fx.userData.fill = Math.min(1, fx.userData.fill + dt / 6);
      fx.userData.water.position.y = 0.24 + 0.2 * fill;
      if (rain) rain.visible = fill < 1;
    }
  }

  // Bone-mounted props: dumbbells, a cup or glass, the towel.
  const held = {};
  function heldProp(kind) {
    if (held[kind]) return held[kind];
    let list;
    if (kind === 'dumbbells') list = [{ spec: ['dumbbell', 0.055] }];
    else if (kind === 'cup') list = [{ spec: 'teaCup', y: -0.035, z: -0.05 }];
    else if (kind === 'glass') list = [{ spec: 'drinkGlass', y: -0.05, z: -0.04 }];
    else if (kind === 'towel') list = [{ spec: 'towelDrape' }];
    return (held[kind] = list ? kitProp(list) : null);
  }
  function hold(kind, map) {
    for (const k of ['dumbbells', 'cup', 'glass']) {
      const p = held[k];
      if (p) { p.visible = false; for (const o of p.userData.copies || []) o.visible = false; }
    }
    if (!kind || !map) return;
    const p = heldProp(kind);
    if (kind === 'dumbbells') {
      // One dumbbell in each hand: the second is a copy sharing the geometry.
      if (!p.userData.copies) p.userData.copies = [p.clone()];
      [p, p.userData.copies[0]].forEach((o, i) => {
        map[i ? 'RightForearm' : 'LeftForearm'].add(o);
        o.position.set(0, -HAND, 0.01);
        o.rotation.set(0, 0, 0);
        o.visible = true;
      });
    } else {
      // The cup in the left hand, the glass in the right.
      (kind === 'cup' ? map.LeftForearm : map.RightForearm).add(p);
      p.position.set(0, -HAND, 0);
      p.rotation.set(-Math.PI / 2, 0, 0);   // upright when the forearm points forward
      p.visible = true;
    }
  }

  // --- moving furniture: wardrobe doors, curtains, lamp shades, the bench-press bar --
  // js/builders.js hands each kit's moving parts to its anchor (attach()) instead of
  // merging them. mount() draws them per building and finish as one single-instance
  // mesh each, like the merged furniture (so no new shader program), in a group that
  // interior-visibility shows and hides with the building. A change rebuilds that
  // building's few small meshes (a few thousand vertices).
  const movers = [], rooms = new Map(), animating = new Set();
  const M1 = new T.Matrix4(), M2 = new T.Matrix4(), M3 = new T.Matrix4(), M4 = new T.Matrix4();
  function attach(a, { matrix, room, parts }) {
    const m = { anchor: a, matrix: matrix.clone(), room, v: 0, target: 0, parts: {} };
    for (const [name, items] of Object.entries(parts)) {
      m.parts[name] = { items, pivot: a.pivots?.[name] || [0, 0, 0], ry: 0, sx: 1, sz: 1, dy: 0, dz: 0 };
    }
    a.mover = m;
    movers.push(m);
    return m;
  }
  function mount(root) {
    for (const m of movers) {
      const id = m.room || 'outdoors';
      if (!rooms.has(id)) {
        const group = new T.Group();
        group.name = 'movers:' + id;
        if (m.room) group.userData.moverRoom = m.room;
        root.add(group);
        rooms.set(id, { group, meshes: new Map(), movers: [], dirty: true });
      }
      m.home = rooms.get(id);
      m.home.movers.push(m);
    }
    flush();
  }
  // Part matrix: the kit's placement, then about the part's pivot a lift (dy, dz),
  // a turn about y (ry) and a stretch (sx, sz).
  function partMatrix(m, p) {
    const [px, py, pz] = p.pivot;
    return new T.Matrix4().copy(m.matrix)
      .multiply(M1.makeTranslation(px, py + p.dy, pz + p.dz))
      .multiply(M2.makeRotationY(p.ry))
      .multiply(M3.makeScale(p.sx, 1, p.sz))
      .multiply(M4.makeTranslation(-px, -py, -pz));
  }
  function rebuild(home) {
    home.dirty = false;
    const byKey = new Map();
    for (const m of home.movers) {
      // A lamp switched off: its shade in the plain linen finish (no glow).
      const off = m.anchor.toggle === 'lamp' && !m.anchor.on;
      for (const p of Object.values(m.parts)) {
        const matrix = partMatrix(m, p);
        for (const it of p.items) {
          const mat = off ? 'fabricIvory' : it.mat;
          const fam = R.materials.family(mat), key = fam ? fam.material : mat;
          if (!byKey.has(key)) byKey.set(key, []);
          byKey.get(key).push({ geometry: it.geometry, matrix, color: fam && fam.color });
        }
      }
    }
    for (const [key, mesh] of home.meshes) if (!byKey.has(key)) mesh.visible = false;
    for (const [key, items] of byKey) {
      const geometry = R.furniture.merge(items);
      let mesh = home.meshes.get(key);
      if (mesh) {
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        if (mesh.boundingSphere) mesh.boundingSphere = null;   // recomputed from the new geometry when culled
      } else {
        mesh = new T.InstancedMesh(geometry, R.materials.get(key), 1);
        mesh.setMatrixAt(0, IDENT);
        mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.name = 'movers:' + key;
        home.group.add(mesh);
        home.meshes.set(key, mesh);
      }
      mesh.visible = true;
    }
  }
  function flush() {
    for (const home of rooms.values()) if (home.dirty) rebuild(home);
  }
  // Doors swing 95 degrees open; a curtain stretches from its outer edge to its drawn
  // width, its folds easing out a little.
  function setMover(m) {
    const a = m.anchor, v = m.v, e = v * v * (3 - 2 * v);
    if (a.toggle === 'wardrobe') {
      m.parts.doorL.ry = 95 * rad * e;
      m.parts.doorR.ry = -95 * rad * e;
    } else if (a.toggle === 'curtain') {
      m.parts.cloth.sx = 1 + (Math.abs(a.span) / a.cw - 1) * e;
      m.parts.cloth.sz = 1 - 0.4 * e;
    }
    if (m.home) m.home.dirty = true;
  }
  // The bench-press bar, [dz, dy] from its hooks (kit axes); [0, 0] racks it.
  function moveBar(a, [dz, dy]) {
    const bar = a.mover?.parts.bar;
    if (!bar || (bar.dz === dz && bar.dy === dy)) return;
    bar.dz = dz; bar.dy = dy;
    if (a.mover.home) { a.mover.home.dirty = true; flush(); }
  }
  function moveTo(a, open) {
    const m = a.mover;
    if (!m) return;
    m.target = open ? 1 : 0;
    animating.add(m);
  }

  // Cool air from a running air conditioner: faint streaks fanning forward and down
  // from the louvre (kit coordinates), drifting along in the fountain-jet finish.
  const FLOW = { dir: new T.Vector3(0, -0.5, -1).normalize(), gap: 0.15 };
  function airflow() {
    const geos = [], d = FLOW.dir, tilt = Math.atan2(-d.y, -d.z);
    const rnd = (i) => { const s = Math.sin(i * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < 11; i++) {
      const x0 = -0.35 + i * 0.07;
      for (let k = 0; k < 9; k++) {
        const s = k * FLOW.gap + rnd(i * 13 + k) * 0.09, len = 0.1 - k * 0.007;
        const b = new T.BoxGeometry(0.009, 0.009, len).toNonIndexed();
        b.rotateX(-tilt);
        b.translate(x0 * (1 + 0.35 * s), -0.03 + d.y * s, -0.22 + d.z * s);
        geos.push(b);
      }
    }
    let n = 0;
    for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let o = 0;
    for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nrm, 3));
    const mesh = new T.Mesh(geo, R.materials.get('waterJet'));
    mesh.frustumCulled = false;
    return mesh;
  }
  const flows = new Set();
  let flowTime = 0;

  // Every frame (js/navigation.js): doors and curtains on the move, and the airflow.
  function animate(dt) {
    for (const m of animating) {
      const step = dt / (m.anchor.toggle === 'curtain' ? 1.6 : 0.8);
      m.v = m.target > m.v ? Math.min(m.target, m.v + step) : Math.max(m.target, m.v - step);
      setMover(m);
      if (m.v === m.target) animating.delete(m);
    }
    flowTime += dt;
    const s = (flowTime * 0.55) % FLOW.gap;
    for (const f of flows) f.position.copy(FLOW.dir).multiplyScalar(s);
    flush();
  }

  // --- toggles: air conditioning, the ceiling fan, a towel ------------------------
  const TOGGLES = {
    airCon: {
      label: (a) => a.on ? 'Turn off the air conditioning' : 'Turn on the air conditioning',
      use(a) {
        a.on = !a.on;
        if (!a.fx) {
          const k = a.kit;
          a.fx = place(kitProp([{ spec: 'airConFlap' }]), k.x, k.y, k.z, k.yaw * rad);
          a.fx.userData.flow = airflow();
          a.fx.add(a.fx.userData.flow);
        }
        a.fx.visible = a.on;
        if (a.on) flows.add(a.fx.userData.flow); else flows.delete(a.fx.userData.flow);
        return a.on ? 'Air conditioning on · cooling to 22 °C' : 'Air conditioning off';
      },
    },
    wardrobe: {
      label: (a) => a.on ? 'Close the wardrobe' : 'Open the wardrobe',
      use(a) {
        a.on = !a.on;
        moveTo(a, a.on);
        return a.on ? 'Wardrobe open' : 'Wardrobe closed';
      },
    },
    lamp: {
      label: (a) => a.on ? 'Switch off the lamp' : 'Switch on the lamp',
      use(a) {
        a.on = !a.on;
        if (a.mover?.home) { a.mover.home.dirty = true; flush(); }
        return a.on ? 'Lamp on' : 'Lamp off';
      },
    },
    // Curtains sharing a `pair` (two panels meeting across one stretch of glazing) draw
    // and open together.
    curtain: {
      label: (a) => a.on ? 'Open the curtains' : 'Draw the curtains',
      use(a) {
        const on = !a.on;
        for (const b of a.pair ? anchors.filter((x) => x.pair === a.pair) : [a]) {
          b.on = on;
          b.seg = b.segs[on ? 1 : 0];
          moveTo(b, on);
        }
        return on ? 'Curtains drawn' : 'Curtains open';
      },
    },
    fan: {
      label: (a) => fanOn(a) ? 'Switch off the ceiling fan' : 'Switch on the ceiling fan',
      use(a) {
        const el = document.getElementById(a.el), on = !fanOn(a);
        el?.setAttribute('rotating-object', 'enabled', on);
        return on ? 'Ceiling fan on' : 'Ceiling fan off';
      },
    },
    towel: {
      label: () => towel ? 'Put the towel back' : 'Take a towel',
      use() {
        towel = !towel;
        const map = bones();
        const p = heldProp('towel');
        if (map && towel) {
          map.Spine.add(p);
          p.position.set(0, 0.42, 0.02);
          p.rotation.set(0, 0, 0);
        }
        p.visible = towel;
        return towel ? 'Towel taken · enjoy the pool' : 'Towel returned';
      },
    },
  };
  let towel = false;
  const fanOn = (a) => document.getElementById(a.el)?.getAttribute('rotating-object')?.enabled !== false;
  const labelOf = (a) => a.kind === 'toggle' ? TOGGLES[a.toggle].label(a) : a.label;
  // v4.9.8: each switch's sound (js/audio.js), at the object.
  function soundFor(a) {
    const S = R.audio;
    if (!S) return;
    const k = a.kit || a, p = { x: k.x, y: (k.y ?? a.y) + 1, z: k.z };
    if (a.toggle === 'airCon') S.cue('beep', { x: k.x, y: k.y, z: k.z }, { down: !a.on });
    else if (a.toggle === 'wardrobe') S.cue('wardrobe', p, { open: a.on });
    else if (a.toggle === 'curtain') S.cue('curtain', a.seg ? { x: (a.seg[0] + a.seg[2]) / 2, y: a.y + 1.6, z: (a.seg[1] + a.seg[3]) / 2 } : p);
    else if (a.toggle === 'towel') S.cue('cloth', p);
    else if (a.toggle === 'fan') S.cue('click', { x: a.x, y: a.y + 1.3, z: a.z });
    else S.cue('click', a.hit ? { x: a.hit[0], y: a.hit[1], z: a.hit[2] } : p);
  }
  // A short reach towards the object (third person), over the walking clips.
  let gesture = 0;
  function use(a) {
    if (!a || a.kind !== 'toggle' || R.ui.blocked()) return false;
    const message = TOGGLES[a.toggle].use(a);
    soundFor(a);
    gesture = 0.9;
    R.ui.toast(message);
    R.interactions.refresh?.();
    return true;
  }
  function overlay(dt) {
    if (current || gesture <= 0) return;
    gesture = Math.max(0, gesture - dt);
    const map = bones();
    if (!map) return;
    const w = Math.sin(Math.PI * (1 - gesture / 0.9));
    q1.setFromEuler(euler.set(1.9, 0, 0.1));
    map.RightUpperArm.quaternion.slerp(q1, w);
    q1.setFromEuler(euler.set(0.35, 0, 0));
    map.RightForearm.quaternion.slerp(q1, w);
  }

  // --- state --------------------------------------------------------------------
  let current = null, walk = null;
  const euler = new T.Euler(), q1 = new T.Quaternion(), tmp = new T.Vector3(), from = new T.Vector3(), delta = new T.Vector3();

  function guest() { return document.getElementById('guest'); }
  function bones() {
    const model = guest()?.getObject3D('mesh');
    if (!model) return null;
    if (!model.userData.activityBones) {
      const map = {};
      model.traverse((o) => {
        if (o.isBone) map[o.name] = o;
        if (o.isSkinnedMesh) o.frustumCulled = false;   // posed limbs leave the bind-pose bounds
      });
      // Rest values: the clips do not animate every bone (the pelvis rotation, for
      // one), so getting up restores them explicitly.
      map.rest = { pelvis: map.Pelvis.position.clone(), turn: {} };
      for (const [name, bone] of Object.entries(map)) if (bone.isBone) map.rest.turn[name] = bone.quaternion.clone();
      model.userData.activityBones = map;
    }
    return model.userData.activityBones;
  }

  // The pool (Swim): its water rectangle, the swimmer's margin and the step treads.
  function poolFloor(a, x, z) {
    for (const s of a.steps || []) if (x >= s[0] && x <= s[1] && z >= s[2] && z <= s[3]) return s[4];
    return a.floor;
  }
  function poolEdge(a, p) {
    const [x0, x1, z0, z1] = a.zone;
    const cx = Math.min(Math.max(p.x, x0), x1), cz = Math.min(Math.max(p.z, z0), z1);
    return { x: cx, z: cz, d: Math.hypot(p.x - cx, p.z - cz) };
  }

  // The point of a segment [x0, z0, x1, z1] closest to p, as [x, z].
  function segPoint([x0, z0, x1, z1], p) {
    const dx = x1 - x0, dz = z1 - z0, t = T.MathUtils.clamp(((p.x - x0) * dx + (p.z - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return [x0 + dx * t, z0 + dz * t];
  }
  // The best anchor for a guest standing at `p` and looking along `yaw` (camera).
  function nearest(p, yaw) {
    let best = null, score = Infinity;
    for (const a of anchors) {
      let ax = a.x, az = a.z;
      if (a.zone) {
        // The pool: the closest point of its edge, from the deck only.
        const e = poolEdge(a, p);
        if (e.d < 0.05 || p.y < a.water - 0.2) continue;
        ax = e.x; az = e.z;
      } else if (a.seg) [ax, az] = segPoint(a.seg, p);   // a curtain: anywhere along the cloth
      if (Math.abs(p.y - a.y) > RISE && !a.zone) continue;
      const dx = ax - p.x, dz = az - p.z, d = Math.hypot(dx, dz);
      if (d > (a.reach || (a.zone ? 1.3 : REACH))) continue;
      const facing = -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1);
      if (d > 0.9 && facing < 0.1) continue;
      if (a.zone && facing < 0.3) continue;
      // Switches rank behind seats and stations at the same distance.
      const value = (a.kind === 'toggle' ? 0.6 + 0.5 * d : d) + (1 - facing) * 0.6;
      if (value >= score) continue;
      // Walls, glazing and partitions between the guest and the seat rule it out. The
      // ray runs at head height, over the furniture's own collision boxes (a bed's frame
      // box includes its headboard) but under every wall top (2.6 m and more).
      from.set(p.x, p.y + 1.8, p.z);
      delta.set(dx, a.y + 1.95 - (p.y + 1.8), dz);
      if (!a.zone && R.player.clearance(from, delta, true) < delta.length() - 0.05) continue;
      best = a; score = value;
    }
    if (!best) return null;
    return { anchor: best, score: score + 0.5 };
  }
  // Into the pool 0.6 m in from the edge point closest to the guest, facing away from it.
  function entryFor(a, p) {
    const e = poolEdge(a, p), [x0, x1, z0, z1] = a.zone, m = a.margin;
    const x = Math.min(Math.max(e.x + (e.x <= x0 ? 0.6 : e.x >= x1 ? -0.6 : 0), x0 + m), x1 - m);
    const z = Math.min(Math.max(e.z + (e.z <= z0 ? 0.6 : e.z >= z1 ? -0.6 : 0), z0 + m), z1 - m);
    return { x, z, yaw: Math.atan2(-(x - p.x), -(z - p.z)) };
  }

  const STANDING = new Set(['curl', 'tea', 'cook', 'wash', 'drink']);
  // The anchor whose object a screen ray (origin, unit direction) passes through
  // nearest to the camera: seats and stations as 0.55 m spheres round the seat,
  // toggles round the unit, the pool by its water surface.
  function pick(origin, dir, near = null) {
    let best = null, dist = Infinity;
    const at = new T.Vector3();
    for (const a of anchors) {
      if (near && Math.hypot(a.x - near.x, a.z - near.z) > 14 && !a.zone) continue;
      if (a.zone) {
        if (Math.abs(dir.y) < 1e-3) continue;
        const t = (a.water - origin.y) / dir.y;
        if (t <= 0) continue;
        const x = origin.x + dir.x * t, z = origin.z + dir.z * t;
        if (x > a.zone[0] && x < a.zone[1] && z > a.zone[2] && z < a.zone[3] && t < dist) { best = a; dist = t; }
        continue;
      }
      if (a.seg) {
        // A curtain: where the ray crosses the cloth's vertical plane, within its width and drop.
        const [x0, z0, x1, z1] = a.seg, nx = z1 - z0, nz = x0 - x1, den = dir.x * nx + dir.z * nz;
        if (Math.abs(den) < 1e-6) continue;
        const t = ((x0 - origin.x) * nx + (z0 - origin.z) * nz) / den;
        if (t <= 0 || t > dist) continue;
        const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
        const u = ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / ((x1 - x0) ** 2 + (z1 - z0) ** 2);
        if (u >= -0.05 && u <= 1.05 && y > a.y && y < a.y + a.height) { best = a; dist = t; }
        continue;
      }
      if (a.hit) at.set(a.hit[0], a.hit[1], a.hit[2]);
      else if (a.kind === 'toggle' && a.kit && a.toggle === 'airCon') at.set(a.kit.x, a.kit.y + 0.15, a.kit.z);
      else if (a.toggle === 'fan') at.set(a.x, a.y + 3.44, a.z - 0.6);
      else if (a.kind === 'toggle') at.set(a.x, a.y + 0.3, a.z);
      else if (STANDING.has(a.kind)) {
        // The counter, basin, rack or dispenser in front of where the guest stands.
        at.set(a.x - Math.sin(a.yaw) * 0.45, a.y + (a.work ?? 0.9), a.z - Math.cos(a.yaw) * 0.45);
      } else if (a.kind === 'shower') at.set(a.x, a.y + 1.0, a.z);
      else at.set(a.x, a.seat + 0.15, a.z);
      const r = a.hitR || (a.toggle === 'fan' ? 0.9 : 0.6);
      const t = at.clone().sub(origin).dot(dir);
      if (t <= 0 || t > dist) continue;
      const miss = at.clone().sub(origin).addScaledVector(dir, -t).length();
      if (miss < r) { best = a; dist = t; }
    }
    return best ? { anchor: best, distance: dist } : null;
  }

  // The chase camera swings round to a three-quarter front view of the pose, on the
  // side with the clearest boom (a wall, parasol or console otherwise closes it in).
  const VIEWS = [Math.PI - 0.65, Math.PI + 0.65, Math.PI, Math.PI - 1.3, Math.PI + 1.3, 1.6, -1.6, 0.6, -0.6, 0];
  function frame(cam, p, yaw, behind = false) {
    let best = null, room = -1;
    for (const v of behind ? [0, 0.5, -0.5, 1.0, -1.0] : VIEWS) {
      const y = yaw + v, pitch = 0.12;
      from.set(p.x, p.y + 1.5, p.z);
      delta.set(Math.sin(y) * Math.cos(pitch) * 4, Math.sin(pitch) * 4, Math.cos(y) * Math.cos(pitch) * 4);
      const free = R.player.clearance(from, delta);
      if (free > room + 0.25) { best = y; room = free; }
      if (free >= 3.9) break;
    }
    cam.yaw = cam.yawTarget = cam.appliedYaw = Math.atan2(Math.sin(best), Math.cos(best));
    cam.pitch = cam.pitchTarget = cam.appliedPitch = behind ? 0.3 : 0.12;
    cam.turn = 0;
  }

  function start(anchor, w) {
    if (current || !anchor || R.ui.blocked()) return false;
    if (anchor.kind === 'toggle') return use(anchor);
    walk = w;
    const rig = w.el.object3D, cam = w.camera, body = cam.guest.object3D;
    const map = bones();
    if (!map) return false;
    let yaw = anchor.yaw;
    // Benches without a back: sit facing the side the guest came from.
    if (anchor.either && Math.cos(Math.atan2(-(rig.position.x - anchor.x), -(rig.position.z - anchor.z)) - yaw) < 0) yaw += Math.PI;
    const entry = anchor.zone ? entryFor(anchor, rig.position) : null;
    if (entry) yaw = entry.yaw;
    const c = current = {
      anchor, yaw, t: 0, first: cam.first, ready: false,
      stand: { x: rig.position.x, y: rig.position.y, z: rig.position.z, heading: body.rotation.y },
    };
    if (anchor.zone) c.swim = { x: entry.x, z: entry.z, vx: 0, vz: 0, w: 0, heading: yaw, inx: 0, inz: 0, fast: false };
    // Settle onto the seat behind the fade (the walk stays still until then).
    const go = () => {
      if (current !== c || c.leaving) return;
      c.ready = true;
      if (cam.first) cam.setFirst(false, true);
      w.keys = {}; w.setVirtualInput(0, 0);
      w.vx = w.vz = w.vy = 0;
      if (c.swim) rig.position.set(c.swim.x, poolFloor(anchor, c.swim.x, c.swim.z), c.swim.z);
      else rig.position.set(anchor.x, anchor.kind === 'run' ? anchor.seat : anchor.y, anchor.z);
      body.rotation.set(0, yaw, 0);
      w.lean = 0;
      frame(cam, rig.position, yaw, !!c.swim);
      cam.update(0, true);
      const fx = effect(anchor);
      if (fx) {
        fx.visible = true;
        if (fx.userData.water) { fx.userData.fill = 0; fx.userData.water.position.y = 0.24; }
        if (fx.userData.rain) fx.userData.rain.visible = true;
      }
      hold(anchor.hold || (anchor.kind === 'drink' ? 'glass' : null), map);
      document.body.classList.add('guest-activity');
      R.interactions.refresh?.();
      if (anchor.serve) R.ui.toast(anchor.serve[3] === 'coffee' ? 'A fresh coffee is served' : 'A coconut cooler is served');
      else if (anchor.toast) R.ui.toast(anchor.toast);
      // v4.9.8: a cup or glass set down, or the splash of getting into the pool.
      if (anchor.serve) R.audio?.cue('serve', { x: anchor.serve[0], y: anchor.serve[1], z: anchor.serve[2] }, { coffee: anchor.serve[3] === 'coffee' });
      if (c.swim) R.audio?.cue('splash', { x: c.swim.x, y: 0.1, z: c.swim.z });
    };
    c.go = go;
    if (R.ui.fadeThen) R.ui.fadeThen(go); else go();
    return true;
  }

  // Get up: the guest stands back exactly where it was before, behind a short fade
  // (`instant` skips it). Teleports pass `stay` and keep their own position. Out of
  // the pool, the guest climbs out at the edge nearest to where it swam.
  function exitPoint(c) {
    const a = c.anchor, s = c.swim, [x0, x1, z0, z1] = a.zone;
    const N = R.navigation;
    const sides = [[x0 - 0.65, s.z, -Math.PI / 2], [x1 + 0.65, s.z, Math.PI / 2], [s.x, z0 - 0.65, 0], [s.x, z1 + 0.65, Math.PI]]
      .map(([x, z, h]) => ({ x, z, h, d: Math.hypot(x - s.x, z - s.z) })).sort((p, q) => p.d - q.d);
    for (const e of sides) {
      for (const off of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) {
        const along = e.x === s.x ? [off, 0] : [0, off];
        const x = e.x + along[0], z = e.z + along[1];
        if (N?.collides && !N.collides(x, z)) return { x, y: a.deck, z, heading: e.h };
      }
    }
    return null;
  }
  function stop(opts = {}) {
    if (!current || (current.leaving && !opts.instant)) return false;
    const c = current;
    const finish = () => {
      if (current !== c) return;
      const w = walk, rig = w.el.object3D, cam = w.camera, body = cam.guest.object3D;
      current = null;
      const map = bones();
      if (map) {
        map.Pelvis.position.copy(map.rest.pelvis);
        for (const [name, q] of Object.entries(map.rest.turn)) map[name].quaternion.copy(q);
      }
      hold(null);
      moveBar(c.anchor, [0, 0]);
      const fx = c.anchor.fx;
      if (fx) fx.visible = false;
      if (c.swim) R.audio?.cue('splash', { x: c.swim.x, y: 0.1, z: c.swim.z }, { v: 0.6 });   // v4.9.8: climbing out
      if (!opts.stay) {
        const out = c.swim ? exitPoint(c) || c.stand : c.stand;
        rig.position.set(out.x, out.y, out.z);
        body.rotation.set(0, out.heading, 0);
      }
      w.vx = w.vz = w.vy = 0;
      w.grounded = true;
      cam.guest.components['guest-motion']?.move(0, 0, 0, true);
      if (c.first) cam.setFirst(true, true);
      else cam.update(0, true);
      document.body.classList.remove('guest-activity');
      R.interactions.refresh?.();
    };
    if (opts.instant || !R.ui.fadeThen) finish();
    else { c.leaving = performance.now(); c.finish = finish; R.ui.fadeThen(finish); }
    return true;
  }
  // R.ui.fadeThen keeps only the latest action, so another fade (a drone hand-back,
  // say) can drop a pending settle or get-up. Once no fade is running any more, a
  // step still pending was dropped: complete it here. (Keyed to the veil, not to
  // elapsed time, so a slow frame cannot cut a fade short.)
  const fading = () => !!document.getElementById('fade-veil')?.classList.contains('active');
  function watchdog() {
    const c = current;
    if (!c || fading()) return;
    if (c.leaving) c.finish();
    else if (!c.ready) c.go();
  }

  // Swimming input from js/navigation.js: a world-space direction (length up to 1)
  // and Shift. Other activities ignore it (movement gets up instead).
  function steer(x, z, fast) {
    if (!current?.swim) return false;
    current.swim.inx = x; current.swim.inz = z; current.swim.fast = !!fast;
    return true;
  }
  function swimStep(c, dt) {
    const s = c.swim, a = c.anchor, rig = walk.el.object3D, body = walk.camera.guest.object3D;
    const speed = s.fast ? 2.4 : 1.3;
    const tx = s.inx * speed, tz = s.inz * speed, ax = tx - s.vx, az = tz - s.vz, d = Math.hypot(ax, az);
    const rate = (Math.hypot(tx, tz) > 0.01 ? 2.6 : 1.8) * dt;
    if (d <= rate) { s.vx = tx; s.vz = tz; } else { s.vx += ax * rate / d; s.vz += az * rate / d; }
    const [x0, x1, z0, z1] = a.zone, m = a.margin;
    s.x += s.vx * dt; s.z += s.vz * dt;
    if (s.x < x0 + m) { s.x = x0 + m; s.vx = Math.max(0, s.vx); }
    if (s.x > x1 - m) { s.x = x1 - m; s.vx = Math.min(0, s.vx); }
    if (s.z < z0 + m) { s.z = z0 + m; s.vz = Math.max(0, s.vz); }
    if (s.z > z1 - m) { s.z = z1 - m; s.vz = Math.min(0, s.vz); }
    const v = Math.hypot(s.vx, s.vz);
    if (v > 0.15) {
      const want = Math.atan2(-s.vx, -s.vz), diff = wrapAngle(want - s.heading), lim = 3.2 * dt;
      s.heading = wrapAngle(s.heading + Math.max(-lim, Math.min(lim, diff)));
    }
    s.w += ((v > 0.3 ? 1 : 0) - s.w) * (1 - Math.exp(-3.5 * dt));
    const floor = poolFloor(a, s.x, s.z), top = a.water - 0.07;   // the head rides at the surface
    rig.position.set(s.x, floor + (Math.max(floor, top) - floor) * s.w, s.z);
    body.rotation.set(0, s.heading, 0);
  }

  // Each frame while active: the clip mixer runs (Idle, or Run on the treadmill), then
  // the pose replaces the posed bones' rotations and the pelvis height.
  function tick(dt) {
    watchdog();
    if (!current || !current.ready) return;
    const c = current, motion = guest()?.components['guest-motion'];
    c.t += dt;
    runEffect(c, dt);
    if (c.anchor.kind === 'run') {
      const map = bones();
      if (map && !c.rested) {   // the treadmill uses the clips as they are
        map.Pelvis.position.copy(map.rest.pelvis);
        for (const [name, q] of Object.entries(map.rest.turn)) map[name].quaternion.copy(q);
        c.rested = true;
      }
      const pace = 2.6;
      motion?.move(dt, pace * dt, pace);
      return;
    }
    if (c.swim) swimStep(c, dt);
    else if (c.anchor.kind === 'shower') walk.camera.guest.object3D.rotation.y = c.yaw + 0.35 * Math.sin(c.t * 0.5);
    motion?.move(dt, 0, 0);
    const map = bones();
    if (!map) return;
    const P = pose(c.anchor, c.t, c);
    if (P.bar) moveBar(c.anchor, P.bar);
    const set = (bone, x, z = 0) => { bone.quaternion.setFromEuler(euler.set(x, 0, z)); };
    map.Pelvis.position.set(map.rest.pelvis.x, map.rest.pelvis.y + (P.y - RIG.pelvis), map.rest.pelvis.z);
    set(map.Pelvis, P.pelvis);
    set(map.Spine, P.spine);
    set(map.Head, P.head - P.pelvis - P.spine);
    const torso = P.pelvis + P.spine;
    ['Left', 'Right'].forEach((side, i) => {
      const s = i ? 1 : -1, [thigh, shin] = P.legs[i], [upper, fore] = P.arms[i];
      set(map[side + 'Thigh'], thigh - P.pelvis, -s * P.legOpen);
      set(map[side + 'Shin'], shin - thigh);
      set(map[side + 'Foot'], -shin * P.foot);
      set(map[side + 'UpperArm'], upper - torso, s * P.open);
      set(map[side + 'Forearm'], fore - upper);
    });
  }
  // Travel of the swimmer, for the chase camera.
  function motion() {
    const s = current?.swim;
    return s ? { speed: Math.hypot(s.vx, s.vz), vx: s.vx, vz: s.vz } : null;
  }

  function state() {
    if (!current) return { active: false, towel };
    const map = bones(), head = map?.Head.getWorldPosition(tmp);
    return { active: true, ready: current.ready, leaving: !!current.leaving, kind: current.anchor.kind, name: current.anchor.name, label: current.anchor.label,
      seat: { x: current.anchor.x, y: current.anchor.seat, z: current.anchor.z }, yaw: current.yaw,
      stand: { ...current.stand }, head: head ? head.toArray() : null, towel,
      swim: current.swim ? { x: current.swim.x, z: current.swim.z, w: +current.swim.w.toFixed(3), heading: current.swim.heading } : null,
      effect: !!current.anchor.fx?.visible, held: Object.keys(held).filter((k) => k !== 'towel' && held[k].visible) };
  }

  R.activities = {
    register, add, nearest, pick, start, stop, use, tick, overlay, steer, motion, state, pose, labelOf,
    attach, mount, animate,
    clear: () => {
      for (const a of anchors) if (a.fx) a.fx.parent?.remove(a.fx);
      anchors.length = 0;
      movers.length = 0;
      animating.clear();
      flows.clear();
      for (const home of rooms.values()) home.group.parent?.remove(home.group);
      rooms.clear();
    },
    // Moving parts by building (tests): {room: {mesh keys and vertex counts}}.
    movers: () => Object.fromEntries([...rooms].map(([id, h]) => [id, {
      visible: h.group.visible,
      meshes: Object.fromEntries([...h.meshes].filter(([, m]) => m.visible).map(([k, m]) => [k, m.geometry.attributes.position.count])),
    }])),
    get anchors() { return anchors; },
    get active() { return !!current; },
    get leaving() { return !!current?.leaving; },
    get leaveLabel() { return current?.anchor.leave || (current?.swim ? 'Get out of the pool' : 'Get up'); },
    get steerable() { return !!current?.swim; },
  };
})(window.Resort, window.AFRAME);
