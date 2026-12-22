import { Vector3 } from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, x: number) => sat((x - a) / (b - a));
export const smooth = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (cur: number, target: number, rate: number, dt: number) =>
  target + (cur - target) * Math.exp(-rate * dt);
export const approach = (cur: number, target: number, step: number) =>
  cur < target ? Math.min(cur + step, target) : Math.max(cur - step, target);

/** Wrap an angle into (-PI, PI]. */
export const wrapPi = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
export const easeOutBack = (t: number) => {
  const c = 1.55;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** 0 -> 1 -> 0 hump over t in [0,1]. */
export const hump = (t: number) => Math.sin(sat(t) * Math.PI);

/** Small deterministic RNG so the level is identical every time it is built. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash-based 3D value noise in [0,1]; deterministic and allocation free. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (i: number, j: number, k: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const l = lerp;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}
export function fbm3(x: number, y: number, z: number, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x, y, z);
    n += a;
    x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; z = z * 2.03 + 31.7;
    a *= 0.5;
  }
  return s / n;
}

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const UP = Object.freeze(new Vector3(0, 1, 0)) as Vector3;

/** Rotate `v` around unit `axis` in place. */
export function rotAxis(v: Vector3, axis: Vector3, ang: number) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const d = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  const cx = axis.y * v.z - axis.z * v.y;
  const cy = axis.z * v.x - axis.x * v.z;
  const cz = axis.x * v.y - axis.y * v.x;
  return v.set(
    v.x * c + cx * s + axis.x * d * (1 - c),
    v.y * c + cy * s + axis.y * d * (1 - c),
    v.z * c + cz * s + axis.z * d * (1 - c),
  );
}
/** Remove the component of `v` along unit `n`, in place. */
export function projectOnPlane(v: Vector3, n: Vector3) {
  const d = v.dot(n);
  v.x -= n.x * d; v.y -= n.y * d; v.z -= n.z * d;
  return v;
}
/** Signed angle from a to b around axis n. */
export function signedAngle(a: Vector3, b: Vector3, n: Vector3) {
  const cx = a.y * b.z - a.z * b.y, cy = a.z * b.x - a.x * b.z, cz = a.x * b.y - a.y * b.x;
  return Math.atan2(cx * n.x + cy * n.y + cz * n.z, a.dot(b));
}
