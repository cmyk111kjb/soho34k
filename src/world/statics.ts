/**
 * Turns level data into GPU-ready arrays. Used by both the game and the offline light bake, so vertex order
 * always matches between them. No DOM, no WebGL.
 */
import type { Level } from './level';
import { M } from './geo';

export interface Statics {
  pos: Float32Array; nor: Float32Array; tint: Float32Array; mat: Float32Array; st: Float32Array; idx: Uint32Array;
  /** Decals, appended after the level vertices in the bake. */
  dPos: Float32Array; dNor: Float32Array; dUv: Float32Array; dSt: Float32Array; dKey: string[]; dIdx: Uint32Array;
  hash: number;
}

export function buildStatics(level: Level): Statics {
  const g = level.geo;
  const pos = new Float32Array(g.pos), nor = new Float32Array(g.nor), idx = new Uint32Array(g.idx);
  // Any vertex without a usable normal borrows from its triangles.
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = idx[t + k] * 3;
    if (Math.hypot(nor[i], nor[i + 1], nor[i + 2]) > 0.5) continue;
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(n[0], n[1], n[2]);
    if (l > 1e-9) for (let q = 0; q < 3; q++) nor[i + q] = n[q] / l;
  }
  // Wind every triangle to agree with its normals, so none of them show as holes.
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const d = (uy * vz - uz * vy) * (nor[a] + nor[b] + nor[c]) + (uz * vx - ux * vz) * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + (ux * vy - uy * vx) * (nor[a + 2] + nor[b + 2] + nor[c + 2]);
    if (d < 0) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  }
  const dp: number[] = [], dn: number[] = [], du: number[] = [], ds: number[] = [], dk: string[] = [], di: number[] = [];
  for (const d of level.decals) {
    const nu = d.P.length, nv = d.P[0].length, base = dk.length, w = d.P[0][0].distanceTo(d.P[nu - 1][0]);
    let len = 0; const up = d.P[0].map((p, j, a) => (len += j ? p.distanceTo(a[j - 1]) : 0));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p = d.P[i][j], n = d.N[i][j];
      dp.push(p.x, p.y, p.z); dn.push(n.x, n.y, n.z); du.push(i / (nu - 1), j / (nv - 1)); ds.push((i / (nu - 1)) * w + d.P[0][0].x, up[j] + d.P[0][0].z); dk.push(d.key);
      if (i && j) { const a = base + (i - 1) * nv + j - 1, b = a + nv; di.push(a, b, b + 1, a, b + 1, a + 1); }
    }
  }
  const s: Statics = {
    pos, nor, tint: new Float32Array(g.tint), mat: new Float32Array(g.mat), st: new Float32Array(g.st), idx,
    dPos: new Float32Array(dp), dNor: new Float32Array(dn), dUv: new Float32Array(du), dSt: new Float32Array(ds), dKey: dk, dIdx: new Uint32Array(di), hash: 0,
  };
  // FNV over quantised positions: tells us whether a stored bake still belongs to this geometry.
  let h = 2166136261;
  for (const arr of [s.pos, s.dPos]) for (let i = 0; i < arr.length; i++) h = Math.imul(h ^ Math.round(arr[i] * 100), 16777619);
  s.hash = h >>> 0;
  return s;
}

/** Diffuse colour per material, for bounced light. Averages of what the shader paints. */
export const ALBEDO: Record<number, [number, number, number]> = {
  [M.CONCRETE]: [0.44, 0.42, 0.385], [M.FLOOR]: [0.39, 0.37, 0.335], [M.ASPHALT]: [0.13, 0.12, 0.115], [M.ROCK]: [0.45, 0.26, 0.155],
  [M.DIRT]: [0.5, 0.375, 0.255], [M.STEEL]: [0.3, 0.3, 0.3], [M.RUST]: [0.33, 0.165, 0.085], [M.PAINT]: [0.92, 0.92, 0.92],
  [M.GLASS]: [0.05, 0.06, 0.06], [M.COPPER]: [0.5, 0.25, 0.14], [M.WOOD]: [0.36, 0.26, 0.16], [M.ROOF]: [0.33, 0.27, 0.22],
};
