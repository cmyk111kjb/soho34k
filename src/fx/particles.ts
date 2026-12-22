/** Dust, sparks, spray, skid marks and the boost trail. One draw call each. */
import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, DoubleSide,
} from 'three';
import { UP, V, lerp } from '../core/math';

const N = 640, _v = V(), _w = V();
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export class Particles {
  readonly mesh: Mesh;
  private p = new Float32Array(N * 4); private v = new Float32Array(N * 4); private c = new Float32Array(N * 4); private life = new Float32Array(N); private max = new Float32Array(N); private grow = new Float32Array(N); private drag = new Float32Array(N); private grav = new Float32Array(N); private a0 = new Float32Array(N);
  private next = 0; private geo = new InstancedBufferGeometry(); private attrs: InstancedBufferAttribute[];
  constructor() {
    const g = this.geo; g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = [['aP', this.p], ['aV', this.v], ['aC', this.c]].map(([n, a]) => { const t = new InstancedBufferAttribute(a as Float32Array, 4); t.setUsage(DynamicDrawUsage); g.setAttribute(n as string, t); return t; });
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `attribute vec4 aP, aV, aC; varying vec2 vQ; varying vec4 vC; varying float vK;
        void main() { vec4 c = viewMatrix * vec4(aP.xyz, 1.0); vec3 v = mat3(viewMatrix) * aV.xyz; vK = aV.w; vC = aC; vQ = position.xy; vec2 q = position.xy;
          if (aV.w > 0.5) { vec2 d = v.xy + vec2(1e-4, 0.0); float l = length(d); d /= l; c.xy += d * q.x * (aP.w + l * 0.020) + vec2(-d.y, d.x) * q.y * aP.w; }  // streaks along their motion
          else { float a = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5) * 6.28 + aC.a * 0.6; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; c.xy += q * aP.w; }
          if (aP.w <= 0.0) c = vec4(0.0, 0.0, 10.0, 1.0); gl_Position = projectionMatrix * c; }`,
      fragmentShader: /* glsl */ `varying vec2 vQ; varying vec4 vC; varying float vK;
        void main() { float r = length(vQ), a;
          if (vK > 0.5) a = smoothstep(1.0, 0.1, r); else { float w = 0.5 + 0.5 * sin(vQ.x * 4.1 + sin(vQ.y * 5.3) * 1.7) * sin(vQ.y * 4.7 + 1.3); a = smoothstep(1.0, 0.25, r) * mix(0.55, 1.0, w); }
          a *= vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb, 1.0); ${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, a * (vK > 0.5 && vK < 1.5 ? 0.0 : 1.0)); }`,
    });
    this.mesh = new Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  private put(p: Vector3, v: Vector3, size: number, life: number, col: readonly number[], alpha: number, kind: 0 | 1 | 2, grow: number, drag: number, grav: number) {
    const i = this.next; this.next = (i + 1) % N; this.p.set([p.x, p.y, p.z, size], i * 4); this.v.set([v.x, v.y, v.z, kind], i * 4); this.c.set([col[0], col[1], col[2], alpha], i * 4);
    this.life[i] = this.max[i] = life; this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav; this.a0[i] = alpha;
  }
  dust(p: Vector3, base: Vector3, n: number, spread: number, col: readonly number[], alpha = 0.34, size = 0.16) {
    for (let i = 0; i < n; i++) { _v.set(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(spread).add(base); _w.copy(p).addScaledVector(_v, 0.02); _w.y += 0.06; this.put(_w, _v, size * (0.6 + Math.random() * 0.8), 0.55 + Math.random() * 0.6, col, alpha * (0.6 + Math.random() * 0.4), 0, 0.9 + Math.random(), 2.6, -0.35); }
  }
  sparks(p: Vector3, dir: Vector3, n: number, speed: number, col: readonly number[] = [3.2, 1.05, 0.14]) {
    for (let i = 0; i < n; i++) { _v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.1, Math.random() - 0.5).multiplyScalar(speed * 0.55).addScaledVector(dir, speed * (0.2 + Math.random() * 0.6)); this.put(p, _v, 0.006 + Math.random() * 0.006, 0.16 + Math.random() * 0.42, col, 1, 1, 0, 0.6, 14); }
  }
  splash(p: Vector3) { for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, s = Math.random(); _v.set(Math.cos(a) * s * 3.2, 4 + Math.random() * 7 * (1 - s * 0.6), Math.sin(a) * s * 3.2); this.put(p, _v, 0.04 + Math.random() * 0.12, 0.9 + Math.random() * 0.7, [0.7, 0.85, 0.88], 0.7, i % 3 ? 2 : 0, i % 3 ? 0 : 1.2, 0.5, 14); } }
  burst(p: Vector3, col: readonly number[], n = 40, sp = 7) { for (let i = 0; i < n; i++) { _v.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize().multiplyScalar(sp * (0.3 + Math.random())); this.put(p, _v, 0.02 + Math.random() * 0.02, 0.4 + Math.random() * 0.5, col, 1, 1, 0, 2.2, 5); } }
  update(dt: number) {
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue; const k = i * 4; this.life[i] -= dt; if (this.life[i] <= 0) { this.p[k + 3] = 0; continue; }
      const d = Math.exp(-this.drag[i] * dt); this.v[k] *= d; this.v[k + 1] = this.v[k + 1] * d - this.grav[i] * dt; this.v[k + 2] *= d; this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt; this.p[k + 3] += this.grow[i] * dt * 0.55;
      const u = this.life[i] / this.max[i]; this.c[k + 3] = this.a0[i] * (this.v[k + 3] ? Math.min(1, u * 2.5) : u * u * Math.min(1, (1 - u) * 8 + 0.2));
    }
    for (const a of this.attrs) a.needsUpdate = true;
  }
}

