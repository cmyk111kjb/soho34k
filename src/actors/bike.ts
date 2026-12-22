/**
 * Parts every bike is put together from, and the object that moves them. The line-up itself is in `garage.ts`.
 *
 * Model space: +z forward, +y up, +x to the rider's left, metres. Origin is on the ground midway between the wheels.
 */
import { BoxGeometry, CatmullRomCurve3, Color, ConeGeometry, Group, LineCurve3, Matrix4, Mesh, SphereGeometry, TorusGeometry, Vector3, type Curve, type ShaderMaterial } from 'three';
import { DEG, TAU, V, clamp, lerp } from '../core/math';
import { Build, at, ball, block, loft, pipe, plate, rod, spin, type Skin } from './mesh';

export type V2 = readonly [number, number];
/** A point as [z, y, x]: sideways last, because most of a bike is drawn from the side. */
export type Q = readonly [z: number, y: number, x?: number];

export interface Dims { wb?: number; rr?: number; rf?: number; tr?: number; tf?: number; rake?: number; off?: number; leg?: number; fx?: number; grip?: readonly [number, number, number]; peg?: readonly [number, number, number]; pivot?: V2; give?: V2 }
/** A bike's measurements, worked out from a few of them. */
export interface Geo {
  wb: number; /** Wheel radii and half tyre widths, rear and front. */ rr: number; rf: number; tr: number; tf: number;
  /** Steering angle off vertical, fork legs' distance from the middle, length of the legs, and how far they sit ahead of the steering axis. */
  th: number; fx: number; leg: number; off: number;
  /** How much of the suspension it has, front and back. */ give: V2;
  REAR: Vector3; FRONT: Vector3; HEAD: Vector3; /** Up the steering axis, and straight ahead of it. */ AXIS: Vector3; NOSE: Vector3; GRIP: Vector3; PEG: Vector3; PIVOT: Vector3;
}
export function measure(d: Dims): Geo {
  const { wb = 1.27, rr = 0.33, rf = 0.33, tr = 0.040, tf = 0.038, rake = 25, off = 0.045, leg = 0.64, fx = (d.tf ?? 0.038) + 0.054, grip = [0.335, 1.085, 0.265], peg = [0.128, 0.355, -0.10], pivot = [-0.17, 0.44], give = [1, 1] } = d;
  const th = rake * DEG, AXIS = V(0, Math.cos(th), -Math.sin(th)), NOSE = V(0, Math.sin(th), Math.cos(th)), FRONT = V(0, rf, wb / 2);
  return { wb, rr, rf, tr, tf, th, fx, leg, off, give, REAR: V(0, rr, -wb / 2), FRONT, HEAD: FRONT.clone().addScaledVector(NOSE, -off).addScaledVector(AXIS, leg), AXIS, NOSE, GRIP: V(...grip), PEG: V(...peg), PIVOT: V(0, pivot[1], pivot[0]) };
}

export const RUBBER: Skin = { c: 0x1b1b1d, r: 0.92 }, STEEL: Skin = { c: 0x8d9095, r: 0.35, m: 0.9 }, CHROME: Skin = { c: 0xd8dadd, r: 0.12, m: 0.95 }, DARK: Skin = { c: 0x0f0f12, r: 0.42, m: 0.3 };
/** Do something for the left side, then for the right. */
export const pair = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
const _c = new Color(), rx = (a: number) => new Matrix4().makeRotationX(a);

