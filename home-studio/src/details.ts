import * as T from 'three';
import type { Layout } from './plan';

type Style = 'warm' | 'cool' | 'wood';
type MatKind = 'soffit' | 'trim' | 'wood' | 'back' | 'struct' | 'led' | 'down';
type Seg = [number, number, number, number];
type Interval = [number, number];
type NoiseFn = (u: number, v: number) => number;

interface RoomLike {
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  material: string;
}

interface DetailSpec {
  ceiling: boolean;
  trim: boolean;
  slats: boolean;
  cove: boolean;
  beam: boolean;
  column: boolean;
  style: Style;
}

interface Side {
  axis: 'x' | 'z';
  fixed: number;
  inward: number;
  span: Interval;
}

interface Palette {
  soffit: string;
  trim: string;
  woodKind: string;
  back: string;
  structKind: string;
  led: string;
  down: string;
}

const CEIL = 2.8;
const RING_BOTTOM = 2.72;
const GAP = 0.03;
const RING_W = 0.4;
const TILE = 3.6;
const TEXTURE_SIZE = 512;
const EPS = 1e-4;

const PALETTES: Record<Style, Palette> = {
  warm: { soffit: '#f3efe8', trim: '#ffffff', woodKind: 'oak', back: '#3f2d1c', structKind: 'oak', led: '#ffb366', down: '#fff3df' },
  cool: { soffit: '#edeff2', trim: '#fbfcfd', woodKind: 'walnut', back: '#241a12', structKind: 'cement', led: '#ffd9a6', down: '#ffffff' },
  wood: { soffit: '#d9ba8c', trim: '#e8cfa4', woodKind: 'walnut', back: '#2f2014', structKind: 'walnut', led: '#ffc071', down: '#fff0d9' },
};

const SEEDS: Record<string, number> = {
  oak: 1337,
  walnut: 4242,
  stone: 777,
  tile: 99,
  cement: 555,
  patio: 313,
};

function eq(a: number, b: number): boolean {
  return Math.abs(a - b) < EPS;
}

