/** Shared parts for building a rider: bone numbers, the map of the print atlas, skinned tubes, patches and hanging strands. */
import { Color, Euler, Matrix4, SphereGeometry, Vector3 } from 'three';
import { TAU, V, clamp, lerp, smooth } from '../core/math';
import { Build, type Skin } from './mesh';

export const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16, fingL: 17, tipL: 18, fingR: 19, tipR: 20 } as const;
export const SH = 0.185, HIP = 0.098, BASE = 21;
/** Bones a ring follows: first, second, and how much of the second. */
export type Bones = [number, number, number];
export type P3 = readonly [number, number, number];

// ---------------------------------------------------------------------------------------------- atlas
export const ATLAS = 2048, PAD = 6;
export interface Rect { x: number; y: number; w: number; h: number }
/** Where each part of the outfit is painted. The very first pixels stay clear: anything unprinted points there. */
export const R = {
  top: { x: 0, y: 16, w: 1024, h: 624 }, coat: { x: 1024, y: 0, w: 1024, h: 640 },
  sleeve: { x: 0, y: 640, w: 512, h: 704 }, legL: { x: 512, y: 640, w: 384, h: 704 }, legR: { x: 896, y: 640, w: 384, h: 704 }, hat: { x: 1280, y: 640, w: 768, h: 384 }, shoe: { x: 1280, y: 1024, w: 384, h: 320 }, badge: { x: 1664, y: 1024, w: 384, h: 320 },
  head: { x: 0, y: 1344, w: 1024, h: 704 }, cape: { x: 1024, y: 1344, w: 704, h: 704 }, line: { x: 1728, y: 1344, w: 320, h: 704 },
} satisfies Record<string, Rect>;
export const mapTo = (b: Build, i: number, r: Rect, s: number, t: number) => b.map(i, (r.x + PAD + clamp(s, 0, 1) * (r.w - 2 * PAD)) / ATLAS, (r.y + PAD + clamp(t, 0, 1) * (r.h - 2 * PAD)) / ATLAS);

