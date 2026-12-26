/*
 * ALGORITHM OASIS RESORT - procedural GLB model generator.
 *
 * Builds original, low-poly, vertex-coloured models and writes binary glTF 2.0 files.
 * No external libraries are required.
 *   node tools/build-models.js
 *
 * Models: palm.glb, lounger.glb, umbrella.glb, chair.glb
 */
'use strict';

const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'assets', 'models');
fs.mkdirSync(OUT, { recursive: true });

// ----------------------------------------------------------------------------
// Geometry builder
// ----------------------------------------------------------------------------
const DEG = Math.PI / 180;

function srgbToLinear(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b].map((c) => Math.pow(c, 2.2));
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function rotPoint(p, rx, ry, rz) {
  let [x, y, z] = p;
  if (rz) {
    const c = Math.cos(rz), s = Math.sin(rz);
    [x, y] = [x * c - y * s, x * s + y * c];
  }
  if (rx) {
    const c = Math.cos(rx), s = Math.sin(rx);
    [y, z] = [y * c - z * s, y * s + z * c];
  }
  if (ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    [x, z] = [x * c + z * s, -x * s + z * c];
  }
  return [x, y, z];
}

class Mesh {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.idx = [];
  }

  vert(p, n, color) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(color[0], color[1], color[2]);
    return this.pos.length / 3 - 1;
  }

  tri(p0, p1, p2, hex) {
    const c = srgbToLinear(hex);
    const n = norm(cross(sub(p1, p0), sub(p2, p0)));
    const a = this.vert(p0, n, c);
    const b = this.vert(p1, n, c);
    const d = this.vert(p2, n, c);
    this.idx.push(a, b, d);
  }

  quad(p0, p1, p2, p3, hex) {
    const c = srgbToLinear(hex);
    const n = norm(cross(sub(p1, p0), sub(p2, p0)));
    const a = this.vert(p0, n, c);
    const b = this.vert(p1, n, c);
    const d = this.vert(p2, n, c);
    const e = this.vert(p3, n, c);
    this.idx.push(a, b, d, a, d, e);
  }

  quadN(p0, n0, p1, n1, p2, n2, p3, n3, hex) {
    const c = srgbToLinear(hex);
    const a = this.vert(p0, n0, c);
    const b = this.vert(p1, n1, c);
    const d = this.vert(p2, n2, c);
    const e = this.vert(p3, n3, c);
    this.idx.push(a, b, d, a, d, e);
  }

  triN(p0, n0, hex0, p1, n1, hex1, p2, n2, hex2) {
    const a = this.vert(p0, n0, srgbToLinear(hex0));
    const b = this.vert(p1, n1, srgbToLinear(hex1));
    const d = this.vert(p2, n2, srgbToLinear(hex2));
    this.idx.push(a, b, d);
  }

  addBox(cx, cy, cz, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const local = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
      [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
    ];
    const pts = local.map((p) => {
      const r = rotPoint(p, rx, ry, rz);
      return [r[0] + cx, r[1] + cy, r[2] + cz];
    });
    const faces = [
      [4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6],
      [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4],
    ];
    for (const f of faces) this.quad(pts[f[0]], pts[f[1]], pts[f[2]], pts[f[3]], hex);
  }

  addCyl(cx, cy, cz, rBottom, rTop, h, sides, hex, opts = {}) {
    const { rx = 0, ry = 0, rz = 0, capTop = true, capBottom = true, hexTop = null } = opts;
    const slope = (rBottom - rTop) / Math.max(0.0001, h);
    const place = (p) => {
      const r = rotPoint(p, rx, ry, rz);
      return [r[0] + cx, r[1] + cy, r[2] + cz];
    };
    const rotN = (p) => rotPoint(p, rx, ry, rz);
    const sideCol = hex;
    const topCol = hexTop || hex;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [c0 * rBottom, -h / 2, s0 * rBottom];
      const b1 = [c1 * rBottom, -h / 2, s1 * rBottom];
      const t0 = [c0 * rTop, h / 2, s0 * rTop];
      const t1 = [c1 * rTop, h / 2, s1 * rTop];
      const n0 = rotN(norm([c0, slope, s0]));
      const n1 = rotN(norm([c1, slope, s1]));
      this.quadN(place(b0), n0, place(b1), n1, place(t1), n1, place(t0), n0, sideCol);
    }
    if (capTop && rTop > 0.001) {
      const n = rotN([0, 1, 0]);
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const p0 = place([0, h / 2, 0]);
        const p1 = place([Math.cos(a0) * rTop, h / 2, Math.sin(a0) * rTop]);
        const p2 = place([Math.cos(a1) * rTop, h / 2, Math.sin(a1) * rTop]);
        const c = srgbToLinear(topCol);
        const ia = this.vert(p0, n, c), ib = this.vert(p1, n, c), ic = this.vert(p2, n, c);
        this.idx.push(ia, ic, ib);
      }
    }
    if (capBottom && rBottom > 0.001) {
      const n = rotN([0, -1, 0]);
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const p0 = place([0, -h / 2, 0]);
        const p1 = place([Math.cos(a0) * rBottom, -h / 2, Math.sin(a0) * rBottom]);
        const p2 = place([Math.cos(a1) * rBottom, -h / 2, Math.sin(a1) * rBottom]);
        const c = srgbToLinear(hex);
        const ia = this.vert(p0, n, c), ib = this.vert(p1, n, c), ic = this.vert(p2, n, c);
        this.idx.push(ia, ib, ic);
      }
    }
  }

  addSphere(cx, cy, cz, r, hex, lon = 10, lat = 7, sy = 1) {
    const c = srgbToLinear(hex);
    const pt = (u, v) => {
      const theta = (u / lon) * Math.PI * 2;
      const phi = (v / lat) * Math.PI;
      const x = Math.sin(phi) * Math.cos(theta);
      const y = Math.cos(phi);
      const z = Math.sin(phi) * Math.sin(theta);
      return { p: [cx + x * r, cy + y * r * sy, cz + z * r], n: norm([x, y / sy, z]) };
    };
    for (let j = 0; j < lat; j++) {
      for (let i = 0; i < lon; i++) {
        const a = pt(i, j), b = pt(i + 1, j), d = pt(i + 1, j + 1), e = pt(i, j + 1);
        const tris = [[a, b, d], [a, d, e]];
        for (const t of tris) {
          const ia = this.vert(t[0].p, t[0].n, c);
          const ib = this.vert(t[1].p, t[1].n, c);
          const ic = this.vert(t[2].p, t[2].n, c);
          this.idx.push(ia, ib, ic);
        }
      }
    }
  }

  stats() {
    return { verts: this.pos.length / 3, tris: this.idx.length / 3 };
  }
}

