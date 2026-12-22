/**
 * Body language. A pose is a flat list of numbers in root space (origin on the ground between the wheels, +z travel,
 * +y up, +x left), so any two can be blended. Hands and feet carry a weight that locks them on to the bars or pegs.
 * Angles are pitch (+ forward), yaw (+ left), roll (+ right side down).
 */
import { Matrix4, Vector3 } from 'three';
import { DEG, TAU, V, clamp, easeInOut, hump, lerp, sat, smooth } from '../core/math';

export const HIP = 0, HIPE = 3, CHEST = 6, HEAD = 9, SHRUG = 12, HAND = 14, FOOT = 42, N = 62;
/** Offsets inside a hand block (14 numbers) and a foot block (10). */
export const H = { p: 0, dir: 3, thumb: 6, pole: 9, grip: 12, curl: 13 }, F = { p: 0, toe: 3, pole: 6, peg: 9 };
export type Pose = Float32Array;
export const newPose = (): Pose => new Float32Array(N);

export interface Ctx {
  /** Bike to root, including wheelie pitch and any trick tilt. */
  m: Matrix4;
  /** Nose-up angle of the bike. */
  pitch: number;
  /** Trick phase 0..1 and which way it goes (+1 = right). */
  ph: number; side: number;
  t: number;
  /** Walk cycle position, in cycles. */
  gait: number;
  /** Vamp walk: how far the bike has swung round under the feet, and whether it is on the way out (1) or back (-1). */
  yaw: number; step: number;
  /** 0..1 rolling backwards: look where you're going. */
  back: number;
  crouch: number; steer: number; stand: number; bal: number;
}

type V3 = readonly [number, number, number];
const _v = V();
const S = (i: number) => (i ? -1 : 1); // index 0 is the left side (+x)

const set = (P: Pose, o: number, v: V3) => { P[o] = v[0]; P[o + 1] = v[1]; P[o + 2] = v[2]; };
const deg = (P: Pose, o: number, a: number, b = 0, c = 0) => set(P, o, [a * DEG, b * DEG, c * DEG]);
/** A point fixed to the bike. */
const on = (c: Ctx, x: number, y: number, z: number): V3 => { _v.set(x, y, z).applyMatrix4(c.m); return [_v.x, _v.y, _v.z]; };
const hand = (P: Pose, i: number, p: V3, dir: V3, thumb: V3, curl = 0.25, grip = 0, pole: V3 = [S(i) * 0.75, -0.45, -0.5]) => { const o = HAND + i * 14; set(P, o, p); set(P, o + H.dir, dir); set(P, o + H.thumb, thumb); set(P, o + H.pole, pole); P[o + H.grip] = grip; P[o + H.curl] = curl; };
const foot = (P: Pose, i: number, p: V3, toe: V3 = [0, 0, 1], peg = 0, pole: V3 = [S(i) * 0.22, 0.1, 1]) => { const o = FOOT + i * 10; set(P, o, p); set(P, o + F.toe, toe); set(P, o + F.pole, pole); P[o + F.peg] = peg; };
const grips = (P: Pose, pole?: V3) => { for (const i of [0, 1]) hand(P, i, [S(i) * 0.33, 1.1, 0.25], [0, -0.3, 1], [-S(i), 0, 0], 1, 1, pole && [S(i) * pole[0], pole[1], pole[2]]); };
const pegs = (P: Pose, splay = 0.22) => { for (const i of [0, 1]) foot(P, i, [S(i) * 0.125, 0.45, -0.15], [S(i) * 0.12, -0.05, 1], 1, [S(i) * splay, 0.15, 1]); };

/** Turn a whole pose about the vertical and move it by `-off`: for when the frame it is measured in has just been turned the other way. */
export function turnPose(P: Pose, ang: number, off: Vector3) {
  const c = Math.cos(ang), s = Math.sin(ang), at = (o: number, k: number) => { const x = P[o], z = P[o + 2]; P[o] = x * c + z * s - off.x * k; P[o + 2] = z * c - x * s - off.z * k; };
  at(HIP, 1); for (const o of [HIPE, CHEST, HEAD]) P[o + 1] += ang;
  for (const i of [0, 1]) { const h = HAND + i * 14, f = FOOT + i * 10; at(h, 1); at(h + H.dir, 0); at(h + H.thumb, 0); at(h + H.pole, 0); at(f, 1); at(f + F.toe, 0); at(f + F.pole, 0); }
}
export function blend(out: Pose, a: Pose, b: Pose, w: number) { for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * w; return out; }

