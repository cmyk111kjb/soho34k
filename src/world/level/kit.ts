import { Vector2, Vector3 } from 'three';
import { V, clamp, lerp, sat, smooth } from '../../core/math';
import { Geo, M, S, offsetPath, pathLen, type Opts, type PP, type RGB } from '../geo';
import { Rail } from '../rail';

export interface Zone { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export interface Gap { name: string; pts: number; from: Zone; to: Zone }
export interface Decal { key: string; P: Vector3[][]; N: Vector3[][] }
export interface Spawn { pos: Vector3; dir: Vector3; name: string }
export interface Coil { p: Vector3; dir: Vector3; r: number }
/** A light that isn't the sun. Not part of the bake, so it can flicker and flash. */
export interface Lamp { p: Vector3; col: [number, number, number]; r: number; /** Coil index when it belongs to one. */ coil?: number; hang?: number }
export interface Shrub { p: Vector3; s: number; r: number }

/** Heights that everything else is measured from. */
export const TOP = 22, YARD = 5;

// The dam is an arc: centre (0, CZ), crest road centred on radius 150.
export const CZ = 90, R_FACE = 144, R_IN = 144.5, BATTER = 0.16;
export const WALL = Math.atan(1 / BATTER);
export const arc = (r: number, th: number, y: number) => V(r * Math.sin(th), y, CZ - r * Math.cos(th));
/** z on the dam arc of radius r at a given x. */
export const zAt = (r: number, x: number) => CZ - Math.sqrt(r * r - x * x);
export const v2 = (p: Vector3) => new Vector2(p.x, p.z);

// Tints multiply the base colour of each material in the shader; PAINT uses them as-is.
export const T_DAM: RGB = [1.02, 1.0, 0.97], T_NEW: RGB = [1.1, 1.08, 1.05], T_OLD: RGB = [0.9, 0.88, 0.85], T_CAP: RGB = [1.14, 1.12, 1.07];
export const RED: RGB = [0.86, 0.16, 0.06], BONE: RGB = [0.86, 0.84, 0.78], YELLOW: RGB = [0.93, 0.6, 0.06], TEAL: RGB = [0.07, 0.42, 0.42],
  INK: RGB = [0.05, 0.05, 0.055], GREEN: RGB = [0.3, 0.4, 0.34], GREY: RGB = [0.5, 0.52, 0.52], COPING: RGB = [0.62, 0.5, 0.42];

export const conc = (tint: RGB = T_DAM, extra: Partial<Opts> = {}): Opts => ({ mat: M.CONCRETE, tint, ...extra });
export const paint = (tint: RGB, extra: Partial<Opts> = {}): Opts => ({ mat: M.PAINT, tint, surf: S.METAL, ...extra });
export const steel = (tint: RGB = GREY, extra: Partial<Opts> = {}): Opts => ({ mat: M.STEEL, tint, surf: S.METAL, ...extra });
/** Mix-in for pieces you can see but not hit. */
export const DECO: Partial<Opts> = { solid: false };

export const straight = (a: Vector3, b: Vector3, step = 2.6) => {
  const n = Math.max(1, Math.ceil(a.distanceTo(b) / step)), out: Vector3[] = [];
  for (let i = 0; i <= n; i++) out.push(a.clone().lerp(b, i / n));
  return out;
};
export const join = (...parts: Vector3[][]) =>
  parts.reduce((acc, p) => acc.concat(acc.length && acc[acc.length - 1].distanceTo(p[0]) < 1e-3 ? p.slice(1) : p), [] as Vector3[]);

/** Quarter-pipe profile with its lip at u = 0. */
export const quarter = (H: number, R: number, n = 12): PP[] => {
  const m = Math.acos(clamp(1 - H / R, -1, 1)), out: PP[] = [];
  for (let k = 0; k <= n; k++) { const a = (m * k) / n; out.push({ u: R * (Math.sin(a) - Math.sin(m)), v: R * (1 - Math.cos(a)) }); }
  return out;
};

/** Shared state plus the vocabulary every part of the dam is described in. */
export class Kit {
  g = new Geo();
  rails: Rail[] = [];
  gaps: Gap[] = [];
  decals: Decal[] = [];
  cells: Vector3[] = [];
  coils: Coil[] = [];
  lamps: Lamp[] = [];
  shrubs: Shrub[] = [];
  /** Standing water on the basin floor: x, z, radius. */
  puddles: [number, number, number][] = [];

