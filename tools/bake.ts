/**
 * Offline light bake: `npm run bake`.
 * For every level vertex, gathers sky light plus one bounce of sun and writes public/bake.bin (4 bytes per vertex).
 * Runs once per level change; the game only downloads the result.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { V } from '../src/core/math';
import { buildLevel } from '../src/world/level';
import { SUN, SUN_DIR, skyRadiance } from '../src/world/light';
import { ALBEDO, buildStatics } from '../src/world/statics';
import { BAKE_MAX } from '../src/world/surface';

const RAYS = 420, PASSES = 3;

function gather(from: number, step: number, prev: Float32Array | null) {
  const s = buildStatics(buildLevel());
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(s.pos, 3)); geo.setIndex(new BufferAttribute(s.idx.slice(), 1));
  const bvh = new MeshBVH(geo), index = geo.index!.array;
  // The same evenly spread directions for every vertex, so neighbours agree and nothing speckles.
  const dirs: Vector3[] = [], sky: number[][] = [], gold = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < RAYS; i++) {
    const y = 1 - (2 * (i + 0.5)) / RAYS, r = Math.sqrt(1 - y * y);
    dirs.push(V(Math.cos(i * gold) * r, y, Math.sin(i * gold) * r)); sky.push(skyRadiance(dirs[i], [0, 0, 0]).slice());
  }
  const nMain = s.pos.length / 3, nAll = nMain + s.dPos.length / 3;
  const out = new Float32Array(nAll * 5), ray = new Ray(), N = V(), P = V(), q = V(), hn = V();
  for (let i = from; i < nAll; i += step) {
    const [A, B, k] = i < nMain ? [s.pos, s.nor, i * 3] : [s.dPos, s.dNor, (i - nMain) * 3];
    P.fromArray(A, k); N.fromArray(B, k);
    let r = 0, g = 0, b = 0, vis = 0, w = 0, back = 0, cast = 0;
    for (let d = 0; d < RAYS; d++) {
      const c = dirs[d].dot(N);
      if (c <= 0.02) continue;
      w += c; cast++;
      ray.origin.copy(P).addScaledVector(N, 0.05).addScaledVector(dirs[d], 0.02); ray.direction.copy(dirs[d]);
      const h = bvh.raycastFirst(ray, DoubleSide);
      if (!h) {
        if (dirs[d].y > -0.02) { r += sky[d][0] * c; g += sky[d][1] * c; b += sky[d][2] * c; vis += c; } // open sky
        continue;
      }
      hn.copy(h.face!.normal);
      if (hn.dot(dirs[d]) > 0) { if (h.distance < 2.5) back++; continue; }
      const v = index[h.faceIndex! * 3], m = ALBEDO[s.mat[v]], sun = hn.dot(SUN_DIR);
      // Whatever light the last pass left on that spot, plus sun if it can see it.
      let e0 = 0, e1 = 0, e2 = 0;
      if (prev) for (let c = 0; c < 3; c++) { const o = index[h.faceIndex! * 3 + c] * 5; e0 += prev[o] / 3; e1 += prev[o + 1] / 3; e2 += prev[o + 2] / 3; }
      if (sun > 0.02) {
        ray.origin.copy(q.copy(h.point).addScaledVector(hn, 0.05)); ray.direction.copy(SUN_DIR);
        if (!bvh.raycastFirst(ray, DoubleSide, 0, 260)) { e0 += SUN[0] * sun; e1 += SUN[1] * sun; e2 += SUN[2] * sun; }
      }
      r += m[0] * s.tint[v * 3] * e0 * c; g += m[1] * s.tint[v * 3 + 1] * e1 * c; b += m[2] * s.tint[v * 3 + 2] * e2 * c;
    }
    const o = i * 5; out[o] = r / w; out[o + 1] = g / w; out[o + 2] = b / w; out[o + 3] = vis / w; out[o + 4] = back / Math.max(1, cast);
  }
  return out;
}

const self = fileURLToPath(import.meta.url);
if (!isMainThread) parentPort!.postMessage(gather(workerData.from, workerData.step, workerData.prev));
else {
  const t0 = performance.now(), n = Math.max(1, cpus().length), s = buildStatics(buildLevel());
  const nMain = s.pos.length / 3, nAll = nMain + s.dPos.length / 3;
  let sum: Float32Array | null = null, buried = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    const prev: Float32Array | null = sum;
    const parts = await Promise.all(Array.from({ length: n }, (_, from) => new Promise<Float32Array>((ok, no) => {
      const w = new Worker(self, { workerData: { from, step: n, prev } }); w.once('message', ok); w.once('error', no);
    })));
    sum = new Float32Array(nAll * 5);
    for (const p of parts) for (let i = 0; i < sum.length; i++) sum[i] += p[i];
    buried = unbury(sum);
    console.log(`bounce ${pass + 1}/${PASSES} after ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  }
  /** Vertices buried inside other geometry see only back faces. Fill them from their neighbours so the dark doesn't leak out. */
  function unbury(sum: Float32Array) {
    const bad = new Uint8Array(nAll); let count = 0;
    for (let i = 0; i < nAll; i++) if (sum[i * 5 + 4] > 0.3) { bad[i] = 1; count++; }
    for (let pass = 0; pass < 6; pass++) {
      const acc = new Float32Array(nAll * 5);
      for (const [idx, off] of [[s.idx, 0], [s.dIdx, nMain]] as const) for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = idx[t + e] + off, b = idx[t + ((e + 1) % 3)] + off;
        for (const [x, y] of [[a, b], [b, a]]) if (bad[x] && !bad[y]) { for (let c = 0; c < 4; c++) acc[x * 5 + c] += sum[y * 5 + c]; acc[x * 5 + 4]++; }
      }
      for (let i = 0; i < nAll; i++) if (bad[i] && acc[i * 5 + 4]) { for (let c = 0; c < 4; c++) sum[i * 5 + c] = acc[i * 5 + c] / acc[i * 5 + 4]; bad[i] = 0; }
    }
    return count;
  }
  const bytes = new Uint8Array(8 + nAll * 4); new DataView(bytes.buffer).setUint32(0, s.hash, true); new DataView(bytes.buffer).setUint32(4, nAll, true);
  for (let i = 0; i < nAll; i++) for (let c = 0; c < 4; c++) {
    const v = sum![i * 5 + c]; bytes[8 + i * 4 + c] = Math.round(255 * Math.min(1, c < 3 ? Math.sqrt(v / BAKE_MAX) : v));
  }
  const out = fileURLToPath(new URL('../public/bake.bin', import.meta.url)); mkdirSync(fileURLToPath(new URL('../public', import.meta.url)), { recursive: true });
  writeFileSync(out, bytes);
  console.log(`baked ${nAll} vertices (${buried} buried) in ${((performance.now() - t0) / 1000).toFixed(1)} s -> public/bake.bin, ${(bytes.length / 1024).toFixed(0)} KB`);
}
