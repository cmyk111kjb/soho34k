import { Vector2, Vector3 } from 'three';
import { TAU, V, clamp, lerp, noise3 } from '../../core/math';
import { M, S, type Opts } from '../geo';
import { DECO, GREEN, GREY, INK, Kit, T_CAP, T_NEW, T_OLD, YARD, YELLOW, conc, paint, steel, straight } from './kit';

interface Opening { a0: number; a1: number; y0: number; y1: number; glazed?: boolean }

const X0 = 46, X1 = 84, ZN = -22, ZS = 36, H = 13, TH = 0.7;

/** Turbine hall: a generator to carve, a pit where one was pulled out, a mezzanine and the penstock mouth. */
export function buildPowerhouse(k: Kit) {
  const { g } = k;

  /** Wall from p0 to p1 with the outside on the right of travel. */
  const wall = (p0: Vector3, p1: Vector3, opens: Opening[]) => {
    const t = V().subVectors(p1, p0).setY(0), L = t.length(); t.normalize();
    const r = V(-t.z, 0, t.x), up = V(0, 1, 0);
    const P = (a: number, y: number, d = 0) => V(p0.x + t.x * a - r.x * d, y, p0.z + t.z * a - r.z * d);
    const uniq = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);
    const as = uniq([0, L, ...opens.flatMap((o) => [o.a0, o.a1])]), ys = uniq([0, H, ...opens.flatMap((o) => [o.y0, o.y1])]);
    for (let i = 0; i < as.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const a = (as[i] + as[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      if (opens.some((o) => a > o.a0 && a < o.a1 && y > o.y0 && y < o.y1)) continue;
      const w = t.clone().multiplyScalar(as[i + 1] - as[i]), h = up.clone().multiplyScalar(ys[j + 1] - ys[j]);
      g.rect(P(as[i], ys[j]), w, h, conc(T_CAP));
      g.rect(P(as[i], ys[j], TH), h, w, conc([0.92, 0.95, 0.93]));
    }
    for (const o of opens) {
      const w = t.clone().multiplyScalar(o.a1 - o.a0), h = up.clone().multiplyScalar(o.y1 - o.y0), d = r.clone().multiplyScalar(TH);
      if (o.y0 > 0.01) g.rect(P(o.a0, o.y0, TH), d, w, conc(T_NEW));
      g.rect(P(o.a0, o.y1, TH), w, d, conc(T_OLD));
      g.rect(P(o.a0, o.y0, TH), h, d, conc(T_NEW));
      g.rect(P(o.a1, o.y0, TH), d, h, conc(T_NEW));
      if (!o.glazed) continue;
      const nx = Math.round(o.a1 - o.a0), ny = Math.round((o.y1 - o.y0) / 1.1), m = TH / 2;
      for (let i = 0; i <= nx; i++) { const a = lerp(o.a0, o.a1, i / nx); k.beam(P(a, o.y0, m), P(a, o.y1, m), 0.07, steel(INK, DECO)); }
      for (let j = 0; j <= ny; j++) { const y = lerp(o.y0, o.y1, j / ny); k.beam(P(o.a0, y, m), P(o.a1, y, m), 0.07, steel(INK, DECO)); }
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        if (noise3(i * 3.1 + p0.x, j * 2.7 + p0.z, o.a0) < 0.28) continue; // broken panes
        const q = P(lerp(o.a0, o.a1, i / nx), lerp(o.y0, o.y1, j / ny), m), eu = w.clone().divideScalar(nx), ev = h.clone().divideScalar(ny);
        const pane: Opts = { mat: M.GLASS, tint: [1, 1, 1], solid: false, cell: 9 };
        g.rect(q, eu, ev, pane); g.rect(q, ev, eu, pane);
      }
      const block: Opts = { mat: M.GLASS, vis: false, surf: S.WALL };
      g.rect(P(o.a0, o.y0, m), w, h, block); g.rect(P(o.a0, o.y0, m), h, w, block);
    }
  };
  const wz = (z: number) => z - ZN;
  wall(V(X0, 0, ZN), V(X0, 0, ZS), [ // west: three bays stand open onto the basin deck
    { a0: wz(-17), a1: wz(-11), y0: YARD + 1, y1: 11, glazed: true },
    ...[-3, 8, 19].map((z) => ({ a0: wz(z - 3), a1: wz(z + 3), y0: YARD, y1: 10.6 })),
    { a0: wz(27), a1: wz(33), y0: YARD + 1, y1: 11, glazed: true },
  ]);
  wall(V(X0, 0, ZS), V(X1, 0, ZS), [
    { a0: 6, a1: 16, y0: 0, y1: 6.6 }, { a0: 6, a1: 16, y0: 8.4, y1: 11.8, glazed: true },
    { a0: 19, a1: 25, y0: 1.6, y1: 11.8, glazed: true }, { a0: 28.5, a1: 34.5, y0: 5.6, y1: 11.8, glazed: true }]);
  wall(V(X1, 0, ZS), V(X1, 0, ZN), [
    { a0: ZS - 29.95, a1: ZS - 20.85, y0: 0, y1: 8.9 },
    ...[10, -1, -12].map((z) => ({ a0: ZS - z - 3, a1: ZS - z + 3, y0: 7, y1: 11.8, glazed: true }))]);
  wall(V(X1, 0, ZN), V(X0, 0, ZN), [{ a0: 8, a1: 14, y0: 7, y1: 11.6, glazed: true }, { a0: 24, a1: 30, y0: 7, y1: 11.6, glazed: true }]);

  // Piers and stepped cornice.
  for (const z of [-21.4, -8.6, 2.5, 13.5, 24.6, 35.4]) { g.box(X0 - 0.2, 9.9, z, 0.5, 9.8, 1.2, conc(T_CAP, DECO)); g.box(X0 - 0.35, 14.6, z, 0.9, 1.5, 0.8, conc(T_CAP, DECO)); }
  for (const x of [46.6, 51.1, 63, 73, 82.6]) { g.box(x, 7.3, ZS + 0.2, 1.1, 14.6, 0.5, conc(T_CAP)); g.box(x, 14.9, ZS + 0.35, 0.75, 1.6, 0.9, conc(T_CAP, DECO)); }
  for (const [x, z, sx, sz] of [[X0, 7, 1.3, 59.4], [X1, 7, 1.3, 59.4], [65, ZN, 39.4, 1.3], [65, ZS, 39.4, 1.3]]) {
    g.box(x, H + 0.35, z, sx, 0.8, sz, conc(T_CAP));
    g.box(x, H + 0.95, z, sx - 0.4, 0.5, sz - 0.4, conc(T_CAP));
  }
  k.wallDecal('slack', 57, 7.5, ZS + 0.02, 9.6, 1.35, V(0, 0, 1), 0.03);

  // Roof slabs with an open ridge that throws a stripe of sun across the floor.
  const roof: Opts = { mat: M.ROOF, tint: [1, 1, 1], surf: S.METAL };
  for (const s of [1, -1]) {
    const xe = s > 0 ? X1 : X0, xr = 65 + s * 3.4;
    k.quadTo(V(xe, H + 0.4, ZN), V(xr, 17.4, ZN), V(xr, 17.4, ZS), V(xe, H + 0.4, ZS), V(0, 1, 0), roof);
    k.quadTo(V(xe, H + 0.15, ZN), V(xr, 17.15, ZN), V(xr, 17.15, ZS), V(xe, H + 0.15, ZS), V(0, -1, 0), { ...roof, tint: [0.7, 0.7, 0.7] });
    k.quadTo(V(xr, 17.4, ZN), V(xr, 17.15, ZN), V(xr, 17.15, ZS), V(xr, 17.4, ZS), V(-s, 0, 0), roof);
    for (const z of [ZN, ZS]) k.quadTo(V(xe, H, z), V(xr, H, z), V(xr, 17.3, z), V(xe, H + 0.25, z), V(0, 0, z), conc(T_CAP));
  }
  for (const z of [ZN, ZS]) k.quadTo(V(61.6, H, z), V(68.4, H, z), V(68.4, 17.3, z), V(61.6, 17.3, z), V(0, 0, z), conc(T_CAP));
  for (let z = ZN + 2; z < ZS; z += 2.4) k.beam(V(61.4, 17.3, z), V(68.6, 17.3, z), 0.12, steel(INK, DECO));
  for (let z = ZN + 5; z < ZS; z += 9.6) {
    const o = steel([0.4, 0.47, 0.44], DECO), y = H - 0.6;
    k.beam(V(46.7, y, z), V(83.3, y, z), 0.26, o);
    k.beam(V(61.6, 17, z), V(68.4, 17, z), 0.24, o);
    for (const s of [1, -1]) {
      k.beam(V(65 + s * 18.3, y + 0.5, z), V(65 + s * 3.4, 17, z), 0.24, o);
      for (let i = 0; i < 5; i++) {
        const x = 65 + s * (3.4 + i * 3.3), yt = lerp(17, 13.4, (i * 3.3) / 14.9);
        k.beam(V(x, y, z), V(x, yt, z), 0.13, o);
        k.beam(V(x, yt, z), V(x + s * 3.3, y, z), 0.11, o);
      }
    }
  }
  // Works lights, hung from the trusses.
  for (const z of [-17, -7.4, 11.8, 21.4, 31]) for (const x of [57.6, 75.4]) k.lamps.push({ p: V(x, 9.3, z), col: [3.7, 2.75, 1.75], r: 21, hang: H - 0.6 });
  // Travelling crane.
  for (const z of [3.4, 5.2]) g.box(65, 10.9, z, 36.4, 1.1, 0.5, paint(YELLOW, DECO));
  g.box(60, 11.7, 4.3, 2.4, 0.9, 2.6, paint(YELLOW, DECO));
  for (const s of [-0.3, 0.3]) g.cyl(V(60 + s, 7.6, 4.3), V(60 + s, 11.3, 4.3), 0.03, 0.03, 5, steel(INK, DECO));
  g.box(60, 7.3, 4.3, 0.9, 0.8, 0.45, paint(YELLOW, DECO));
  for (const x of [47.4, 82.6]) k.beam(V(x, 10, ZN + 0.7), V(x, 10, ZS - 0.7), 0.4, steel([0.4, 0.47, 0.44], DECO));

  // Hall floor, with the third turbine pulled out to leave a bowl.
  const pit = V(70, 0, 9.5), pr = 6, hall: [number, number][] = [
    [46.7, -21.3], [46.7, 35.3], [51.9, 35.3], [51.9, 36.3], [62.1, 36.3], [62.1, 35.3], [83.3, 35.3],
    [83.3, 29.9], [84.2, 29.9], [84.2, 20.9], [83.3, 20.9], [83.3, -21.3]];
  const circle = (c: Vector3, r: number, y: number, n = 40) => Array.from({ length: n }, (_, i) => V(c.x + r * Math.cos((i / n) * TAU), y, c.z + r * Math.sin((i / n) * TAU)));
  g.fill(hall.map(([x, z]) => new Vector2(x, z)), [circle(pit, pr, 0).map((p) => new Vector2(p.x, p.z))], 0.002, 2.4, { mat: M.FLOOR, tint: [0.92, 0.96, 0.94] });
  {
    const h = 2.6, R = 4, m = Math.acos(1 - h / R), f = pr - R * Math.sin(m), prof: { r: number; y: number }[] = [{ r: 0, y: -h }];
    for (let i = 0; i <= 9; i++) { const a = (m * i) / 9; prof.push({ r: f + R * Math.sin(a), y: -h + R * (1 - Math.cos(a)) }); }
    g.revolve(pit, prof, 40, conc(T_NEW));
    g.tube(circle(pit, pr, 0.05), 0.07, 6, { ...steel(YELLOW, DECO), closed: true });
    const lip = circle(pit, pr, 0.12);
    k.rail('Turbine Pit', lip, { closed: true, coping: true, metal: true, inward: lip.map((p) => V(pit.x - p.x, 0, pit.z - p.z).normalize()) });
  }
  // Generator housing: ride up the skirt, grind the ring.
  const gen = V(70, 0, -4.5);
  g.revolve(gen, [{ r: 0, y: 3.5 }, { r: 0.9, y: 3.42 }, { r: 1.8, y: 3.05 }, { r: 2.3, y: 2.4 }, { r: 2.3, y: 1.7, h: true }], 28, paint(GREEN));
  g.revolve(gen, [{ r: 2.3, y: 1.7, h: true }, { r: 4.1, y: 1.7, h: true }], 28, steel([0.62, 0.62, 0.6]));
  g.revolve(gen, [{ r: 4.1, y: 1.7, h: true }, { r: 4.9, y: 1.22 }, { r: 5.7, y: 0.74 }, { r: 6.5, y: 0.34 }, { r: 7.2, y: 0.1 }, { r: 7.8, y: 0.0 }], 36, conc(T_NEW));
  g.cyl(V(gen.x, 3.4, gen.z), V(gen.x, 4.5, gen.z), 0.28, 0.2, 12, { mat: M.COPPER, tint: [1, 1, 1], solid: false });
  g.tube(circle(gen, 4.1, 1.7), 0.07, 6, { ...steel(YELLOW, DECO), closed: true });
  k.rail('Generator Ring', circle(gen, 4.1, 1.77), { closed: true, metal: true });

  // Mezzanine with a quarter pipe under it; the open bays lead out to the basin deck.
  const inside: Opts = { mat: M.FLOOR, tint: [0.95, 0.96, 0.95] };
  k.quarterRun('Mezzanine Coping', straight(V(51.7, 0.002, -21.3), V(51.7, 0.002, 24)), 5, 5, { end: true });
  k.quadTo(V(46.7, YARD + 0.002, -21.3), V(51.7, YARD + 0.002, -21.3), V(51.7, YARD + 0.002, 24), V(46.7, YARD + 0.002, 24), V(0, 1, 0), inside);
  k.quadTo(V(46.7, 0, 24), V(51.7, 0, 24), V(51.7, YARD, 24), V(46.7, YARD, 24), V(0, 0, 1), conc(T_OLD));
  for (const z of [-3, 8, 19]) k.quadTo(V(45.98, YARD + 0.012, z - 3), V(46.72, YARD + 0.012, z - 3), V(46.72, YARD + 0.012, z + 3), V(45.98, YARD + 0.012, z + 3), V(0, 1, 0), paint(YELLOW, DECO));
  k.quarterRun('Hall Coping', straight(V(83.3, 0.002, -17.3), V(50, 0.002, -17.3)), 4, 4);
  k.quadTo(V(83.3, 4.002, -17.3), V(50, 4.002, -17.3), V(50, 4.002, -21.3), V(83.3, 4.002, -21.3), V(0, 1, 0), inside);

  // Flange plate around the penstock mouth.
  const pr2 = 4.2;
  for (let i = 0; i < 32; i++) {
    const rim = (t: number) => V(83.9, pr2 + (pr2 + 0.1) * Math.sin(t), 25.4 + (pr2 + 0.1) * Math.cos(t));
    const frame = (t: number) => { const c = Math.cos(t), s = Math.sin(t), q = 4.7 / Math.max(Math.abs(c), Math.abs(s)); return V(83.9, clamp(pr2 + s * q, 0, 9), 25.4 + c * q); };
    const a = (i / 32) * TAU, b = ((i + 1) / 32) * TAU;
    k.quadTo(rim(a), rim(b), frame(b), frame(a), V(-1, 0, 0), { mat: M.RUST, tint: [0.9, 0.9, 0.9], surf: S.METAL });
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU, y = pr2 + 4.45 * Math.sin(a), z = 25.4 + 4.45 * Math.cos(a);
    if (y > 0.1) g.cyl(V(83.7, y, z), V(83.95, y, z), 0.09, 0.09, 6, steel(GREY, DECO));
  }
  k.wallDecal('slogan', 72, 8.8, 35.29, 10, 2.5, V(0, 0, -1), 0.03);
  k.wallDecal('stayup', 83.29, 3.6, 8, 8, 3.2, V(-1, 0, 0), 0.03);

  k.gaps.push(
    { name: 'Window Seat', pts: 2800, from: { x0: 50, x1: 57, y0: 4, y1: 12, z0: -21, z1: 24 }, to: { x0: 28, x1: 45.6, y0: -1, y1: 7, z0: -24, z1: 24 } },
    { name: 'Breaking In', pts: 2800, from: { x0: 30, x1: 40, y0: 4, y1: 12, z0: -8, z1: 24 }, to: { x0: 46.8, x1: 66, y0: -1, y1: 6, z0: -21, z1: 24 } },
  );
}
