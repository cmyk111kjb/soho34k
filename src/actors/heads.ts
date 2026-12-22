/** Heads: people, and everybody else. Each one also says where a hat sits on it and where glasses go. */
import { CatmullRomCurve3, Color, ConeGeometry, IcosahedronGeometry, Matrix4, TorusGeometry, Vector3 } from 'three';
import { dark, light, mix } from '../core/color';
import { TAU, V, clamp, lerp, noise3, smooth } from '../core/math';
import { B, R, Rig, ell, hash, mapTo, strand, tube, tufts, turn, type Bones, type P3, type Ring } from './kit';
import type { Look } from './look';
import { Build, at, ball, block, loft, pipe, rod, spin, type Skin } from './mesh';

/** Middle of a person's head. Faces are painted in millimetres from here. */
export const HY = 1.690, HZ = 0.012;
export interface Ctx { b: Build; rig: Rig; l: Look; s: Skin }
/** Brim height, how far forward, half width there, and a tilt; then eye height, how far forward, half the gap between them, and size. */
export interface Fit { hat: [y: number, z: number, r: number, tilt?: number]; eyes: [y: number, z: number, gap: number, k?: number] | null; lid?: boolean }

const _c = new Color(), G = (x: number, s: number) => Math.exp(-((x / s) ** 2));
interface OrbO { n?: number; m?: number; dense?: number; f?: (p: Vector3, a: number, d: Vector3) => void; paint?: boolean; dark?: (p: Vector3, a: number) => number; tone?: (p: Vector3, a: number) => Skin | undefined; /** Second colour, painted wherever the distance is above zero. */ alt?: (p: Vector3, d: Vector3) => [c: number, dist: number]; bone?: Bones }
/** A lump: an ellipsoid whose surface `f` may push about. `a` runs from the front (0) round the rider's left. */
export function orb(b: Build, s: Skin, c: P3, r: P3, o: OrbO = {}) {
  const U = o.n ?? 40, W = o.m ?? 28, v0 = b.count, t0 = b.tris, k = o.dense ?? 1, p = V(), d = V();
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
    const t = (i / U) * 2 - 1, a = Math.PI * (k * t + (1 - k) * t ** 3), h = (j / W) * Math.PI; d.set(Math.sin(h) * Math.sin(a), Math.cos(h), Math.sin(h) * Math.cos(a)); p.set(d.x * r[0], d.y * r[1], d.z * r[2]); o.f?.(p, a, d);
    const q = o.tone?.(p, a) ?? s, al = o.alt?.(p, d), v = b.vert(c[0] + p.x, c[1] + p.y, c[2] + p.z, d.x, d.y, d.z, _c.set(q.c), q, o.bone, al && [new Color(al[0]), al[1]]); if (o.dark) b.shade(v, o.dark(p, a)); if (o.paint) mapTo(b, v, R.head, 0.5 + a / TAU, (0.135 - (c[1] + p.y - HY)) / 0.27);
    if (i < U && j < W) { const q0 = v0 + j * (U + 1) + i, e = q0 + U + 1; if (j) b.tri(q0, e, q0 + 1); if (j < W - 1) b.tri(q0 + 1, e, e + 1); }
  }
  b.smooth(v0, t0);
}
/** An eye with a painted iris. `f` is above zero where the iris colour goes, for sideways and up on the ball, -1..1. */
function eyeball(b: Build, c: P3, r: number, look: P3, base: Skin, iris: number, f: (u: number, v: number) => number, n = 34) {
  const w = V(...look).normalize(), u = V(0, 1, 0).cross(w).normalize(), v = V().crossVectors(w, u); orb(b, base, c, [r, r, r], { n, m: Math.round(n * 0.75), alt: (_p, d) => [iris, d.dot(w) > 0 ? f(d.dot(u), d.dot(v)) * r : -r] });
}
interface HornO { seg?: number; rows?: number; flat?: number; face?: Vector3; dark?: (t: number, a: number) => number; ridge?: (t: number, a: number) => number; tone?: (t: number) => Skin | undefined; bone?: (t: number) => Bones }
/** A tube of changing thickness along a curve: horns, ears, tails, locks of hair. `flat` squashes it along `face`. */
export function horn(b: Build, s: Skin, pts: Vector3[], r: (t: number) => number, o: HornO = {}) {
  const c = new CatmullRomCurve3(pts, false, 'catmullrom', 0.5), rows = o.rows ?? 14, seg = o.seg ?? 10, v0 = b.count, t0 = b.tris, z = (o.face ?? V(0, 0, 1)).clone(), x = V(), d = V(), p = V();
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, q = o.tone?.(t) ?? s; c.getPoint(t, p); c.getTangent(t, d); z.addScaledVector(d, -z.dot(d)); if (z.lengthSq() < 1e-8) z.set(d.y, -d.x, 0); z.normalize(); x.crossVectors(d, z);
    for (let j = 0; j < seg; j++) { const a = (j / seg) * TAU, w = Math.max(0.0004, r(t) + (o.ridge?.(t, a) ?? 0)), u = Math.cos(a) * w, h = Math.sin(a) * w * (o.flat ?? 1), v = b.vert(p.x + x.x * u + z.x * h, p.y + x.y * u + z.y * h, p.z + x.z * u + z.z * h, 0, 1, 0, _c.set(q.c), q, o.bone?.(t)); if (o.dark) b.shade(v, o.dark(t, a)); }
  }
  for (let k = 0; k < rows; k++) for (let j = 0; j < seg; j++) { const a = v0 + k * seg + j, e = v0 + k * seg + ((j + 1) % seg); b.tri(a, a + seg, e); b.tri(e, a + seg, e + seg); }
  for (const end of [false, true]) { const t = end ? 1 : 0, q = o.tone?.(t) ?? s, k = end ? rows : 0; c.getPoint(t, p); c.getTangent(t, d); p.addScaledVector(d, r(t) * (end ? 0.6 : -0.3)); const m = b.vert(p.x, p.y, p.z, 0, 1, 0, _c.set(q.c), q, o.bone?.(t)); for (let j = 0; j < seg; j++) { const a = v0 + k * seg + j, e = v0 + k * seg + ((j + 1) % seg); if (end) b.tri(m, e, a); else b.tri(m, a, e); } }
  b.smooth(v0, t0);
}
/** Paint a shape on to a curved surface: everything between two curves, `lo` and `hi`, over a range of x. `f` turns (x, y) into a point. */
export function band(b: Build, f: (x: number, y: number, out: Vector3) => Vector3, x0: number, x1: number, lo: (x: number) => number, hi: (x: number) => number, s: Skin, n = 24, m = 3) {
  const v0 = b.count, t0 = b.tris, p = V(); for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n); f(x, lerp(lo(x), hi(x), j / m), p); b.vert(p.x, p.y, p.z, 0, 0, 1, _c.set(s.c), s); if (i < n && j < m) { const q = v0 + j * (n + 1) + i, e = q + n + 1; b.tri(q, q + 1, e); b.tri(q + 1, e + 1, e); } }
  b.smooth(v0, t0);
}
const ring = (R0: number, r: number, m: Matrix4, s: Skin, b: Build, arc = TAU, n = 32) => b.add(new TorusGeometry(R0, r, 8, n, arc), s, m);
const pair = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
const EYE: Skin = { c: 0x0b0a0c, r: 0.12 }, WHITE: Skin = { c: 0xf3efe4, r: 0.25 }, GOLD: Skin = { c: 0xe0a92c, r: 0.28, m: 0.85 }, INK: Skin = { c: 0x0d0b0c, r: 0.7 };