// ---------------------------------------------------------------------------------------------- riding
/** Rolling backwards you look over your shoulder. */
const lookBack = (P: Pose, c: Ctx) => { const k = c.back; if (k < 0.01) return; P[HIPE + 1] += 0.16 * k; P[CHEST + 1] += 0.62 * k; P[CHEST + 2] -= 0.10 * k; P[HEAD] -= 0.05 * k; P[HEAD + 1] += 1.75 * k; };
export function ride(P: Pose, c: Ctx) {
  const k = c.stand, dn = c.crouch * 0.13;
  set(P, HIP, on(c, -c.steer * 0.05, lerp(0.955, 1.13, k) - dn, lerp(-0.215, -0.30, k) - c.crouch * 0.05));
  deg(P, HIPE, lerp(10, 36, k) + 10 * c.crouch, -c.steer * 6, -c.steer * 5); deg(P, CHEST, lerp(25, 50, k) + 12 * c.crouch, -c.steer * 12, -c.steer * 10); deg(P, HEAD, lerp(2, 8, k), -c.steer * 24, c.steer * 6);
  set(P, SHRUG, [0, 0, 0]); grips(P, [0.95, -0.15, -0.35]); pegs(P, 0.25 + 0.15 * (1 - k)); lookBack(P, c);
}
export function wheelie(P: Pose, c: Ctx) {
  const p = c.pitch / DEG, lean = 0.010 * p;
  set(P, HIP, on(c, -c.steer * 0.05, 0.965, -0.305)); deg(P, HIPE, -12 - 0.10 * p, -c.steer * 6, c.steer * 8); deg(P, CHEST, -4 - 0.14 * p + 6 * c.bal, -c.steer * 14, c.steer * 12); deg(P, HEAD, 4, -c.steer * 22, 0);
  set(P, SHRUG, [0.01, 0.01, 0]); grips(P, [0.9, -0.55, -0.2]); pegs(P, 0.30 + lean * 0.1); lookBack(P, c);
}
export function stoppie(P: Pose, c: Ctx) {
  set(P, HIP, on(c, 0, 1.10, -0.47)); deg(P, HIPE, 40 - 0.4 * c.pitch / DEG); deg(P, CHEST, 44); deg(P, HEAD, 6);
  set(P, SHRUG, [0, 0, 0]); grips(P, [1, -0.1, -0.2]); pegs(P, 0.35);
}
export function grind(P: Pose, c: Ctx) {
  set(P, HIP, on(c, c.bal * 0.10, 1.05, -0.30)); deg(P, HIPE, 22, 0, -c.bal * 14); deg(P, CHEST, 32, c.bal * 10, -c.bal * 22); deg(P, HEAD, 6, 0, c.bal * 10);
  set(P, SHRUG, [0.01, 0.01, 0]); grips(P, [1, 0.0, -0.2]); pegs(P, 0.55); lookBack(P, c);
}

// ---------------------------------------------------------------------------------------------- tricks
type Fn = (P: Pose, c: Ctx) => void;
/** 1 inside a..b, eased at both ends. */
const win = (t: number, a: number, b: number, e = 0.12) => smooth(a, a + e, t) * (1 - smooth(b - e, b, t));

const armsWide = (P: Pose, y: number, z: number, spread = 0.72, up = 0.1, curl = 0.12) => { for (const i of [0, 1]) hand(P, i, [S(i) * spread, y, z], [S(i), up, 0.05], [0, 0.25, 1], curl, 0, [0, -0.7, -0.6]); };

/** The strut. Feet are planted: in stance they travel back exactly as fast as the ground does. */
export const STRIDE = 1.36;
function gaitFoot(u: number) {
  u -= Math.floor(u); const ST = 0.61, front = 0.35, back = -0.48;
  if (u < ST) { const k = u / ST; return { z: lerp(front, back, k), y: 0.092 + 0.115 * smooth(0.62, 1, k) ** 1.5, toe: lerp(0.32, 0, smooth(0, 0.14, k)) - 0.85 * smooth(0.62, 1, k) }; }
  const k = (u - ST) / (1 - ST), e = easeInOut(k); return { z: lerp(back, front, e), y: 0.092 + lerp(0.115, 0.02, k) + 0.15 * Math.sin(Math.PI * k), toe: lerp(-0.85, 0.32, smooth(0.05, 0.85, k)) };
}
/** Where the bike turns under the vamp walk: the spot below the rider's feet. */
export const WALK_Z = -0.36;
/**
 * The vamp walk. Up on the seat with the left foot by the bars and the right one at the tail, chest square to the road, while
 * the bike swings half a turn and back underneath. The feet ride round with it, so each swing takes a step.
 */