// ---------------------------------------------------------------------------------------------- shapes
export type Table = readonly (readonly [number, number, number, number?])[];
/** Look up radii [rx, rz, centre z] at a height, from a table listed top to bottom. */
export const lut = (t: Table, y: number): [number, number, number] => {
  for (let i = 0; i < t.length - 1; i++) if (y <= t[i][0] && y >= t[i + 1][0]) { const k = (t[i][0] - y) / (t[i][0] - t[i + 1][0] || 1); return [lerp(t[i][1], t[i + 1][1], k), lerp(t[i][2], t[i + 1][2], k), lerp(t[i][3] ?? 0, t[i + 1][3] ?? 0, k)]; }
  const e = y > t[0][0] ? t[0] : t[t.length - 1]; return [e[1], e[2], e[3] ?? 0];
};
export interface Ring { y: number; x: number; z: number; rx: number; rz: number; s: Skin; k: number; b: Bones; sq?: number; /** Turned about the z axis, for tubes that bend over sideways. */ roll?: number; /** Height to use for the print, where it isn't the ring's own. */ v?: number }
export interface TubeO {
  seg?: number;
  /** Angle that lands in the middle of the print. The seam, or the opening, is opposite. 0 is the rider's left, 90 degrees the front. */
  a0?: number;
  rect?: Rect; y0?: number; y1?: number;
  alt?: Skin; dist?: (r: Ring, a: number) => number;
  /** Extra radius: folds, cables, fur. */
  push?: (r: Ring, a: number) => number;
  shade?: (r: Ring, a: number) => number;
  /** Worn open: half the width of the opening, in radians. Gives the cloth a back side in `lining`. */
  gap?: (y: number) => number; lining?: Skin;
  caps?: boolean;
}
/** Skinned tube from rings listed top to bottom. */
export function tube(b: Build, rings: Ring[], o: TubeO = {}) {
  const seg = o.seg ?? 24, a0 = o.a0 ?? 0, v0 = b.count, t0 = b.tris, c = new Color(), c2 = new Color(o.alt?.c ?? 0), y0 = o.y0 ?? rings[0].y, y1 = o.y1 ?? rings[rings.length - 1].y, open = !!o.gap, n = seg + 1, W = open ? n * 2 : n;
  for (const r of rings) {
    const g = o.gap?.(r.y) ?? 0, p = r.sq ?? 1;
    for (let i = 0; i < W; i++) {
      const inner = i >= n, t = inner ? 1 - (i - n) / seg : i / seg, d0 = Math.PI - g - t * (TAU - 2 * g), a = a0 + d0, cs = Math.cos(a), sn = Math.sin(a), d = (o.push?.(r, a) ?? 0) - (inner ? 0.007 : 0), s = inner ? o.lining ?? r.s : r.s;
      const x = (r.rx + d) * Math.sign(cs) * Math.abs(cs) ** p, v = b.vert(r.roll ? r.x + x * Math.cos(r.roll) : r.x + x, r.roll ? r.y + x * Math.sin(r.roll) : r.y, r.z + (r.rz + d) * Math.sign(sn) * Math.abs(sn) ** p, 0, 1, 0, c.set(s.c), s, r.b, o.dist && !inner ? [c2, o.dist(r, a)] : undefined);
      b.shade(v, r.k * (o.shade?.(r, a) ?? 1)); if (o.rect && !inner) mapTo(b, v, o.rect, 0.5 - d0 / TAU, (y0 - (r.v ?? r.y)) / (y0 - y1));
    }
  }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < (open ? W : seg); i++) { const j = (i + 1) % W, p = v0 + k * W; b.tri(p + i, p + W + i, p + j); b.tri(p + j, p + W + i, p + W + j); }
  const last = (rings.length - 1) * W;
  if (open) for (let i = 0; i < seg; i++) { const q = W - 1 - i; b.tri(v0 + i, v0 + i + 1, v0 + q); b.tri(v0 + i + 1, v0 + q - 1, v0 + q); b.tri(v0 + last + i, v0 + last + q, v0 + last + i + 1); b.tri(v0 + last + i + 1, v0 + last + q, v0 + last + q - 1); }
  else if (o.caps !== false) for (const [at, up] of [[0, true], [last, false]] as const) { const r = rings[at / W], m = b.vert(r.x, r.y, r.z, 0, up ? 1 : -1, 0, c.set(r.s.c), r.s, r.b); b.shade(m, 0.5); for (let i = 0; i < seg; i++) { const p = v0 + at + i; if (up) b.tri(m, p, p + 1); else b.tri(m, p + 1, p); } }
  b.smooth(v0, t0);
}
/** A point on a garment at a height and an angle, pushed out by `off`. */
export type Surf = (y: number, a: number, off: number, out: Vector3) => Vector3;
/** Something sewn on: pockets, plackets, lapels. A raised piece of the surface below it, sunk in all round its edge. */
export function patch(b: Build, f: Surf, a0: number, a1: number, y0: number, y1: number, off: number, s: Skin, bone: (y: number) => Bones, o: { n?: number; m?: number; rect?: Rect; box?: [number, number, number, number]; k?: number; skew?: (t: number) => number; trim?: (s: number, t: number) => number } = {}) {
  const n = o.n ?? 8, m = o.m ?? 8, v0 = b.count, t0 = b.tris, c = new Color(s.c), p = V(), e = 0.035, st = (k: number, q: number) => (k === 0 ? 0 : k === q + 2 ? 1 : e + ((k - 1) / q) * (1 - 2 * e));
  for (let j = 0; j <= m + 2; j++) for (let i = 0; i <= n + 2; i++) {
    const u = st(i, n), v = st(j, m), rim = i === 0 || j === 0 || i === n + 2 || j === m + 2, sk = o.skew?.(v) ?? 0, y = lerp(y0, y1, v) + (o.trim?.(u, v) ?? 0); f(y, lerp(a0, a1, u) + sk, rim ? -0.003 : off, p);
    const q = b.vert(p.x, p.y, p.z, 0, 1, 0, c, s, bone(y)); b.shade(q, o.k ?? 1); if (o.rect) { const [x0, x1, z0, z1] = o.box ?? [0, 1, 0, 1]; mapTo(b, q, o.rect, lerp(x0, x1, u), lerp(z0, z1, v)); }
  }
  const W = n + 3, flip = a1 > a0; for (let j = 0; j < m + 2; j++) for (let i = 0; i < n + 2; i++) { const a = v0 + j * W + i, d = a + W; if (flip) { b.tri(a, a + 1, d); b.tri(a + 1, d + 1, d); } else { b.tri(a, d, a + 1); b.tri(a + 1, d, d + 1); } }
  b.smooth(v0, t0);
}
const _e = new Euler();
export const turn = (x: number, y: number, z: number) => new Matrix4().makeRotationFromEuler(_e.set(x, y, z));
/** Ellipsoid, optionally turned. */
export const ell = (b: Build, s: Skin, p: P3, r: P3, rot?: P3, w = 16, h = 12) => b.add(new SphereGeometry(1, w, h), s, (rot ? turn(rot[0], rot[1], rot[2]) : new Matrix4()).multiply(new Matrix4().makeScale(r[0], r[1], r[2])).setPosition(p[0], p[1], p[2]));
/** Where hair starts, as height above the middle of the head for an angle away from the face (0 front, PI back). */
export const hairline = (f: number) => (f < 0.95 ? lerp(0.064, 0.050, f / 0.95) : f < 1.22 ? lerp(0.050, -0.018, smooth(0.95, 1.22, f)) : f < 1.5 ? lerp(-0.018, 0.022, smooth(1.24, 1.5, f)) : f < 1.95 ? lerp(0.022, -0.030, smooth(1.6, 1.95, f)) : lerp(-0.030, -0.086, smooth(1.95, 2.7, f)));
/** Slow wrinkles that stay the same every time. */
export const fold = (y: number, a: number, seed: number) => Math.sin(a * 3 + y * 23 + seed) * 0.4 + Math.sin(a * 5 - y * 37 + seed * 2.3) * 0.3 + Math.sin(a * 2 + y * 61 + seed * 5.1) * 0.3;
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------------------------------------- hanging things
/** A row of extra bones hung from a body bone and moved by `Dangle`. */
export interface Chain { par: number; first: number; n: number; p: Vector3; d: Vector3; len: number; /** 0 hangs like cloth, 1 barely bends. */ stiff: number; r: number }
export class Rig {
  chains: Chain[] = []; count = BASE;
  hang(par: number, p: Vector3, d: Vector3, n: number, len: number, stiff = 0.15, r = 0.02): Chain { const c: Chain = { par, first: this.count, n, p: p.clone(), d: d.clone().normalize(), len, stiff, r }; this.count += n; this.chains.push(c); return c; }
}
/** A tapering tube that follows a chain. `size` gives its half width and half depth from 0 at the root to 1 at the tip; `face` is the way its flat side looks. */
export function strand(b: Build, c: Chain, size: (t: number) => [number, number], s: Skin, o: { face?: Vector3; seg?: number; rows?: number; root?: number; alt?: (t: number) => Skin | undefined; lift?: (t: number) => number; dark?: (t: number) => number } = {}) {
  const seg = o.seg ?? 8, rows = o.rows ?? c.n * 4, v0 = b.count, t0 = b.tris, L = c.n * c.len, col = new Color(), z = (o.face ?? V(0, 0, -1)).clone().addScaledVector(c.d, -(o.face ?? V(0, 0, -1)).dot(c.d)).normalize(), x = V().crossVectors(c.d, z).normalize(), p = V();
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, q = t * L - (o.root ?? 0) * (1 - t), f = Math.max(0, t * L) / c.len, i = Math.min(c.n - 1, Math.floor(f)), u = f - i, [w, h] = size(t), skin = o.alt?.(t) ?? s, bn: Bones = u < 0.5 ? (i ? [c.first + i - 1, c.first + i, 0.5 + u] : [c.par, c.first, smooth(0, 0.5, u)]) : i < c.n - 1 ? [c.first + i, c.first + i + 1, u - 0.5] : [c.first + i, c.first + i, 0];
    for (let j = 0; j < seg; j++) { const a = (j / seg) * TAU; p.copy(c.p).addScaledVector(c.d, q).addScaledVector(x, Math.cos(a) * w).addScaledVector(z, Math.sin(a) * h + (o.lift?.(t) ?? 0)); b.vert(p.x, p.y, p.z, 0, 1, 0, col.set(skin.c), skin, bn); b.shade(b.count - 1, o.dark?.(t) ?? 1); }
  }
  for (let k = 0; k < rows; k++) for (let j = 0; j < seg; j++) { const a = v0 + k * seg + j, e = v0 + k * seg + ((j + 1) % seg); b.tri(a, a + seg, e); b.tri(e, a + seg, e + seg); }
  for (const [k, end] of [[0, false], [rows, true]] as const) { p.copy(c.p).addScaledVector(c.d, end ? L : -(o.root ?? 0)).addScaledVector(z, o.lift?.(end ? 1 : 0) ?? 0); const i = end ? c.first + c.n - 1 : c.par, m = b.vert(p.x, p.y, p.z, 0, 1, 0, col.set((o.alt?.(end ? 1 : 0) ?? s).c), o.alt?.(end ? 1 : 0) ?? s, [i, i, 0]); for (let j = 0; j < seg; j++) { const a = v0 + k * seg + j, e = v0 + k * seg + ((j + 1) % seg); if (end) b.tri(m, e, a); else b.tri(m, a, e); } }
  b.smooth(v0, t0);
}