// ---------------------------------------------------------------------------------------------- people
/** Height, half width, front, back. */
const FORM: [number, number, number, number][] = [[0.121, 0, 0, 0], [0.118, 0.024, 0.028, 0.034], [0.108, 0.043, 0.049, 0.057], [0.088, 0.059, 0.069, 0.078], [0.062, 0.0705, 0.0845, 0.094], [0.036, 0.0765, 0.0915, 0.102], [0.010, 0.079, 0.0940, 0.104], [-0.016, 0.078, 0.0930, 0.099], [-0.042, 0.0745, 0.0922, 0.088], [-0.066, 0.067, 0.0915, 0.072], [-0.086, 0.057, 0.0905, 0.057], [-0.102, 0.045, 0.0865, 0.046], [-0.112, 0.034, 0.076, 0.040], [-0.118, 0.020, 0.054, 0.032], [-0.120, 0, 0.02, 0.02]];
const form = (y: number): [number, number, number] => {
  const n = FORM.length; let i = 0; while (i < n - 2 && y < FORM[i + 1][0]) i++; const a = FORM[Math.max(0, i - 1)], p = FORM[i], q = FORM[i + 1], z = FORM[Math.min(n - 1, i + 2)], t = clamp((p[0] - y) / (p[0] - q[0]), 0, 1), h = p[0] - q[0], out = [0, 0, 0];
  for (let k = 0; k < 3; k++) { const m0 = i ? ((q[k + 1] - a[k + 1]) / (a[0] - q[0])) * h : q[k + 1] - p[k + 1], m1 = i < n - 2 ? ((z[k + 1] - p[k + 1]) / (p[0] - z[0])) * h : q[k + 1] - p[k + 1], t2 = t * t, t3 = t2 * t; out[k] = Math.max(0, (2 * t3 - 3 * t2 + 1) * p[k + 1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * q[k + 1] + (t3 - t2) * m1); }
  return out as [number, number, number];
};
/** A point on a person's head: angle from the front, height above the middle, distance off the skin. */
export function scalp(a: number, y: number, off: number, out: Vector3) {
  const [w, f, k] = form(y), s = Math.sin(a), c = Math.cos(a); out.set(Math.sign(s) * Math.abs(s) ** 0.93 * w, y, Math.sign(c) * Math.abs(c) ** 0.93 * (c > 0 ? f : k));
  if (off) { const nx = out.x / 0.0062, ny = (y > 0 ? y : y * 0.4) / 0.0146, nz = out.z / 0.0098, l = Math.hypot(nx, ny, nz) || 1; out.x += (nx / l) * off; out.y += (ny / l) * off; out.z += (nz / l) * off; }
  out.y += HY; out.z += HZ; return out;
}
/** Bridge, brow, sockets, lips: pushed into the front of the head. */
function features(p: Vector3) {
  const x = p.x, ax = Math.abs(x), y = p.y - HY; if (p.z < HZ + 0.02) return;
  p.z -= 0.0085 * G(ax - 0.034, 0.017) * G(y + 0.002, 0.014); p.z += 0.0045 * G(y - 0.024, 0.010) * G(ax - 0.028, 0.028) + 0.004 * G(ax - 0.048, 0.018) * G(y + 0.030, 0.018);
  p.z += 0.025 * smooth(0.014, -0.036, y) * smooth(-0.057, -0.045, y) * G(x, lerp(0.0066, 0.0128, smooth(0, -0.040, y))) + 0.007 * G(ax - 0.0125, 0.0065) * G(y + 0.045, 0.007);
  p.z += 0.0042 * G(x, 0.020) * G(y + 0.079, 0.009) + 0.004 * G(x, 0.018) * G(y + 0.104, 0.012) - 0.003 * G(x, 0.020) * G(y + 0.092, 0.005);
}
function neck(h: { b: Build; s: Skin }, s = h.s, r = 0.052, top = 1.618) {
  const v0 = h.b.count, t0 = h.b.tris, n = 24, m = 8; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = j / m, a = (i / n) * TAU, w = r * (1.13 - 0.19 * Math.sin(t * 2.2)), v = h.b.vert(Math.sin(a) * w, lerp(1.462, top, t), lerp(-0.012, 0.004, t) + Math.cos(a) * w, 0, 1, 0, _c.set(s.c), s, [B.neck, B.head, smooth(0.45, 1, t)]); h.b.shade(v, 0.90 - 0.10 * t); if (i < n && j < m) { h.b.tri(v, v + 1, v + n + 1); h.b.tri(v + 1, v + n + 2, v + n + 1); } }
  h.b.smooth(v0, t0);
}
function people(h: Ctx) {
  const { b, s } = h, U = 88, W = 66, v0 = b.count, t0 = b.tris, p = V(); neck(h);
  const f0 = b.count, f1 = b.tris;
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
    const t = (i / U) * 2 - 1, a = Math.PI * (0.52 * t + 0.48 * t ** 3), y = 0.0005 + 0.1205 * Math.cos((j / W) * Math.PI); scalp(a, y, 0, p); features(p); const v = b.vert(p.x, p.y, p.z, 0, 0, 1, _c.set(s.c), s); mapTo(b, v, R.head, 0.5 + a / TAU, (0.135 - y) / 0.27);
    if (i < U && j < W) { const q = f0 + j * (U + 1) + i, e = q + U + 1; if (j) b.tri(q, e, q + 1); if (j < W - 1) b.tri(q + 1, e, e + 1); }
  }
  b.smooth(f0, f1); void v0; void t0;
  const ear: Skin = h.l.face.id === 'ski' ? { c: h.l.face.c, r: 0.9 } : s; pair((k) => { ell(b, ear, [k * 0.0815, HY - 0.006, HZ - 0.010], [0.0085, 0.030, 0.019], [0.12, k * 0.42, 0], 14, 10); ell(b, { ...ear, c: dark(ear.c, 0.35) }, [k * 0.0880, HY - 0.004, HZ - 0.004], [0.0042, 0.020, 0.0115], [0.12, k * 0.42, 0], 10, 8); });
}

// ---------------------------------------------------------------------------------------------- the others
type Maker = (h: Ctx) => Fit;
/** Bone skull with teeth and something burning far back in the sockets. */
const bones = (glow: number): Maker => ({ b, s, l }) => {
  const at0: P3 = [0, HY + 0.028, HZ - 0.004], socket = (p: Vector3) => Math.max(G(Math.abs(p.x) - 0.031, 0.0165) * G(p.y + 0.028, 0.0175) * (p.z > 0 ? 1 : 0), G(p.x, 0.0085) * G(p.y + 0.060, 0.012) * (p.z > 0 ? 1 : 0));
  orb(b, s, at0, [0.077, 0.090, 0.098], { n: 72, m: 54, dense: 0.55, f: (p) => { const lo = smooth(-0.030, -0.085, p.y); p.x *= 1 - 0.22 * lo - 0.05 * G(p.y + 0.004, 0.03) * (p.z > 0 ? 1 : 0); if (p.z > 0) p.z += 0.036 * lo * (1 - lo * 0.4); p.z -= 0.030 * socket(p); if (p.z > 0) p.x += Math.sign(p.x) * 0.006 * G(p.y + 0.046, 0.010) * smooth(0.02, 0.05, Math.abs(p.x)); p.y = Math.max(p.y, -0.084); }, dark: (p) => 1 - 0.97 * smooth(0.25, 0.62, socket(p)) });
  const T: Skin = { c: light(l.skin, 0.25), r: 0.35 }; for (const [y, z0, n, w] of [[HY - 0.061, 0.082, 8, 0.0098], [HY - 0.0795, 0.079, 8, 0.0092]]) for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n - 0.5) * 1.75, m = turn(0, a, 0).multiply(at(0, y, 0.043)); m.elements[14] += z0 - 0.034; b.add(block(w, 0.0165, 0.009, 0.0028), T, m); }
  horn(b, s, [V(0.066, HY - 0.018, 0.000), V(0.062, HY - 0.070, 0.022), V(0.034, HY - 0.098, 0.074), V(0, HY - 0.100, 0.092), V(-0.034, HY - 0.098, 0.074), V(-0.062, HY - 0.070, 0.022), V(-0.066, HY - 0.018, 0.000)], (t) => 0.0115 + 0.0045 * Math.sin(t * Math.PI), { rows: 32, seg: 10, face: V(0, 0, 1), flat: 0.75 });
  pair((k) => { b.add(ball(0.0058, 10, 8), { c: glow, r: 0.4, e: 1.1 }, at(k * 0.031, HY + 0.001, HZ + 0.066)); });
  b.on(B.neck, () => { for (let i = 0; i < 5; i++) { b.add(rod(V(0, 1.482 + i * 0.026, -0.012), V(0, 1.500 + i * 0.026, -0.010), 0.021, 0.019, 12), s); b.add(block(0.052, 0.008, 0.016, 0.003), s, at(0, 1.492 + i * 0.026, -0.020)); } });
  return { hat: [HY + 0.046, HZ - 0.006, 0.090], eyes: [HY, HZ + 0.090, 0.031], lid: true };
};
/** Big and furry: crest, brow, bare face. */
const beast = (o: { face: number; eye: number; crest: number; wide: number; tusks?: boolean; horns?: number }): Maker => ({ b, l, s }) => {
  const F: Skin = { c: o.face, r: 0.62 }, C: P3 = [0, HY + 0.016, HZ - 0.004], fr: P3 = [0.096 * o.wide, 0.128, 0.110], bare = (p: Vector3) => p.z > 0.02 && (Math.hypot((Math.abs(p.x) - 0.026) / 0.034, (p.y - 0.004) / 0.028) < 1 || Math.hypot(p.x / 0.046, (p.y + 0.048) / 0.044) < 1);
  const shape = (p: Vector3) => { p.y += o.crest * smooth(0.02, 0.12, p.y) * G(p.x, 0.045); if (p.z > 0) { p.z += 0.013 * G(p.y - 0.034, 0.013) * G(Math.abs(p.x) - 0.03, 0.036) - 0.012 * G(p.y - 0.008, 0.013) * G(Math.abs(p.x) - 0.034, 0.017) + 0.026 * G(p.x, 0.040) * G(p.y + 0.052, 0.032); } };
  b.on(B.neck, () => b.add(rod(V(0, 1.46, -0.012), V(0, 1.62, 0), 0.075, 0.072, 18), s));
  orb(b, s, C, fr, { n: 60, m: 44, dense: 0.6, f: shape, tone: (p) => (bare(p) ? F : undefined), dark: (p) => (bare(p) ? 1 : 0.62) });
  ell(b, { c: dark(o.face, 0.4), r: 0.3 }, [0, HY - 0.012, HZ + 0.126], [0.024, 0.014, 0.014]); pair((k) => { ell(b, INK, [k * 0.010, HY - 0.016, HZ + 0.137], [0.005, 0.004, 0.004]); b.add(ball(0.0135, 16, 12), { c: o.eye, r: 0.12 }, at(k * 0.034, HY + 0.022, HZ + 0.090)); b.add(ball(0.0066, 10, 8), EYE, at(k * 0.033, HY + 0.022, HZ + 0.1012)); });
  const m = (x: number, y: number, out: Vector3) => { out.set(x, y - HY - 0.016, 0.108 * Math.sqrt(Math.max(0, 1 - (x / 0.096) ** 2 - ((y - HY - 0.016) / 0.128) ** 2))); shape(out); out.y += C[1]; out.z += C[2] + 0.002; return out; }; band(b, m, -0.036, 0.036, (x) => HY - 0.066 - 0.006 * Math.cos(x * 60) - 0.0035, (x) => HY - 0.066 - 0.006 * Math.cos(x * 60) + 0.0035 * Math.cos(x * 40), INK, 18, 2);
  if (o.tusks) pair((k) => horn(b, { c: 0xf0e6cc, r: 0.35 }, [V(k * 0.026, HY - 0.072, HZ + 0.106), V(k * 0.028, HY - 0.056, HZ + 0.120), V(k * 0.030, HY - 0.038, HZ + 0.120)], (t) => 0.0065 * (1 - t ** 2), { rows: 8, seg: 8 }));
  if (o.horns) pair((k) => horn(b, { c: o.horns!, r: 0.6 }, [V(0.062, 0.088, -0.006), V(0.108, 0.122, -0.042), V(0.146, 0.086, -0.084), V(0.158, 0.014, -0.076), V(0.146, -0.034, -0.024), V(0.140, -0.026, 0.030), V(0.152, 0.008, 0.046)].map((q) => V(k * q.x, HY + q.y, HZ + q.z)), (t) => 0.027 * (1 - 0.86 * t) + 0.0008, { rows: 64, seg: 14, face: V(k, 0, 0.2), ridge: (t) => 0.0021 * (1 - t) * Math.sin(t * 118), tone: (t) => (t > 0.86 ? { c: light(o.horns!, 0.45), r: 0.5 } : undefined) }));
  tufts(b, 1050, (u, v, p, out) => { const a = u * TAU - Math.PI, h = Math.acos(1 - 1.86 * v); out.set(Math.sin(h) * Math.sin(a), Math.cos(h), Math.sin(h) * Math.cos(a)); p.set(out.x * fr[0], out.y * fr[1], out.z * fr[2]); shape(p); if (bare(p) || p.y + C[1] > under(l, HY + 0.050)) return null; p.x += C[0]; p.y += C[1]; p.z += C[2]; return [B.head, B.head, 0]; }, s, { len: 0.042, w: 0.0075, lean: [0, -1, -0.35], stand: 0.42 });
  tufts(b, 260, (u, v, p, out) => { const a = (u - 0.5) * 2.7; out.set(Math.sin(a), -0.2, Math.cos(a)); p.set(Math.sin(a) * 0.082 * o.wide, HY - 0.075 - v * 0.040, HZ + Math.cos(a) * 0.088); return [B.head, B.head, 0]; }, { ...s, c: light(l.skin, 0.10) }, { len: 0.070, w: 0.0085, lean: [0, -1, 0.1], stand: 0.30, seed: 3 });
  return { hat: [HY + 0.062, HZ - 0.008, 0.104 * o.wide], eyes: [HY + 0.022, HZ + 0.104, 0.034, 1.08] };
};
/** Muzzle, skull and pricked ears: bull or jackal, depending on the numbers. */
function muzzle(b: Build, s: Skin, z: number[], top: number[], bot: number[], w: number[]) { b.add(loft(z.map((q, i) => ({ z: HZ + q, top: HY + top[i], bot: HY + bot[i], w: w[i], sq: 0.8 })), 26), s); }