// ---------------------------------------------------------------------------------------------- drawing
/** Bent tube, on both sides unless told otherwise. */
export const bar = (b: Build, s: Skin, r: number, pts: Q[], o: { one?: boolean; n?: number; t?: number; seg?: number } = {}) => { for (const k of o.one || pts.every((p) => !p[2]) ? [1] : [1, -1]) b.add(pipe(pts.map(([z, y, x = 0]) => V(k * x, y, z)), r, o.seg ?? 10, o.n ?? 26, o.t ?? 0.4), s); };
/** Straight tube, both sides. */
export const strut = (b: Build, s: Skin, r: number, p: Q, q: Q, r1 = r) => { for (const k of p[2] || q[2] ? [1, -1] : [1]) b.add(rod(V(k * (p[2] ?? 0), p[1], p[0]), V(k * (q[2] ?? 0), q[1], q[0]), r, r1, 12), s); };
/** Plate cut from a side view, on both sides when `x` is given. */
export const cut = (b: Build, s: Skin, o: V2[], w: number, x = 0, bevel = 0.004, holes: (readonly [z: number, y: number, r: number])[] = []) => { for (const k of x ? [1, -1] : [1]) b.add(plate(o as [number, number][], w, k * x, Math.min(bevel, w / 2.4), 0.55, holes), s); };
/** Rounded body from sections along z, back to front: z, top, bottom, width, squareness. */
export const shell = (b: Build, s: Skin, sec: (readonly [number, number, number, number, number?])[], seg = 28) => { b.add(loft(sec.map(([z, top, bot, w, sq]) => ({ z, top, bot, w, sq })), seg), s); };
/** Plate drawn from the front, x and y, standing at `c` and leaning back by `tilt`. */
export const face = (b: Build, s: Skin, o: V2[], w: number, c: Vector3, tilt = 0, bevel = 0.003) => { b.add(plate(o.map(([x, y]) => [x, y] as [number, number]), w, 0, Math.min(bevel, w / 2.4)), s, rx(-tilt).multiply(new Matrix4().makeRotationY(-Math.PI / 2)).setPosition(c)); };
export const mirror = (o: V2[]): V2[] => [...o, ...o.slice().reverse().filter((p) => p[0]).map(([x, y]) => [-x, y] as V2)];
/** Thin curved panel with a rim. `f` places a point for u and v, 0..1. */
export function sheet(b: Build, s: Skin, f: (u: number, v: number, out: Vector3) => void, n = 14, m = 10, th = 0.005, back: Skin = s) {
  const v0 = b.count, t0 = b.tris, P: Vector3[] = [], W = n + 1, p = V(), q = V(), e = 1e-3; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const o = V(); f(i / n, j / m, o); P.push(o); }
  const nor = P.map((_, k) => { const i = k % W, j = Math.floor(k / W), u = clamp(i / n, e, 1 - e), v = clamp(j / m, e, 1 - e), a = V(), c = V(); f(u + e, v, p); f(u - e, v, q); a.subVectors(p, q); f(u, v + e, p); f(u, v - e, q); c.subVectors(p, q); return a.cross(c).normalize(); }), N = P.length;
  for (const k of [1, -1]) P.forEach((o, i) => b.vert(o.x + (nor[i].x * k * th) / 2, o.y + (nor[i].y * k * th) / 2, o.z + (nor[i].z * k * th) / 2, 0, 1, 0, _c.set((k > 0 ? s : back).c), k > 0 ? s : back));
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = v0 + j * W + i, c = a + W; b.tri(a, a + 1, c); b.tri(a + 1, c + 1, c); b.tri(a + N, c + N, a + 1 + N); b.tri(a + 1 + N, c + N, c + 1 + N); }
  const edge = (a: number, c: number) => { b.tri(v0 + a, v0 + a + N, v0 + c); b.tri(v0 + c, v0 + a + N, v0 + c + N); }; for (let i = 0; i < n; i++) { edge(i, i + 1); edge(m * W + i + 1, m * W + i); } for (let j = 0; j < m; j++) { edge((j + 1) * W, j * W); edge(j * W + n, (j + 1) * W + n); }
  b.smooth(v0, t0);
}
/** Skin stretched between two edges, each a curve through [z, y, x]; on both sides of the bike. `out` makes it belly outwards. */
export function panel(b: Build, s: Skin, top: Q[], low: Q[], out = 0, o: { th?: number; one?: boolean; n?: number; m?: number; back?: Skin } = {}) {
  const A = thread(top.map(([z, y, x = 0]) => V(x, y, z))), C = thread(low.map(([z, y, x = 0]) => V(x, y, z))), q = V();
  for (const k of o.one ? [1] : [1, -1]) sheet(b, k > 0 ? s : o.back ?? s, (u, v, p) => { A.getPoint(u, p); C.getPoint(u, q); p.lerp(q, v); p.x = (p.x + out * Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * v)) * k; }, o.n ?? 16, o.m ?? 8, o.th ?? 0.006, k > 0 ? o.back ?? s : s);
}
const thread = (p: Vector3[]): Curve<Vector3> => (p.length > 2 ? new CatmullRomCurve3(p, false, 'catmullrom', 0.5) : new LineCurve3(p[0], p[1]));
/** Long tongue across the bike: mudguards, tails. Points are [z, y, half width, drop at the edges]. */
export function blade(b: Build, s: Skin, pts: (readonly [number, number, number, number])[], th = 0.005, back?: Skin) {
  const C = thread(pts.map(([z, y, w]) => V(w, y, z))), D = thread(pts.map((p) => V(p[3], 0, 0))), q = V();
  sheet(b, s, (u, v, p) => { C.getPoint(u, p); const t = v * 2 - 1, w = p.x, d = D.getPoint(u, q).x; p.set(t * w, p.y - d * Math.abs(t) ** 2.2, p.z); }, 22, 10, th, back);
}
/** Faceted body. Rings along z, back to front, each half an outline from the top round to the bottom as [x, y]. Below edge `low[0]` it takes another colour. */
export function hull(b: Build, s: Skin, rings: (readonly [z: number, ...p: V2[]])[], low?: [number, Skin]) {
  const P = rings.map(([z, ...h]) => [...h, ...h.slice().reverse().filter(([x]) => x > 1e-4).map(([x, y]) => [-x, y] as V2)].map(([x, y]) => V(x, y, z))), n = rings[0].length - 1, N = P[0].length, flat = N === 2 * n, a = V(), c = V();
  const tri = (p: Vector3, q: Vector3, r: Vector3, k: Skin) => { a.subVectors(q, p).cross(c.subVectors(r, p)); if (a.lengthSq() < 1e-14) return; a.normalize(); _c.set(k.c); const i = [p, q, r].map((v) => b.vert(v.x, v.y, v.z, a.x, a.y, a.z, _c, k)); b.tri(i[0], i[1], i[2]); };
  const paint = (i: number) => { const j = i < n - 1 ? i : flat ? (i === n - 1 ? n - 2 : i === N - 1 ? 0 : N - 2 - i) : N - 1 - i; return low && j >= low[0] ? low[1] : s; };
  for (let k = 0; k < P.length - 1; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, A = P[k], C = P[k + 1], t = paint(i); tri(A[i], C[i], A[j], t); tri(A[j], C[i], C[j], t); }
  for (const [R, f] of [[P[0], false], [P[P.length - 1], true]] as const) { const m = V(); for (const p of R) m.addScaledVector(p, 1 / N); for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (f) tri(m, R[j], R[i], s); else tri(m, R[i], R[j], s); } }
}
/** Tube along a curve that gets thinner or thicker on the way: `r` gives the radius from 0 to 1. */
export function taper(b: Build, s: Skin, pts: Q[], r: (t: number) => number, o: { one?: boolean; seg?: number; n?: number; flat?: number } = {}) {
  for (const k of o.one || pts.every((p) => !p[2]) ? [1] : [1, -1]) {
    const C = thread(pts.map(([z, y, x = 0]) => V(k * x, y, z))), n = o.n ?? 28, W = o.seg ?? 12, F = C.computeFrenetFrames(n), v0 = b.count, t0 = b.tris, p = V(); _c.set(s.c);
    for (let i = 0; i <= n; i++) { C.getPointAt(i / n, p); const N = F.normals[i], B = F.binormals[i], q = Math.max(1e-4, r(i / n)); for (let j = 0; j < W; j++) { const a = (j / W) * TAU, x = Math.cos(a) * q, y = Math.sin(a) * q * (o.flat ?? 1); b.vert(p.x + N.x * x + B.x * y, p.y + N.y * x + B.y * y, p.z + N.z * x + B.z * y, 0, 1, 0, _c, s); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < W; j++) { const a = v0 + i * W + j, c = v0 + i * W + ((j + 1) % W); b.tri(a, c, a + W); b.tri(c, c + W, a + W); }
    for (const [i, f] of [[0, 1], [n, 0]]) { C.getPointAt(i / n, p); const m = b.vert(p.x, p.y, p.z, 0, 1, 0, _c, s); for (let j = 0; j < W; j++) { const a = v0 + i * W + j, c = v0 + i * W + ((j + 1) % W); if (f) b.tri(m, c, a); else b.tri(m, a, c); } } b.smooth(v0, t0);
  }
}
/** Egg or ball with its own size in each direction, both sides if it sits off the middle. */
export const blob = (b: Build, s: Skin, [z, y, x = 0]: Q, [a, c, d]: readonly [x: number, y: number, z: number], seg = 26) => { for (const k of x ? [1, -1] : [1]) { const m = new Matrix4().makeScale(a, c, d); const g = new SphereGeometry(1, seg, Math.round(seg * 0.7)); g.applyMatrix4(m); g.computeVertexNormals(); b.add(g, s, at(k * x, y, z)); } };
export function coil(b: Build, s: Skin, p: Vector3, q: Vector3, R: number, r: number, turns: number) { const d = V().subVectors(q, p), z = d.clone().normalize(), x = V(1, 0, 0).addScaledVector(z, -z.x).normalize(), y = V().crossVectors(z, x), n = turns * 9, P = Array.from({ length: n + 1 }, (_, i) => { const a = (i / 9) * TAU; return p.clone().addScaledVector(d, i / n).addScaledVector(x, Math.cos(a) * R).addScaledVector(y, Math.sin(a) * R); }); b.add(pipe(P, r, 6, n * 2), s); }
export const bolt = (b: Build, p: V2, x: number, r = 0.007, s = STEEL) => pair((k) => b.add(rod(V(k * x, p[1], p[0]), V(k * (x + 0.006), p[1], p[0]), r, r * 0.85, 6), s));

// ---------------------------------------------------------------------------------------------- prints
export const PRINT = { w: 1024, h: 512, name: { x: 8, y: 20, w: 640, h: 150 }, num: { x: 664, y: 20, w: 240, h: 240 }, wrap: { x: 8, y: 190, w: 640, h: 300 } } as const;
type Area = 'name' | 'num' | 'wrap';
const STICKER: Skin = { c: 0xffffff, r: 0.4 };
/** A sticker on both sides, reading the right way round on each and lying on whatever has been built there so far. `p` is its middle in the side view, `a` its slope. */
export function decal(b: Build, area: Area, p: V2, w: number, h: number, a = 0) {
  const R = PRINT[area], c = Math.cos(a), n = Math.sin(a), ez = (w * Math.abs(c) + h * Math.abs(n)) / 2, ey = (w * Math.abs(n) + h * Math.abs(c)) / 2, at = b.flank(p[0] - ez, p[0] + ez, p[1] - ey, p[1] + ey), U = 14, T = 5, N = V(), f = b.fuzz; b.fuzz = -1; _c.set(0xffffff);
  pair((k) => { let i0 = -1, last = 0; const pts: [number, number, number, Vector3, number, number][] = []; for (let j = 0; j <= T; j++) for (let i = 0; i <= U; i++) { const u = i / U, v = j / T, du = (u - 0.5) * w, dv = (0.5 - v) * h, z = p[0] - k * du * c - dv * n, y = p[1] - k * du * n + dv * c, x = at(z, y, N); pts.push([x, y, z, N.clone(), u, v]); if (x > 0) last = x; }
    for (const [x, y, z, m, u, v] of pts) { const q = b.vert(k * ((x > 0 ? x : last) + 0.0014), y, z, k * m.x, m.y, m.z, _c, STICKER); if (i0 < 0) i0 = q; b.map(q, (R.x + u * R.w) / PRINT.w, (R.y + v * R.h) / PRINT.h); } for (let j = 0; j < T; j++) for (let i = 0; i < U; i++) { const e = i0 + j * (U + 1) + i, g = e + U + 1; b.tri(e, g, e + 1); b.tri(e + 1, g, g + 1); } });
  b.fuzz = f;
}
/** The same facing forward. */
export function badge(b: Build, area: Area, c: Vector3, w: number, h: number, tilt = 0) {
  const R = PRINT[area], i0 = b.count, m = rx(-tilt).setPosition(c), p = V(), n = V(0, 0, 1).transformDirection(m), f = b.fuzz; b.fuzz = -1; _c.set(0xffffff);
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.set((u - 0.5) * w, (0.5 - v) * h, 0).applyMatrix4(m); const i = b.vert(p.x, p.y, p.z, n.x, n.y, n.z, _c, STICKER); b.map(i, (R.x + u * R.w) / PRINT.w, (R.y + v * R.h) / PRINT.h); } b.tri(i0, i0 + 2, i0 + 1); b.tri(i0, i0 + 3, i0 + 2); b.fuzz = f;
}
/** Print over everything drawn since `from`, seen from the side: `box` is back, front, bottom, top. */
export function wrap(b: Build, from: number, box: readonly [number, number, number, number]) { const R = PRINT.wrap, p = V(); for (let i = from; i < b.count; i++) { b.point(i, p); b.map(i, (R.x + clamp((box[1] - p.z) / (box[1] - box[0]), 0, 1) * R.w) / PRINT.w, (R.y + clamp((box[3] - p.y) / (box[3] - box[2]), 0, 1) * R.h) / PRINT.h); } }