// Merges many boxes/discs into one BufferGeometry per material (few draw calls).
class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  private v = 0;

  private quad(p: number[][], n: [number, number, number], uvs: number[][]): void {
    const base = this.v;
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.v += 4;
  }

  addBox(cx: number, cy: number, cz: number, w: number, h: number, d: number): void {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy - h / 2, y1 = cy + h / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const ux = w / TILE, uy = h / TILE, uz = d / TILE;
    this.quad([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], [[0, 0], [uz, 0], [uz, uy], [0, uy]]);
    this.quad([[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [-1, 0, 0], [[0, 0], [uz, 0], [uz, uy], [0, uy]]);
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[0, 0], [ux, 0], [ux, uz], [0, uz]]);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[0, 0], [ux, 0], [ux, uz], [0, uz]]);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[0, 0], [ux, 0], [ux, uy], [0, uy]]);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[0, 0], [ux, 0], [ux, uy], [0, uy]]);
  }

  addDisc(cx: number, cy: number, cz: number, r: number, nx: number, ny: number, nz: number, segs = 12): void {
    let nxl = nx, nyl = ny, nzl = nz;
    let l = Math.hypot(nxl, nyl, nzl) || 1;
    nxl /= l; nyl /= l; nzl /= l;
    let rx = 0, ry = 1, rz = 0;
    if (Math.abs(nyl) > 0.9) { rx = 1; ry = 0; rz = 0; }
    let t1x = nyl * rz - nzl * ry;
    let t1y = nzl * rx - nxl * rz;
    let t1z = nxl * ry - nyl * rx;
    l = Math.hypot(t1x, t1y, t1z) || 1;
    t1x /= l; t1y /= l; t1z /= l;
    const t2x = nyl * t1z - nzl * t1y;
    const t2y = nzl * t1x - nxl * t1z;
    const t2z = nxl * t1y - nyl * t1x;
    const base = this.v;
    this.pos.push(cx, cy, cz); this.nor.push(nxl, nyl, nzl); this.uv.push(0.5, 0.5);
    this.v += 1;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      this.pos.push(cx + r * (ca * t1x + sa * t2x), cy + r * (ca * t1y + sa * t2y), cz + r * (ca * t1z + sa * t2z));
      this.nor.push(nxl, nyl, nzl);
      this.uv.push(0.5 + 0.5 * ca, 0.5 + 0.5 * sa);
      this.v += 1;
    }
    for (let i = 0; i < segs; i++) {
      this.idx.push(base, base + 1 + i, base + 1 + ((i + 1) % segs));
    }
  }

  build(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

function boxX(b: Builder, a0: number, a1: number, cy: number, h: number, zlo: number, zhi: number): void {
  if (a1 <= a0 || h <= 0 || zhi <= zlo) return;
  b.addBox((a0 + a1) / 2, cy, (zlo + zhi) / 2, a1 - a0, h, zhi - zlo);
}

function boxZ(b: Builder, a0: number, a1: number, cy: number, h: number, xlo: number, xhi: number): void {
  if (a1 <= a0 || h <= 0 || xhi <= xlo) return;
  b.addBox((xlo + xhi) / 2, cy, (a0 + a1) / 2, xhi - xlo, h, a1 - a0);
}

// A wall-following box: t0..t1 along the wall, y0..y1 height, `depth` protruding into the room.
function addWallBox(b: Builder, side: Side, t0: number, t1: number, y0: number, y1: number, depth: number): void {
  if (t1 <= t0 || y1 <= y0 || depth <= 0) return;
  const tc = (t0 + t1) / 2, cy = (y0 + y1) / 2, h = y1 - y0;
  const fc = side.fixed + side.inward * depth / 2;
  if (side.axis === 'x') b.addBox(tc, cy, fc, t1 - t0, h, depth);
  else b.addBox(fc, cy, tc, depth, h, t1 - t0);
}

function placeAlong(b: Builder, a: number, c: number, step: number, fn: (t: number) => void): void {
  if (c <= a) return;
  const n = Math.max(1, Math.round((c - a) / step));
  for (let i = 0; i < n; i++) fn(a + (i + 0.5) * (c - a) / n);
}

function computeSides(x0: number, z0: number, x1: number, z1: number): Side[] {
  return [
    { axis: 'x', fixed: z0, inward: 1, span: [x0, x1] },
    { axis: 'x', fixed: z1, inward: -1, span: [x0, x1] },
    { axis: 'z', fixed: x0, inward: 1, span: [z0, z1] },
    { axis: 'z', fixed: x1, inward: -1, span: [z0, z1] },
  ];
}

function sideOpenings(side: Side, windows: Seg[], doors: Seg[]): Interval[] {
  const lo = side.span[0], hi = side.span[1];
  const out: Interval[] = [];
  const push = (seg: Seg): void => {
    const [ax, az, bx, bz] = seg;
    let fixed: number, a: number, b: number;
    if (eq(ax, bx)) { fixed = ax; a = Math.min(az, bz); b = Math.max(az, bz); }
    else if (eq(az, bz)) { fixed = az; a = Math.min(ax, bx); b = Math.max(ax, bx); }
    else return;
    if (!eq(fixed, side.fixed)) return;
    const s = Math.max(a, lo), e = Math.min(b, hi);
    if (e - s > EPS) out.push([s, e]);
  };
  for (const w of windows) push(w);
  for (const d of doors) push(d);
  return out;
}

// Complete wall runs without any window/door (used for wainscot placement).
function freeIntervals(side: Side, windows: Seg[], doors: Seg[]): Interval[] {
  const lo = side.span[0], hi = side.span[1];
  const opens = sideOpenings(side, windows, doors).sort((p, q) => p[0] - q[0]);
  const merged: Interval[] = [];
  for (const o of opens) {
    const last = merged[merged.length - 1];
    if (last && o[0] <= last[1] + EPS) last[1] = Math.max(last[1], o[1]);
    else merged.push([o[0], o[1]]);
  }
  const free: Interval[] = [];
  let cur = lo;
  for (const iv of merged) {
    if (iv[0] - cur > EPS) free.push([cur, iv[0]]);
    if (iv[1] > cur) cur = iv[1];
    if (cur >= hi - EPS) break;
  }
  if (hi - cur > EPS) free.push([cur, hi]);
  return free;
}

// Four-side floating thin ceiling ring; the open centre keeps the original ceiling light clear.
function addRing(x0: number, z0: number, x1: number, z1: number, b: Builder): void {
  const cy = (CEIL + RING_BOTTOM) / 2, h = CEIL - RING_BOTTOM;
  boxX(b, x0, x1, cy, h, z0 + GAP, z0 + GAP + RING_W);
  boxX(b, x0, x1, cy, h, z1 - GAP - RING_W, z1 - GAP);
  boxZ(b, z0 + GAP + RING_W, z1 - GAP - RING_W, cy, h, x0 + GAP, x0 + GAP + RING_W);
  boxZ(b, z0 + GAP + RING_W, z1 - GAP - RING_W, cy, h, x1 - GAP - RING_W, x1 - GAP);
}

// Recessed downlights (emissive discs) along the soffit bottom.
function addDownlights(x0: number, z0: number, x1: number, z1: number, b: Builder): void {
  const y = RING_BOTTOM - 0.004;
  const r = 0.035, step = 0.85;
  placeAlong(b, x0 + 0.3, x1 - 0.3, step, (t) => b.addDisc(t, y, z0 + GAP + RING_W / 2, r, 0, -1, 0));
  placeAlong(b, x0 + 0.3, x1 - 0.3, step, (t) => b.addDisc(t, y, z1 - GAP - RING_W / 2, r, 0, -1, 0));
  placeAlong(b, z0 + GAP + RING_W + 0.2, z1 - GAP - RING_W - 0.2, step, (t) => b.addDisc(x0 + GAP + RING_W / 2, y, t, r, 0, -1, 0));
  placeAlong(b, z0 + GAP + RING_W + 0.2, z1 - GAP - RING_W - 0.2, step, (t) => b.addDisc(x1 - GAP - RING_W / 2, y, t, r, 0, -1, 0));
}

// Light trough: hidden warm linear LED strip tucked under the ring's inner rim.
function addCove(x0: number, z0: number, x1: number, z1: number, b: Builder): void {
  const y0 = RING_BOTTOM + 0.012, y1 = RING_BOTTOM + 0.024;
  const cy = (y0 + y1) / 2, h = y1 - y0, D = 0.025;
  const nz = z0 + GAP + RING_W, sz = z1 - GAP - RING_W;
  const wx = x0 + GAP + RING_W, ex = x1 - GAP - RING_W;
  boxX(b, x0, x1, cy, h, nz - D, nz);
  boxX(b, x0, x1, cy, h, sz, sz + D);
  boxZ(b, nz, sz, cy, h, wx - D, wx);
  boxZ(b, nz, sz, cy, h, ex, ex + D);
}

// Plaster crown line hugging the wall-ceiling junction.
function addTrim(sides: Side[], face: number, b: Builder): void {
  for (const s of sides) {
    const s2: Side = { axis: s.axis, fixed: s.fixed, inward: s.inward * face, span: s.span };
    addWallBox(b, s2, s.span[0], s.span[1], 2.748, CEIL - 0.004, 0.022);
    addWallBox(b, s2, s.span[0], s.span[1], 2.722, 2.748, 0.012);
  }
}

function addSlats(b: Builder, side: Side, t0: number, t1: number, y0: number, y1: number): void {
  const slatW = 0.055, gap = 0.05, depth = 0.03;
  const s0 = t0 + 0.05, s1 = t1 - 0.05;
  let s = s0;
  while (s + slatW <= s1 + EPS) {
    addWallBox(b, side, s, s + slatW, y0, y1, depth);
    s += slatW + gap;
  }
}

// Wood slat wainscot on the longest clear wall run, with real gaps, layering and top/bottom trim.
function addWainscot(sides: Side[], windows: Seg[], doors: Seg[], face: number, style: Style, getB: (k: string) => Builder): void {
  let best: { side: Side; iv: Interval } | null = null;
  for (const s of sides) {
    for (const iv of freeIntervals(s, windows, doors)) {
      const len = iv[1] - iv[0];
      if (len < 1.2) continue;
      if (!best || len > best.iv[1] - best.iv[0]) best = { side: s, iv };
    }
  }
  if (!best) return;
  const side: Side = { axis: best.side.axis, fixed: best.side.fixed, inward: best.side.inward * face, span: best.side.span };
  const [t0, t1] = best.iv;
  const wood = getB(`wood:${style}`);
  const back = getB(`back:${style}`);
  addWallBox(back, side, t0, t1, 0.02, 1.0, 0.012); // recessed dark backing panel
  addWallBox(wood, side, t0, t1, 0.0, 0.12, 0.022); // bottom skirting
  addWallBox(wood, side, t0, t1, 0.91, 1.0, 0.044); // top rail (cap)
  addWallBox(wood, side, t0, t1, 0.47, 0.53, 0.034); // mid rail (layering)
  addSlats(wood, side, t0, t1, 0.1, 0.5);
  addSlats(wood, side, t0, t1, 0.5, 0.92);
}

function beamPositions(len: number): number[] {
  if (len >= 1.5) return [len * 0.3, len * 0.7]; // offset from centre so the ceiling light stays clear
  return [];
}

function addBeams(x0: number, z0: number, x1: number, z1: number, b: Builder): void {
  const w = x1 - x0, d = z1 - z0;
  const bh = 0.22, bw = 0.18;
  const cy = CEIL - bh / 2;
  if (w >= d) {
    for (const zz of beamPositions(d)) boxX(b, x0, x1, cy, bh, z0 + zz - bw / 2, z0 + zz + bw / 2);
  } else {
    for (const xx of beamPositions(w)) boxZ(b, z0, z1, cy, bh, x0 + xx - bw / 2, x0 + xx + bw / 2);
  }
}

function addColumns(x0: number, z0: number, x1: number, z1: number, b: Builder): void {
  const w = x1 - x0, d = z1 - z0;
  if (w < 1.0 || d < 1.0) return;
  const cs = 0.16, inset = 0.42, cy = CEIL / 2;
  b.addBox(x0 + inset, cy, z0 + inset, cs, CEIL, cs);
  b.addBox(x1 - inset, cy, z1 - inset, cs, CEIL, cs);
}

function buildRoom(room: RoomLike, spec: DetailSpec, windows: Seg[], doors: Seg[], face: number, getB: (k: string) => Builder): void {
  const x0 = room.x, z0 = room.z, x1 = room.x + room.w, z1 = room.z + room.d;
  if (x1 <= x0 || z1 <= z0) return;
  const style: Style = spec.style || 'warm';
  const key = (k: MatKind): string => `${k}:${style}`;
  const sides = computeSides(x0, z0, x1, z1);
  if (spec.ceiling) {
    addRing(x0, z0, x1, z1, getB(key('soffit')));
    addDownlights(x0, z0, x1, z1, getB(key('down')));
  }
  if (spec.cove) addCove(x0, z0, x1, z1, getB(key('led')));
  if (spec.trim) addTrim(sides, face, getB(key('trim')));
  if (spec.slats) addWainscot(sides, windows, doors, face, style, getB);
  if (spec.beam) addBeams(x0, z0, x1, z1, getB(key('struct')));
  if (spec.column) addColumns(x0, z0, x1, z1, getB(key('struct')));
}

function makeMaterial(key: string, getTex: (kind: string) => T.CanvasTexture): T.MeshStandardMaterial {
  const idx = key.indexOf(':');
  const kind = key.slice(0, idx) as MatKind;
  const style = key.slice(idx + 1) as Style;
  const p = PALETTES[style];
  const m = new T.MeshStandardMaterial();
  m.side = T.DoubleSide;
  switch (kind) {
    case 'soffit': m.color.set(p.soffit); m.roughness = 0.92; m.metalness = 0.02; break;
    case 'trim': m.color.set(p.trim); m.roughness = 0.85; m.metalness = 0.0; break;
    case 'wood': m.map = getTex(p.woodKind); m.color.set(0xffffff); m.roughness = 0.55; m.metalness = 0.05; break;
    case 'back': m.color.set(p.back); m.roughness = 0.95; m.metalness = 0.0; break;
    case 'struct': m.map = getTex(p.structKind); m.color.set(0xffffff); m.roughness = 0.68; m.metalness = 0.05; break;
    case 'led': m.color.set(p.led); m.emissive.set(p.led); m.emissiveIntensity = 2.6; m.roughness = 1; m.metalness = 0; m.toneMapped = false; break;
    case 'down': m.color.set(p.down); m.emissive.set(p.down); m.emissiveIntensity = 2.1; m.roughness = 1; m.metalness = 0; m.toneMapped = false; break;
  }
  return m;
}

export function addDetails(root: T.Group, layout: Layout, inside: boolean): void {
  if (!layout.rooms || layout.rooms.length === 0) return;
  const details = (layout.design?.details ?? {}) as unknown as Record<string, DetailSpec>;
  const texCache = new Map<string, T.CanvasTexture>();
  const matCache = new Map<string, T.MeshStandardMaterial>();
  const builders = new Map<string, Builder>();
  const getTex = (kind: string): T.CanvasTexture => {
    let t = texCache.get(kind);
    if (!t) { t = surfaceTexture(kind); texCache.set(kind, t); }
    return t;
  };
  const getMat = (key: string): T.MeshStandardMaterial => {
    let m = matCache.get(key);
    if (!m) { m = makeMaterial(key, getTex); matCache.set(key, m); }
    return m;
  };
  const getB = (key: string): Builder => {
    let b = builders.get(key);
    if (!b) { b = new Builder(); builders.set(key, b); }
    return b;
  };
  const face = inside ? 1 : -1;
  for (const room of layout.rooms) {
    const spec = details[room.name];
    if (!spec) continue;
    buildRoom(room, spec, layout.windows, layout.doors, face, getB);
  }
  for (const [key, b] of builders) {
    const g = b.build();
    const pos = g.getAttribute('position');
    if (!pos || pos.count === 0) { g.dispose(); continue; }
    root.add(new T.Mesh(g, getMat(key)));
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return (): number => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Periodic (tileable) value noise over the unit square.
function makeNoise2D(cells: number, rng: () => number): NoiseFn {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  return (u: number, v: number): number => {
    const gx = u * cells, gy = v * cells;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    let fx = gx - x0, fy = gy - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const xi0 = ((x0 % cells) + cells) % cells, yi0 = ((y0 % cells) + cells) % cells;
    const xi1 = (xi0 + 1) % cells, yi1 = (yi0 + 1) % cells;
    const i00 = g[yi0 * cells + xi0], i10 = g[yi0 * cells + xi1];
    const i01 = g[yi1 * cells + xi0], i11 = g[yi1 * cells + xi1];
    const a = i00 + (i10 - i00) * fx;
    const b = i01 + (i11 - i01) * fx;
    return a + (b - a) * fy;
  };
}

// Integer scale factors keep the result periodic (seamless).
function fbm(N: NoiseFn, u: number, v: number, oct: number, sx: number, sy: number): number {
  let amp = 1, f = 1, sum = 0, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * N(u * sx * f, v * sy * f);
    norm += amp;
    amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function clamp255(v: number): number { return v < 0 ? 0 : v > 255 ? 255 : v; }

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  return { canvas, ctx };
}

function paintOak(d: Uint8ClampedArray, size: number, N: NoiseFn, rng: () => number): void {
  const planks = 8, ph = size / planks;
  const tone = new Float32Array(planks);
  for (let p = 0; p < planks; p++) tone[p] = (rng() - 0.5) * 0.08;
  for (let y = 0; y < size; y++) {
    const py = y % ph, pi = (y / ph) | 0;
    const hSeam = py < 2 || py > ph - 2;
    const jx = (pi & 1) ? (size >> 1) : 0;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbm(N, u, v, 3, 2, 16);
      const fine = fbm(N, u, v, 2, 8, 64);
      let m = 1 + tone[pi] + (grain - 0.5) * 0.30 + (fine - 0.5) * 0.06;
      const nearJ = Math.abs(x - jx) < 2 || Math.abs(x - jx - size) < 2 || Math.abs(x - jx + size) < 2;
      if (hSeam || nearJ) m *= 0.70;
      const i = (y * size + x) * 4;
      d[i] = clamp255(214 * m);
      d[i + 1] = clamp255(176 * m);
      d[i + 2] = clamp255(132 * m);
      d[i + 3] = 255;
    }
  }
}

function paintWalnut(d: Uint8ClampedArray, size: number, N: NoiseFn, rng: () => number): void {
  const planks = 8, ph = size / planks;
  const tone = new Float32Array(planks);
  for (let p = 0; p < planks; p++) tone[p] = (rng() - 0.5) * 0.07;
  const knots: { x: number; y: number; rx: number; ry: number }[] = [];
  for (let k = 0; k < 6; k++) {
    knots.push({ x: size * (0.12 + rng() * 0.76), y: size * (0.12 + rng() * 0.76), rx: 5 + rng() * 7, ry: 3.5 + rng() * 5 });
  }
  for (let y = 0; y < size; y++) {
    const py = y % ph, pi = (y / ph) | 0;
    const hSeam = py < 2 || py > ph - 2;
    const jx = (pi & 1) ? (size >> 1) : 0;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbm(N, u, v, 3, 2, 16);
      const fine = fbm(N, u, v, 2, 8, 64);
      let m = 1 + tone[pi] + (grain - 0.5) * 0.42 + (fine - 0.5) * 0.07;
      for (const k of knots) {
        const dx = (x - k.x) / k.rx, dy = (y - k.y) / k.ry;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 1.2) {
          const core = 1 - smoothstep(0.0, 0.45, dist);
          const ring = smoothstep(0.35, 0.65, dist) * (1 - smoothstep(0.65, 1.0, dist));
          m *= 1 - core * 0.5 - ring * 0.28;
        }
      }
      const nearJ = Math.abs(x - jx) < 2 || Math.abs(x - jx - size) < 2 || Math.abs(x - jx + size) < 2;
      if (hSeam || nearJ) m *= 0.72;
      const i = (y * size + x) * 4;
      d[i] = clamp255(112 * m);
      d[i + 1] = clamp255(72 * m);
      d[i + 2] = clamp255(46 * m);
      d[i + 3] = 255;
    }
  }
}