/** Height above which a hat hides the fur, out of reach when there's none that does. */
const OPEN = new Set(['none', 'band', 'phones', 'crown', 'halo', 'horns']);
const under = (l: Look, y: number) => (OPEN.has(l.hat.id) ? 9 : y);

const MAKE: Record<string, Maker> = {
  rattle: bones(0xffa62a), reaper: bones(0x7fd8ff),
  merle: beast({ face: 0x3a2a22, eye: 0xd99a3a, crest: 0.034, wide: 1.04 }),
  yeti: beast({ face: 0x3b343c, eye: 0xf0c25a, crest: 0.006, wide: 1.12, tusks: true, horns: 0x54463c }),
  moth({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.06); orb(b, s, [0, HY + 0.004, HZ], [0.080, 0.084, 0.080], { n: 36, m: 26, dark: () => 0.65 });
    const red: Skin = { c: 0xc21210, r: 0.10, m: 0.25, e: 0.55 }; pair((k) => { orb(b, red, [k * 0.056, HY + 0.012, HZ + 0.050], [0.042, 0.050, 0.036], { n: 40, m: 30, dark: (p) => 0.62 + 0.38 * Math.abs(Math.sin(p.x * 420) * Math.sin(p.y * 420 + p.x * 210)) }); // feathered antennae
      const P = [V(k * 0.022, HY + 0.070, HZ + 0.040), V(k * 0.060, HY + 0.135, HZ + 0.072), V(k * 0.120, HY + 0.185, HZ + 0.060), V(k * 0.175, HY + 0.195, HZ + 0.020)], c = new CatmullRomCurve3(P), p = V(), d = V(), q = V(); horn(b, { c: dark(l.skin, 0.3), r: 0.7 }, P, (t) => 0.0042 * (1 - 0.6 * t), { rows: 18, seg: 6 });
      for (let i = 1; i < 21; i++) for (const e of [1, -1]) { const t = i / 21; c.getPoint(t, p); c.getTangent(t, d); q.crossVectors(d, V(0, 0, 1)).normalize().multiplyScalar(e * 0.036 * Math.sin(Math.PI * (0.12 + 0.88 * t)) ** 0.7).addScaledVector(d, 0.012).add(p); b.add(rod(p, q, 0.0024, 0.0006, 4, true), { c: light(l.skin, 0.25), r: 0.9 }); } });
    b.add(new TorusGeometry(0.012, 0.0028, 6, 20, 4.8), INK, turn(0, Math.PI / 2, 0).setPosition(0, HY - 0.050, HZ + 0.082));
    const skull = (u: number, v: number, p: Vector3, out: Vector3): Bones => { const a = u * TAU, y = 1 - 2 * v, h = Math.sqrt(1 - y * y); out.set(h * Math.sin(a), y, h * Math.cos(a)); p.set(out.x * 0.080, HY + 0.004 + out.y * 0.084, HZ + out.z * 0.080); return [B.head, B.head, 0]; };
    tufts(b, 520, (u, v, p, out) => { const q = skull(u, v, p, out); return (Math.hypot(Math.abs(p.x) - 0.056, p.y - HY - 0.012) < 0.044 && p.z > HZ + 0.02) || p.y > under(l, HY + 0.046) ? null : q; }, s, { len: 0.028, w: 0.007, lean: [0, -0.4, -1], stand: 0.6 });
    const ruff: Skin = { c: light(l.skin, 0.55), r: 0.95 }; tufts(b, 620, (u, v, p, out) => { const a = u * TAU; out.set(Math.sin(a), 0.25, Math.cos(a)); p.set(Math.sin(a) * (0.070 + 0.050 * v), 1.565 - 0.095 * v, -0.008 + Math.cos(a) * (0.066 + 0.036 * v)); return [B.chest, B.neck, 1 - v]; }, ruff, { len: 0.062, w: 0.010, lean: [0, -0.8, 0], stand: 0.75, seed: 9 });
    return { hat: [HY + 0.050, HZ - 0.010, 0.080], eyes: null };
  },
  hollow({ b, s, l }) {
    neck({ b, s: { c: 0x1a1512, r: 0.9 } } as Ctx, { c: 0x1a1512, r: 0.9 }, 0.042); const C: P3 = [0, HY + 0.016, HZ], r: P3 = [0.142, 0.112, 0.138];
    const shape = (p: Vector3, a: number) => { const k = 1 - 0.075 * Math.abs(Math.cos(6 * a)) ** 3.2, e = Math.hypot(p.x / r[0], p.z / r[2]); p.x *= k; p.z *= k; p.y -= Math.sign(p.y) * 0.030 * G(e, 0.34); };
    orb(b, { ...s, r: 0.42 }, C, r, { n: 96, m: 36, f: shape, paint: true }); const on = (off: number) => (x: number, y: number, out: Vector3) => { const yy = y / r[1], h = Math.sqrt(Math.max(0, 1 - yy * yy)); out.set(Math.sin(x) * h * r[0], y, Math.cos(x) * h * r[2]); shape(out, x); out.multiplyScalar(1 + off / 0.13); out.x += C[0]; out.y += C[1]; out.z += C[2]; return out; };
    const lit: Skin = { c: 0xffb636, r: 0.6, e: 1.05 }, cut: Skin = { c: dark(l.skin, 0.72), r: 0.8 };
    const tri = (x0: number, x1: number, y0: number, y1: number, px: number, off: number, q: Skin) => band(b, on(off), x0, x1, () => y0, (x) => lerp(y1, y0, Math.abs(x - px) / Math.max(px - x0, x1 - px)), q, 12, 4), zig = (x: number) => 0.0075 * (Math.abs(((x * 9 + 20.5) % 2) - 1) * 2 - 1);
    const mouth = (g: number, off: number, q: Skin) => band(b, on(off), -0.62 - g * 4, 0.62 + g * 4, (x) => -0.062 + 0.075 * x * x - 0.004 + zig(x) - g, (x) => -0.030 + 0.105 * x * x + zig(x + 0.06) + g, q, 56, 3);
    pair((k) => { tri(k * 0.31 - 0.17, k * 0.31 + 0.17, 0.004, 0.056, k * 0.36, 0.0022, cut); tri(k * 0.31 - 0.125, k * 0.31 + 0.125, 0.010, 0.046, k * 0.355, 0.0042, lit); }); tri(-0.075, 0.075, -0.018, 0.012, 0, 0.0022, cut); tri(-0.048, 0.048, -0.0145, 0.005, 0, 0.0042, lit); mouth(0.0045, 0.0022, cut); mouth(-0.001, 0.0042, lit);
    horn(b, { c: 0x5a6a2c, r: 0.8 }, [V(0, C[1] + 0.072, 0), V(0.004, C[1] + 0.112, -0.004), V(0.026, C[1] + 0.150, 0.004)], (t) => 0.024 - 0.012 * t, { rows: 12, seg: 12, ridge: (_t, a) => 0.0028 * Math.cos(a * 5) });
    return { hat: [HY + 0.082, HZ, 0.112], eyes: [HY + 0.045, HZ + 0.130, 0.042, 1.3] };
  },
  hay({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.05); orb(b, s, [0, HY + 0.002, HZ], [0.090, 0.118, 0.097], { n: 48, m: 36, paint: true, f: (p) => { const q = 1 + (noise3(p.x * 22 + 5, p.y * 22, p.z * 22) - 0.5) * 0.10; p.multiplyScalar(q); p.x *= 1 - 0.16 * smooth(-0.04, -0.11, p.y); } });
    b.on(B.neck, () => { for (const y of [1.566, 1.578]) ring(0.054, 0.0065, turn(Math.PI / 2, 0, 0).setPosition(0, y, 0), { c: 0x8a6a3c, r: 0.9 }, b); }); const straw: Skin = { c: 0xd8b04a, r: 0.85 };
    tufts(b, 240, (u, v, p, out) => { const a = u * TAU; out.set(Math.sin(a), 0.35, Math.cos(a)); p.set(Math.sin(a) * 0.050, 1.556 - 0.012 * v, Math.cos(a) * 0.050); return [B.neck, B.neck, 0]; }, straw, { len: 0.082, w: 0.0036, lean: [0, -0.5, 0], stand: 1.1, tone: 0.8 });
    tufts(b, 170, (u, v, p, out) => { const a = u * TAU; out.set(Math.sin(a), 0.1, Math.cos(a)); p.set(Math.sin(a) * 0.082, HY + 0.050 + v * 0.02, HZ + Math.cos(a) * 0.090); return Math.abs(a - Math.PI) > 2.5 ? null : [B.head, B.head, 0]; }, straw, { len: 0.070, w: 0.0036, lean: [0, -1, 0], stand: 0.55, seed: 4, tone: 0.8 }); void l;
    return { hat: [HY + 0.064, HZ - 0.006, 0.092, -0.10], eyes: [HY - 0.002, HZ + 0.096, 0.034], lid: true };
  },
  medusa(h) {
    people(h); const { b, rig, l } = h, p = V();
    for (let i = 0; i < 19; i++) { // snakes, stiff enough to hold themselves up and look about
      const tier = i % 3, a = (i / 19) * TAU + 0.24, y = [0.052, 0.082, 0.108][tier], fr = Math.abs(((a + Math.PI) % TAU) - Math.PI); if (fr < 0.42 && !tier) continue; scalp(a, y, 0.001, p);
      const d = V(Math.sin(a) * [1, 0.75, 0.35][tier], [0.02, 0.55, 1][tier], Math.cos(a) * [0.9, 0.7, 0.35][tier] - 0.22).normalize(), c = rig.hang(B.head, p, d, 5, 0.031 + 0.007 * hash(i), 0.62, 0.014), sk: Skin = { c: i % 4 ? mix(l.skin, 0x1c3a2a, 0.12 + 0.2 * hash(i + 2)) : mix(l.skin, 0xc9a227, 0.45), r: 0.30 }, L = c.n * c.len, wag = (t: number) => 0.013 * Math.sin(t * 9.5 + i) * smooth(0, 0.25, t) * smooth(1.02, 0.78, t), face = V(-d.z, 0.2, d.x);
      strand(b, c, (t) => { const h = clamp((t - 0.80) / 0.20, 0, 1), w = 0.0128 * (1 - 0.30 * Math.min(1, t / 0.8)); return h ? [Math.max(0.002, lerp(w, 0.0155, Math.sin(h * Math.PI) ** 0.8) * (1 - 0.72 * h ** 3)), Math.max(0.002, lerp(w, 0.0095, h) * (1 - 0.6 * h ** 3))] : [w, w]; }, sk, { seg: 11, rows: 34, root: 0.012, face, lift: wag, dark: (t) => (t > 0.8 ? 1 : 0.66 + 0.36 * Math.abs(Math.sin(t * 40))) });
      const z = face.clone().addScaledVector(d, -face.dot(d)).normalize(), x = V().crossVectors(d, z).normalize(), q = V().copy(p).addScaledVector(d, L * 0.905); b.on(c.first + c.n - 1, () => { for (const e of [1, -1]) b.add(ball(0.0034, 8, 6), { c: 0xf2c93a, r: 0.15, e: 0.5 }, at(q.x + x.x * e * 0.0115 + z.x * 0.006, q.y + x.y * e * 0.0115 + z.y * 0.006, q.z + x.z * e * 0.0115 + z.z * 0.006)); b.add(rod(q.clone().addScaledVector(d, 0.012), q.clone().addScaledVector(d, 0.034), 0.0014, 0.0008, 4), { c: 0xc2243a, r: 0.5 }); });
    }
    return { hat: [HY + 0.056, HZ, 0.094], eyes: [HY - 0.002, HZ + 0.094, 0.034] };
  },
  mino({ b, s, l }) {
    b.fuzz = 0.5; b.on(B.neck, () => b.add(rod(V(0, 1.45, -0.02), V(0, 1.63, -0.012), 0.088, 0.078, 20), s)); orb(b, s, [0, HY + 0.026, HZ - 0.010], [0.090, 0.098, 0.100], { n: 48, m: 34 });
    muzzle(b, s, [0.02, 0.06, 0.10, 0.140, 0.170, 0.190, 0.200], [0.070, 0.056, 0.036, 0.020, 0.012, 0.000, -0.018], [-0.075, -0.082, -0.086, -0.090, -0.092, -0.086, -0.066], [0.150, 0.136, 0.118, 0.112, 0.116, 0.100, 0.056]); b.fuzz = 0;
    const nose: Skin = { c: mix(l.skin, 0x1a1012, 0.75), r: 0.28 }; ell(b, nose, [0, HY - 0.018, HZ + 0.186], [0.050, 0.030, 0.022]); pair((k) => { ell(b, INK, [k * 0.026, HY - 0.018, HZ + 0.202], [0.011, 0.012, 0.008], [0, 0, k * 0.5]); ell(b, { c: 0xf2e9d2, r: 0.15 }, [k * 0.070, HY + 0.040, HZ + 0.062], [0.012, 0.013, 0.013]); ell(b, EYE, [k * 0.076, HY + 0.039, HZ + 0.071], [0.0062, 0.0085, 0.006]); horn(b, s, [V(k * 0.066, HY + 0.062, HZ + 0.058), V(k * 0.072, HY + 0.060, HZ + 0.074), V(k * 0.082, HY + 0.050, HZ + 0.076)], () => 0.007, { rows: 6, seg: 8 });
      horn(b, { c: 0xe6d8b8, r: 0.32 }, [V(k * 0.066, HY + 0.088, HZ - 0.010), V(k * 0.128, HY + 0.108, HZ - 0.006), V(k * 0.186, HY + 0.140, HZ + 0.022), V(k * 0.196, HY + 0.206, HZ + 0.062)], (t) => 0.026 * (1 - t ** 1.7) + 0.001, { rows: 26, seg: 14, ridge: (t) => 0.0014 * Math.sin(t * 60) * (1 - t), tone: (t) => (t > 0.80 ? { c: 0x2a211c, r: 0.25 } : undefined) });
      horn(b, s, [V(k * 0.080, HY + 0.050, HZ - 0.026), V(k * 0.130, HY + 0.040, HZ - 0.034), V(k * 0.176, HY + 0.020, HZ - 0.040)], (t) => 0.026 * Math.sin(Math.PI * clamp(0.12 + 0.86 * t, 0, 1)) + 0.002, { rows: 14, seg: 12, flat: 0.34, face: V(0, 0.4, 1) }); });
    b.add(new TorusGeometry(0.021, 0.0042, 8, 26, 5.2), GOLD, turn(0.25, 0, Math.PI / 2 - 2.6).setPosition(0, HY - 0.052, HZ + 0.205)); b.add(loft([{ z: HZ + 0.085, top: HY - 0.056, bot: HY - 0.061, w: 0.112, sq: 0.8 }, { z: HZ + 0.172, top: HY - 0.058, bot: HY - 0.063, w: 0.1185, sq: 0.8 }, { z: HZ + 0.197, top: HY - 0.054, bot: HY - 0.058, w: 0.074, sq: 0.8 }], 18), INK);
    tufts(b, 560, (u, v, p, out) => { const a = u * TAU, y = 1 - 1.75 * v, r = Math.sqrt(Math.max(0, 1 - y * y)); out.set(r * Math.sin(a), y, r * Math.cos(a)); p.set(out.x * 0.090, HY + 0.026 + out.y * 0.098, HZ - 0.010 + out.z * 0.100); return (p.z > HZ + 0.045 && p.y < HY + 0.075) || p.y > under(l, HY + 0.080) ? null : [B.head, B.head, 0]; }, s, { len: 0.026, w: 0.006, lean: [0, -1, -0.3], stand: 0.35 });
    if (OPEN.has(l.hat.id)) tufts(b, 150, (u, v, p, out) => { out.set(u - 0.5, 1, 0.8); p.set((u - 0.5) * 0.10, HY + 0.112 - 0.018 * v, HZ + 0.010 + v * 0.05); return [B.head, B.head, 0]; }, { ...s, c: dark(l.skin, 0.35) }, { len: 0.066, w: 0.009, lean: [0, -0.6, 1], stand: 0.55, seed: 8 });
    return { hat: [HY + 0.092, HZ - 0.012, 0.082], eyes: [HY + 0.042, HZ + 0.092, 0.050, 1.25] };
  },
  anubis({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.054, 1.690); orb(b, s, [0, HY + 0.024, HZ - 0.012], [0.067, 0.078, 0.090], { n: 44, m: 32 }); muzzle(b, s, [0.03, 0.06, 0.095, 0.135, 0.172, 0.200, 0.212], [0.064, 0.050, 0.028, 0.013, 0.006, 0.000, -0.010], [-0.050, -0.050, -0.045, -0.040, -0.036, -0.032, -0.024], [0.108, 0.092, 0.068, 0.054, 0.046, 0.038, 0.020]);
    ell(b, EYE, [0, HY - 0.003, HZ + 0.208], [0.012, 0.010, 0.010]); b.add(loft([{ z: HZ + 0.075, top: HY - 0.018, bot: HY - 0.0215, w: 0.0855, sq: 0.8 }, { z: HZ + 0.198, top: HY - 0.018, bot: HY - 0.021, w: 0.041, sq: 0.8 }], 16), INK);
    pair((k) => { ell(b, GOLD, [k * 0.0475, HY + 0.034, HZ + 0.056], [0.009, 0.0135, 0.024], [0, k * 0.36, 0]); ell(b, WHITE, [k * 0.0515, HY + 0.034, HZ + 0.057], [0.008, 0.0095, 0.018], [0, k * 0.36, 0]); ell(b, EYE, [k * 0.0545, HY + 0.034, HZ + 0.061], [0.0065, 0.0085, 0.0085]);
      const e = [V(k * 0.040, HY + 0.078, HZ - 0.020), V(k * 0.050, HY + 0.150, HZ - 0.024), V(k * 0.060, HY + 0.262, HZ - 0.022)], w = (t: number) => 0.031 * Math.sin(Math.PI * (0.22 + 0.78 * t)) ** 0.8 + 0.001; horn(b, s, e, w, { rows: 18, seg: 14, flat: 0.32, face: V(k * 0.25, 0, 1) }); horn(b, { c: mix(0xc99634, l.skin, 0.25), r: 0.6 }, e.map((q) => q.clone().add(V(k * 0.001, 0, 0.0075))), (t) => w(t) * 0.66, { rows: 14, seg: 12, flat: 0.22, face: V(k * 0.25, 0, 1) });
      // striped headdress falling in front of the shoulders
      const st = (t: number): Skin => (Math.floor(t * 15) % 2 ? { c: 0x1f4f9a, r: 0.5 } : GOLD); horn(b, GOLD, [V(k * 0.054, HY + 0.070, HZ - 0.052), V(k * 0.096, HY - 0.010, HZ - 0.044), V(k * 0.098, HY - 0.110, HZ + 0.006), V(k * 0.092, HY - 0.235, HZ + 0.090)], () => 0.030, { rows: 60, seg: 12, flat: 0.36, face: V(k * 0.7, 0, 0.7), tone: st, bone: (t) => [B.head, B.chest, smooth(0.40, 0.95, t)] }); });
    horn(b, GOLD, [V(0, HY + 0.106, HZ - 0.028), V(0, HY + 0.050, HZ - 0.106), V(0, HY - 0.060, HZ - 0.116), V(0, HY - 0.190, HZ - 0.150)], (t) => 0.064 + 0.014 * t, { rows: 56, seg: 16, flat: 0.26, face: V(0, 0, -1), tone: (t) => (Math.floor(t * 17) % 2 ? { c: 0x1f4f9a, r: 0.5 } : GOLD), bone: (t) => [B.head, B.chest, smooth(0.45, 0.95, t)] });
    return { hat: [HY + 0.074, HZ - 0.020, 0.070], eyes: [HY + 0.036, HZ + 0.070, 0.040, 0.9] };
  },
  mummy(h) {
    const { b, s, l, rig } = h; neck(h); orb(b, s, [0, HY, HZ], [0.083, 0.124, 0.101], { n: 52, m: 60, paint: true, f: (p) => { const lo = smooth(-0.02, -0.11, p.y); p.x *= 1 - 0.20 * lo; const q = 1 + 0.018 * Math.abs(Math.sin(p.y * 142 + p.x * 9)); p.x *= q; p.z *= q; if (p.z > 0) p.z -= 0.012 * G(p.y - 0.004, 0.014) * smooth(0.075, 0.03, Math.abs(p.x)); } });
    pair((k) => b.add(ball(0.0075, 12, 8), { c: 0xd8f26a, r: 0.3, e: 1.05 }, at(k * 0.032, HY + 0.001, HZ + 0.087))); const c = rig.hang(B.head, V(0.046, HY - 0.030, HZ - 0.094), V(0.2, -0.75, -0.62), 5, 0.055, 0.06, 0.012); strand(b, c, () => [0.015, 0.0022], { c: light(l.skin, 0.08), r: 0.9 }, { root: 0.02, face: V(0, 0.4, -1) });
    return { hat: [HY + 0.046, HZ - 0.004, 0.094], eyes: [HY, HZ + 0.096, 0.033], lid: true };
  },
  monkey({ b, s, l, rig }) {
    const F: Skin = { c: mix(l.skin, 0xf2cfa6, 0.70), r: 0.62 }, C: P3 = [0, HY + 0.006, HZ], r: P3 = [0.084, 0.106, 0.094], heart = (p: Vector3) => p.z > 0 && (Math.hypot((Math.abs(p.x) - 0.024) / 0.031, (p.y - 0.004) / 0.032) < 1 || Math.hypot(p.x / 0.043, (p.y + 0.045) / 0.040) < 1);
    const shape = (p: Vector3) => { if (p.z > 0) p.z += 0.024 * G(p.x, 0.036) * G(p.y + 0.050, 0.027) + 0.007 * G(p.y - 0.034, 0.010) * G(Math.abs(p.x) - 0.024, 0.030) - 0.008 * G(p.y - 0.006, 0.012) * G(Math.abs(p.x) - 0.030, 0.015); };
    neck({ b, s } as Ctx); orb(b, s, C, r, { n: 56, m: 42, dense: 0.6, f: shape, alt: (p) => [F.c, p.z > 0 ? 0.03 * Math.max(1 - Math.hypot((Math.abs(p.x) - 0.024) / 0.031, (p.y - 0.004) / 0.032), 1 - Math.hypot(p.x / 0.043, (p.y + 0.045) / 0.040)) : -0.02] }); const on = (x: number, y: number, out: Vector3) => { const q = y - C[1]; out.set(x, q, r[2] * Math.sqrt(Math.max(0, 1 - (x / r[0]) ** 2 - (q / r[1]) ** 2))); shape(out); out.y += C[1]; out.z += C[2] + 0.0016; return out; };
    band(b, on, -0.037, 0.037, (x) => HY - 0.064 + 6 * x * x - 0.0022, (x) => HY - 0.064 + 6 * x * x + 0.0022, INK, 18, 1); pair((k) => { b.add(ball(0.0125, 16, 12), { c: 0xf4d27a, r: 0.14 }, at(k * 0.030, HY + 0.012, HZ + 0.083)); b.add(ball(0.0064, 10, 8), EYE, at(k * 0.0295, HY + 0.012, HZ + 0.0925)); ell(b, INK, [k * 0.0075, HY - 0.024, HZ + 0.116], [0.0034, 0.0045, 0.004]); ell(b, s, [k * 0.094, HY + 0.004, HZ - 0.010], [0.030, 0.034, 0.0105], [0, k * -0.5, 0]); ell(b, F, [k * 0.096, HY + 0.004, HZ - 0.002], [0.021, 0.025, 0.008], [0, k * -0.5, 0]); });
    tufts(b, 1100, (u, v, p, out) => { const a = u * TAU, y = 1 - 1.86 * v, q = Math.sqrt(Math.max(0, 1 - y * y)); out.set(q * Math.sin(a), y, q * Math.cos(a)); p.set(out.x * r[0], out.y * r[1], out.z * r[2]); if (heart(p)) return null; p.y += C[1]; p.z += C[2]; return p.y > under(l, HY + 0.024) ? null : [B.head, B.head, 0]; }, s, { len: 0.030, w: 0.0068, lean: [0, -0.5, -0.8], stand: 0.55 });
    const t = rig.hang(B.pelvis, V(0, 0.965, -0.115), V(0, 0.10, -1), 7, 0.078, 0.62, 0.02); b.fuzz = 0.8; strand(b, t, (q) => [0.020 - 0.006 * q, 0.020 - 0.006 * q], s, { root: 0.04, face: V(0, 1, 0), alt: (q) => (q > 0.86 ? { ...s, c: dark(l.skin, 0.45) } : undefined) }); b.fuzz = 0;
    return { hat: [HY + 0.026, HZ - 0.004, 0.0905], eyes: [HY + 0.010, HZ + 0.096, 0.030, 0.95] };
  },
  grey({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.036); const wet: Skin = { ...s, r: 0.34 }; orb(b, wet, [0, HY + 0.026, HZ], [0.104, 0.118, 0.116], { n: 64, m: 46, f: (p) => { const lo = smooth(0.026, -0.112, p.y); p.x *= 1 - 0.55 * lo; p.z *= 1 - 0.34 * lo; if (p.z > 0) p.z -= 0.008 * G(Math.abs(p.x) - 0.040, 0.026) * G(p.y + 0.030, 0.022); p.y -= 0.022 * lo; } });
    pair((k) => { ell(b, { c: 0x07080a, r: 0.05 }, [k * 0.0405, HY - 0.004, HZ + 0.079], [0.0315, 0.0185, 0.0125], [0.18, k * 0.44, k * -0.52], 26, 18); ell(b, { c: dark(l.skin, 0.55), r: 0.5 }, [k * 0.0055, HY - 0.048, HZ + 0.0885], [0.0018, 0.0036, 0.002]); for (let i = 0; i < 7; i++) { const a = k * (0.35 + 0.30 * i), y = 0.075 + 0.022 * Math.sin(i * 2.1), q = Math.sqrt(1 - (y / 0.118) ** 2); b.add(ball(0.0030, 8, 6), { c: 0x8ff2d0, r: 0.4, e: 1.1 }, at(Math.sin(a) * 0.104 * q, HY + 0.026 + y, HZ + Math.cos(a) * 0.116 * q)); } });
    ell(b, { c: dark(l.skin, 0.62), r: 0.6 }, [0, HY - 0.070, HZ + 0.0775], [0.0135, 0.0018, 0.004]);
    return { hat: [HY + 0.070, HZ, 0.106], eyes: [HY + 0.000, HZ + 0.106, 0.040, 1.25] };
  },
  breaker({ b, s, l }) { // a switch box with opinions
    const DK: Skin = { c: dark(l.skin, 0.55), r: 0.5, m: 0.3 }, ST: Skin = { c: 0xb4b8bc, r: 0.3, m: 0.85 }, P: Skin = { c: 0xe9e2d0, r: 0.22 }, body = { ...s, r: 0.42, m: 0.25 }; b.on(B.neck, () => { for (let i = 0; i < 6; i++) ring(0.036, 0.0085, turn(Math.PI / 2, 0, 0).setPosition(0, 1.500 + i * 0.016, -0.004), { c: 0x17181a, r: 0.7 }, b); });
    b.add(block(0.176, 0.214, 0.150, 0.012), body, at(0, HY + 0.008, HZ - 0.006)); b.add(block(0.156, 0.194, 0.014, 0.005), body, at(0, HY + 0.008, HZ + 0.074)); b.add(block(0.140, 0.074, 0.010, 0.004), DK, at(0, HY + 0.044, HZ + 0.081)); for (const y of [0.075, -0.055]) b.add(rod(V(-0.082, HY + y - 0.014, HZ + 0.078), V(-0.082, HY + y + 0.014, HZ + 0.078), 0.0055, 0.0055, 8), ST);
    pair((k) => { const x = k * 0.036, y = HY + 0.044, z = HZ + 0.088; b.add(rod(V(x, y, z - 0.004), V(x, y, z + 0.005), 0.029, 0.029, 28), ST); b.add(rod(V(x, y, z), V(x, y, z + 0.006), 0.0245, 0.0245, 28), { c: k > 0 ? 0xffd27a : 0xf3ead2, r: 0.3, e: k > 0 ? 1.1 : 0.35 }); b.add(rod(V(x, y, z + 0.0075), V(x + k * 0.012, y + 0.014, z + 0.0075), 0.0026, 0.0014, 6), { c: 0x9c1a12, r: 0.4 }); b.add(ball(0.0045, 8, 6), INK, at(x, y, z + 0.007)); for (let i = -3; i <= 3; i++) { const a = i * 0.42; b.add(block(0.0018, 0.005, 0.001, 0.0004), INK, turn(0, 0, -a).setPosition(x + Math.sin(a) * 0.020, y + Math.cos(a) * 0.020, z + 0.0062)); }
      b.add(spin([[0, 0], [0.020, 0], [0.026, 0.006], [0.015, 0.012], [0.026, 0.020], [0.026, 0.024], [0.014, 0.030], [0.022, 0.038], [0.020, 0.042], [0.010, 0.046], [0.0, 0.048]].map(([r, x]) => [r, k * x] as [number, number]), 24), P, at(k * 0.088, HY + 0.030, HZ - 0.006)); b.add(rod(V(k * 0.134, HY + 0.030, HZ - 0.006), V(k * 0.146, HY + 0.030, HZ - 0.006), 0.006), ST); b.add(block(0.012, 0.014, 0.012, 0.002), ST, at(k * 0.074, HY - 0.084, HZ + 0.080)); });
    b.add(block(0.030, 0.018, 0.012, 0.003), INK, at(0, HY - 0.012, HZ + 0.083)); b.add(rod(V(0, HY - 0.012, HZ + 0.084), V(0, HY - 0.002, HZ + 0.112), 0.0055, 0.0065, 10), { c: 0xc2281a, r: 0.35 }); for (let i = 0; i < 5; i++) b.add(block(0.094 - Math.abs(i - 2) * 0.008, 0.0062, 0.004, 0.0015), INK, at(0, HY - 0.040 - i * 0.0115, HZ + 0.0805));
    b.add(rod(V(0.052, HY + 0.112, HZ - 0.03), V(0.052, HY + 0.150, HZ - 0.03), 0.013, 0.013, 16), ST); b.add(rod(V(0.052, HY + 0.150, HZ - 0.03), V(0.052, HY + 0.166, HZ - 0.03), 0.011, 0.006, 16), { c: 0xff3a1e, r: 0.25, e: 0.9 });
    return { hat: [HY + 0.108, HZ - 0.006, 0.090], eyes: [HY + 0.044, HZ + 0.096, 0.036, 1.05] };
  },
  tube({ b, s, l }) { // an old set, tuned between stations
    const DK: Skin = { c: 0x17181b, r: 0.45 }, ST: Skin = { c: 0xc9ccd0, r: 0.25, m: 0.9 }, wood: Skin = { ...s, r: 0.38, m: 0 }; b.on(B.neck, () => b.add(rod(V(0, 1.47, -0.008), V(0, 1.61, 0), 0.030, 0.030, 16), DK)); b.add(block(0.270, 0.212, 0.150, 0.016), wood, at(0, HY + 0.022, HZ + 0.006)); b.add(block(0.200, 0.160, 0.080, 0.02), DK, at(0, HY + 0.022, HZ - 0.092)); b.add(block(0.246, 0.186, 0.012, 0.008), { c: dark(l.skin, 0.65), r: 0.4 }, at(0, HY + 0.022, HZ + 0.080));
    const n = 22, m = 16, v0 = b.count, t0 = b.tris, S: Skin = { c: 0x0c1416, r: 0.10, e: 0.85 }; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, v = (j / m) * 2 - 1, x = u * Math.sqrt(1 - 0.16 * v * v) * 0.088 - 0.020, y = -v * Math.sqrt(1 - 0.16 * u * u) * 0.082, q = b.vert(x, HY + 0.022 + y, HZ + 0.085 + 0.014 * (1 - 0.5 * u * u - 0.5 * v * v), 0, 0, 1, _c.set(S.c), S); mapTo(b, q, R.head, i / n, j / m); if (i < n && j < m) { const a = v0 + j * (n + 1) + i, e = a + n + 1; b.tri(a, e, a + 1); b.tri(a + 1, e, e + 1); } } b.smooth(v0, t0);
    for (let i = 0; i < 2; i++) { b.add(rod(V(0.100, HY + 0.080 - i * 0.042, HZ + 0.084), V(0.100, HY + 0.080 - i * 0.042, HZ + 0.102), 0.015, 0.013, 20), ST); b.add(block(0.003, 0.018, 0.004, 0.001), DK, turn(0, 0, 0.7 + i).setPosition(0.100, HY + 0.080 - i * 0.042, HZ + 0.103)); } for (let i = 0; i < 6; i++) b.add(block(0.032, 0.004, 0.004, 0.001), DK, at(0.100, HY - 0.006 - i * 0.0095, HZ + 0.087));
    b.add(ball(0.030, 18, 10), DK, new Matrix4().makeScale(1, 0.5, 1).setPosition(0, HY + 0.130, HZ - 0.012)); pair((k) => { const e = V(k * 0.110, HY + 0.330, HZ - 0.040); b.add(rod(V(k * 0.008, HY + 0.136, HZ - 0.012), e, 0.0030, 0.0018, 7), ST); b.add(ball(0.0065, 10, 8), ST, at(e.x, e.y, e.z)); });
    return { hat: [HY + 0.128, HZ - 0.004, 0.100], eyes: [HY + 0.050, HZ + 0.112, 0.042, 1.3] };
  },
  pylon({ b, s, l }) {
    const O: Skin = { ...s, r: 0.45 }; neck({ b, s: { c: 0x17181a, r: 0.8 } } as Ctx, { c: 0x17181a, r: 0.8 }); b.add(block(0.268, 0.024, 0.268, 0.008), { c: dark(l.skin, 0.12), r: 0.55 }, at(0, HY - 0.112, HZ)); const rings: Ring[] = []; for (let i = 0; i <= 30; i++) { const t = i / 30, y = lerp(HY + 0.262, HY - 0.106, t), r = lerp(0.030, 0.112, t ** 1.04); rings.push({ y, x: 0, z: HZ, rx: r, rz: r, s: O, k: 1, b: [B.head, B.head, 0] }); }
    tube(b, rings, { seg: 44, a0: Math.PI / 2, rect: R.head, y0: HY + 0.135, y1: HY - 0.135 }); ring(0.030, 0.0048, turn(Math.PI / 2, 0, 0).setPosition(0, HY + 0.262, HZ), O, b);
    return { hat: [HY + 0.196, HZ, 0.048], eyes: [HY + 0.014, HZ + 0.092, 0.030, 0.95] };
  },
  chum({ b, s, l }) {
    const W: Skin = { c: light(l.skin, 0.72), r: 0.4 }, S0: Skin = { ...s, r: 0.36 }, C: P3 = [0, HY + 0.014, HZ - 0.006], fwd = V(0, 0.36, 0.93).normalize(); horn(b, S0, [V(0, 1.450, -0.012), V(0, 1.545, -0.007), V(0, 1.640, 0)], (t) => 0.052 + 0.040 * smooth(0.26, 0.62, t), { rows: 22, seg: 30, bone: () => [B.neck, B.neck, 0] });
    orb(b, S0, C, [0.100, 0.118, 0.110], { n: 64, m: 48, f: (p, _a, d) => { const k = Math.max(0, d.dot(fwd)); p.addScaledVector(fwd, 0.105 * k ** 4.5); p.x *= 1 + 0.10 * smooth(0.0, -0.06, p.y); if (p.z > 0) p.z -= 0.020 * G(p.y + 0.035, 0.022) * smooth(0.09, 0.05, Math.abs(p.x)); }, alt: (p) => [W.c, p.z > -0.03 ? Math.min(0.012 - 0.10 * smooth(0.06, 0.11, Math.abs(p.x)) - p.y, p.z + 0.012) : -0.02] });
    ell(b, { c: 0x4a0f14, r: 0.35 }, [0, HY - 0.024, HZ + 0.070], [0.064, 0.027, 0.028]); const T: Skin = { c: 0xfaf6ea, r: 0.2 }; for (let r = 0; r < 2; r++) for (let i = 0; i < 11; i++) { const a = ((i + 0.5) / 11 - 0.5) * 2.05, up = !r, q = new ConeGeometry(0.0078, up ? 0.022 : 0.018, 4); b.add(q, T, turn(up ? Math.PI : 0, a, 0).setPosition(Math.sin(a) * 0.064, HY - 0.024 + (up ? 0.017 : -0.021) * Math.sqrt(Math.max(0.15, 1 - (Math.sin(a) * 0.9) ** 2)), HZ + (up ? 0.064 : 0.052) + Math.cos(a) * 0.045)); }
    pair((k) => { b.add(ball(0.0125, 16, 12), EYE, at(k * 0.086, HY + 0.046, HZ + 0.058)); ell(b, INK, [k * 0.022, HY + 0.056, HZ + 0.164], [0.004, 0.0035, 0.006]); b.on(B.neck, () => { for (let i = 0; i < 4; i++) { const z = 0.016 - i * 0.018; ell(b, { c: dark(l.skin, 0.55), r: 0.6 }, [k * Math.sqrt(0.0921 ** 2 - (z + 0.006) ** 2), 1.584 - i * 0.004, z], [0.0022, 0.024, 0.0026], [0.18, 0, 0]); } }); });
    horn(b, S0, [V(0, HY + 0.090, HZ - 0.050), V(0, HY + 0.150, HZ - 0.086), V(0, HY + 0.205, HZ - 0.142)], (t) => 0.052 * (1 - t ** 1.3) + 0.001, { rows: 14, seg: 14, flat: 0.20, face: V(1, 0, 0) });
    return { hat: [HY + 0.086, HZ + 0.020, 0.088, -0.20], eyes: [HY + 0.092, HZ + 0.116, 0.050, 1.45] };
  },
  dart({ b, s, l }) {
    const wet: Skin = { ...s, r: 0.16 }, C: P3 = [0, HY - 0.004, HZ + 0.004], r: P3 = [0.116, 0.084, 0.108]; neck({ b, s: wet } as Ctx, wet, 0.056); orb(b, wet, C, r, { n: 60, m: 40, paint: true, f: (p) => { if (p.z > 0) p.z += 0.012 * G(p.y + 0.004, 0.03); p.y -= 0.012 * smooth(0.02, 0.08, p.y) * G(p.x, 0.045); } });
    const on = (x: number, y: number, out: Vector3) => { const h = Math.sqrt(Math.max(0, 1 - (y / r[1]) ** 2)); out.set(Math.sin(x) * h * r[0], y, Math.cos(x) * h * r[2]); if (out.z > 0) out.z += 0.012 * G(out.y + 0.004, 0.03); out.x *= 1.012; out.z *= 1.012; out.y += C[1]; out.z += C[2]; return out; }; band(b, on, -1.45, 1.45, (x) => -0.020 + 0.012 * x * x * 0.8 - 0.0022, (x) => -0.020 + 0.012 * x * x * 0.8 + 0.0020, INK, 44, 1);
    pair((k) => { const e: P3 = [k * 0.066, HY + 0.064, HZ + 0.040]; ell(b, { ...wet, c: l.skin }, e, [0.036, 0.035, 0.036]); eyeball(b, [e[0] + k * 0.008, e[1] + 0.002, e[2] + 0.012], 0.0315, [k * 0.42, 0.10, 0.90], { c: 0x101014, r: 0.08 }, 0xf0b428, (u, v) => Math.min(1 - Math.hypot(u / 0.86, v / 0.62), Math.hypot(u / 0.64, v / 0.17) - 1), 40); b.add(ball(0.0045, 8, 6), { c: 0xffffff, r: 0.2, e: 0.4 }, at(e[0] + k * 0.012, e[1] + 0.019, e[2] + 0.0375)); ell(b, INK, [k * 0.013, HY + 0.028, HZ + 0.116], [0.003, 0.0026, 0.003]); });
    return { hat: [HY + 0.084, HZ - 0.030, 0.078], eyes: [HY + 0.066, HZ + 0.090, 0.068, 1.35] };
  },
  coo({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.052); orb(b, s, [0, HY + 0.018, HZ - 0.002], [0.074, 0.080, 0.084], { n: 36, m: 26, dark: () => 0.72 }); horn(b, { c: 0x3b3436, r: 0.35 }, [V(0, HY + 0.012, HZ + 0.066), V(0, HY + 0.008, HZ + 0.108), V(0, HY - 0.010, HZ + 0.146)], (t) => 0.019 * (1 - t ** 1.5) + 0.001, { rows: 14, seg: 12, flat: 0.8 }); ell(b, { c: 0xf1ece2, r: 0.7 }, [0, HY + 0.026, HZ + 0.090], [0.016, 0.0105, 0.017]);
    pair((k) => { ell(b, { c: 0xd9d2cc, r: 0.6 }, [k * 0.058, HY + 0.030, HZ + 0.044], [0.013, 0.017, 0.017]); ell(b, { c: 0xf06a1e, r: 0.12, e: 0.15 }, [k * 0.063, HY + 0.030, HZ + 0.047], [0.0125, 0.0135, 0.0135]); ell(b, EYE, [k * 0.0695, HY + 0.030, HZ + 0.050], [0.0075, 0.0072, 0.0072]); });
    tufts(b, 560, (u, v, p, out) => { const a = u * TAU, y = 1 - 1.8 * v, q = Math.sqrt(Math.max(0, 1 - y * y)); out.set(q * Math.sin(a), y, q * Math.cos(a)); p.set(out.x * 0.074, HY + 0.018 + out.y * 0.080, HZ - 0.002 + out.z * 0.084); return p.z > HZ + 0.070 || p.y > under(l, HY + 0.050) || Math.hypot(Math.abs(p.x) - 0.062, p.y - HY - 0.030, p.z - HZ - 0.046) < 0.020 ? null : [B.head, B.head, 0]; }, s, { len: 0.026, w: 0.0085, lean: [0, -0.8, -0.7], stand: 0.20, tone: 0.25 });
    for (const [c, seed] of [[0x2f8a6a, 1], [0x7a4a9a, 2], [mix(l.skin, 0x2a3a4a, 0.4), 3]]) tufts(b, 230, (u, v, p, out) => { const a = u * TAU; out.set(Math.sin(a), 0.1, Math.cos(a)); p.set(Math.sin(a) * (0.058 + 0.040 * v), 1.630 - 0.145 * v, -0.004 + Math.cos(a) * (0.060 + 0.034 * v)); return [B.head, B.chest, smooth(0.15, 0.9, v)]; }, { c, r: 0.22, m: 0.45 }, { len: 0.036, w: 0.011, lean: [0, -1, 0], stand: 0.24, seed: seed * 5, tone: 0.4 });
    return { hat: [HY + 0.058, HZ - 0.008, 0.078], eyes: [HY + 0.030, HZ + 0.078, 0.048, 0.9] };
  },
  morel({ b, s, l }) {
    neck({ b, s } as Ctx, s, 0.056); orb(b, s, [0, HY - 0.040, HZ - 0.004], [0.077, 0.084, 0.078], { n: 48, m: 32, paint: true }); // honeycombed cap
    const cap: Skin = { c: mix(l.skin, 0x6b4326, 0.72), r: 0.75 }, U = 96, W = 54, v0 = b.count, t0 = b.tris, pits: [number, number, number][] = []; for (let i = 0; i < 74; i++) { const v = (i + 0.5) / 74; pits.push([(i * 2.39996) % TAU, 1 - v, 0.55 + 0.45 * hash(i)]); }
    const prof = (t: number) => 0.112 * Math.sin(Math.PI * Math.min(0.5, 0.06 + t * 0.62)) ** 0.9 * (1 - 0.12 * smooth(0.86, 1, t));
    for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) { const t = j / W, a = (i / U) * TAU, y = HY + 0.200 - t * 0.206, r = prof(t); let d = 9, e = 9; for (const [pa, pt] of pits) { let q = Math.abs(a - pa); q = Math.min(q, TAU - q); const k = Math.hypot(q * r, (t - pt) * 0.206); if (k < d) { e = d; d = k; } else if (k < e) e = k; } const w = smooth(0.0, 0.0085, e - d), rr = Math.max(0.002, r + 0.006 - 0.015 * w) * (t > 0.985 ? 0.90 : 1), v = b.vert(Math.sin(a) * rr, y, HZ - 0.004 + Math.cos(a) * rr, 0, 1, 0, _c.set(cap.c), cap); b.shade(v, lerp(1.35, 0.42, w)); if (i < U && j < W) { const q = v0 + j * (U + 1) + i, z = q + U + 1; b.tri(q, z, q + 1); b.tri(q + 1, z, z + 1); } }
    b.smooth(v0, t0); const lip = b.count; b.add(rod(V(0, HY - 0.006, HZ - 0.004), V(0, HY - 0.002, HZ - 0.004), 0.092, 0.092, 40), cap); for (let i = lip; i < b.count; i++) b.shade(i, 0.35);
    return { hat: [HY + 0.120, HZ - 0.004, 0.082], eyes: [HY - 0.034, HZ + 0.076, 0.026, 0.8] };
  },
  sal({ b, s, l }) {
    const C: P3 = [0, HY + 0.016, HZ - 0.004], r: P3 = [0.094, 0.152, 0.094], rib = (a: number) => 1 - 0.085 * Math.abs(Math.sin(7 * a)); b.on(B.neck, () => b.add(rod(V(0, 1.45, -0.01), V(0, 1.62, 0), 0.070, 0.078, 22), s));
    orb(b, s, C, r, { n: 112, m: 34, paint: true, f: (p, a) => { const k = rib(a), y = p.y / r[1], w = Math.min(1, (1 - Math.abs(y) ** 3.4) ** 0.36 / Math.max(0.05, Math.sqrt(1 - y * y))); p.x *= k * w; p.z *= k * w; } }); const spine: Skin = { c: 0xf2ead2, r: 0.5 };
    for (let j = 0; j < 13; j++) for (let i = 0; i < 14; i++) { const a = ((i + 0.0) / 14) * TAU, y = -0.90 + j * 0.142, w = (1 - Math.abs(y) ** 3.4) ** 0.36; if (Math.cos(a) > 0.80 && y > -0.62 && y < 0.36) continue; const p = V(Math.sin(a) * r[0] * w, C[1] + y * r[1], C[2] + Math.cos(a) * r[2] * w), o = V(Math.sin(a), y * 0.6, Math.cos(a)).normalize(); for (let q = 0; q < 3; q++) { const d = o.clone().add(V((hash(i * 7 + j * 3 + q) - 0.5) * 1.1, (hash(i + j * 11 + q * 5) - 0.5) * 1.1, (hash(i * 3 + j + q * 9) - 0.5) * 1.1)).normalize(); b.add(rod(p, p.clone().addScaledVector(d, 0.019), 0.0011, 0.0003, 3, true), spine); } }
    pair((k) => horn(b, s, k > 0 ? [V(0.076, HY + 0.010, HZ - 0.006), V(0.128, HY + 0.010, HZ - 0.006), V(0.146, HY + 0.040, HZ - 0.006), V(0.146, HY + 0.108, HZ - 0.006)] : [V(-0.076, HY + 0.044, HZ - 0.006), V(-0.120, HY + 0.044, HZ - 0.006), V(-0.136, HY + 0.070, HZ - 0.006), V(-0.136, HY + 0.114, HZ - 0.006)], (t) => 0.026 * (1 - 0.35 * smooth(0.86, 1, t)), { rows: 18, seg: 16, ridge: (_t, a) => -0.003 * Math.abs(Math.sin(a * 4)) }));
    const F = [V(0, 0, 0)]; void F; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; ell(b, { c: i % 2 ? 0xe84a86 : 0xf27aa6, r: 0.55 }, [Math.sin(a) * 0.024, HY + 0.178, HZ - 0.004 + Math.cos(a) * 0.024], [0.0095, 0.005, 0.021], [-0.55, a, 0], 10, 8); } b.add(ball(0.010, 12, 8), { c: 0xf6cf45, r: 0.7 }, at(0, HY + 0.180, HZ - 0.004));
    return { hat: [HY + 0.090, HZ - 0.004, 0.098], eyes: [HY + 0.002, HZ + 0.088, 0.030, 0.95] };
  },
  gill({ b, s, l }) {
    const wet: Skin = { ...s, r: 0.28 }, C: P3 = [0, HY - 0.002, HZ + 0.004], r: P3 = [0.120, 0.086, 0.100]; neck({ b, s: wet } as Ctx, wet, 0.058); orb(b, wet, C, r, { n: 56, m: 38, paint: true, f: (p) => { p.y -= 0.010 * smooth(0.03, 0.08, p.y); } });
    const on = (x: number, y: number, out: Vector3) => { const h = Math.sqrt(Math.max(0, 1 - (y / r[1]) ** 2)); return out.set(Math.sin(x) * h * r[0] * 1.012, C[1] + y, C[2] + Math.cos(x) * h * r[2] * 1.012); }; band(b, on, -0.62, 0.62, (x) => -0.030 + 0.045 * x * x - 0.0020, (x) => -0.030 + 0.045 * x * x + 0.0020, { c: dark(l.skin, 0.62), r: 0.6 }, 28, 1); const red: Skin = { c: mix(l.skin, 0xd8304a, 0.72), r: 0.5 };
    pair((k) => { b.add(ball(0.0118, 16, 12), EYE, at(k * 0.078, HY + 0.012, HZ + 0.074)); b.add(ball(0.0036, 8, 6), { c: 0xffffff, r: 0.2, e: 0.5 }, at(k * 0.076, HY + 0.018, HZ + 0.0845)); // three feathery gills a side
      [[0.052, 0.62, 0.150], [0.016, 0.16, 0.165], [-0.022, -0.22, 0.140]].forEach(([y, up, L], q) => { const p0 = V(k * 0.100, HY + y, HZ - 0.030), P = [p0, p0.clone().add(V(k * L * 0.55, up * L * 0.55, -0.018)), p0.clone().add(V(k * L * 0.86, up * L + 0.030, -0.050))], c = new CatmullRomCurve3(P); horn(b, red, P, (t) => 0.0105 * (1 - 0.7 * t), { rows: 14, seg: 8 }); const pt = V(), d = V(); tufts(b, 130, (u, v, p, out) => { c.getPoint(0.08 + 0.92 * v, pt); c.getTangent(v, d); const a = u * TAU; out.set(0, Math.cos(a), Math.sin(a)).addScaledVector(d, 0.35).normalize(); p.copy(pt); return [B.head, B.head, 0]; }, { ...red, c: light(red.c, 0.18) }, { len: 0.030, w: 0.0036, lean: [k * 0.5, 0, 0], stand: 1.5, seed: q * 7 + (k > 0 ? 0 : 40) }); }); });
    return { hat: [HY + 0.050, HZ - 0.002, 0.108], eyes: [HY + 0.012, HZ + 0.098, 0.058, 1.35] };
  },
  kiln({ b, s, l }) {
    const rock = (c: P3, r: P3, seed: number, d = 2, bone: number = B.head) => { const g = new IcosahedronGeometry(1, d), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise3(x * 1.7 + seed, y * 1.7, z * 1.7) - 0.5) * 0.42; p.setXYZ(i, x * k * r[0], y * k * r[1], z * k * r[2]); } g.computeVertexNormals(); b.on(bone, () => b.add(g, s, at(c[0], c[1], c[2]))); };
    rock([0, 1.535, -0.012], [0.082, 0.080, 0.078], 2, 1, B.neck); rock([0, HY + 0.028, HZ - 0.008], [0.112, 0.112, 0.104], 5); rock([0, HY - 0.052, HZ + 0.012], [0.094, 0.052, 0.092], 9, 1); rock([0, HY + 0.070, HZ + 0.052], [0.094, 0.026, 0.050], 12, 1);
    const hot: Skin = { c: 0xff6a14, r: 0.9, e: 0.95 }, iron: Skin = { c: 0x1b1a1c, r: 0.5, m: 0.6 }; pair((k) => { b.add(block(0.038, 0.013, 0.020, 0.004), hot, turn(0, k * 0.30, k * 0.20).setPosition(k * 0.040, HY + 0.030, HZ + 0.090)); for (const P of [[V(k * 0.112, HY + 0.060, HZ + 0.010), V(k * 0.106, HY + 0.020, HZ + 0.034), V(k * 0.100, HY - 0.010, HZ + 0.020), V(k * 0.092, HY - 0.052, HZ + 0.034)], [V(k * 0.030, HY + 0.140, HZ - 0.010), V(k * 0.054, HY + 0.118, HZ - 0.060), V(k * 0.040, HY + 0.070, HZ - 0.098), V(k * 0.060, HY + 0.010, HZ - 0.094)]]) b.add(pipe(P, 0.0055, 5, 14), hot); });
    b.add(block(0.110, 0.044, 0.020, 0.006), hot, at(0, HY - 0.046, HZ + 0.094)); for (let i = 0; i < 6; i++) b.add(rod(V(-0.048 + i * 0.0192, HY - 0.072, HZ + 0.108), V(-0.048 + i * 0.0192, HY - 0.020, HZ + 0.108), 0.0042, 0.0042, 7), iron); for (const y of [-0.072, -0.020]) b.add(block(0.120, 0.009, 0.016, 0.003), iron, at(0, HY + y, HZ + 0.104)); b.add(rod(V(0.040, HY + 0.110, HZ - 0.034), V(0.046, HY + 0.196, HZ - 0.044), 0.020, 0.020, 14), iron); b.add(rod(V(0.046, HY + 0.190, HZ - 0.044), V(0.047, HY + 0.206, HZ - 0.046), 0.026, 0.026, 14), iron); b.add(rod(V(0.0468, HY + 0.2035, HZ - 0.0456), V(0.0472, HY + 0.208, HZ - 0.0462), 0.017, 0.017, 12), hot); void l;
    return { hat: [HY + 0.084, HZ - 0.010, 0.104], eyes: [HY + 0.032, HZ + 0.108, 0.040, 1.15] };
  },
};
export const HUMAN: Fit = { hat: [HY + 0.044, HZ - 0.006, 0.0935], eyes: [HY - 0.002, HZ + 0.092, 0.034], lid: true };
/** Build the head for this look and say how things fit on it. */
export function makeHead(h: Ctx): Fit { let fit = HUMAN; h.b.on(B.head, () => { const f = MAKE[h.l.who]; if (f) fit = f(h); else people(h); }); return fit; }
