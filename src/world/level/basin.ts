import { Vector2, Vector3 } from 'three';
import { DEG, TAU, V, lerp, rng } from '../../core/math';
import { M, S, Turtle, offsetPath, type Opts, type RGB } from '../geo';
import {
  BONE, COPING, DECO, INK, Kit, RED, TEAL, T_CAP, T_NEW, T_OLD, YARD, YELLOW,
  conc, join, paint, steel, straight, v2,
} from './kit';

const P0 = (x: number, z: number) => V(x, 0, z);

/** The drained stilling basin and the apron beside it. Returns the lip lines so the yard can wrap around them. */
export function buildBasin(k: Kit) {
  const { g } = k;
  const A1 = straight(P0(-34, -47), P0(-34, 17.5));
  const A2 = join(
    straight(P0(-34, 24.5), P0(-34, 41)), new Turtle(-34, 41, 0, 1.4).arc(11, 90 * DEG).pts,
    straight(P0(-23, 52), P0(-9, 52)), new Turtle(-9, 52, 90 * DEG, 0.5).arc(2, -90 * DEG).line(0.03).pts); // the last stub squares the end off so it meets the snake run
  const B1 = join(
    new Turtle(7, 54.03, 180 * DEG, 0.5).line(0.03).arc(2, -90 * DEG).pts, straight(P0(9, 52), P0(73, 52)),
    new Turtle(73, 52, 90 * DEG, 1.4).arc(11, 90 * DEG).pts, straight(P0(84, 41), P0(84, 36.2)));
  const C1 = join(straight(P0(46, 36), P0(36, 36)), new Turtle(36, 36, -90 * DEG, 0.5).arc(2, -90 * DEG).pts, straight(P0(34, 34), P0(34, -47)));
  const lipA1 = k.quarterRun('West Coping', A1, YARD, 5, { end: true });
  const lipA2 = k.quarterRun('South Bowl Coping', A2, YARD, 5, { start: true });
  const lipB = k.quarterRun('Apron Coping', B1, YARD, 5, { end: true });
  const lipC = k.quarterRun('East Coping', C1, YARD, 5, { start: true });

  const base = (p: Vector3[]) => offsetPath(p, -5).map(v2);
  g.fill([
    ...base(A1), new Vector2(-34, 17.5), new Vector2(-34, 24.5), ...base(A2),
    ...base(B1), new Vector2(79, 35.9), new Vector2(62.1, 35.9), new Vector2(62.1, 36.2), new Vector2(51.9, 36.2), new Vector2(51.9, 35.9), new Vector2(46, 35.9), ...base(C1),
  ], [], 0, 2.6, { mat: M.FLOOR, tint: [1, 1, 1] });

  // ---- landing: hipped sill under the flip bucket
  {
    const o: Opts = { mat: M.CONCRETE, tint: T_NEW, cell: 2.4 }, h = 3.2;
    const a = [V(-15, 0, 0), V(15, 0, 0), V(15, 0, 27), V(-15, 0, 27)], t = [V(-9.5, h, 8), V(9.5, h, 8), V(9.5, h, 12.5), V(-9.5, h, 12.5)];
    k.quadTo(a[0], a[1], t[1], t[0], V(0, 1, -0.3), o);
    k.quadTo(a[1], a[2], t[2], t[1], V(0.3, 1, 0), o);
    k.quadTo(a[2], a[3], t[3], t[2], V(0, 1, 0.3), o);
    k.quadTo(a[3], a[0], t[0], t[3], V(-0.3, 1, 0), o);
    k.quadTo(t[0], t[1], t[2], t[3], V(0, 1, 0), o);
    for (const [p, q] of [[t[0], t[1]], [t[3], t[2]]]) g.tube([p.clone().setY(h - 0.01), q.clone().setY(h - 0.01)], 0.05, 6, steel(COPING, DECO));
    for (const x of [-6, 6])
      k.handrail([V(x, h + 0.62, 8.4), V(x, h + 0.62, 12.4), V(x, 0.7, 26.4)], x < 0 ? 'Sill Rail West' : 'Sill Rail East', { drop: 0.66, tint: RED, post: 2.9 });
  }

  // ---- baffle blocks: sheer upstream, sloped downstream so they double as kickers
  for (const x of [-10.4, -5.2, 0, 5.2, 10.4]) {
    const w = 1.25, h = 1.05, z0 = -11.4, z1 = -10.2, z2 = -7.4, o = conc(T_OLD);
    k.quadTo(V(x - w, 0, z0), V(x + w, 0, z0), V(x + w, h, z0), V(x - w, h, z0), V(0, 0, -1), o);
    k.quadTo(V(x - w, h, z0), V(x + w, h, z0), V(x + w, h, z1), V(x - w, h, z1), V(0, 1, 0), o);
    k.quadTo(V(x - w, h, z1), V(x + w, h, z1), V(x + w, 0, z2), V(x - w, 0, z2), V(0, 1, 1), o);
    for (const s of [-1, 1]) {
      const q = [V(x + s * w, 0, z0), V(x + s * w, h, z0), V(x + s * w, h, z1), V(x + s * w, 0, z2)];
      g.cap(s > 0 ? q : q.reverse(), o);
    }
    k.rail('Baffle Block', [V(x - w, h, z0 + 0.1), V(x + w, h, z0 + 0.1)]);
  }

  // ---- grade beams: long knee-high ledges with steel edges
  for (const [x, z, len, yaw] of [[-22, 0, 15, 0], [22.5, -6, 13, 0], [-16, 38, 13, Math.PI / 2], [58, 43.5, 13, Math.PI / 2]] as const) {
    g.box(x, 0.24, z, 1, 0.52, len, { ...conc(T_CAP), yaw, bevel: 0.05 });
    const d = V(Math.sin(yaw), 0, Math.cos(yaw)), r = V(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const s of [-0.5, 0.5]) {
      const end = (e: number, y: number) => V(x, y, z).addScaledVector(r, s).addScaledVector(d, (e * len) / 2);
      k.beam(end(-1, 0.47), end(1, 0.47), 0.07, steel(COPING, DECO));
      k.rail('Grade Beam', [end(-1, 0.5), end(1, 0.5)]);
    }
  }

  // ---- stairs through the west wall. Steps are for show; the bike rides a smooth ramp with stair rumble.
  {
    const n = 14, x0 = -34, x1 = -25.8, zc = 21, hw = 2.9, o = conc(T_NEW, DECO);
    for (let i = 0; i < n; i++) {
      const xa = lerp(x0, x1, i / n), xb = lerp(x0, x1, (i + 1) / n), y = YARD * (1 - i / n), yb = YARD * (1 - (i + 1) / n);
      k.quadTo(V(xa, y, zc - hw), V(xa, y, zc + hw), V(xb, y, zc + hw), V(xb, y, zc - hw), V(0, 1, 0), o);
      k.quadTo(V(xb, y, zc - hw), V(xb, y, zc + hw), V(xb, yb, zc + hw), V(xb, yb, zc - hw), V(1, 0, 0), conc(T_OLD, DECO));
      k.quadTo(V(xb - 0.09, y + 0.005, zc - hw), V(xb - 0.09, y + 0.005, zc + hw), V(xb, y + 0.005, zc + hw), V(xb, y + 0.005, zc - hw), V(0, 1, 0), paint(YELLOW, DECO));
    }
    k.quadTo(V(x0, YARD, zc - hw), V(x0, YARD, zc + hw), V(x1, 0, zc + hw), V(x1, 0, zc - hw), V(1, 1, 0), { mat: M.CONCRETE, vis: false, surf: S.STAIRS });
    for (const s of [-1, 1]) {
      const z = zc + s * (hw + 0.3);
      const path = straight(V(x0 - 1.2, YARD, z), V(x0, YARD, z)).concat(straight(V(x0 + 0.4, YARD - 0.2, z), V(x1 + 0.6, 0.0, z)));
      g.sweep(path, (i) => [{ u: -0.32, v: -path[i].y - 0.1 }, { u: -0.32, v: 0.6, h: true }, { u: 0.32, v: 0.6, h: true }, { u: 0.32, v: -path[i].y - 0.1 }], conc(T_CAP));
      const e = path[path.length - 1], q = path[0];
      k.quadTo(V(e.x, 0, z - 0.32), V(e.x, 0, z + 0.32), V(e.x, 0.6, z + 0.32), V(e.x, 0.6, z - 0.32), V(1, 0, 0), conc(T_CAP));
      k.quadTo(V(q.x, YARD, z - 0.32), V(q.x, YARD, z + 0.32), V(q.x, YARD + 0.6, z + 0.32), V(q.x, YARD + 0.6, z - 0.32), V(-1, 0, 0), conc(T_CAP));
      k.rail('Stair Hubba', path.map((p) => V(p.x, p.y + 0.6, p.z)));
    }
    k.handrail([V(x0 - 1, YARD + 0.95, zc), V(x0, YARD + 0.95, zc), V(x1, 0.95, zc), V(x1 + 1.1, 0.95, zc)], 'Stair Rail', { tint: RED, drop: 0.95 });
  }

  // ---- stranded work barge: raked ends make it a funbox
  {
    const bx = 23, bz = 21, yaw = 0.42, c = Math.cos(yaw), s = Math.sin(yaw), h = 1.15, w = 1.9, l0 = 3.3, l1 = 5.6, o = paint(TEAL);
    const dir = (x: number, y: number, z: number) => V(x * c + z * s, y, -x * s + z * c);
    const T = (x: number, y: number, z: number) => dir(x, y, z).add(V(bx, 0, bz));
    k.quadTo(T(-w, h, -l0), T(w, h, -l0), T(w, h, l0), T(-w, h, l0), V(0, 1, 0), { mat: M.WOOD, tint: [1, 1, 1], surf: S.WOOD });
    for (const q of [1, -1]) {
      k.quadTo(T(-w, h, q * l0), T(w, h, q * l0), T(w, 0, q * l1), T(-w, 0, q * l1), dir(0, 1, q), o);
      const side = [T(q * w, 0, -l1), T(q * w, h, -l0), T(q * w, h, l0), T(q * w, 0, l1)];
      g.cap(q > 0 ? side : side.reverse(), o);
      k.beam(T(q * w, h + 0.02, -l0), T(q * w, h + 0.02, l0), 0.16, paint(BONE, DECO));
      k.rail('Barge Gunwale', [T(q * w, h + 0.1, -l0), T(q * w, h + 0.1, l0)], { metal: true });
      g.cyl(T(q * 1.3, h, -2.6), T(q * 1.3, h + 0.35, -2.6), 0.12, 0.12, 8, steel(INK, DECO));
    }
  }

  // ---- channel buoys, left where the water dropped them: in the lee of things, clear of where people land
  for (const [x, z, t, col] of [[-26.6, 26.5, 0.5, RED], [18.6, 20.2, -0.6, YELLOW], [-17, 46.6, 0.35, RED], [61, 46.6, -0.4, YELLOW], [28.4, -31, 0.3, YELLOW]] as [number, number, number, RGB][]) {
    const ax = V(Math.sin(t), Math.cos(t), 0.25 * t).normalize(), at = (d: number) => V(x, 0.5, z).addScaledVector(ax, d);
    g.cyl(at(-0.4), at(0.35), 0.62, 0.72, 14, paint(col));
    g.cyl(at(0.35), at(1.5), 0.6, 0.16, 14, paint(col, DECO));
    g.cyl(at(0.75), at(0.98), 0.49, 0.41, 14, paint(BONE, DECO));
    g.cyl(at(1.5), at(1.75), 0.09, 0.09, 8, steel(INK, DECO));
  }

  // ---- floor paint, rubber and leftover puddles
  k.floorDecal('arrow', 0, 0, 45.5, 3.4, 6, Math.PI);
  k.floorDecal('arrow', 44, 0, 43.5, 3.4, 6, -Math.PI / 2);
  k.floorDecal('arrow', 57, 0, 30, 3.4, 6, 0);
  k.floorDecal('w-snake', 0, 0, 38.5, 7.5, 1.9, Math.PI);
  const rnd = rng(5);
  for (const [x, z, s] of [[-20, 30, 7], [18, 34, 8], [-24, -12, 6], [24, -26, 7], [52, 44, 7], [66, 28, 6]])
    k.floorDecal(rnd() < 0.5 ? 'donut' : 'skid', x, 0, z, s, s, rnd() * TAU, 0.01);
  k.puddles.push([-8, -15.6, 4.4], [6, -15.2, 5], [19.6, -17, 3.4], [-23, -30, 4.6], [24, 3, 3.2], [-20, 44, 3.4], [68, 44, 3.8], [-26, 10, 2.8]);

  k.gaps.push(
    { name: 'Stair Set', pts: 1600, from: { x0: -42, x1: -33, y0: 4.4, y1: 11, z0: 15, z1: 27 }, to: { x0: -26.5, x1: 0, y0: -1, y1: 3, z0: 8, z1: 36 } },
    { name: 'Mouth to Mouth', pts: 1800, from: { x0: -20, x1: -6, y0: 4.4, y1: 11, z0: 51, z1: 62 }, to: { x0: 6, x1: 22, y0: -1, y1: 6, z0: 40, z1: 66 } },
  );
  return { lipA1, lipA2, lipB, lipC };
}
export type BasinLips = ReturnType<typeof buildBasin>;
