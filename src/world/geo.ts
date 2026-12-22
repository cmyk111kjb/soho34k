import { ShapeUtils, Vector2, Vector3 } from 'three';
import { TAU, V } from '../core/math';

/** Visual material ids. Interpreted by the level shader. */
export const M = {
  CONCRETE: 0, FLOOR: 1, ASPHALT: 2, ROCK: 3, DIRT: 4, STEEL: 5,
  RUST: 6, PAINT: 7, GLASS: 8, COPPER: 9, WOOD: 10, ROOF: 11,
} as const;

/** Physical surface ids. Drive sound, dust and respawn rules. */
export const S = { CONCRETE: 0, ASPHALT: 1, METAL: 2, DIRT: 3, STAIRS: 4, WATER: 5, WALL: 6, WOOD: 7 } as const;

export type RGB = readonly [number, number, number];

export interface Opts {
  mat: number;
  tint?: RGB;
  surf?: number;
  /** Add to collision mesh (default true). */
  solid?: boolean;
  /** Add to the visible mesh (default true). */
  vis?: boolean;
  /** Longest edge before a flat face is subdivided, so baked light has somewhere to live. */
  cell?: number;
}

/** Profile point. `h` marks a hard edge where normals split. */
export interface PP { u: number; v: number; h?: boolean; mat?: number; tint?: RGB }

const _a = V(), _b = V(), _n = V();

export class Geo {
  pos: number[] = []; nor: number[] = []; tint: number[] = []; mat: number[] = []; idx: number[] = [];
  /** Surface coordinates in metres: s along the piece, t across or up it. Paint, joints and streaks follow these. */
  st: number[] = [];
  cpos: number[] = []; cnor: number[] = []; cidx: number[] = []; csurf: number[] = [];

  private v(p: Vector3, n: Vector3, o: Opts, mat = o.mat, tint = o.tint, st?: readonly [number, number]) {
    const t = tint ?? [1, 1, 1];
    this.pos.push(p.x, p.y, p.z);
    if (st) this.st.push(st[0], st[1]);
    else if (Math.abs(n.y) > 0.7) this.st.push(p.x, p.z);
    else { const k = Math.hypot(n.x, n.z) || 1; this.st.push((-n.z * p.x + n.x * p.z) / k, p.y); }
    this.nor.push(n.x, n.y, n.z);
    this.tint.push(t[0], t[1], t[2]);
    this.mat.push(mat);
    return this.pos.length / 3 - 1;
  }
  private cv(p: Vector3, n: Vector3) {
    this.cpos.push(p.x, p.y, p.z);
    this.cnor.push(n.x, n.y, n.z);
    return this.cpos.length / 3 - 1;
  }