function paintStone(d: Uint8ClampedArray, size: number, N: NoiseFn): void {
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = (fbm(N, u, v, 3, 3, 3) - 0.5) * 0.6;
      const n = fbm(N, u + warp, v + warp * 0.9, 4, 4, 4);
      const vein = Math.sin((n - 0.5) * Math.PI * 7 + (fbm(N, u, v, 3, 5, 5) - 0.5) * 5);
      const veinAmt = smoothstep(0.66, 0.98, Math.abs(vein));
      const shade = fbm(N, u, v, 3, 6, 6);
      const m = 1 - (shade - 0.5) * 0.12;
      const i = (y * size + x) * 4;
      d[i] = clamp255(lerp(236, 172, veinAmt * 0.9) * m);
      d[i + 1] = clamp255(lerp(228, 162, veinAmt * 0.9) * m);
      d[i + 2] = clamp255(lerp(214, 150, veinAmt * 0.9) * m);
      d[i + 3] = 255;
    }
  }
}

function paintTile(d: Uint8ClampedArray, size: number, N: NoiseFn, rng: () => number): void {
  const n = 4, ts = size / n;
  const tone = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) tone[i] = (rng() - 0.5) * 0.05;
  for (let y = 0; y < size; y++) {
    const ty = (y / ts) | 0;
    const gY = (y % ts) < 2 || (y % ts) > ts - 2;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const tx = (x / ts) | 0;
      const gX = (x % ts) < 2 || (x % ts) > ts - 2;
      const speck = N((x / size) * 64, v * 64);
      let m = 1 + tone[ty * n + tx] + (speck - 0.5) * 0.10;
      if (gX || gY) m *= 0.78;
      const i = (y * size + x) * 4;
      d[i] = clamp255(212 * m);
      d[i + 1] = clamp255(214 * m);
      d[i + 2] = clamp255(216 * m);
      d[i + 3] = 255;
    }
  }
}