function vampwalk(P: Pose, c: Ctx) {
  const k = Math.cos(c.yaw), q = Math.sin(c.yaw), l = on(c, 0.028, 0.957, 0.115), r = on(c, -0.028, 0.950, -0.295), low = Math.min(l[1], r[1]), nod = Math.sin(c.t * 9.7) * 0.012;
  const y = low + 0.735 + 0.055 * q + nod, z = (l[2] + r[2]) / 2 - 0.03, x = (l[0] + r[0]) / 2 + 0.02 * k;
  set(P, HIP, [x, y, z]); deg(P, HIPE, -3 + 5 * (1 - q), -26 * k, 5 + 6 * k); deg(P, CHEST, -9 + 9 * (1 - q), 24 * k, -9 * k * c.step); deg(P, HEAD, 7 + 6 * (1 - q), 9 * k, -7 * k);
  set(P, SHRUG, [0.02 + 0.03 * Math.max(0, -k), 0.02 + 0.03 * Math.max(0, k), 0]);
  // the foot coming forward peels off the seat and is set down again
  for (const i of [0, 1]) {
    const p = i ? r : l, fwd = (i ? 1 : -1) * c.step > 0 ? 1 : 0, up = fwd * 0.060 * q; foot(P, i, [p[0], p[1] + up, p[2]], [S(i) * (0.30 + 0.25 * q), Math.sin(c.pitch) * k - fwd * 0.45 * q, 1], 0, [S(i) * (0.35 + 0.35 * q), 0.05, 1]);
    // opposite arm leads, claw up under the chin; both fling wide as the bike goes across
    const f = k * (i ? 1 : -1), lead = smooth(0.15, 1, f), trail = smooth(0.15, 1, -f), wide = q ** 1.3;
    hand(P, i, [x + S(i) * (0.30 + 0.44 * wide - 0.20 * lead + 0.08 * trail), y + 0.30 + 0.34 * wide + 0.24 * lead - 0.24 * trail, z + 0.10 + 0.34 * lead - 0.36 * trail - 0.06 * wide],
      [S(i) * (0.75 * wide - 0.55 * lead + 0.25 * trail), 0.55 * lead + 0.42 * wide - 0.75 * trail, 0.35 * lead - 0.35 * trail + 0.15 * wide], [-S(i) * 0.35, 0.45, 0.8 - 0.5 * lead], 0.50, 0, [S(i) * 0.95, -0.45 + 0.35 * lead, -0.45]);
  }
}
/** Stepping off to strut along beside the bike, holding it up by one grip. */
function strut(P: Pose, c: Ctx) {
  const g = c.gait, a = Math.sin(TAU * g), b = Math.cos(TAU * g), beat = Math.cos(TAU * 2 * g), px = 0.50 + 0.030 * a, pz = -1.02;
  set(P, HIP, [px, 0.905 - 0.022 * beat, pz]); deg(P, HIPE, -6, -8 + 13 * b, 7 * a); deg(P, CHEST, -13 + 4 * beat, -8 - 20 * b, -9 * a); deg(P, HEAD, 9 + 7 * beat, 4 + 16 * Math.sin(TAU * g * 0.25), 10 * a);
  set(P, SHRUG, [0.022 * Math.max(0, a), 0.022 * Math.max(0, -a), 0]);
  // near hand keeps the bike balanced by the grip; the other one conducts
  hand(P, 1, on(c, 0.335, 1.08, 0.27), [0, 0, 1], [1, 0, 0], 1, 1, [-0.1, -1, -0.3]); P[HAND + 14 + H.grip] = 2; // 2 = hold the opposite grip
  const s = Math.sin(TAU * g + 0.5), up = smooth(-0.1, 1, s);
  hand(P, 0, [px + 0.30 + 0.12 * (1 - up), 0.98 + 0.50 * up, pz + 0.10 + 0.30 * s], [0.15 + 0.2 * (1 - up), lerp(-1, 0.75, up), 0.45], [-0.6, 0.2, 0.6], 0.50, 0, [0.9, -0.35, -0.45]);
  for (const i of [0, 1]) { const f = gaitFoot(g + (i ? 0.5 : 0)); foot(P, i, [px + S(i) * 0.028 + S(i) * 0.05 * Math.max(0, f.y - 0.15), f.y, pz + f.z], [S(i) * 0.20, f.toe, 1], 0, [S(i) * 0.20, 0, 1]); }
}
function moonwalk(P: Pose, c: Ctx) {
  // Facing back at the camera, gliding away from it.
  const g = c.gait * 0.86, u = g - Math.floor(g), px = 0.62, pz = -1.02, bob = 0.012 * Math.cos(TAU * 2 * g);
  set(P, HIP, [px, 0.885 + bob, pz]); deg(P, HIPE, 5, 168, 4 * Math.sin(TAU * g)); deg(P, CHEST, 13, 158 + 12 * Math.sin(TAU * g), 5 * Math.sin(TAU * g + 1)); deg(P, HEAD, 20 + 7 * Math.cos(TAU * 2 * g), 172, 7 * Math.sin(TAU * g));
  set(P, SHRUG, [0.01, 0.01, 0]);
  hand(P, 0, on(c, 0.335, 1.08, 0.27), [0, 0, 1], [-1, 0, 0], 1, 2, [0.2, -1, 0.1]); P[HAND + H.grip] = 1;
  const s = Math.sin(TAU * g); hand(P, 1, [px + 0.36, 1.02 + 0.22 * Math.max(0, s), pz - 0.24 - 0.20 * s], [0.1, -0.6, -0.8], [-0.7, 0.3, -0.3], 0.35, 0, [0.7, -0.4, 0.6]);
  for (const i of [0, 1]) {
    const q = (u + (i ? 0.5 : 0)) % 1, side = -S(i) * 0.075; // facing backwards swaps the sides
    if (q < 0.5) { const k = q * 2; foot(P, i, [px + side, 0.092 + 0.085 * smooth(0, 0.16, k) * (1 - smooth(0.90, 1, k)), pz + lerp(0.29, -0.29, k)], [0.05 * -S(i), -0.75 * smooth(0, 0.16, k) * (1 - smooth(0.9, 1, k)), -1], 0, [0, 0.05, -1]); } // on the toe, planted
    else { const k = q * 2 - 1; foot(P, i, [px + side, 0.092, pz + lerp(-0.29, 0.29, easeInOut(k))], [0.05 * -S(i), 0, -1], 0, [0, 0, -1]); } // flat, sliding
  }
}