/** Shaggy tufts over a surface: `f` gives a point and its outward direction for u, v in 0..1. */
export function tufts(b: Build, n: number, f: (u: number, v: number, p: Vector3, out: Vector3) => Bones | null, s: Skin, o: { len: number; w: number; lean?: P3; stand?: number; seed?: number; tone?: number }) {
  const p = V(), out = V(), dir = V(), side = V(), tip = V(), c = new Color(), lean = o.lean ?? [0, -1, 0], stand = o.stand ?? 0.55, z0 = o.seed ?? 0, fz = b.fuzz; s = { ...s, r: Math.max(0.92, s.r ?? 0) }; b.fuzz = 0.6; // glossy tips would mirror the sky
  for (let i = 0; i < n; i++) {
    // golden-ratio scatter: even without looking like a grid
    const u = (i * 0.7548776662 + z0 * 0.13) % 1, v = (i * 0.5698402910 + z0 * 0.37) % 1, bn = f(u, v, p, out); if (!bn) continue; out.normalize();
    const h = hash(i + z0 * 17), h2 = hash(i * 3.3 + z0), L = o.len * (0.65 + 0.7 * h), w = o.w * (0.7 + 0.6 * h2); dir.set(lean[0] + (h - 0.5) * 0.7, lean[1] + (h2 - 0.5) * 0.3, lean[2] + (hash(i * 7.7) - 0.5) * 0.7); dir.addScaledVector(out, -dir.dot(out)).normalize().addScaledVector(out, stand).normalize(); // lies along the surface, lifted by `stand`
    side.crossVectors(dir, out).normalize(); tip.copy(p).addScaledVector(dir, L).addScaledVector(out, -L * 0.12); const k = 1 + (h - 0.5) * (o.tone ?? 0.5), v0 = b.count; p.addScaledVector(out, -0.004);
    const nx = lerp(out.x, dir.x, 0.12), ny = lerp(out.y, dir.y, 0.12) + 0.1, nz = lerp(out.z, dir.z, 0.12), q = (x: number, y: number, z: number, g: number) => b.shade(b.vert(x, y, z, nx, ny, nz, c.set(s.c), s, bn), g * k);
    q(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, 0.62); q(p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, 0.62); q(p.x + dir.x * L * 0.5 + out.x * w * 0.9, p.y + dir.y * L * 0.5 + out.y * w * 0.9, p.z + dir.z * L * 0.5 + out.z * w * 0.9, 1); q(tip.x, tip.y, tip.z, 1.22);
    b.tri(v0, v0 + 1, v0 + 2); b.tri(v0, v0 + 2, v0 + 3); b.tri(v0 + 1, v0 + 3, v0 + 2); b.tri(v0, v0 + 3, v0 + 1);
  }
  b.fuzz = fz;
}