  /** Emit an indexed patch of (nu+1)*(nv+1) vertices. Normals must point along dPu x dPv. */
  patch(P: Vector3[][], N: Vector3[][], o: Opts, st?: (i: number, j: number) => readonly [number, number]) {
    const nu = P.length - 1, nv = P[0].length - 1;
    if (o.vis !== false) {
      const ids: number[][] = [];
      for (let i = 0; i <= nu; i++) {
        ids.push([]);
        for (let j = 0; j <= nv; j++) {
          ids[i].push(this.v(P[i][j], N[i][j], o, o.mat, o.tint, st?.(i, j)));
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = ids[i][j], b = ids[i + 1][j], c = ids[i + 1][j + 1], d = ids[i][j + 1];
        this.idx.push(a, b, d, b, c, d);
      }
    }
    if (o.solid !== false) {
      const ids: number[][] = [];
      for (let i = 0; i <= nu; i++) {
        ids.push([]);
        for (let j = 0; j <= nv; j++) ids[i].push(this.cv(P[i][j], N[i][j]));
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = ids[i][j], b = ids[i + 1][j], c = ids[i + 1][j + 1], d = ids[i][j + 1];
        this.cidx.push(a, b, d, b, c, d);
        this.csurf.push(o.surf ?? S.CONCRETE, o.surf ?? S.CONCRETE);
      }
    }
  }

  tri(a: Vector3, b: Vector3, c: Vector3, o: Opts) {
    _n.crossVectors(_a.subVectors(b, a), _b.subVectors(c, a));
    if (_n.lengthSq() < 1e-12) return;
    const n = _n.clone().normalize();
    if (o.vis !== false) this.idx.push(this.v(a, n, o), this.v(b, n, o), this.v(c, n, o));
    if (o.solid !== false) {
      this.cidx.push(this.cv(a, n), this.cv(b, n), this.cv(c, n));
      this.csurf.push(o.surf ?? S.CONCRETE);
    }
  }

  /** Flat parallelogram: corner + eu + ev, normal = eu x ev. Collision stays coarse, visuals subdivide. */
  rect(p: Vector3, eu: Vector3, ev: Vector3, o: Opts) {
    const n = V().crossVectors(eu, ev).normalize();
    const cell = o.cell ?? 3;
    const emit = (nu: number, nv: number, oo: Opts) => {
      const P: Vector3[][] = [], N: Vector3[][] = [];
      for (let i = 0; i <= nu; i++) {
        P.push([]); N.push([]);
        for (let j = 0; j <= nv; j++) {
          P[i].push(p.clone().addScaledVector(eu, i / nu).addScaledVector(ev, j / nv));
          N[i].push(n);
        }
      }
      this.patch(P, N, oo);
    };
    const nu = Math.max(1, Math.ceil(eu.length() / cell)), nv = Math.max(1, Math.ceil(ev.length() / cell));
    if (o.vis !== false) emit(nu, nv, { ...o, solid: false });
    if (o.solid !== false) emit(1, 1, { ...o, vis: false });
  }

  /** Quad from 4 corners, CCW when seen from the front. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, o: Opts) {
    const n = V().crossVectors(V().subVectors(c, a), V().subVectors(d, b)).normalize();
    const cell = o.cell ?? 3;
    const nu = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), d.distanceTo(c)) / cell));
    const nv = Math.max(1, Math.ceil(Math.max(a.distanceTo(d), b.distanceTo(c)) / cell));
    const P: Vector3[][] = [], N: Vector3[][] = [];
    for (let i = 0; i <= nu; i++) {
      P.push([]); N.push([]);
      const lo = a.clone().lerp(b, i / nu), hi = d.clone().lerp(c, i / nu);
      for (let j = 0; j <= nv; j++) { P[i].push(lo.clone().lerp(hi, j / nv)); N[i].push(n); }
    }
    this.patch(P, N, o);
  }

  /** Parametric surface; normal follows dPu x dPv. */
  grid(fn: (u: number, v: number) => Vector3, nu: number, nv: number, o: Opts) {
    const P: Vector3[][] = [], N: Vector3[][] = [];
    const e = 1e-3;
    for (let i = 0; i <= nu; i++) {
      P.push([]); N.push([]);
      for (let j = 0; j <= nv; j++) {
        const u = i / nu, v = j / nv;
        P[i].push(fn(u, v));
        const normal = (vv: number) => {
          const du = V().subVectors(fn(Math.min(1, u + e), vv), fn(Math.max(0, u - e), vv));
          const dv = V().subVectors(fn(u, Math.min(1, vv + e)), fn(u, Math.max(0, vv - e)));
          return V().crossVectors(du, dv);
        };
        // Surfaces that pinch to a point (poles) have no normal exactly there, so look just inside.
        const n = normal(v);
        N[i].push((n.lengthSq() < 1e-16 ? normal(v < 0.5 ? 0.02 : 0.98) : n).normalize());
      }
    }
    this.patch(P, N, o);
  }

  /** Box with chamfered edges. `yaw` rotates around its centre. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, o: Opts & { yaw?: number; bevel?: number; noBottom?: boolean }) {
    const yaw = o.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const b = Math.min(o.bevel ?? 0.04, hx * 0.45, hy * 0.45, hz * 0.45);
    const T = (x: number, y: number, z: number) => V(cx + x * c + z * s, cy + y, cz - x * s + z * c);
    const face = (p: Vector3, q: Vector3, r: Vector3) => {
      if (o.vis !== false) this.rect(p, V().subVectors(q, p), V().subVectors(r, p), { ...o, solid: false });
    };
    const hard = (p: Vector3, q: Vector3, r: Vector3) => {
      if (o.solid !== false) this.rect(p, V().subVectors(q, p), V().subVectors(r, p), { ...o, vis: false });
    };
    hard(T(hx, -hy, hz), T(hx, hy, hz), T(-hx, -hy, hz)); hard(T(-hx, -hy, -hz), T(-hx, hy, -hz), T(hx, -hy, -hz));
    hard(T(hx, -hy, -hz), T(hx, hy, -hz), T(hx, -hy, hz)); hard(T(-hx, -hy, hz), T(-hx, hy, hz), T(-hx, -hy, -hz));
    hard(T(-hx, hy, -hz), T(-hx, hy, hz), T(hx, hy, -hz)); hard(T(-hx, -hy, -hz), T(hx, -hy, -hz), T(-hx, -hy, hz));
    const ix = hx - b, iy = hy - b, iz = hz - b;
    face(T(ix, -iy, hz), T(ix, iy, hz), T(-ix, -iy, hz));                 // +z (outward)
    face(T(-ix, -iy, -hz), T(-ix, iy, -hz), T(ix, -iy, -hz));                   // -z
    face(T(hx, -iy, -iz), T(hx, iy, -iz), T(hx, -iy, iz));                      // +x
    face(T(-hx, -iy, iz), T(-hx, iy, iz), T(-hx, -iy, -iz));                    // -x
    face(T(-ix, hy, -iz), T(-ix, hy, iz), T(ix, hy, -iz));                      // top
    if (!o.noBottom) face(T(-ix, -hy, -iz), T(ix, -hy, -iz), T(-ix, -hy, iz)); // bottom
    if (b <= 0.001 || o.vis === false) return;
    // Chamfer strips: visible only, the collision box is close enough without them.
    const oo: Opts = { ...o, solid: false };
    const strip = (a1: Vector3, a2: Vector3, b2: Vector3, b1: Vector3, out: Vector3) => {
      const n = V().crossVectors(V().subVectors(a2, a1), V().subVectors(b1, a1));
      if (n.dot(out) < 0) this.quad(a1, b1, b2, a2, oo); else this.quad(a1, a2, b2, b1, oo);
    };
    const O = (x: number, y: number, z: number) => V(x * c + z * s, y, -x * s + z * c);
    for (const sy1 of [1, -1]) {
      if (sy1 < 0 && o.noBottom) continue;
      for (const sz1 of [1, -1])
        strip(T(-ix, sy1 * hy, sz1 * iz), T(ix, sy1 * hy, sz1 * iz), T(ix, sy1 * iy, sz1 * hz), T(-ix, sy1 * iy, sz1 * hz), O(0, sy1, sz1));
      for (const sx1 of [1, -1])
        strip(T(sx1 * ix, sy1 * hy, -iz), T(sx1 * ix, sy1 * hy, iz), T(sx1 * hx, sy1 * iy, iz), T(sx1 * hx, sy1 * iy, -iz), O(sx1, sy1, 0));
    }
    for (const sx1 of [1, -1]) for (const sz1 of [1, -1])
      strip(T(sx1 * hx, -iy, sz1 * iz), T(sx1 * hx, iy, sz1 * iz), T(sx1 * ix, iy, sz1 * hz), T(sx1 * ix, -iy, sz1 * hz), O(sx1, 0, sz1));
    for (const sx1 of [1, -1]) for (const sz1 of [1, -1]) {
      const p1 = T(sx1 * ix, hy, sz1 * iz), p2 = T(sx1 * hx, iy, sz1 * iz), p3 = T(sx1 * ix, iy, sz1 * hz);
      if (sx1 * sz1 > 0) this.tri(p1, p3, p2, oo); else this.tri(p1, p2, p3, oo);
    }
  }

  /** Cylinder / cone between two points. */
  cyl(p0: Vector3, p1: Vector3, r0: number, r1: number, seg: number, o: Opts & { caps?: boolean }) {
    const ax = V().subVectors(p1, p0).normalize();
    const e1 = Math.abs(ax.y) < 0.9 ? V(0, 1, 0).cross(ax).normalize() : V(1, 0, 0).cross(ax).normalize();
    const e2 = V().crossVectors(ax, e1);
    const len = p0.distanceTo(p1), slope = (r0 - r1) / (len || 1);
    const P: Vector3[][] = [], N: Vector3[][] = [];
    const rows = Math.max(1, Math.ceil(len / (o.cell ?? 4)));
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, d = V().addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a));
      const n = d.clone().addScaledVector(ax, slope).normalize();
      P.push([]); N.push([]);
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        P[i].push(p0.clone().lerp(p1, t).addScaledVector(d, r0 + (r1 - r0) * t));
        N[i].push(n);
      }
    }
    this.patch(P, N, o, (i, j) => [(i / seg) * TAU * Math.max(r0, r1), (j / rows) * len]);
    if (o.caps === false) return;
    for (const [c, r, sgn] of [[p1, r1, 1], [p0, r0, -1]] as [Vector3, number, number][]) {
      if (r < 1e-4) continue;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU;
        const A = c.clone().addScaledVector(e1, Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r);
        const B = c.clone().addScaledVector(e1, Math.cos(b) * r).addScaledVector(e2, Math.sin(b) * r);
        if (sgn > 0) this.tri(c, A, B, o); else this.tri(c, B, A, o);
      }
    }
  }

  /** Round tube along a polyline. */
  tube(path: Vector3[], r: number, seg: number, o: Opts & { closed?: boolean; ref?: Vector3 }) {
    const n = path.length;
    const P: Vector3[][] = [], N: Vector3[][] = [];
    for (let i = 0; i <= seg; i++) { P.push([]); N.push([]); }
    let ref = o.ref?.clone() ?? V(0, 1, 0);
    for (let k = 0; k < n + (o.closed ? 1 : 0); k++) {
      const i = k % n;
      const prev = o.closed ? path[(i - 1 + n) % n] : path[Math.max(0, i - 1)];
      const next = o.closed ? path[(i + 1) % n] : path[Math.min(n - 1, i + 1)];
      const t = V().subVectors(next, prev).normalize();
      if (!o.ref && Math.abs(t.dot(ref)) > 0.95) ref = Math.abs(t.x) < 0.8 ? V(1, 0, 0) : V(0, 0, 1);
      const e1 = V().crossVectors(ref, t).normalize(), e2 = V().crossVectors(t, e1);
      for (let a = 0; a <= seg; a++) {
        const w = (a / seg) * TAU;
        const d = V().addScaledVector(e1, Math.cos(w)).addScaledVector(e2, Math.sin(w));
        P[a].push(path[i].clone().addScaledVector(d, r)); N[a].push(d);
      }
    }
    const cum = pathLen(o.closed ? [...path, path[0]] : path);
    this.patch(P, N, o, (a, k) => [cum[k], (a / seg) * TAU * r]);
  }

  /** Lathe around a vertical axis. Profile listed so that the visible side is on its left when read as (r, y). */
  revolve(c: Vector3, prof: { r: number; y: number; h?: boolean }[], seg: number, o: Opts, a0 = 0, a1 = TAU) {
    const rMax = Math.max(...prof.map((p) => p.r));
    let len = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const p = prof[j], q = prof[j + 1];
      const dir = (i0: number, i1: number) => {
        const d = new Vector2(prof[i1].r - prof[i0].r, prof[i1].y - prof[i0].y);
        return d.normalize();
      };
      const seg0 = dir(j, j + 1);
      const t0 = p.h || j === 0 ? seg0 : dir(j - 1, j).add(seg0).normalize();
      const t1 = q.h || j === prof.length - 2 ? seg0 : dir(j + 1, j + 2).add(seg0).normalize();
      const P: Vector3[][] = [], N: Vector3[][] = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (a1 - a0) * (i / seg), ca = Math.cos(a), sa = Math.sin(a);
        P.push([V(c.x + ca * p.r, c.y + p.y, c.z + sa * p.r), V(c.x + ca * q.r, c.y + q.y, c.z + sa * q.r)]);
        // Rotate the profile direction by +90deg: (dr, dy) -> (-dy, dr).
        N.push([V(ca * -t0.y, t0.x, sa * -t0.y).normalize(), V(ca * -t1.y, t1.x, sa * -t1.y).normalize()]);
      }
      const l0 = len, l1 = (len += Math.hypot(q.r - p.r, q.y - p.y));
      this.patch(P, N, o, (i, jj) => [(i / seg) * (a1 - a0) * rMax, jj ? l1 : l0]);
    }
  }

  /**
   * Sweep a 2D profile along a path. `u` runs to the right of travel, `v` is world up.
   * Read left to right, the visible side is above the profile line.
   */
  sweep(path: Vector3[], prof: (i: number, t: number) => PP[], o: Opts & { closed?: boolean }) {
    const n = path.length;
    const frames = path.map((p, i) => {
      const a = o.closed ? path[(i - 1 + n) % n] : path[Math.max(0, i - 1)];
      const b = o.closed ? path[(i + 1) % n] : path[Math.min(n - 1, i + 1)];
      const t = V(b.x - a.x, 0, b.z - a.z).normalize();
      // Mitre the frame on corners so the swept width stays constant.
      let k = 1;
      if (o.closed || (i > 0 && i < n - 1)) {
        const s = V(p.x - a.x, 0, p.z - a.z).normalize();
        k = 1 / Math.max(0.35, s.dot(t));
      }
      return { p, r: V(-t.z, 0, t.x), k };
    });
    const profs = path.map((_, i) => prof(i, i / (n - 1)));
    const pos = path.map((_, i) => profs[i].map((q) => {
      const f = frames[i];
      return V(f.p.x + f.r.x * q.u * f.k, f.p.y + q.v, f.p.z + f.r.z * q.u * f.k);
    }));
    this.loft(pos, (i, j) => profs[i][j], o);
  }

  /**
   * Skin a table of points: `pos[row][col]`, rows running along the path and columns left to right.
   * Visible side = columnDirection x rowDirection. `h` flags split normals between columns.
   */
  loft(pos: Vector3[][], info: (i: number, j: number) => { h?: boolean; mat?: number; tint?: RGB }, o: Opts & { closed?: boolean }) {
    const n = pos.length, m = pos[0].length;
    const rows = o.closed ? n + 1 : n;
    const at = (i: number, j: number) => pos[i % n][j];
    // Path distance is measured down the middle column, profile distance outward from column 0.
    const mid = m >> 1, along = [0], across = pos.map((row) => pathLen(row));
    for (let i = 1; i < rows; i++) along.push(along[i - 1] + at(i, mid).distanceTo(at(i - 1, mid)));
    for (let j = 0; j < m - 1; j++) {
      const P: Vector3[][] = [], N: Vector3[][] = [];
      let area = 0;
      for (let i = 0; i < rows; i++) {
        const ia = o.closed ? (i - 1 + n) % n : Math.max(0, i - 1), ib = o.closed ? (i + 1) % n : Math.min(rows - 1, i + 1);
        const seg = (a: number, b: number) => V().subVectors(at(i, b), at(i, a)).normalize();
        const s = seg(j, j + 1);
        area += at(i, j).distanceTo(at(i, j + 1));
        const t0 = info(i % n, j).h || j === 0 ? s : seg(j - 1, j).add(s).normalize();
        const t1 = info(i % n, j + 1).h || j === m - 2 ? s : seg(j + 1, j + 2).add(s).normalize();
        const n0 = V().crossVectors(t0, V().subVectors(at(ib, j), at(ia, j))).normalize();
        const n1 = V().crossVectors(t1, V().subVectors(at(ib, j + 1), at(ia, j + 1))).normalize();
        P.push([at(i, j + 1).clone(), at(i, j).clone()]);
        N.push([n1.lengthSq() > 0.5 ? n1 : n0, n0.lengthSq() > 0.5 ? n0 : n1]);
      }
      if (area < 1e-4) continue;
      const pm = info(0, j);
      this.patch(P, N, { ...o, mat: pm.mat ?? o.mat, tint: pm.tint ?? o.tint }, (i, k) => [along[i], across[i % n][k ? j : j + 1]]);
    }
  }

  /** Planar cap for the end of a sweep; `pts` are ordered CCW seen from the visible side. */
  cap(pts: Vector3[], o: Opts) {
    const o0 = pts[0];
    const n = V();
    for (let i = 1; i < pts.length - 1; i++)
      n.add(V().crossVectors(V().subVectors(pts[i], o0), V().subVectors(pts[i + 1], o0)));
    n.normalize();
    const e1 = V().subVectors(pts[1], pts[0]).normalize(), e2 = V().crossVectors(n, e1);
    const flat = pts.map((p) => new Vector2(V().subVectors(p, o0).dot(e1), V().subVectors(p, o0).dot(e2)));
    for (const f of ShapeUtils.triangulateShape(flat, [])) {
      const [a, b, c] = [pts[f[0]], pts[f[1]], pts[f[2]]];
      const ok = V().crossVectors(V().subVectors(b, a), V().subVectors(c, a)).dot(n) > 0;
      if (ok) this.tri(a, b, c, o); else this.tri(a, c, b, o);
    }
  }

  /** Horizontal area with holes, diced into cells so vertex lighting has resolution. */
  fill(outer: Vector2[], holes: Vector2[][], y: number, cell: number, o: Opts) {
    const first = this.idx.length;
    const rings = [outer, ...holes];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of outer) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    const inside = (x: number, z: number) => {
      let c = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[i], b = r[j];
        if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const nrm = V(0, 1, 0);
    const cache = new Map<string, number>();
    const vert = (x: number, z: number) => {
      const k = `${Math.round(x * 500)},${Math.round(z * 500)}`;
      let i = cache.get(k);
      if (i === undefined) { i = this.v(V(x, y, z), nrm, o); cache.set(k, i); }
      return i;
    };
    const edges: [Vector2, Vector2][] = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) edges.push([r[i], r[(i + 1) % r.length]]);
    const gx0 = Math.floor(x0 / cell), gx1 = Math.ceil(x1 / cell), gz0 = Math.floor(z0 / cell), gz1 = Math.ceil(z1 / cell);
    for (let gx = gx0; gx < gx1; gx++) for (let gz = gz0; gz < gz1; gz++) {
      const ax = gx * cell, az = gz * cell, bx = ax + cell, bz = az + cell;
      const near = edges.filter(([p, q]) =>
        Math.max(p.x, q.x) >= ax && Math.min(p.x, q.x) <= bx && Math.max(p.y, q.y) >= az && Math.min(p.y, q.y) <= bz && segBox(p, q, ax, az, bx, bz));
      if (!near.length) {
        if (!inside(ax + cell / 2, az + cell / 2)) continue;
        const a = vert(ax, az), b = vert(ax, bz), c = vert(bx, bz), d = vert(bx, az);
        this.idx.push(a, b, c, a, c, d);
        continue;
      }
      // Boundary cell: clip every ring to the cell and triangulate what is left.
      const outerClip = clipToCell(outer, ax, az, bx, bz);
      if (outerClip.length < 3) continue;
      const holeClips = holes.map((h) => clipToCell(h, ax, az, bx, bz)).filter((h) => h.length >= 3 && Math.abs(ShapeUtils.area(h)) > 1e-5);
      this.fillClipped(outerClip, holeClips, vert);
    }
    // Collision is the very same triangles. Triangulating the whole outline in one go puts a lid over any hole that touches itself.
    if (o.solid === false) return;
    const map = new Map<number, number>();
    for (let i = first; i < this.idx.length; i++) {
      const q = this.idx[i]; let c = map.get(q);
      if (c === undefined) map.set(q, (c = this.cv(V(this.pos[q * 3], this.pos[q * 3 + 1], this.pos[q * 3 + 2]), nrm)));
      this.cidx.push(c); if (i % 3 === 0) this.csurf.push(o.surf ?? S.CONCRETE);
    }
  }

  private fillClipped(outer: Vector2[], holes: Vector2[][], vert: (x: number, z: number) => number) {
    // Holes that reach the cell border make earcut unhappy, so subtract them by slab decomposition.
    const ys = new Set<number>();
    const rings = [outer, ...holes];
    for (const r of rings) for (const p of r) ys.add(+p.y.toFixed(5));
    const cuts = [...ys].sort((a, b) => a - b);
    for (let k = 0; k < cuts.length - 1; k++) {
      const z0 = cuts[k], z1 = cuts[k + 1];
      if (z1 - z0 < 1e-4) continue;
      const zm = (z0 + z1) / 2;
      const xs: { m: number; a: number; b: number }[] = [];
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length];
        if ((p.y <= zm) === (q.y <= zm)) continue;
        const at = (z: number) => p.x + ((q.x - p.x) * (z - p.y)) / (q.y - p.y);
        xs.push({ m: at(zm), a: at(z0), b: at(z1) });
      }
      xs.sort((a, b) => a.m - b.m);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const l = xs[i], r = xs[i + 1];
        if (r.m - l.m < 1e-5) continue;
        const a = vert(l.a, z0), b = vert(l.b, z1), c = vert(r.b, z1), d = vert(r.a, z0);
        if (a !== b && b !== c && a !== c) this.idx.push(a, b, c);
        if (a !== c && c !== d && a !== d) this.idx.push(a, c, d);
      }
    }
  }
}