function paintCement(d: Uint8ClampedArray, size: number, N: NoiseFn): void {
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const mottle = fbm(N, u, v, 4, 4, 4);
      const fine = fbm(N, u, v, 3, 24, 24);
      const m = 1 + (mottle - 0.5) * 0.22 + (fine - 0.5) * 0.10;
      const i = (y * size + x) * 4;
      d[i] = clamp255(198 * m);
      d[i + 1] = clamp255(199 * m);
      d[i + 2] = clamp255(200 * m);
      d[i + 3] = 255;
    }
  }
}

function paintPatio(d: Uint8ClampedArray, size: number, N: NoiseFn, rng: () => number): void {
  const planks = 5, ph = size / planks;
  const tone = new Float32Array(planks);
  for (let p = 0; p < planks; p++) tone[p] = (rng() - 0.5) * 0.06;
  const knots: { x: number; y: number; rx: number; ry: number }[] = [];
  for (let k = 0; k < 3; k++) {
    knots.push({ x: size * (0.15 + rng() * 0.7), y: size * (0.15 + rng() * 0.7), rx: 4 + rng() * 5, ry: 3 + rng() * 4 });
  }
  for (let y = 0; y < size; y++) {
    const py = y % ph, pi = (y / ph) | 0;
    const hGap = py < 3 || py > ph - 3;
    const jx = (pi & 1) ? (size >> 1) : 0;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbm(N, u, v, 3, 2, 20);
      const fine = fbm(N, u, v, 2, 8, 80);
      let m = 1 + tone[pi] + (grain - 0.5) * 0.30 + (fine - 0.5) * 0.06;
      for (const k of knots) {
        const dx = (x - k.x) / k.rx, dy = (y - k.y) / k.ry;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 1.2) m *= 1 - (1 - smoothstep(0.0, 0.4, dist)) * 0.4;
      }
      const nearJ = Math.abs(x - jx) < 2 || Math.abs(x - jx - size) < 2 || Math.abs(x - jx + size) < 2;
      if (hGap || nearJ) m *= 0.58;
      const i = (y * size + x) * 4;
      d[i] = clamp255(150 * m);
      d[i + 1] = clamp255(128 * m);
      d[i + 2] = clamp255(98 * m);
      d[i + 3] = 255;
    }
  }
}

// High-quality seeded seamless procedural textures; one tile covers 3.6 m x 3.6 m.
export function surfaceTexture(kind: string): T.CanvasTexture {
  const size = TEXTURE_SIZE;
  const { canvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(SEEDS[kind] ?? 1);
  const N = makeNoise2D(16, rng);
  switch (kind) {
    case 'oak': paintOak(d, size, N, rng); break;
    case 'walnut': paintWalnut(d, size, N, rng); break;
    case 'stone': paintStone(d, size, N); break;
    case 'tile': paintTile(d, size, N, rng); break;
    case 'cement': paintCement(d, size, N); break;
    case 'patio': paintPatio(d, size, N, rng); break;
    default: paintCement(d, size, N); break;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}