/** Off the bike and tucked up above it, so it has room to turn over underneath. */
function above(P: Pose, c: Ctx, up: number) {
  ride(P, c); const k = win(c.ph, 0, 1, 0.2), h = hump(c.ph) ** 0.8; set(P, HIP, [0, 1.14 + up * h, -0.27]); deg(P, HIPE, 24); deg(P, CHEST, 36); deg(P, HEAD, 24 * k + 6);
  for (const i of [0, 1]) { hand(P, i, [S(i) * (0.34 + 0.34 * k), 1.12 + (up + 0.32) * h, 0.22 - 0.10 * k], [S(i) * 0.8, -0.1, 0.5], [-S(i) * 0.4, 0.4, 0.6], 0.3, 1 - k, [S(i), -0.2, -0.5]); foot(P, i, [S(i) * 0.17, 0.52 + (up + 0.24) * h, -0.17], [S(i) * 0.2, -0.35, 1], 1 - k, [S(i) * 0.7, 0.2, 1]); }
}
const cross = (P: Pose, c: Ctx, y: number, z: number, up: V3, d = 0.17) => { for (const i of [0, 1]) hand(P, i, [-S(i) * 0.055 + up[0] * d, y + up[1] * d, z + up[2] * d + (i ? 0.035 : 0)], [-S(i) * 0.85, 0.5, up[2] * 0.1 + 0.05], [0.1 * S(i), 0.85, 0.2], 0.12, 0, [S(i) * 0.9, -0.5, 0.35]); void c; };

