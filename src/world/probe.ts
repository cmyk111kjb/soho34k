/** Looks up baked light near a point, so the rider darkens in the penstock and glows on the crest like the walls do. */
import { Vector3 } from 'three';
import { V, damp } from '../core/math';
import type { Probe } from '../actors/mesh';
import type { LampU } from './surface';

const C = 2.5, key = (x: number, y: number, z: number) => (x + 512) | ((y + 32) << 10) | ((z + 512) << 18);


export class LightField {
  private cells = new Map<number, Float32Array>();
  private cur = new Float32Array([0.33, 0.35, 0.38, 1]);
  private up = V(); private dn = V();
  constructor(pos: Float32Array, bake: Uint8Array, bakeMax: number, private lamps: LampU) {
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (Math.abs(x) > 400 || Math.abs(z) > 400 || y > 200 || y < -60) continue;
      const k = key(Math.floor(x / C), Math.floor(y / C), Math.floor(z / C)); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = new Float32Array(5)));
      for (let q = 0; q < 3; q++) c[q] += (bake[i * 4 + q] / 255) ** 2 * bakeMax; c[3] += bake[i * 4 + 3] / 255; c[4]++;
    }
  }
  /** Average of the filled cells around a point, or open sky if there is nothing near. */
  sample(p: Vector3, out: Float32Array) {
    const x = Math.floor(p.x / C), y = Math.floor(p.y / C), z = Math.floor(p.z / C); out.fill(0); let n = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const c = this.cells.get(key(x + i, y + j, z + k)); if (!c) continue;
      const dx = (x + i + 0.5) * C - p.x, dy = (y + j + 0.5) * C - p.y, dz = (z + k + 0.5) * C - p.z, w = Math.min(c[4], 6) / (1 + dx * dx + dy * dy + dz * dz) / c[4]; for (let q = 0; q < 4; q++) out[q] += c[q] * w; n += w * c[4];
    }
    const sky = 0.02; for (let q = 0; q < 4; q++) out[q] = (out[q] + [0.33, 0.36, 0.42, 1][q] * sky) / (n + sky); return out;
  }
  private tmp = new Float32Array(4);
  update(p: Vector3, dt: number, o: Probe) {
    this.sample(p, this.tmp); for (let q = 0; q < 4; q++) this.cur[q] = damp(this.cur[q], this.tmp[q], 7, dt);
    // Same curve as the level shader: eyes adapt to the dark.
    const [r, g, b, open] = this.cur, l = Math.max(1e-4, r * 0.3 + g * 0.59 + b * 0.11), k = 0.545 * l ** -0.54;
    o.sky.value.set(r * 0.6 + l * 0.42, g * 0.6 + l * 0.4, b * 0.6 + l * 0.38).multiplyScalar(k * 1.15);
    o.ground.value.copy(o.sky.value).multiply(WARM).multiplyScalar(0.55 + 0.45 * open); o.open.value = open;
    this.up.set(0, 0, 0); this.dn.set(0, 0, 0); const inside = Math.max(0, Math.min(1, (0.8 - open) / 0.35)), { uLampP, uLampC } = this.lamps;
    if (inside > 0) uLampP.value.forEach((q, i) => { const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d2 = dx * dx + dy * dy + dz * dz, f = 1 - d2 / (q.w * q.w); if (f <= 0) return; const cy = dy / Math.sqrt(d2), u = Math.max(0, Math.min(1, (cy - 0.34) / 0.58)), e = (inside * f * f * (q.w < 0 ? u * u * (3 - 2 * u) : 1)) / (1.22 + d2 * 0.075), t = 0.5 + 0.5 * cy; this.up.addScaledVector(uLampC.value[i], e * (0.25 + 0.75 * t)); this.dn.addScaledVector(uLampC.value[i], e * (0.25 + 0.75 * (1 - t))); });
    o.sky.value.add(this.up); o.ground.value.addScaledVector(this.dn, 1).addScaledVector(this.up, 0.3);
  }
}
const WARM = V(1.08, 0.98, 0.84);