// ----------------------------------------------------------------------------
// Model: palm tree
// ----------------------------------------------------------------------------
function buildPalm() {
  const m = new Mesh();
  const trunkH = 7.3;
  const bend = 0.9;
  const sides = 7;
  const rings = 9;
  const ringAt = (t) => ({
    x: bend * t * t,
    y: t * trunkH,
    r: 0.27 * (1 - 0.46 * t) + 0.015 * Math.sin(t * Math.PI * 6),
  });
  for (let i = 0; i < rings; i++) {
    const t0 = i / rings, t1 = (i + 1) / rings;
    const r0 = ringAt(t0), r1 = ringAt(t1);
    const col = i % 2 === 0 ? '#7c5e3e' : '#6b4e33';
    for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * Math.PI * 2;
      const a1 = ((s + 1) / sides) * Math.PI * 2;
      const n0 = norm([Math.cos(a0), 0.22, Math.sin(a0)]);
      const n1 = norm([Math.cos(a1), 0.22, Math.sin(a1)]);
      const p00 = [r0.x + Math.cos(a0) * r0.r, r0.y, Math.sin(a0) * r0.r];
      const p01 = [r0.x + Math.cos(a1) * r0.r, r0.y, Math.sin(a1) * r0.r];
      const p10 = [r1.x + Math.cos(a0) * r1.r, r1.y, Math.sin(a0) * r1.r];
      const p11 = [r1.x + Math.cos(a1) * r1.r, r1.y, Math.sin(a1) * r1.r];
      const c = srgbToLinear(col);
      const ia = m.vert(p00, n0, c), ib = m.vert(p01, n1, c), ic = m.vert(p11, n1, c), id = m.vert(p10, n0, c);
      m.idx.push(ia, ib, ic, ia, ic, id);
    }
  }
  const crown = [bend, trunkH - 0.12, 0];
  // simple deterministic pseudo-random sequence
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Coconuts
  for (const off of [[0.24, -0.28, 0.14], [-0.2, -0.3, 0.2], [0.05, -0.32, -0.26]]) {
    m.addSphere(crown[0] + off[0], crown[1] + off[1], crown[2] + off[2], 0.17, '#5c4630', 7, 5);
  }
  const fronds = 19;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
    const L = 2.9 + rnd() * 1.1 - (f%3 === 0 ? 0.55 : 0);
    const liftK = 0.7 + rnd() * 0.8 + (f%3 === 0 ? 0.9 : 0);
    const d = [Math.cos(ang), 0, Math.sin(ang)];
    const sd = [-Math.sin(ang), 0, Math.cos(ang)];
    const center = (u) => {
      const rr = 0.18 + L * u;
      const y = crown[1] + liftK * Math.sin(Math.PI * u * 0.78) - (1.15 + 1.15 * u * u) * (f%3 === 0 ? 0.5 : 1.12) * u * u;
      return [crown[0] + d[0] * rr, y, crown[2] + d[2] * rr];
    };
    const up = [0, 1, 0];
    const rachisCol = '#7d8d47';
    const segs = 6;
    for (let j = 0; j < segs; j++) {
      const u0 = j / segs, u1 = (j + 1) / segs;
      const p0 = center(u0), p1 = center(u1);
      const w = 0.05 * (1 - u0 * 0.6);
      const a = [p0[0] - sd[0] * w, p0[1], p0[2] - sd[2] * w];
      const b = [p0[0] + sd[0] * w, p0[1], p0[2] + sd[2] * w];
      const c2 = [p1[0] + sd[0] * w, p1[1], p1[2] + sd[2] * w];
      const d2 = [p1[0] - sd[0] * w, p1[1], p1[2] - sd[2] * w];
      m.quad(a, b, c2, d2, rachisCol);
    }
    // leaflets
    const leafletSteps = 23;
    for (let k = 2; k <= leafletSteps; k++) {
      const u = k / (leafletSteps + 0.5);
      const base = center(u);
      const prev = center(Math.max(0, u - 0.045));
      const next = center(Math.min(1, u + 0.045));
      const taper = 0.72 * Math.sin(Math.PI * Math.pow(u, 0.68)) * (L / 3.6);
      for (const sw of [-1, 1]) {
        const tipLen = Math.max(0.18, taper) * (0.88 + rnd() * 0.24);
        const tip = [
          base[0] + sd[0] * sw * tipLen + d[0] * tipLen * 0.79,
          base[1] - 0.42 * tipLen - 0.04,
          base[2] + sd[2] * sw * tipLen + d[2] * tipLen * 0.79,
        ];
        const p0 = [prev[0], prev[1], prev[2]];
        const p1 = [next[0], next[1], next[2]];
        const colA = u > 0.72 ? '#6a9a52' : (k % 3 === 0 ? '#3c7a45' : '#4a8a4b');
        const colT = u > 0.72 ? '#8ab56a' : '#5e9a55';
        const n = norm(cross(sub(p1, p0), sub(tip, p0)));
        m.triN(p0, n, colA, p1, n, colA, tip, up, colT);
      }
    }
  }
  return m;
}