function segBox(p: Vector2, q: Vector2, ax: number, az: number, bx: number, bz: number) {
  // Liang-Barsky overlap test.
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dz = q.y - p.y;
  for (const [d, e] of [[-dx, p.x - ax], [dx, bx - p.x], [-dz, p.y - az], [dz, bz - p.y]]) {
    if (d === 0) { if (e < 0) return false; continue; }
    const r = e / d;
    if (d < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

function clipToCell(poly: Vector2[], ax: number, az: number, bx: number, bz: number) {
  let out = poly;
  const clip = (inside: (p: Vector2) => boolean, cross: (a: Vector2, b: Vector2) => Vector2) => {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length];
      const ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cross(a, b));
    }
  };
  const atX = (x: number) => (a: Vector2, b: Vector2) => new Vector2(x, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
  const atZ = (z: number) => (a: Vector2, b: Vector2) => new Vector2(a.x + ((b.x - a.x) * (z - a.y)) / (b.y - a.y), z);
  clip((p) => p.x >= ax, atX(ax)); clip((p) => p.x <= bx, atX(bx));
  clip((p) => p.y >= az, atZ(az)); clip((p) => p.y <= bz, atZ(bz));
  return out;
}

/** Path built from straight and curved legs. Heading 0 = south (+z), positive turns toward east (+x). */
export class Turtle {
  pts: Vector3[];
  constructor(public x: number, public z: number, public h: number, public step = 1.6) { this.pts = [V(x, 0, z)]; }
  line(len: number) {
    const n = Math.max(1, Math.round(len / this.step)), dx = Math.sin(this.h), dz = Math.cos(this.h);
    for (let i = 1; i <= n; i++) this.pts.push(V(this.x + dx * len * (i / n), 0, this.z + dz * len * (i / n)));
    this.x += dx * len; this.z += dz * len;
    return this;
  }
  /** Positive `ang` turns left (when heading south, toward east). */
  arc(r: number, ang: number) {
    const n = Math.max(2, Math.round((r * Math.abs(ang)) / this.step)), sg = Math.sign(ang), h0 = this.h, x0 = this.x, z0 = this.z;
    for (let i = 1; i <= n; i++) {
      const h = h0 + ang * (i / n);
      this.x = x0 + sg * r * (Math.cos(h0) - Math.cos(h));
      this.z = z0 + sg * r * (Math.sin(h) - Math.sin(h0));
      this.pts.push(V(this.x, 0, this.z));
    }
    this.h = h0 + ang;
    return this;
  }
}

export const pathLen = (p: Vector3[]) => {
  const l = [0];
  for (let i = 1; i < p.length; i++) l.push(l[i - 1] + p[i].distanceTo(p[i - 1]));
  return l;
};
/** Offset a path sideways in the horizontal plane (positive = right of travel). */
export function offsetPath(p: Vector3[], d: number | ((i: number) => number), dy = 0) {
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
    const t = V(b.x - a.x, 0, b.z - a.z).normalize();
    const o = typeof d === 'number' ? d : d(i);
    return V(q.x - t.z * o, q.y + dy, q.z + t.x * o);
  });
}