export const TRICKS: Record<string, Fn> = {
  // ---- air, bike moves
  barspin(P, c) { ride(P, c); const k = win(c.ph, 0.02, 0.96, 0.16); for (const i of [0, 1]) { hand(P, i, [S(i) * 0.30, 1.40, 0.02], [S(i) * 0.25, 0.35, 0.9], [-S(i), 0.2, 0], 0.15, 1 - k, [S(i), -0.1, -0.4]); } deg(P, CHEST, 28); deg(P, HEAD, 26); pegs(P, 0.05); set(P, HIP, on(c, 0, 1.05, -0.27)); },
  tailwhip(P, c) { ride(P, c); const k = win(c.ph, 0.0, 0.98, 0.18); set(P, HIP, [0, 1.17 + 0.10 * k, -0.33]); deg(P, HIPE, 30, 16 * k * c.side); deg(P, CHEST, 44, 8 * k * c.side); deg(P, HEAD, 22, 14 * k * c.side); for (const i of [0, 1]) foot(P, i, [S(i) * 0.16, 0.80, -0.36 + S(i) * 0.05], [0, -0.5, 1], 1 - k, [S(i) * 0.4, 0.3, 1]); },
  decade(P, c) { // body goes round the bars
    ride(P, c); const k = win(c.ph, 0, 0.98, 0.16), a = TAU * easeInOut(c.ph) * -c.side, cs = Math.cos(a), sn = Math.sin(a), cz = 0.17, r = lerp(0.47, 0.58, k);
    set(P, HIP, [-sn * r, 1.10 + 0.20 * k, cz - cs * r]); P[HIPE + 1] += a; P[CHEST + 1] += a; P[HEAD + 1] += a; deg(P, HIPE, 40 + 15 * k, a / DEG); deg(P, CHEST, 50, a / DEG); deg(P, HEAD, 25, a / DEG);
    for (const i of [0, 1]) { const x = S(i) * 0.12, z = -0.52 - 0.30 * k; foot(P, i, [x * cs + z * sn, 0.72 + 0.18 * k, cz - x * sn + z * cs], [-sn * -1, -0.6, cs], 1 - k, [sn + S(i) * 0.2, 0, cs]); }
  },
  backflip(P, c) { ride(P, c); const k = hump(c.ph) ** 0.6; set(P, HIP, on(c, 0, 1.03, -0.27 - 0.06 * k)); deg(P, HIPE, 14 - 6 * k); deg(P, CHEST, 32 - 20 * k); deg(P, HEAD, -42 * (1 - c.ph) * k + 10 * c.ph); grips(P, [0.9, -0.4, -0.3]); pegs(P, 0.3); },
  frontflip(P, c) { ride(P, c); const k = hump(c.ph) ** 0.6; set(P, HIP, on(c, 0, 1.08 - 0.05 * k, -0.27)); deg(P, HIPE, 36 + 22 * k); deg(P, CHEST, 48 + 26 * k); deg(P, HEAD, 30 * k + 16); pegs(P, 0.3); },
  cork(P, c) { ride(P, c); const k = hump(c.ph) ** 0.6; set(P, HIP, on(c, 0, 1.02, -0.26)); deg(P, HIPE, 16, -c.side * 10 * k); deg(P, CHEST, 26, -c.side * 26 * k); deg(P, HEAD, -20 * k, -c.side * 62 * k * (1 - c.ph)); grips(P, [0.9, -0.3, -0.3]); pegs(P, 0.4); },
  kickflip(P, c) { above(P, c, 0.52); deg(P, HEAD, 34 * hump(c.ph) + 6, -c.side * 10); },
  shuvit(P, c) { above(P, c, 0.58); deg(P, CHEST, 30, c.side * 16 * hump(c.ph)); },
  xup(P, c) { ride(P, c); const k = win(c.ph, 0, 1, 0.4); set(P, HIP, on(c, -c.side * 0.05 * k, 1.04, -0.30)); deg(P, HIPE, 24, c.side * 8 * k); deg(P, CHEST, 40 - 8 * k, c.side * 18 * k, -c.side * 8 * k); deg(P, HEAD, 12); set(P, SHRUG, [0.02 * k, 0.02 * k, 0]); grips(P, [0.75, 0.25 + 0.5 * k, -0.5]); pegs(P, 0.55); },
  // ---- air, body moves
  heelclick(P, c) { ride(P, c); const q = 0.5 + 0.5 * Math.sin(c.t * 11); set(P, HIP, on(c, 0, 1.20, -0.19)); deg(P, HIPE, -26); deg(P, CHEST, 26); deg(P, HEAD, 24); grips(P, [1, 0.35, -0.45]); for (const i of [0, 1]) foot(P, i, on(c, S(i) * (0.055 + 0.075 * q), 1.40, 0.56), [S(i) * 0.45, 0.9, 0.15], 0, [S(i) * 1.1, 0.7, 0.1]); },
  kiss(P, c) { set(P, HIP, [0, 1.93, -0.52]); deg(P, HIPE, 146); deg(P, CHEST, 150); deg(P, HEAD, 112); set(P, SHRUG, [0, 0, 0]); grips(P, [1, 0.2, -0.3]); for (const i of [0, 1]) foot(P, i, [S(i) * 0.075, 2.70, -0.84 + 0.02 * Math.sin(c.t * 6 + i)], [S(i) * 0.1, 0.95, -0.35], 0, [S(i) * 0.15, 0.2, 1]); },
  lazyboy(P, c) { ride(P, c); set(P, HIP, on(c, 0, 0.965, -0.24)); deg(P, HIPE, -52); deg(P, CHEST, -70); deg(P, HEAD, -34); const h = on(c, 0, 1.30, -1.06); for (const i of [0, 1]) { hand(P, i, [S(i) * 0.13, h[1], h[2]], [-S(i) * 0.9, 0.15, 0.1], [0, 0.9, 0.3], 0.25, 0, [S(i), 0.55, 0.15]); foot(P, i, on(c, S(i) * (0.05 + 0.02 * i), 1.20 + 0.05 * i, 0.30), [S(i) * 0.25, 0.92, 0.2], 0, [S(i) * 0.3, 1, 0.2]); } },
  nacnac(P, c) { ride(P, c); const s = c.side, i = s > 0 ? 0 : 1, j = 1 - i; set(P, HIP, [-s * 0.16, 1.12, -0.36]); deg(P, HIPE, 26, -s * 34, -s * 16); deg(P, CHEST, 42, -s * 12, -s * 8); deg(P, HEAD, 10, -s * 40); grips(P, [0.9, 0.2, -0.3]); foot(P, i, [-s * 0.62, 0.92, -0.98], [-s * 0.75, -0.55, -0.4], 0, [s * 0.2, 0.35, 1]); foot(P, j, [-s * 0.125, 0.45, -0.15], [0, 0, 1], 1, [-s * 0.6, 0.1, 1]); },
  layover(P, c) { ride(P, c); const s = c.side; set(P, HIP, [s * 0.16, 1.12, -0.26]); deg(P, HIPE, 24, s * 20, s * 20); deg(P, CHEST, 38, -s * 6, s * 6); deg(P, HEAD, 10, -s * 26, -s * 8); pegs(P, 0.5); grips(P, [0.9, 0.35, -0.3]); },
  nohander(P, c) { ride(P, c); set(P, HIP, on(c, 0, 1.0, -0.23)); deg(P, HIPE, 0); deg(P, CHEST, -8); deg(P, HEAD, -14); armsWide(P, 1.50, -0.36, 0.70, 0.12); pegs(P, 0.0); },
  superman(P, c) { set(P, HIP, [0, 1.31, -0.62]); deg(P, HIPE, 82); deg(P, CHEST, 74); deg(P, HEAD, 8); set(P, SHRUG, [0, 0, 0]); grips(P, [0.9, 0.35, -0.1]); for (const i of [0, 1]) foot(P, i, [S(i) * 0.13, 1.30, -1.47], [S(i) * 0.1, -0.25, -1], 0, [0, -1, 0.1]); },
  nothing(P, c) { const w = Math.sin(c.t * 5) * 0.03; set(P, HIP, [0, 1.52, -0.30]); deg(P, HIPE, 38); deg(P, CHEST, 26); deg(P, HEAD, 16); set(P, SHRUG, [0.02, 0.02, 0]); for (const i of [0, 1]) { hand(P, i, [S(i) * 0.76, 1.98 + w * S(i), 0.12], [S(i), 0.45, 0.2], [0, 0.4, 1], 0.05, 0, [0, -0.6, -0.8]); foot(P, i, [S(i) * 0.42, 1.03 - w * S(i), -0.92], [S(i) * 0.2, -0.9, -0.1], 0, [S(i) * 0.5, -0.1, 1]); } },
  cancan(P, c) { ride(P, c); const s = -c.side, i = s > 0 ? 0 : 1, j = 1 - i; set(P, HIP, [s * 0.13, 1.10, -0.24]); deg(P, HIPE, 14, s * -28, s * 14); deg(P, CHEST, 26, s * -12, s * 6); deg(P, HEAD, 8, s * -22); foot(P, i, [-s * 0.72, 1.16, 0.12], [-s * 0.7, 0.75, 0.3], 0, [0, 1, 0.5]); foot(P, j, [-s * 0.125, 0.45, -0.15], [0, 0, 1], 1, [-s * 0.4, 0.1, 1]); },
  table(P, c) { ride(P, c); const s = c.side; set(P, HIP, [s * 0.10, 1.14, -0.24]); deg(P, HIPE, 20, s * 14, s * 22); deg(P, CHEST, 34, s * 8, s * 10); deg(P, HEAD, 10, s * -12, -s * 8); pegs(P, 0.4); grips(P, [0.7, 0.5, -0.3]); },
  vampair(P, c) { ride(P, c); const f = Math.sin(c.t * 7) * 0.05; set(P, HIP, on(c, 0, 1.03, -0.26)); deg(P, HIPE, 2); deg(P, CHEST, -10); deg(P, HEAD, 14); for (const i of [0, 1]) hand(P, i, [S(i) * 0.62, 1.86 + f, -0.36], [S(i) * 0.75, 0.7, 0.25], [0, 0.1, 1], 0.42, 0, [S(i) * 0.6, -0.8, -0.2]); set(P, SHRUG, [0.03, 0.03, 0]); pegs(P, 0.55); },
  // ---- wheelie, bike moves
  'w-barspin'(P, c) { wheelie(P, c); const k = win(c.ph, 0.02, 0.96, 0.16), y = P[HIP + 1], z = P[HIP + 2]; for (const i of [0, 1]) hand(P, i, [S(i) * 0.30, y + 0.52, z + 0.20], [S(i) * 0.3, 0.55, 0.7], [-S(i), 0.2, 0], 0.15, 1 - k, [S(i), -0.3, -0.3]); deg(P, CHEST, -16); },
  'w-pirouette'(P, c) { wheelie(P, c); const k = hump(c.ph); deg(P, CHEST, -8, -c.side * 26 * k, c.side * 14 * k); deg(P, HEAD, 6, -c.side * 52 * k, 0); const i = c.side > 0 ? 1 : 0, y = P[HIP + 1], z = P[HIP + 2]; hand(P, i, [S(i) * 0.70, y + 0.42, z - 0.10], [S(i), 0.2, 0], [0, 0.3, 1], 0.1, 1 - win(c.ph, 0.05, 0.92), [0, -0.7, -0.6]); },
  'w-varial'(P, c) { wheelie(P, c); const k = win(c.ph, 0.02, 0.98, 0.2), a = TAU * easeInOut(c.ph) * c.side; P[HIP + 1] += 0.46 * hump(c.ph); P[HIP + 2] -= 0.10 * k; for (const o of [HIPE, CHEST, HEAD]) P[o + 1] += a; const y = P[HIP + 1], z = P[HIP + 2], cs = Math.cos(a), sn = Math.sin(a); for (const i of [0, 1]) { const x = -S(i) * 0.06, d = 0.20; hand(P, i, [x * cs + d * sn, y + 0.36, z - x * sn + d * cs], [-S(i) * cs, 0.4, S(i) * sn], [0, 1, 0], 0.4, 1 - k, [S(i) * cs, -0.5, -S(i) * sn]); foot(P, i, [S(i) * 0.12 * cs + 0.05 * sn, y - 0.72, z - S(i) * 0.12 * sn + 0.05 * cs], [sn, -0.9, cs], 1 - k, [sn, 0, cs]); } },
  'w-twelve'(P, c) { wheelie(P, c); const k = win(c.ph, 0.05, 0.95, 0.25), q: V3 = [0, 0.97, -1.44]; set(P, HIP, [0, lerp(P[HIP + 1], q[1], k), lerp(P[HIP + 2], q[2], k)]); deg(P, HIPE, -14 + 6 * k); deg(P, CHEST, -10 - 10 * k); deg(P, HEAD, 8); const i = c.side > 0 ? 1 : 0; hand(P, i, [S(i) * 0.62, 1.62, -1.72], [S(i) * 0.8, 0.7, -0.2], [0, 0.4, 1], 0.1, 1 - win(c.ph, 0.22, 0.82), [0, -0.7, -0.6]); },
  // ---- wheelie, body moves
  'w-nohands'(P, c) { wheelie(P, c); const y = P[HIP + 1], z = P[HIP + 2]; deg(P, CHEST, -14); deg(P, HEAD, -6); armsWide(P, y + 0.46, z - 0.10, 0.72, 0.15); },
  'w-stand'(P, c) { wheelie(P, c); for (const i of [0, 1]) foot(P, i, on(c, S(i) * 0.075, 0.965, i ? -0.30 : -0.20), [S(i) * 0.1, 0.15, 1], 0, [S(i) * 0.35, 0.2, 1]); const f = on(c, 0, 0.965, -0.25); set(P, HIP, [0, f[1] + 0.47, f[2] - 0.25]); deg(P, HIPE, 34); deg(P, CHEST, 44); deg(P, HEAD, 6); grips(P, [1, 0.1, -0.2]); },
  'w-coffin'(P, c) { wheelie(P, c); set(P, HIP, on(c, 0, 0.985, -0.30)); deg(P, HIPE, -66); deg(P, CHEST, -84); deg(P, HEAD, -50); cross(P, c, P[HIP + 1] + 0.12, P[HIP + 2] - 0.36, [0, 0.985, 0.17]); pegs(P, 0.12); },
  'w-drag'(P, c) { wheelie(P, c); const s = -c.side, i = s > 0 ? 0 : 1; set(P, HIP, [s * 0.20, P[HIP + 1] - 0.24, P[HIP + 2] - 0.02]); deg(P, HIPE, -30, s * 10, -s * 30); deg(P, CHEST, -40, s * 24, -s * 58); deg(P, HEAD, 0, s * 10, -s * 20); hand(P, i, [s * 0.82, 0.10, -1.36], [s * 0.25, -0.95, -0.25], [0, 0.1, 1], 0.08, 0, [0.2 * s, 0.4, -1]); P[HAND + (1 - i) * 14 + H.grip] = 2; },
  'w-legover'(P, c) { wheelie(P, c); const s = -c.side, i = s > 0 ? 0 : 1; foot(P, i, on(c, s * 0.10, 1.20, 0.30), [-s * 0.25, 0.9, 0.4], 0, [s * 0.5, 0.9, 0.2]); deg(P, HIPE, -20, 0, -s * 5); deg(P, CHEST, -16); },
  vampwalk, strut, moonwalk,
  'w-half'(P, c) { wheelie(P, c); const k = hump(c.ph); deg(P, CHEST, -10, -c.side * 30 * k, c.side * 10 * k); deg(P, HEAD, 4, -c.side * 64 * k); P[HIP + 1] += 0.03 * k; },
  's-spin'(P, c) { stoppie(P, c); deg(P, HEAD, 6, -c.side * 40 * hump(c.ph)); },
};