// ----------------------------------------------------------------------------
// Model: sun lounger (teak frame + ivory cushion)
// ----------------------------------------------------------------------------
function buildLounger() {
  const m = new Mesh();
  const TEAK = '#9a6b43';
  const TEAK_D = '#7d5535';
  const CUSHION = '#efe7d5';
  // legs
  for (const z of [-0.86, 0.88]) {
    for (const x of [-0.3, 0.3]) m.addBox(x, 0.14, z, 0.07, 0.28, 0.07, TEAK_D);
  }
  // long side rails
  for (const x of [-0.32, 0.32]) m.addBox(x, 0.31, 0.02, 0.07, 0.08, 1.9, TEAK);
  // support slats
  for (const z of [-0.8, -0.4, 0.0, 0.4, 0.8]) m.addBox(0, 0.34, z, 0.62, 0.035, 0.1, TEAK_D);
  // seat cushion
  m.addBox(0, 0.405, 0.36, 0.59, 0.085, 1.22, CUSHION);
  // backrest frame + cushion (tilted)
  const bt = 55 * DEG;
  const backY = 0.75, backZ = -0.54;
  m.addBox(0, backY, backZ, 0.66, 0.055, 0.86, TEAK, bt);
  const nY = Math.cos(bt) * 0.06, nZ = Math.sin(bt) * 0.06;
  m.addBox(0, backY + nY, backZ + nZ, 0.59, 0.075, 0.8, CUSHION, bt);
  // headrest section
  m.addBox(0, backY + 0.21 + nY, backZ - 0.14 + nZ, 0.52, 0.085, 0.26, '#e6dcc6', bt + 8 * DEG);
  // armrest bar near back
  for (const x of [-0.33, 0.33]) m.addBox(x, 0.46, -0.34, 0.05, 0.05, 0.44, TEAK_D);
  // towel roll at the top of the backrest
  const topY = backY + 0.43 * Math.sin(bt) + 0.12;
  const topZ = backZ - 0.43 * Math.cos(bt);
  m.addCyl(0.1, topY, topZ, 0.075, 0.075, 0.46, 8, '#2f5560', { rz: Math.PI / 2 });
  return m;
}

