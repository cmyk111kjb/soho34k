/**
 * The rider: one skinned mesh, built from a look. Bones are placed directly in world space every frame from a pose plus
 * two-bone IK, so there is no hierarchy to fight. Hair, scarves and tails hang from extra bones after the body's own.
 *
 * Bind pose: standing, arms down, +z forward, +y up, +x to the rider's left.
 */
import { Bone, BufferGeometry, Matrix4, Skeleton, SkinnedMesh, Vector3, type ShaderMaterial } from 'three';
import { DEG, V, clamp } from '../core/math';
import { Dangle } from './dangle';
import type { Fig } from './flesh';
import { dressHead } from './hats';
import { makeHead } from './heads';
import { B, BASE, HIP, Rig, SH } from './kit';
import { WHO, type Look } from './look';
import { Build } from './mesh';
import { dressBody } from './wear';

export { B };
export const LEN = { arm: 0.285, fore: 0.255, thigh: 0.43, shin: 0.415, ankle: 0.092 };

/** Joint positions in the bind pose. */
export const BIND: Vector3[] = [];
const J = (i: number, x: number, y: number, z = 0) => { BIND[i] = V(x, y, z); };
J(B.pelvis, 0, 0.96); J(B.spine, 0, 1.08); J(B.chest, 0, 1.24); J(B.neck, 0, 1.50, -0.005); J(B.head, 0, 1.58, 0.005);
for (const s of [1, -1]) {
  const L = s > 0;
  J(L ? B.armL : B.armR, s * SH, 1.44); J(L ? B.foreL : B.foreR, s * SH, 1.155); J(L ? B.handL : B.handR, s * SH, 0.90); J(L ? B.fingL : B.fingR, s * SH, 0.822); J(L ? B.tipL : B.tipR, s * SH, 0.779);
  J(L ? B.thighL : B.thighR, s * HIP, 0.93); J(L ? B.shinL : B.shinR, s * HIP, 0.50); J(L ? B.footL : B.footR, s * HIP, 0.085);
}

/** Everything a look looks like, in the bind pose. */
export function build(l: Look): { geo: BufferGeometry; rig: Rig; tris: number } {
  const w = WHO[l.who], b = new Build(), rig = new Rig(), f: Fig = { b, rig, l, s: { c: l.skin, r: 0.55 }, k: w.bulk ?? 1, flesh: w.flesh, out: () => [0, 0, 0], hem: 0 };
  dressBody(f); dressHead(f, makeHead(f)); return { geo: b.done(), rig, tris: b.tris / 3 };
}

const _x = V(), _y = V(), _z = V(), _m = new Matrix4(), _a = V(), _b2 = V(), _c = V();
/** Two-bone IK. Writes the middle joint; returns the end actually reached. */
export function ik(root: Vector3, end: Vector3, pole: Vector3, l1: number, l2: number, mid: Vector3, reached: Vector3) {
  _a.subVectors(end, root); let d = _a.length(); _a.divideScalar(d || 1); d = clamp(d, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998);
  _b2.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b2.lengthSq() < 1e-6) _b2.set(0, 0, 1).addScaledVector(_a, -_a.z); _b2.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  mid.copy(root).addScaledVector(_a, x).addScaledVector(_b2, h); reached.copy(root).addScaledVector(_a, d);
}

export class Rider {
  readonly mesh: SkinnedMesh; bones: Bone[] = [];
  /** Joint positions in world space after `place`, for the cape, dust and ragdoll. */
  readonly joint: Vector3[] = BIND.map((v) => v.clone());
  readonly dangle = new Dangle(); tris = 0;
  constructor(mat: ShaderMaterial) { this.mesh = new SkinnedMesh(new BufferGeometry(), mat); this.mesh.frustumCulled = false; for (let i = 0; i < BASE; i++) this.bones.push(this.bone()); }
  private bone() { const o = new Bone(); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; return o; }
  /** Become somebody. Keeps the pose. */
  wear(l: Look) {
    const { geo, rig, tris } = build(l), inv = BIND.map((p) => new Matrix4().makeTranslation(-p.x, -p.y, -p.z)); this.tris = tris; this.bones.length = BASE;
    for (const c of rig.chains) for (let i = 0; i < c.n; i++) { this.bones.push(this.bone()); inv.push(new Matrix4().makeTranslation(-(c.p.x + c.d.x * c.len * i), -(c.p.y + c.d.y * c.len * i), -(c.p.z + c.d.z * c.len * i))); }
    this.mesh.geometry.dispose(); this.mesh.geometry = geo; (this.mesh.skeleton as Skeleton | undefined)?.dispose(); this.mesh.bind(new Skeleton(this.bones, inv), new Matrix4()); this.dangle.set(rig.chains);
  }
  /** Let everything loose swing. Call after the body is in place. */
  swing(dt: number, breeze: Vector3, t: number) { this.dangle.step(this.bones, this.joint, BIND, dt, breeze, t); }
  /** Put a bone at `p` with its y axis up the bone and `z` as its front. */
  set(i: number, p: Vector3, y: Vector3, z: Vector3) {
    _y.copy(y).normalize(); _z.copy(z).addScaledVector(_y, -z.dot(_y)); if (_z.lengthSq() < 1e-7) _z.set(_y.y, -_y.x, 0); _z.normalize(); _x.crossVectors(_y, _z);
    this.bones[i].matrixWorld.makeBasis(_x, _y, _z).setPosition(p); this.joint[i].copy(p);
  }
  /** Limb from joint to joint with its front facing `z`. */
  limb(i: number, from: Vector3, to: Vector3, z: Vector3) { this.set(i, from, _c.subVectors(from, to), z); }
  /** Fingers of one hand, curled 0..1 round the thumb axis. */
  curl(L: boolean, k: number) {
    const h = this.bones[L ? B.handL : B.handR].matrixWorld, s = L ? 1 : -1, bind = BIND[L ? B.handL : B.handR];
    for (const [i, par, ang] of [[L ? B.fingL : B.fingR, h, 78], [L ? B.tipL : B.tipR, this.bones[L ? B.fingL : B.fingR].matrixWorld, 88]] as const) {
      const pb = par === h ? bind : BIND[L ? B.fingL : B.fingR];
      this.bones[i].matrixWorld.copy(par).multiply(_m.makeRotationZ(-s * ang * DEG * k).setPosition(0, BIND[i].y - pb.y, 0)); this.joint[i].setFromMatrixPosition(this.bones[i].matrixWorld);
    }
  }
}