// ---------------------------------------------------------------------------------------------- wheels
export interface WheelO {
  tyre?: Skin; tread?: 'knob' | 'nub' | 'road' | 'chev' | 'none'; rim?: Skin; spoke?: Skin; hub?: Skin; /** Coloured band on the side of the tyre. */ wall?: Skin; /** Light in the rim. */ glow?: Skin; /** Rim radius as part of the whole. */ inner?: number;
  style?: 'wire' | 'mag' | 'swirl' | 'star' | 'disc' | 'wood' | 'bone' | 'rose' | 'fin' | 'saw'; n?: number; /** No chain, no sprocket. */ bare?: boolean; /** Motor in the hub: its radius. */ boss?: number;
}
/** Half the width of a hub. With a chain it has to be wider than the tyre, or the chain would run through it. */
const hubHalf = (w: number, chain: boolean) => Math.max(0.038, chain ? w + 0.004 : w * 0.7);
export function wheel(r: number, w: number, o: WheelO, front: boolean) {
  const b = new Build(), tyre = o.tyre ?? RUBBER, rim = o.rim ?? STEEL, sp = o.spoke ?? DARK, hub = o.hub ?? STEEL, ri = r * (o.inner ?? 0.735) - (w > 0.055 ? (w - 0.055) * 0.9 : 0), h = (r - ri) / 1.62, rc = r - h, n = o.n ?? 5, X = (a: number) => rx(a);
  const T = Array.from({ length: 17 }, (_, i) => { const a = lerp(-2.24, 2.24, i / 16), s = Math.sin(a), c = Math.cos(a); return [rc + h * Math.sign(c) * Math.abs(c) ** 0.86, w * Math.sign(s) * Math.abs(s) ** 0.80] as [number, number]; }); b.add(spin([...T, T[0]], 64), tyre);
  const lug = (a: number, x: number, y: number, bw: number, bh: number, l: number, tilt: number, yaw: number, s: Skin) => b.add(new BoxGeometry(bw, bh, l), s, X(a).multiply(at(x, y, 0)).multiply(new Matrix4().makeRotationZ(-tilt)).multiply(new Matrix4().makeRotationY(yaw))), nub: Skin = { ...tyre, c: tyre.c + (tyre.c < 0x404040 ? 0x080808 : 0) };
  if (o.tread === 'knob' || !o.tread) for (let i = 0; i < 34; i++) for (const k of [1, -1]) { const a = (i / 34) * TAU; lug(a + (i % 2 ? 0.02 : 0), k * w * 0.30, r + 0.002, w * 0.46, 0.017, 0.021, k * 0.10, 0, nub); lug(a + 0.09, k * w * 0.80, r - h * 0.26, w * 0.40, 0.017, 0.023, k * 0.72, 0, nub); }
  else if (o.tread === 'nub') for (let i = 0; i < 46; i++) for (let j = -2; j <= 2; j++) { const t = j / 2.4, a = ((i + (j & 1) * 0.5) / 46) * TAU; lug(a, w * 0.92 * t, r - h * 0.42 * t * t, w * 0.26, 0.010, 0.017, t * 0.85, 0, nub); }
  else if (o.tread === 'road') for (let i = 0; i < 56; i++) for (const k of [1, -1]) lug((i / 56) * TAU + (k > 0 ? 0.05 : 0), k * w * 0.46, r - h * 0.10, w * 0.66, 0.0045, 0.018, k * 0.34, k * 0.55, nub);
  else if (o.tread === 'chev') for (let i = 0; i < 19; i++) for (const k of [1, -1]) lug(((i + (k > 0 ? 0.5 : 0)) / 19) * TAU, k * w * 0.50, r - h * 0.02, w * 1.02, 0.028, 0.022, k * 0.24, k * 0.50, nub);
  if (o.wall) pair((k) => { const q = k * w * 1.022, p: [number, number][] = [[rc + h * 0.22, q * 0.95], [rc + h * 0.22, q * 0.985], [rc - h * 0.10, q], [rc - h * 0.42, q * 0.93], [rc - h * 0.42, q * 0.90], [rc + h * 0.22, q * 0.95]]; b.add(spin(k > 0 ? p : p.reverse(), 64), o.wall!); });
  // rim
  const iw = Math.min(w * 0.62, 0.030); b.add(spin([[ri - 0.014, -iw * 0.80], [ri + 0.004, -iw], [ri + 0.010, -iw], [ri + 0.010, -iw * 0.8], [ri - 0.004, -iw * 0.55], [ri - 0.004, iw * 0.55], [ri + 0.010, iw * 0.8], [ri + 0.010, iw], [ri + 0.004, iw], [ri - 0.014, iw * 0.80], [ri - 0.020, iw * 0.3], [ri - 0.020, -iw * 0.3], [ri - 0.014, -iw * 0.80]], 56), rim);
  if (o.glow) pair((k) => b.add(new TorusGeometry(ri - 0.010, 0.0042, 6, 64), o.glow!, new Matrix4().makeRotationY(Math.PI / 2).setPosition(k * iw * 0.95, 0, 0)));
  const hr = o.boss ?? (front ? 0.028 : 0.036), hw = hubHalf(w, !front && !o.bare); b.add(spin([[0, -hw], [0.021, -hw], [0.024, -hw + 0.010], [hr + 0.012, -hw + 0.012], [hr + 0.012, -hw + 0.018], [hr, -hw + 0.022], [hr, hw - 0.022], [hr + 0.012, hw - 0.018], [hr + 0.012, hw - 0.012], [0.024, hw - 0.010], [0.021, hw], [0, hw]], 28), hub);
  // what holds the rim to the hub
  const st = o.style ?? 'wire', re = ri - 0.012, arm = (out: V2[], wd: number, a: number, s: Skin, x = 0) => b.add(plate(out as [number, number][], wd, x, Math.min(0.004, wd / 2.4)), s, X(a));
  if (st === 'wire') for (let i = 0; i < 32; i++) { const s = i % 2 ? 1 : -1, a = (i / 32) * TAU, lead = (i % 4 < 2 ? 1 : -1) * 0.42; b.add(rod(V(s * (hw - 0.014), Math.cos(a + lead) * (hr + 0.010), Math.sin(a + lead) * (hr + 0.010)), V(s * 0.004, Math.cos(a) * re, Math.sin(a) * re), 0.0021, 0.0021, 4, true), sp); }
  else if (st === 'mag') for (let i = 0; i < n; i++) arm([[-0.024, 0.02], [0.024, 0.02], [0.013, re * 0.62], [0.030, re], [-0.030, re], [-0.013, re * 0.62]], 0.026, (i / n) * TAU, sp);
  else if (st === 'swirl') for (let i = 0; i < n; i++) { const L: V2[] = [], M: V2[] = []; for (let j = 0; j <= 7; j++) { const t = j / 7, q = 0.9 * t ** 1.5, rr = lerp(0.02, re, t), d = lerp(0.020, 0.009, t) + 0.012 * Math.max(0, t - 0.8) * 5 * 0.2; L.push([Math.sin(q) * rr - Math.cos(q) * d, Math.cos(q) * rr + Math.sin(q) * d]); M.unshift([Math.sin(q) * rr + Math.cos(q) * d, Math.cos(q) * rr - Math.sin(q) * d]); } arm([...M.reverse(), ...L.reverse()], 0.024, (i / n) * TAU, sp); }
  else if (st === 'star') for (let i = 0; i < n; i++) arm([[-0.052, 0.050], [0, 0.010], [0.052, 0.050], [0.004, re], [-0.004, re]], 0.020, (i / n) * TAU, sp);
  else if (st === 'disc') { b.add(spin([[0, -0.036], [ri * 0.30, -0.036], [ri * 0.36, -0.028], [ri * 0.94, -0.017], [ri * 0.97, -0.012], [ri * 0.97, 0.012], [ri * 0.94, 0.017], [ri * 0.36, 0.028], [ri * 0.30, 0.036], [0, 0.036]], 52), sp); pair((k) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU; b.add(rod(V(k * 0.018, Math.cos(a) * ri * 0.66, Math.sin(a) * ri * 0.66), V(k * 0.0270, Math.cos(a) * ri * 0.66, Math.sin(a) * ri * 0.66), ri * 0.095, ri * 0.095, 18), rim); } b.add(new TorusGeometry(ri * 0.33, 0.004, 6, 40), hub, new Matrix4().makeRotationY(Math.PI / 2).setPosition(k * 0.034, 0, 0)); }); }
  else if (st === 'wood') for (let i = 0; i < n; i++) { const a = (i / n) * TAU; b.add(rod(V(0, Math.cos(a) * 0.024, Math.sin(a) * 0.024), V(0, Math.cos(a) * re, Math.sin(a) * re), 0.015, 0.0095, 10), sp); }
  else if (st === 'bone') for (let i = 0; i < n; i++) { const a = (i / n) * TAU, m = X(a); b.add(rod(V(0, 0.040, 0), V(0, re - 0.012, 0), 0.0095, 0.0082, 9), sp, m); for (const [y, q] of [[0.044, 0.0125], [re - 0.012, 0.0120]]) for (const e of [1, -1]) b.add(ball(q, 10, 8), sp, X(a).multiply(at(0, y, e * 0.009))); }
  else if (st === 'rose') { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = re * 0.62; b.add(rod(V(0, Math.cos(a) * 0.03, Math.sin(a) * 0.03), V(0, Math.cos(a) * re * 0.42, Math.sin(a) * re * 0.42), 0.0048, 0.0048, 6), sp); const R = q * Math.sin(Math.PI / n) * 1.02; b.add(new TorusGeometry(R, 0.0048, 6, 22), sp, new Matrix4().makeRotationY(Math.PI / 2).setPosition(0, Math.cos(a + Math.PI / n) * q, Math.sin(a + Math.PI / n) * q)); b.add(rod(V(0, Math.cos(a) * q, Math.sin(a) * q), V(0, Math.cos(a) * re, Math.sin(a) * re), 0.0048, 0.0048, 6), sp); } b.add(new TorusGeometry(re * 0.42, 0.0055, 6, 40), sp, new Matrix4().makeRotationY(Math.PI / 2)); }
  else if (st === 'fin') { for (let i = 0; i < n; i++) arm([[-0.002, 0.03], [0.002, 0.03], [0.002, re], [-0.002, re]], 0.046, (i / n) * TAU, sp); b.add(spin([[re * 0.58, -0.027], [re * 0.63, -0.027], [re * 0.63, 0.027], [re * 0.58, 0.027], [re * 0.58, -0.027]], 44), rim); }
  else if (st === 'saw') { const O: V2[] = [], N = 26, R = ri * 1.10; for (let i = 0; i < N; i++) { const a = (i / N) * TAU, e = a + (0.72 / N) * TAU; O.push([Math.sin(a) * R * 0.955, Math.cos(a) * R * 0.955], [Math.sin(e) * R * 1.035, Math.cos(e) * R * 1.035], [Math.sin(e + 0.006) * R * 0.955, Math.cos(e + 0.006) * R * 0.955]); } pair((k) => { b.add(plate(O.slice().reverse() as [number, number][], 0.004, k * (w * 0.80 + 0.006), 0.0012, 0.2), sp); for (let i = 0; i < n; i++) { const a = (i / n) * TAU; b.add(rod(V(k * (w * 0.80 + 0.005), Math.cos(a) * ri * 0.60, Math.sin(a) * ri * 0.60), V(k * (w * 0.80 + 0.0095), Math.cos(a) * ri * 0.60, Math.sin(a) * ri * 0.60), ri * 0.13, ri * 0.13, 20), DARK); } b.add(rod(V(k * (w * 0.80 + 0.004), 0, 0), V(k * (w * 0.80 + 0.012), 0, 0), ri * 0.24, ri * 0.22, 28), hub); }); }
  // brake disc on the right, sprocket on the left of the back wheel
  const dx = hw + 0.004; if (st !== 'saw' && st !== 'disc' && !(o.boss && !front)) { b.add(spin([[0.056, -dx - 0.003], [0.088, -dx - 0.003], [0.088, -dx], [0.056, -dx], [0.056, -dx - 0.003]], 36), STEEL); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(rod(V(-dx - 0.001, Math.cos(a) * 0.02, Math.sin(a) * 0.02), V(-dx - 0.001, Math.cos(a + 0.3) * 0.060, Math.sin(a + 0.3) * 0.060), 0.0042, 0.0042, 5), STEEL); } }
  if (!front && !o.bare) { b.add(spin([[0.044, dx], [0.082, dx], [0.082, dx + 0.0052], [0.044, dx + 0.0052], [0.044, dx]], 40), DARK); for (let i = 0; i < 40; i++) b.add(new BoxGeometry(0.0048, 0.007, 0.006), DARK, X((i / 40) * TAU).multiply(at(dx + 0.0026, 0.0845, 0))); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; b.add(rod(V(dx + 0.0026, Math.cos(a) * 0.02, Math.sin(a) * 0.02), V(dx + 0.0026, Math.cos(a) * 0.050, Math.sin(a) * 0.050), 0.0066, 0.0066, 6), DARK); } }
  b.add(rod(V(0.003, ri - 0.016, 0), V(0.003, ri - 0.042, 0), 0.003), STEEL); // valve, so you can see it turn
  return b.done();
}