/** Rubber left on the ground. */
export class Skids {
  readonly mesh: Mesh; private n = 700; private pos = new Float32Array(this.n * 12); private al = new Float32Array(this.n * 4); private i = 0; private last: { a: Vector3; b: Vector3; p: Vector3 } | null = null; private geo = new BufferGeometry();
  constructor() {
    const idx: number[] = []; for (let i = 0; i < this.n; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage)); this.geo.setAttribute('aA', new BufferAttribute(this.al, 1).setUsage(DynamicDrawUsage)); this.geo.setIndex(idx);
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.012, 0.011, 0.010, vA);${OUT}}` });
    this.mesh = new Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  lift() { this.last = null; }
  add(p: Vector3, n: Vector3, dir: Vector3, w: number, alpha: number) {
    const s = _v.crossVectors(n, dir).normalize().multiplyScalar(w / 2), c = p.clone().addScaledVector(n, 0.014), a = c.clone().add(s), b = c.clone().sub(s), l = this.last;
    if (l && l.p.distanceTo(c) < 0.10) return; if (l && l.p.distanceTo(c) < 1.5) { const k = this.i * 12; l.a.toArray(this.pos, k); l.b.toArray(this.pos, k + 3); b.toArray(this.pos, k + 6); a.toArray(this.pos, k + 9); this.al.fill(alpha, this.i * 4, this.i * 4 + 4); this.i = (this.i + 1) % this.n; for (const q of ['position', 'aA']) this.geo.getAttribute(q).needsUpdate = true; }
    this.last = { a, b, p: c };
  }
}

/** Ribbon that hangs in the air behind something moving. */
export class Trail {
  readonly mesh: Mesh; private h: { p: Vector3; k: number }[] = []; private geo = new BufferGeometry(); private pos: Float32Array; private al: Float32Array;
  constructor(col: Color, private width: number, private n = 34) {
    this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); const idx: number[] = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage)); this.geo.setAttribute('aA', new BufferAttribute(this.al, 1).setUsage(DynamicDrawUsage)); this.geo.setIndex(idx);
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, uniforms: { uC: { value: col } }, vertexShader: 'attribute float aA; varying float vA; void main(){ vec4 c = viewMatrix * vec4(position, 1.0); vA = aA * smoothstep(1.6, 4.2, -c.z); gl_Position = projectionMatrix * c; }', fragmentShader: `uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC * vA, 1.0);${OUT}}` });
    this.mesh = new Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  clear() { this.h = []; }
  update(p: Vector3, k: number, eye: Vector3) {
    const h = this.h; if (h.length && h[0].p.distanceTo(p) > 4) this.h = []; this.h.unshift({ p: p.clone(), k }); if (this.h.length > this.n) this.h.pop();
    for (let i = 0; i < this.n; i++) {
      const e = this.h[Math.min(i, this.h.length - 1)], q = this.h[Math.min(i + 1, this.h.length - 1)], u = i / (this.n - 1); _v.subVectors(e.p, q.p); _w.subVectors(eye, e.p).cross(_v); if (_w.lengthSq() < 1e-9) _w.copy(UP); _w.normalize().multiplyScalar(this.width * lerp(1, 0.15, u) * 0.5);
      this.pos.set([e.p.x + _w.x, e.p.y + _w.y, e.p.z + _w.z, e.p.x - _w.x, e.p.y - _w.y, e.p.z - _w.z], i * 6); const a = i >= this.h.length - 1 ? 0 : e.k * (1 - u) ** 1.6; this.al[i * 2] = this.al[i * 2 + 1] = a;
    }
    this.geo.getAttribute('position').needsUpdate = this.geo.getAttribute('aA').needsUpdate = true; this.mesh.visible = this.h.some((e) => e.k > 0.01);
  }
}