// ----------------------------------------------------------------------------
// Model: pool umbrella
// ----------------------------------------------------------------------------
function buildUmbrella() {
  const m = new Mesh();
  // base
  m.addCyl(0, 0.04, 0, 0.3, 0.24, 0.08, 10, '#494c4d');
  // pole
  m.addCyl(0, 1.18, 0, 0.036, 0.03, 2.26, 8, '#e8e2d4');
  // canopy: 8 panels, alternating ivory / sand
  const panels = 8;
  const R = 1.78;
  const baseY = 2.02;
  const apex = [0, 2.52, 0];
  for (let i = 0; i < panels; i++) {
    const a0 = (i / panels) * Math.PI * 2;
    const a1 = ((i + 1) / panels) * Math.PI * 2;
    const p0 = [Math.cos(a0) * R, baseY, Math.sin(a0) * R];
    const p1 = [Math.cos(a1) * R, baseY, Math.sin(a1) * R];
    const col = i % 2 === 0 ? '#f1e8d5' : '#dcc8a2';
    m.tri(apex, p0, p1, col);
    // valance
    const v0 = [p0[0], baseY - 0.13, p0[2]];
    const v1 = [p1[0], baseY - 0.13, p1[2]];
    m.quad(p0, p1, v1, v0, i % 2 === 0 ? '#e5dbc6' : '#cfbb95');
  }
  // ribs (thin wood strips under canopy)
  for (let i = 0; i < panels; i++) {
    const a = (i / panels) * Math.PI * 2;
    const p0 = [Math.cos(a) * (R - 0.05), baseY - 0.05, Math.sin(a) * (R - 0.05)];
    const p1 = [0, 2.48, 0];
    const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.03, (p0[2] + p1[2]) / 2];
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.asin(dy / len);
    m.addBox(mid[0], mid[1], mid[2], 0.035, 0.035, len, '#7d5535', pitch, yaw, 0);
  }
  // finial
  m.addSphere(0, 2.56, 0, 0.07, '#c9ae6c', 8, 6);
  return m;
}