// ---------------------------------------------------------------------------------------------- front end
export interface ForkO { kind?: 'usd' | 'slim' | 'rigid' | 'single' | 'girder'; up: Skin; low: Skin; clamp: Skin; ru?: number }
/** Fork legs and clamps. `u` turns with the bars, `l` also slides with the wheel. */
export function forks(u: Build, l: Build, g: Geo, o: ForkO) {
  const p = (k: number, x: number) => g.FRONT.clone().addScaledVector(g.AXIS, k).setX(x), kind = o.kind ?? 'usd', x = g.fx, L = g.leg, yoke = (k: number, h: number, s: Skin, w = 2 * x + 0.060) => { const c = g.HEAD.clone().addScaledVector(g.AXIS, k - L).addScaledVector(g.NOSE, g.off / 2); u.add(block(w, h, g.off + 0.066, 0.006), s, rx(-g.th).setPosition(c)); };
  u.add(rod(g.HEAD.clone().addScaledVector(g.AXIS, -0.085), g.HEAD.clone().addScaledVector(g.AXIS, 0.098), 0.013, 0.013, 14), STEEL);
  if (kind === 'single') {
    const r = 0.036, sx = g.tf + 0.050; yoke(L - 0.080, 0.030, o.clamp, sx * 2 + 0.05); yoke(L + 0.078, 0.030, o.clamp, sx * 2 + 0.05); u.add(rod(p(L - 0.30, sx), p(L + 0.105, sx), r * 0.94, r, 22), o.up); u.add(rod(p(L - 0.31, sx), p(L - 0.27, sx), r * 1.10, r * 1.10, 22), o.clamp); l.add(rod(p(0.03, sx), p(L - 0.27, sx), r * 0.74, r * 0.74, 20), o.low); l.add(rod(p(-0.045, sx), p(0.10, sx), r * 0.92, r * 1.0, 22), o.up); l.add(rod(V(0, g.rf, g.wb / 2), V(sx + 0.040, g.rf, g.wb / 2), 0.019, 0.019, 16), STEEL); return;
  }
  if (kind === 'rigid') { yoke(L - 0.082, 0.026, o.clamp, 2 * x + 0.030); pair((s) => { l.add(rod(p(-0.004, s * x), p(L - 0.080, s * (x - 0.006)), 0.0125, 0.0185, 14), o.up); l.add(block(0.010, 0.046, 0.034, 0.004), o.low, at(s * (x + 0.002), g.rf, g.wb / 2)); l.add(rod(V(s * 0.036, g.rf, g.wb / 2), V(s * (x + 0.020), g.rf, g.wb / 2), 0.010, 0.010, 10), STEEL); }); return; }
  yoke(L - 0.080, 0.026, o.clamp); yoke(L + 0.078, 0.024, o.clamp);
  pair((s) => {
    const X = s * x;
    if (kind === 'usd') { const r = o.ru ?? 0.0265; u.add(rod(p(L - 0.30, X), p(L + 0.098, X), r, r, 20), o.up); u.add(rod(p(L - 0.31, X), p(L - 0.275, X), r * 1.14, r * 1.14, 20), o.clamp); l.add(rod(p(-0.02, X), p(L - 0.28, X), r * 0.82, r * 0.82, 18), o.low); l.add(rod(p(-0.040, X), p(0.055, X), r * 1.05, r * 1.0, 18), o.clamp); }
    else if (kind === 'slim') { u.add(rod(p(0.20, X), p(L + 0.095, X), 0.0165, 0.0165, 16), CHROME); l.add(rod(p(-0.030, X), p(0.335, X), 0.0205, 0.0245, 18), o.low); l.add(rod(p(0.33, X), p(0.352, X), 0.0265, 0.0250, 18), o.up); u.add(rod(p(L - 0.17, X), p(L - 0.05, X), 0.0235, 0.0235, 16), o.up); }
    else { l.add(rod(p(-0.010, X), p(L - 0.070, X * 0.86), 0.0115, 0.0115, 12), o.up); l.add(rod(p(-0.010, X).addScaledVector(g.NOSE, 0.012), p(L - 0.10, X * 0.80).addScaledVector(g.NOSE, 0.066), 0.0090, 0.0090, 12), o.low); u.add(rod(p(L - 0.078, X * 0.86), p(L - 0.105, X * 0.80).addScaledVector(g.NOSE, 0.068), 0.0095, 0.0095, 10), o.clamp); u.add(rod(p(L + 0.070, X * 0.70), p(L + 0.012, X * 0.62).addScaledVector(g.NOSE, 0.070), 0.0095, 0.0095, 10), o.clamp); l.add(ball(0.020, 14, 10), o.clamp, at(X, g.rf, g.wb / 2)); }
    l.add(rod(V(s * 0.034, g.rf, g.wb / 2), V(X + s * 0.030, g.rf, g.wb / 2), 0.0115, 0.0115, 12), STEEL);
  });
  if (kind === 'girder') coil(u, STEEL, p(L - 0.095, 0).addScaledVector(g.NOSE, 0.066), p(L + 0.030, 0).addScaledVector(g.NOSE, 0.066), 0.024, 0.0052, 6);
  if (kind !== 'girder') l.add(block(0.032, 0.060, 0.044, 0.005), o.up, rx(-g.th).setPosition(p(0.080, -x + 0.030).addScaledVector(g.NOSE, -0.052))); // caliper
}
/** Stunt pegs on an axle. */
export const pegs = (b: Build, c: Vector3, x: number, s: Skin = STEEL, len = 0.082) => pair((k) => { b.add(rod(V(k * x, c.y, c.z), V(k * (x + len), c.y, c.z), 0.0175, 0.0175, 16), s); b.add(rod(V(k * (x + len - 0.002), c.y, c.z), V(k * (x + len + 0.004), c.y, c.z), 0.0195, 0.0195, 16), DARK); });