  rail(name: string, pts: Vector3[], o: ConstructorParameters<typeof Rail>[2] = {}) { this.rails.push(new Rail(name, pts, o)); }

  /** Quad with its front turned toward `out`. */
  quadTo(a: Vector3, b: Vector3, c: Vector3, d: Vector3, out: Vector3, o: Opts) {
    const n = V().crossVectors(V().subVectors(c, a), V().subVectors(d, b));
    if (n.dot(out) >= 0) this.g.quad(a, b, c, d, o); else this.g.quad(a, d, c, b, o);
  }

  /** Square-section bar between two points. */
  beam(a: Vector3, b: Vector3, w: number, o: Opts, h = w) {
    const t = V().subVectors(b, a).normalize();
    const side = Math.abs(t.y) > 0.95 ? V(1, 0, 0) : V(-t.z, 0, t.x).normalize();
    const up = V().crossVectors(side, t).normalize();
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => V().addScaledVector(side, (i * w) / 2).addScaledVector(up, (j * h) / 2));
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4];
      this.quadTo(a.clone().add(p), a.clone().add(q), b.clone().add(q), b.clone().add(p), V().addVectors(p, q), { cell: 5, ...o });
    }
    const [a0, a1, a2, a3] = c.map((q) => a.clone().add(q)), [b0, b1, b2, b3] = c.map((q) => b.clone().add(q));
    this.quadTo(a0, a1, a2, a3, t.clone().negate(), o);
    this.quadTo(b0, b1, b2, b3, t, o);
  }

  /** Painted artwork that follows a surface. u runs right, v runs up, seen from the front. */
  decal(key: string, fn: (u: number, v: number) => Vector3, nu = 1, nv = 1, lift = 0.025) {
    const P: Vector3[][] = [], N: Vector3[][] = [], e = 1e-3;
    for (let i = 0; i <= nu; i++) {
      P.push([]); N.push([]);
      for (let j = 0; j <= nv; j++) {
        const u = i / nu, v = j / nv;
        const du = V().subVectors(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v));
        const dv = V().subVectors(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
        const n = V().crossVectors(du, dv).normalize();
        P[i].push(fn(u, v).addScaledVector(n, lift)); N[i].push(n);
      }
    }
    this.decals.push({ key, P, N });
  }
  /** Decal lying on flat ground, reading "up" along `yaw` (0 = facing north). */
  floorDecal(key: string, x: number, y: number, z: number, w: number, h: number, yaw = 0, lift = 0.015) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.decal(key, (u, v) => {
      const a = (u - 0.5) * w, b = (0.5 - v) * h;
      return V(x + a * c + b * s, y, z - a * s + b * c);
    }, Math.max(1, Math.ceil(w / 4)), Math.max(1, Math.ceil(h / 4)), lift);
  }
  /** Vertical decal: centre and facing direction (horizontal unit vector). */
  wallDecal(key: string, x: number, y: number, z: number, w: number, h: number, n: Vector3, lift = 0.03) {
    const r = V(n.z, 0, -n.x);
    this.decal(key, (u, v) => V(x + r.x * (u - 0.5) * w, y + (v - 0.5) * h, z + r.z * (u - 0.5) * w), Math.max(1, Math.ceil(w / 4)), Math.max(1, Math.ceil(h / 4)), lift);
  }

  /** Thin painted line on the ground; `dash` = [on, off] metres. */
  paintLine(path: Vector3[], width: number, tint: RGB, dash?: [number, number], lift = 0.014) {
    const o = paint(tint, { solid: false });
    const L = pathLen(path), total = L[L.length - 1];
    const at = (s: number) => {
      let i = 0;
      while (i < L.length - 2 && L[i + 1] < s) i++;
      return path[i].clone().lerp(path[i + 1], sat((s - L[i]) / (L[i + 1] - L[i] || 1)));
    };
    const run = (a: number, b: number) => {
      const n = Math.max(1, Math.ceil((b - a) / 2)), pts: Vector3[] = [];
      for (let i = 0; i <= n; i++) pts.push(at(lerp(a, b, i / n)));
      this.g.sweep(pts, () => [{ u: -width / 2, v: lift }, { u: width / 2, v: lift }], o);
    };
    if (!dash) return run(0, total);
    for (let s = 0; s < total - dash[0] * 0.5; s += dash[0] + dash[1]) run(s, Math.min(total, s + dash[0]));
  }

  handrail(pts: Vector3[], name: string, o: { post?: number; r?: number; tint?: RGB; drop?: number } = {}) {
    const r = o.r ?? 0.05, tint = o.tint ?? GREY;
    this.g.tube(pts, r, 8, steel(tint, DECO));
    this.rail(name, pts.map((p) => p.clone().setY(p.y + r)), { metal: true });
    const L = pathLen(pts), total = L[L.length - 1], every = o.post ?? 2.4, n = Math.max(1, Math.round(total / every));
    for (let k = 0; k <= n; k++) {
      const s = lerp(0.12, total - 0.12, k / n);
      let i = 0; while (i < L.length - 2 && L[i + 1] < s) i++;
      const p = pts[i].clone().lerp(pts[i + 1], (s - L[i]) / (L[i + 1] - L[i]));
      this.g.cyl(p.clone().setY(p.y - (o.drop ?? 0.9)), p, 0.035, 0.035, 6, { ...steel(tint, DECO), caps: false });
    }
  }

  coping(name: string, lip: Vector3[]) {
    const inward = offsetPath(lip, -1).map((p, i) => p.sub(lip[i]).setY(0).normalize());
    this.g.tube(lip.map((p) => p.clone().setY(p.y + 0.015)), 0.065, 6, steel(COPING, DECO));
    this.rail(name, lip.map((p) => p.clone().setY(p.y + 0.07)), { coping: true, metal: true, inward });
  }

  /** Quarter pipe along a lip line given at floor height. The wall is on the right of travel. */
  quarterRun(name: string, path: Vector3[], H: number, R: number, o: { start?: boolean; end?: boolean; tint?: RGB; band?: RGB } = {}) {
    const prof = quarter(H, R), y0 = path[0].y;
    this.g.sweep(path, () => prof, conc(o.tint ?? T_NEW));
    const lip = path.map((p) => p.clone().setY(y0 + H));
    this.coping(name, lip);
    this.paintLine(offsetPath(lip, 0.42), 0.36, o.band ?? BONE, undefined, 0.012);
    const face = (i: number, dir: number) => {
      const q = path[i], t = V().subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]).setY(0).normalize();
      const r = V(-t.z, 0, t.x);
      const pts = [q.clone(), ...prof.map((p) => V(q.x + r.x * p.u, q.y + p.v, q.z + r.z * p.u))];
      this.g.cap(dir > 0 ? pts : pts.reverse(), conc(T_OLD));
    };
    if (o.start) face(0, -1);
    if (o.end) face(path.length - 1, 1);
    return lip;
  }
}

/** Point lookup on a down-chute whose top edge follows the curved crest. */
export const chuteAt = (pr: { y: number; z: number }[], z0: number) => (x: number, k: number) => {
  const i = Math.min(pr.length - 2, Math.floor(k)), f = k - i, y = lerp(pr[i].y, pr[i + 1].y, f), z = lerp(pr[i].z, pr[i + 1].z, f);
  return V(x, y, z + (zAt(R_IN, x) - z0) * (1 - smooth(0, 7, z - z0)));
};