/** What the bike does during each move, on top of where the sim puts it. */
export interface BikeMove { bars: number; whip: number; roll: number; yaw: number; pitch: number; spin: number; flip: number; dy: number; dz: number }
export const noMove = (): BikeMove => ({ bars: 0, whip: 0, roll: 0, yaw: 0, pitch: 0, spin: 0, flip: 0, dy: 0, dz: 0 });
/** `w` is how far into the pose we are, `ph` the phase of one-shot moves. */
export function bikeMove(id: string, ph: number, w: number, side: number, t: number, o: BikeMove) {
  const e = easeInOut(clamp(ph, 0, 1)), h = hump(ph);
  switch (id) {
    case 'barspin': case 'w-barspin': o.bars = -TAU * smooth(0.10, 0.90, ph) * side; break;
    case 'tailwhip': o.whip = TAU * smooth(0.04, 0.94, ph) * side; o.roll = side * -0.30 * h; break;
    case 'decade': o.roll = side * 0.34 * h; o.pitch = 0.22 * h; break;
    case 'kickflip': o.roll = -TAU * smooth(0.08, 0.90, ph) * side; o.dy = -0.34 * h; break;
    case 'shuvit': o.yaw = -TAU * smooth(0.06, 0.92, ph) * side; o.dy = -0.36 * h; break;
    case 'xup': o.bars = -side * 2.7 * win(ph, 0, 1, 0.42); break;
    case 'heelclick': o.pitch = 0.14 * w; o.dy = -0.10 * w; break;
    case 'kiss': o.pitch = 1.12 * w; o.dy = -0.20 * w; break;
    case 'lazyboy': o.pitch = 0.20 * w; o.dy = -0.04 * w; break;
    case 'nacnac': o.roll = side * 0.34 * w; o.yaw = side * 0.16 * w; o.bars = side * 0.25 * w; break;
    case 'layover': o.roll = side * -0.98 * w; o.yaw = side * 0.66 * w; o.bars = side * 0.62 * w; o.dy = 0.10 * w; o.pitch = 0.10 * w; break;
    case 'cork': o.flip = TAU * lerp(ph, e, 0.45); break;
    case 'backflip': o.flip = TAU * lerp(ph, e, 0.45); break;
    case 'frontflip': o.flip = -TAU * lerp(ph, e, 0.45); break;
    case 'superman': o.pitch = 0.16 * w; o.dy = -0.05 * w; break;
    case 'nothing': o.dy = -0.16 * w; o.pitch = 0.10 * w; o.roll = 0.10 * w * Math.sin(t * 2.2); break;
    case 'cancan': o.roll = side * -0.30 * w; o.yaw = side * 0.10 * w; break;
    case 'table': o.roll = side * -1.25 * w; o.yaw = side * -0.30 * w; o.bars = side * -0.75 * w; o.dy = 0.18 * w; o.pitch = 0.18 * w; break;
    case 'vampair': o.pitch = 0.12 * w; break;
    case 'w-pirouette': case 's-spin': o.spin = -TAU * e * side; break;
    case 'w-twelve': o.pitch = 0.48 * smooth(0.02, 0.4, ph) * (1 - smooth(0.68, 1, ph)); break;
    case 'w-coffin': o.pitch = 0.10 * w; break;
    case 'w-drag': o.pitch = 0.34 * w; o.roll = side * -0.05 * w; break;
    case 'w-stand': o.pitch = -0.06 * w; break;
    case 'strut': o.roll = 0.05 * w * Math.sin(t * 3); break;
  }
  return o;
}
/** How much the cape is pulled out into wings. */
export const wings = (id: string, w: number, yaw = 0) => (id === 'vampair' ? w : id === 'vampwalk' ? 0.62 * w * Math.abs(Math.sin(yaw)) : id === 'nohander' || id === 'w-nohands' ? 0.35 * w : 0);
export { sat, Vector3 };