export interface BarO { kind?: 'moto' | 'ape' | 'cruise' | 'flat' | 'bmx'; tube: Skin; grip: Skin; end?: Skin; lever?: Skin | null; pad?: Skin; ribs?: number }
/** Handlebars, grips and levers. */
export function bars(u: Build, g: Geo, o: BarO) {
  const G = g.GRIP, kind = o.kind ?? 'moto', top = g.HEAD.clone().addScaledVector(g.AXIS, 0.092).addScaledVector(g.NOSE, 0.012), i = G.x - 0.085, e = G.x + 0.080;
  const cy = kind === 'ape' || kind === 'bmx' ? top.y + 0.030 : kind === 'cruise' ? top.y + 0.045 : Math.max(top.y + 0.028, G.y - (kind === 'flat' ? 0.012 : 0.055)), cz = kind === 'cruise' ? top.z + 0.035 : kind === 'ape' || kind === 'bmx' ? top.z + 0.004 : lerp(top.z, G.z, 0.5) + 0.010, C = V(0, cy, cz);
  const half: Vector3[] = kind === 'moto' ? [V(0, cy, cz), V(0.055, cy, cz), V(0.120, cy + 0.006, cz + 0.004), V(0.190, G.y - 0.012, G.z + 0.014), V(i, G.y, G.z), V(e, G.y, G.z)] : kind === 'flat' ? [V(0, cy, cz), V(0.10, cy, cz), V(0.17, lerp(cy, G.y, 0.6), lerp(cz, G.z, 0.6)), V(i, G.y, G.z), V(e, G.y, G.z)]
    : kind === 'ape' ? [V(0, cy, cz), V(0.060, cy, cz), V(0.120, cy + 0.045, cz), V(0.165, lerp(cy, G.y, 0.55), lerp(cz, G.z, 0.4)), V(0.205, G.y - 0.022, G.z + 0.016), V(i, G.y, G.z), V(e, G.y, G.z)] : kind === 'bmx' ? [V(0, cy, cz), V(0.050, cy, cz), V(0.105, cy + 0.020, cz), V(0.165, lerp(cy, G.y, 0.70), lerp(cz, G.z, 0.7)), V(0.215, G.y - 0.008, G.z + 0.004), V(i, G.y, G.z), V(e, G.y, G.z)]
    : [V(0, cy, cz), V(0.070, cy + 0.004, cz + 0.010), V(0.160, cy + 0.030, cz + 0.022), V(0.235, G.y - 0.004, G.z + 0.062), V(i + 0.015, G.y + 0.002, G.z + 0.012), V(e, G.y, G.z)];
  u.add(pipe([...half.slice(1).reverse().map((p) => V(-p.x, p.y, p.z)), ...half], 0.0115, 10, 76, 0.35), o.tube);
  pair((s) => { u.add(rod(top.clone().setX(s * 0.030), C.clone().setX(s * 0.030), 0.0115, 0.0115, 12), o.tube); u.add(block(0.026, 0.028, 0.030, 0.004), DARK, at(s * 0.030, cy, cz)); });
  if (kind === 'moto' || kind === 'bmx') { const q = half[kind === 'moto' ? 3 : 3], y = q.y - (kind === 'moto' ? 0.004 : 0), z = q.z; u.add(rod(V(-q.x, y, z), V(q.x, y, z), 0.0068, 0.0068, 10), o.tube); if (o.pad) { u.add(rod(V(-0.085, y, z), V(0.085, y, z), 0.0215, 0.0215, 14), o.pad); u.add(rod(V(-0.032, y, z), V(0.032, y, z), 0.0222, 0.0222, 14), o.end ?? o.pad); } }
  pair((s) => {
    const p = (x: number) => V(s * x, G.y, G.z); u.add(rod(p(i - 0.004), p(e), 0.0165, 0.0165, 14), o.grip); const n = o.ribs ?? 8; for (let k = 0; k < n; k++) u.add(rod(p(i + 0.010 + (k * (e - i - 0.02)) / n), p(i + 0.017 + (k * (e - i - 0.02)) / n), 0.0184, 0.0184, 12), o.grip);
    if (o.end) { u.add(rod(p(i - 0.010), p(i - 0.003), 0.0220, 0.0220, 14), o.end); u.add(rod(p(e - 0.002), p(e + 0.007), 0.0190, 0.0165, 12), o.end); }
    if (o.lever !== null) { u.add(block(0.028, 0.024, 0.028, 0.004), DARK, at(s * (i - 0.028), G.y - 0.002, G.z + 0.006)); u.add(pipe([V(s * (i - 0.030), G.y - 0.004, G.z + 0.024), V(s * (i + 0.012), G.y - 0.012, G.z + 0.050), V(s * (i + 0.075), G.y - 0.016, G.z + 0.046), V(s * (i + 0.125), G.y - 0.014, G.z + 0.032)], 0.0050, 6, 16), o.lever ?? STEEL); }
  });
  u.add(pipe([V(-i + 0.02, G.y - 0.015, G.z + 0.012), V(-0.18, G.y - 0.09, G.z + 0.075), V(-0.09, G.y - 0.22, G.z + 0.13), g.FRONT.clone().addScaledVector(g.AXIS, g.leg - 0.24).setX(-g.fx - 0.010)], 0.0034, 5, 20), DARK); // hose
}
/** Point ahead of the fork, `k` metres up from the lower clamp and `d` in front. */
export const ahead = (g: Geo, k: number, d: number) => g.HEAD.clone().addScaledVector(g.AXIS, k - 0.08).addScaledVector(g.NOSE, g.off + d);
/** Round lamp in a bucket. */
export function lamp(u: Build, c: Vector3, r: number, s: Skin, light: Skin, tilt = 0) { const m = (p: [number, number][]) => { const g = spin(p, 34); g.applyMatrix4(new Matrix4().makeRotationY(-Math.PI / 2)); g.applyMatrix4(rx(tilt)); return g; }; u.add(m([[0, -r * 0.95], [r * 0.45, -r * 0.86], [r * 0.84, -r * 0.45], [r * 0.98, 0], [r * 1.02, r * 0.18], [r * 0.90, r * 0.20], [r * 0.88, r * 0.06], [0, r * 0.06]]), s, at(c.x, c.y, c.z)); u.add(m([[0, r * 0.05], [r * 0.89, r * 0.05], [r * 0.89, r * 0.075], [r * 0.5, r * 0.14], [0, r * 0.17]]), light, at(c.x, c.y, c.z)); }
/** Mudguard round a wheel: angles from straight up, + forward. */
export function fender(b: Build, s: Skin, c: Vector3, R: number, w: number, a0: number, a1: number, o: { drop?: number; th?: number; back?: Skin } = {}) { const dr = o.drop ?? w * 0.55; sheet(b, s, (u, v, p) => { const a = lerp(a0, a1, u), t = v * 2 - 1, r = R - dr * t ** 4 - dr * 0.35 * t * t; p.set(c.x + t * w, c.y + Math.cos(a) * r, c.z + Math.sin(a) * r); }, Math.round(8 + Math.abs(a1 - a0) * 12), 10, o.th ?? 0.005, o.back); }