// ----------------------------------------------------------------------------
// Model: dining / terrace chair (teak + ivory pad)
// ----------------------------------------------------------------------------
function buildChair() {
  const m = new Mesh();
  const TEAK = '#9a6b43';
  const TEAK_D = '#7b5434';
  const PAD = '#efe7d5';
  // legs
  for (const z of [-0.2, 0.2]) {
    for (const x of [-0.2, 0.2]) m.addBox(x, 0.23, z, 0.045, 0.46, 0.045, TEAK);
  }
  // seat frame + pad
  m.addBox(0, 0.455, 0, 0.48, 0.045, 0.48, TEAK);
  m.addBox(0, 0.495, 0.01, 0.44, 0.045, 0.42, PAD);
  // back posts
  for (const x of [-0.21, 0.21]) m.addBox(x, 0.71, -0.215, 0.045, 0.56, 0.045, TEAK_D);
  // back slats
  for (const y of [0.72, 0.89]) m.addBox(0, y, -0.22, 0.44, 0.085, 0.03, TEAK);
  // stretchers
  m.addBox(0, 0.16, 0.2, 0.4, 0.035, 0.035, TEAK_D);
  m.addBox(0, 0.16, -0.2, 0.4, 0.035, 0.035, TEAK_D);
  return m;
}

// ----------------------------------------------------------------------------
// GLB 2.0 writer (single mesh, POSITION / NORMAL / COLOR_0 / indices)
// ----------------------------------------------------------------------------
function pad4(n) { return (n + 3) & ~3; }

function writeGLB(filename, mesh, name) {
  const positions = new Float32Array(mesh.pos);
  const normals = new Float32Array(mesh.nrm);
  const colors = new Float32Array(mesh.col);
  const use32 = mesh.pos.length / 3 > 65535;
  const indices = use32 ? new Uint32Array(mesh.idx) : new Uint16Array(mesh.idx);

  const chunks = [];
  let offset = 0;
  const views = [];
  const addView = (typed, target) => {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const start = offset;
    chunks.push(bytes);
    offset += bytes.length;
    const padLen = pad4(offset) - offset;
    if (padLen) {
      chunks.push(Buffer.alloc(padLen));
      offset += padLen;
    }
    views.push({ buffer: 0, byteOffset: start, byteLength: bytes.length, ...(target ? { target } : {}) });
  };
  addView(positions, 34962);
  addView(normals, 34962);
  addView(colors, 34962);
  addView(indices, 34963);
  const bin = Buffer.concat(chunks);

  // POSITION min/max
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]); maxZ = Math.max(maxZ, positions[i + 2]);
  }
  const vcount = positions.length / 3;
  const gltf = {
    asset: { version: '2.0', generator: 'Algorithm Haven Resort tools/build-models.js' },
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{
      name,
      primitives: [{
        attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
        indices: 3,
        material: 0,
        mode: 4,
      }],
    }],
    materials: [{
      name: `${name}_vertex_color`,
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.82 },
      doubleSided: true,
      emissiveFactor: [0, 0, 0],
    }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vcount, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      { bufferView: 1, componentType: 5126, count: vcount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vcount, type: 'VEC3' },
      { bufferView: 3, componentType: use32 ? 5125 : 5123, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const binPad = pad4(bin.length) - bin.length;
  const binBuf = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin;

  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
  const filePath = path.join(OUT, filename);
  fs.writeFileSync(filePath, out);
  console.log(`${filename}: ${vcount} verts, ${indices.length / 3} tris, ${(out.length / 1024).toFixed(1)} KB`);
}

const models = [
  ['palm.glb', buildPalm, 'CoconutPalm'],
  ['lounger.glb', buildLounger, 'SunLounger'],
  ['umbrella.glb', buildUmbrella, 'PoolUmbrella'],
  ['chair.glb', buildChair, 'TerraceChair'],
];
for (const [file, fn, name] of models) writeGLB(file, fn(), name);
