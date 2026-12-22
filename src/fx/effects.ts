/** Turns what the simulation is doing into dust, sparks, rubber, light trails and bats. */
import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import { UP, V, rotAxis, sat } from '../core/math';
import { isWalk } from '../game/tricks';
import type { Ev, Sim } from '../game/sim';
import { S } from '../world/geo';
import { Particles, Skids, Trail } from './particles';

const NB = 48, _a = V(), _b = V();

/** A cloud of bats for anything with "vamp" in the name. */
class Bats {
  readonly mesh: Mesh; private p = new Float32Array(NB * 4); private d = new Float32Array(NB * 4); private v = Array.from({ length: NB }, () => V()); private life = new Float32Array(NB); private max = new Float32Array(NB); private size = new Float32Array(NB); private curl = new Float32Array(NB); private i = 0; private attrs: InstancedBufferAttribute[]; private t = { value: 0 };
  constructor() {
    const half = [[0, -0.18], [0.05, -0.3], [0.09, -0.17], [0.22, -0.2], [0.42, -0.34], [0.98, -0.3], [0.9, -0.05], [0.94, 0.14], [0.72, 0.03], [0.6, 0.2], [0.42, 0.08], [0.26, 0.26], [0.13, 0.17], [0, 0.42]], pts = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new Vector2(x, -y));
    const s = new ShapeGeometry(new Shape(pts)), g = new InstancedBufferGeometry(); g.setAttribute('position', s.getAttribute('position')); g.setIndex(s.index);
    this.attrs = [['aP', this.p], ['aD', this.d]].map(([n, a]) => { const t = new InstancedBufferAttribute(a as Float32Array, 4); t.setUsage(DynamicDrawUsage); g.setAttribute(n as string, t); return t; });
    this.mesh = new Mesh(g, new ShaderMaterial({ side: DoubleSide, uniforms: { uT: this.t }, vertexShader: /* glsl */ `attribute vec4 aP, aD; uniform float uT; varying float vW;
      void main() { vec3 f = normalize(aD.xyz), s = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, s); float w = abs(position.x), fl = sin(uT * 21.0 + aD.w) * 0.85;
        vec3 q = s * position.x * cos(fl * 0.8) + f * position.y + u * w * sin(fl) * 0.9; vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(aP.xyz + q * aP.w, 1.0); }`, fragmentShader: `varying float vW; void main() { gl_FragColor = vec4(mix(vec3(0.012), vec3(0.09, 0.012, 0.014), vW), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.mesh.frustumCulled = false;
  }
  spawn(p: Vector3, v: Vector3, n: number) {
    for (let k = 0; k < n; k++) { const i = this.i; this.i = (i + 1) % NB; const a = Math.random() * 6.28; this.v[i].set(Math.cos(a) * (2 + Math.random() * 2.5), 1.4 + Math.random() * 3, Math.sin(a) * (2 + Math.random() * 2.5)).addScaledVector(v, 0.75); this.p.set([p.x + Math.cos(a) * 0.3, p.y + Math.random() * 0.6, p.z + Math.sin(a) * 0.3, 0], i * 4); this.life[i] = this.max[i] = 1.3 + Math.random() * 1.4; this.size[i] = 0.13 + Math.random() * 0.13; this.curl[i] = (Math.random() - 0.5) * 5; this.d[i * 4 + 3] = Math.random() * 6; }
  }
  update(dt: number) {
    this.t.value += dt; let any = false;
    for (let i = 0; i < NB; i++) { const k = i * 4; if (this.life[i] <= 0) { this.p[k + 3] = 0; continue; } any = true; this.life[i] -= dt; const u = Math.max(0, this.life[i] / this.max[i]), v = this.v[i]; rotAxis(v, UP, this.curl[i] * dt); v.y += Math.sin(this.t.value * 6 + i) * 5 * dt; this.p[k] += v.x * dt; this.p[k + 1] += v.y * dt; this.p[k + 2] += v.z * dt; this.p[k + 3] = this.size[i] * Math.min(1, u * 3) * Math.min(1, (1 - u) * 7); v.toArray(this.d, k); }
    this.mesh.visible = any; for (const a of this.attrs) a.needsUpdate = true;
  }
}

const TINT: Record<number, [number, number, number]> = { [S.DIRT]: [0.60, 0.42, 0.28], [S.ASPHALT]: [0.42, 0.40, 0.38], [S.CONCRETE]: [0.60, 0.57, 0.52], [S.METAL]: [0.5, 0.45, 0.4] };

export class Effects {
  readonly group = new Group(); readonly parts = new Particles(); readonly bats = new Bats(); private skids = new Skids(); private boost = new Trail(new Color(0.10, 0.75, 1.25), 0.16); private tail = new Trail(new Color(0.9, 0.03, 0.01), 0.04, 16);
  private acc = 0; private walk = 0; private lum = 1;
  constructor() { this.group.add(this.parts.mesh, this.skids.mesh, this.boost.mesh, this.tail.mesh, this.bats.mesh); }
  private tint(surf: number) { const c = TINT[surf] ?? TINT[S.CONCRETE]; return [c[0] * this.lum, c[1] * this.lum, c[2] * this.lum]; }
  clear() { this.boost.clear(); this.tail.clear(); this.skids.lift(); }

  event(e: Ev, s: Sim, a: Actor) {
    if (e.k === 'land') { const n = Math.min(26, Math.round(e.impact * 2.2)); if (e.impact > 3) { _b.copy(s.vel).multiplyScalar(0.35); this.parts.dust(a.rearW, _b, n, 3 + e.impact * 0.22, this.tint(e.surf), 0.40, 0.17); this.parts.dust(a.frontW, _b, n >> 1, 3, this.tint(e.surf), 0.36, 0.14); if (e.surf === S.METAL) this.parts.sparks(a.rearW, _b, 14, 5); } }
    if (e.k === 'hop' && e.power > 0.4) this.parts.dust(a.rearW, _b.copy(s.vel).multiplyScalar(0.25), 6, 2.2, this.tint(s.surf), 0.3, 0.12);
    if (e.k === 'trick' && /Vamp|Moonwalk/.test(e.name)) this.bats.spawn(a.center, s.vel, 16);
    if (e.k === 'coil') { this.parts.burst(a.center, [0.6, 3.2, 5.5], 46, 8); } if (e.k === 'cell') this.parts.burst(a.center, [5.5, 3.6, 0.8], 60, 8);
    if (e.k === 'splash') this.parts.splash(s.pos); if (e.k === 'bump' && e.v > 4) { this.parts.sparks(a.frontW, _b.copy(s.vel).multiplyScalar(-0.3), 10, 4); }
    if (e.k === 'bail') { this.parts.dust(s.pos, _b.copy(s.vel).multiplyScalar(0.4), 22, 5, this.tint(s.surf), 0.42, 0.22); if (e.why === 'LOOPED OUT' || e.why === 'SLIPPED OFF') this.parts.sparks(a.tail, _b, 24, 6); }
    if (e.k === 'respawn') this.clear();
  }
  frame(s: Sim, a: Actor, n: Vector3, fwd: Vector3, open: number, eye: Vector3, dt: number) {
    this.lum = 0.30 + 0.70 * open; const v = Math.abs(s.speed), ground = s.mode === 'ground'; this.acc += dt; const tick = this.acc > 1 / 60; if (tick) this.acc %= 1 / 60;
    if (ground && tick) {
      const spin = s.load > 0.9 && v < 9 && v > 0.5 ? 1 : 0; _b.copy(s.vel).multiplyScalar(0.30);
      if (s.surf === S.DIRT && v > 4 && Math.random() < 0.35 + v * 0.03) this.parts.dust(a.rearW, _b, 1, 1.6, this.tint(s.surf), 0.34, 0.17);
      else if ((s.slide > 0.35 || spin) && Math.random() < 0.8) this.parts.dust(a.rearW, _b, 1, 1.2, [0.62 * this.lum, 0.61 * this.lum, 0.60 * this.lum], 0.26, 0.15);
    }
    const brk = ground && (s.slide > 0.3 || (s.prev.brk > 0.5 && v > 6 && !s.bal)); if (brk && s.surf !== S.DIRT) this.skids.add(a.rearW, n, fwd, 0.075, 0.42); else this.skids.lift();
    if (s.grind && tick) { const metal = !!s.grind.rail.o.metal; _b.copy(s.vel).multiplyScalar(-0.12); for (const p of [a.rearW, a.frontW]) { _a.copy(p); _a.y = s.pos.y + 0.03; this.parts.sparks(_a, _b, metal ? 3 : 1, 3.2 + v * 0.18); } if (!metal && Math.random() < 0.6) this.parts.dust(s.pos, _b.negate(), 1, 1.4, this.tint(S.CONCRETE), 0.3, 0.11); }
    if (s.bal?.kind === 'wheelie' && !s.bal.end && s.bal.a > 0.74 && v > 3 && tick) { _a.copy(a.tail); _a.y = Math.max(s.pos.y + 0.03, Math.min(_a.y, s.pos.y + 0.2)); this.parts.sparks(_a, _b.copy(s.vel).multiplyScalar(-0.1), 3, 3.5); }
    const id = s.trick?.def.id; if (isWalk(id) || id === 'vampair') { this.walk += dt; if (this.walk > 0.34) { this.walk = 0; this.bats.spawn(a.center, s.vel, 1); } }
    this.boost.update(_a.copy(a.rearW).addScaledVector(n, 0.33), s.boosting ? 1 : 0, eye); this.tail.update(a.tail, s.mode === 'air' || s.mode === 'vert' ? 0.8 * sat(Math.abs(s.air.rate) / 4 + (s.trick?.def.flip ? 1 : 0)) : 0, eye);
    this.parts.update(dt); this.bats.update(dt);
  }
}