// ---------------------------------------------------------------------------------------------- back end
export interface ArmO { kind?: 'box' | 'tube' | 'truss'; x?: number; r?: number; /** Where the spring's top end sits; none without. */ shock?: V2; spring?: Skin; /** Small sprocket. */ drive?: V2 | null; belt?: Skin; pegs?: Skin | null }
/** Swingarm, spring, axle and chain. */
export function swing(b: Build, g: Geo, s: Skin, o: ArmO = {}) {
  const x = o.x ?? Math.max(0.064, g.tr + 0.030), P = g.PIVOT, R = g.REAR, kind = o.kind ?? 'box', d = V().subVectors(R, P), n = V(0, d.z, -d.y).normalize(); if (n.y < 0) n.negate(); const q = (t: number, u: number): V2 => [P.z + d.z * t + n.z * u, P.y + d.y * t + n.y * u];
  if (kind === 'box') cut(b, s, [q(-0.05, 0.020), q(-0.05, -0.022), q(0.5, -0.026), q(0.93, -0.020), q(1.06, -0.012), q(1.06, 0.018), q(0.93, 0.024), q(0.45, 0.030)], 0.019, x); else if (kind === 'tube') { bar(b, s, o.r ?? 0.015, [[...q(0, 0), x], [...q(0.5, -0.012), x + 0.004], [...q(1, 0), x]]); } else { strut(b, s, 0.0105, [...q(0, 0.02), x], [...q(1, 0.006), x]); strut(b, s, 0.0105, [...q(0, -0.05), x], [...q(1, -0.006), x]); for (let i = 0; i < 4; i++) strut(b, s, 0.0065, [...q(0.10 + i * 0.2, 0.018 * (1 - i * 0.18)), x], [...q(0.20 + i * 0.2, -0.050 * (0.85 - i * 0.2)), x]); }
  cut(b, STEEL, [q(0.955, 0.024), q(0.955, -0.024), q(1.045, -0.024), q(1.045, 0.024)], 0.010, x + 0.010, 0.003); b.add(rod(V(-x - 0.012, P.y, P.z), V(x + 0.012, P.y, P.z), 0.015), STEEL); b.add(rod(V(-x - 0.020, R.y, R.z), V(x + 0.020, R.y, R.z), 0.0115), STEEL);
  const [cz, cy] = q(0.22, 0); b.add(rod(V(-x, cy, cz), V(x, cy, cz), 0.012), s); if (o.pegs !== null) pegs(b, R, x + 0.016, o.pegs);
  b.add(block(0.030, 0.050, 0.040, 0.004), DARK, at(-x + 0.020, R.y + 0.074, R.z + 0.030));
  if (o.shock) { const s0 = V(0, cy + 0.012, cz), s1 = V(0, o.shock[1], o.shock[0]), v = V().subVectors(s1, s0); b.add(rod(s0, s1, 0.0095, 0.0095, 12), STEEL); b.add(rod(s0.clone().addScaledVector(v, 0.62), s1, 0.0165, 0.0165, 14), DARK); coil(b, o.spring ?? s, s0.clone().addScaledVector(v, 0.10), s0.clone().addScaledVector(v, 0.74), 0.0225, 0.0048, 7); }
  if (o.drive !== null) { const z0 = o.drive ?? [P.z + 0.055, P.y + 0.010], cx = hubHalf(g.tr, true) + 0.0066, a = V(cx, R.y, R.z), c = V(cx, z0[1], z0[0]), v = V().subVectors(c, a), m = V(0, v.z, -v.y).normalize(); if (m.y < 0) m.negate(); for (const k of [1, -1]) { const p = a.clone().addScaledVector(m, 0.086 * k), e = c.clone().addScaledVector(m, 0.032 * k), L = 26; if (o.belt) b.add(rod(p, e, 0.0042, 0.0042, 6), o.belt); else for (let i = 0; i < L; i++) b.add(new BoxGeometry(i % 2 ? 0.0075 : 0.0055, 0.0105, p.distanceTo(e) / L * 1.12), { c: i % 2 ? 0x55585d : 0x2c2d31, r: 0.45, m: 0.7 }, new Matrix4().lookAt(e, p, V(0, 1, 0)).setPosition(p.clone().lerp(e, (i + 0.5) / L))); } b.add(spin([[0, cx - 0.004], [0.030, cx - 0.004], [0.033, cx], [0.030, cx + 0.004], [0, cx + 0.004]], 24), DARK, at(0, z0[1], z0[0])); }
}
/** Round motor lying across the frame. */
export function motor(b: Build, c: V2, r: number, w: number, s: Skin, trim: Skin, fins = 7) { const h = w / 2, m = at(0, c[1], c[0]); b.add(spin([[0, -h], [r * 0.55, -h], [r * 0.80, -h * 0.94], [r * 0.95, -h * 0.80], [r, -h * 0.66], [r, h * 0.66], [r * 0.95, h * 0.80], [r * 0.80, h * 0.94], [r * 0.55, h], [0, h]], 40), s, m); for (let i = 0; i < fins; i++) b.add(spin([[r * 0.98, -0.0022], [r * 1.09, -0.0018], [r * 1.09, 0.0018], [r * 0.98, 0.0022]], 36), s, at((i / Math.max(1, fins - 1) - 0.5) * h * 1.1, c[1], c[0])); pair((k) => { const q: [number, number][] = [[r * 0.90, k * h * 0.83], [r * 0.88, k * h * 0.97], [r * 0.80, k * h * 0.99], [r * 0.78, k * h * 0.90], [r * 0.90, k * h * 0.83]]; b.add(spin(k > 0 ? q : q.reverse(), 36), trim, m); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.4; b.add(rod(V(k * (h - 0.004), c[1] + Math.cos(a) * r * 0.62, c[0] + Math.sin(a) * r * 0.62), V(k * (h + 0.004), c[1] + Math.cos(a) * r * 0.62, c[0] + Math.sin(a) * r * 0.62), 0.0046, 0.004, 6), STEEL); } }); }
/** Folding footpegs with teeth, and a pedal. */
export function footpegs(b: Build, g: Geo, s: Skin = STEEL, from = 0.050) { const P = g.PEG; pair((k) => { b.add(rod(V(k * from, P.y - 0.004, P.z), V(k * (P.x - 0.036), P.y - 0.006, P.z), 0.0105), s); b.add(block(0.078, 0.013, 0.044, 0.003), s, at(k * P.x, P.y - 0.006, P.z)); for (let i = 0; i < 5; i++) for (const e of [1, -1]) b.add(new ConeGeometry(0.0042, 0.010, 4), s, at(k * (P.x - 0.032 + i * 0.016), P.y + 0.004, P.z + e * 0.017)); }); }
/** Tube the fork turns in. */
export const stem = (b: Build, g: Geo, s: Skin, r = 0.029) => { b.add(rod(g.HEAD.clone().addScaledVector(g.AXIS, -0.066), g.HEAD.clone().addScaledVector(g.AXIS, 0.064), r, r * 0.95, 22), s); for (const k of [-0.066, 0.058]) b.add(rod(g.HEAD.clone().addScaledVector(g.AXIS, k), g.HEAD.clone().addScaledVector(g.AXIS, k + 0.009), r * 1.14, r * 1.14, 22), s); };
/** Seat with stitching across it. */
export function seat(b: Build, s: Skin, sec: (readonly [number, number, number, number, number?])[], ribs = 8) { shell(b, s, sec, 24); const z0 = sec[1][0], z1 = sec[sec.length - 2][0], look = (z: number, k: 1 | 3) => { let i = 0; while (i < sec.length - 2 && z > sec[i + 1][0]) i++; const t = (z - sec[i][0]) / (sec[i + 1][0] - sec[i][0]); return lerp(sec[i][k]!, sec[i + 1][k]!, t); }; for (let i = 0; i < ribs; i++) { const z = lerp(z0, z1, (i + 0.8) / (ribs + 0.6)); b.add(block(look(z, 3) * 0.62, 0.005, 0.010, 0.002), { ...s, c: s.c + (s.c < 0x808080 ? 0x0c0c0e : 0) }, at(0, look(z, 1) + 0.0005, z)); } }

// ---------------------------------------------------------------------------------------------- the bike
/** What a model builds into: frame, swingarm, everything that turns with the bars, and what also slides with the front wheel. */
export interface Parts { g: Geo; body: Build; arm: Build; fork: Build; low: Build; /** Main colour, second, accent and light. */ A: Skin; B: Skin; C: Skin; L: Skin; f: WheelO; r: WheelO }

export class Bike {
  /** Moves as one: everything below hangs off it. */
  readonly root = new Group();
  /** Frame side: turns under the bars in a tailwhip. */
  readonly rear = new Group();
  /** Bar side: turns under the frame in a barspin. */
  readonly steer = new Group();
  private body: Mesh; private arm: Mesh; private fork: Mesh; private low: Mesh; private lower = new Group(); private wr: Mesh; private wf: Mesh; private reach = 0.47;
  g: Geo = measure({});
  constructor(readonly mat: ShaderMaterial) {
    const M = (p: Group) => { const m = new Mesh(undefined, mat); m.frustumCulled = false; p.add(m); return m; };
    this.body = M(this.rear); this.arm = M(this.rear); this.wr = M(this.rear); this.fork = M(this.steer); this.low = M(this.lower); this.wf = M(this.lower); this.steer.add(this.lower); this.root.add(this.rear, this.steer);
  }
  /** Become another bike. Groups that turn keep their origin at their pivot. */
  put(dims: Dims, make: (g: Geo) => Parts) {
    const g = (this.g = measure(dims)), s = make(g), H = g.HEAD, off = H.clone().negate(), swap = (m: Mesh, q: ReturnType<Build['done']>, o?: Vector3) => { if (o) q.translate(-o.x, -o.y, -o.z); m.geometry.dispose(); m.geometry = q; if (o) m.position.copy(o).add(off); };
    this.steer.position.copy(H); this.rear.position.copy(H); swap(this.body, s.body.done()); this.body.position.copy(off); swap(this.arm, s.arm.done(), g.PIVOT); swap(this.fork, s.fork.done()); this.fork.position.copy(off); swap(this.low, s.low.done());
    swap(this.wr, wheel(g.rr, g.tr, s.r, false)); swap(this.wf, wheel(g.rf, g.tf, s.f, true)); this.wf.position.copy(g.FRONT); this.reach = Math.hypot(g.REAR.z - g.PIVOT.z, g.REAR.y - g.PIVOT.y); this.pose(0, 0, 0, 0, 0, 0);
  }
  get tris() { return [this.body, this.arm, this.fork, this.low, this.wr, this.wf].reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0); }
  /**
   * @param turn   handlebar angle, + right
   * @param whip   frame angle round the steering axis
   * @param sf,sr  fork and shock travel used, metres
   */
  pose(turn: number, whip: number, sf: number, sr: number, front: number, rear: number) {
    const { HEAD: H, AXIS, REAR } = this.g; this.steer.quaternion.setFromAxisAngle(AXIS, -turn); this.rear.quaternion.setFromAxisAngle(AXIS, -whip);
    this.lower.position.copy(H).negate().addScaledVector(AXIS, sf); this.arm.rotation.x = -sr / this.reach;
    this.wr.position.set(0, REAR.y - H.y + sr, REAR.z - H.z); this.wr.rotation.x = rear; this.wf.rotation.x = front;
  }
  /** Grip position in root space for the current bar angle. `s` = 1 left, -1 right. */
  grip(s: number, out: Vector3) { const { GRIP: G, HEAD: H } = this.g; return out.set(s * G.x, G.y, G.z).sub(H).applyQuaternion(this.steer.quaternion).add(H); }
  /** A frame-mounted point (pegs, seat) after any whip. */
  onFrame(p: Vector3, out: Vector3) { const H = this.g.HEAD; return out.copy(p).sub(H).applyQuaternion(this.rear.quaternion).add(H); }
}
