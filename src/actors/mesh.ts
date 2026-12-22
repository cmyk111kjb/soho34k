/** Mesh-building helpers and the one material shared by the bike, the rider and the cape. */
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, FrontSide, LatheGeometry, Matrix4, Path, Quaternion,
  ShaderMaterial, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3, type Texture,
} from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { V } from '../core/math';
import { SHADOW_GLSL, SKY_GLSL, type Sun } from '../world/light';

/** Paint: linear colour, roughness, metalness, glow. */
export interface Skin { c: number; r?: number; m?: number; e?: number }

const _m = new Matrix4(), _q = new Quaternion();

/** Collects painted pieces into one geometry. */
export class Build {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private rme: number[] = []; private idx: number[] = [];
  private si: number[] = []; private sw: number[] = []; private alt: number[] = []; private hd: number[] = []; private uv: number[] = [];
  /** Softness of the cloth being added: 0 for plastic and leather, 1 for wool and fur. Catches light at the edges. */
  fuzz = 0;
  /** Bone that new vertices hang from unless told otherwise; -1 for things without bones. */
  bone = -1;
  /** Attach everything `f` adds to one bone. */
  on(bone: number, f: () => void) { const o = this.bone; this.bone = bone; f(); this.bone = o; }
  add(g: BufferGeometry, s: Skin, m?: Matrix4) {
    if (m) g.applyMatrix4(m);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), base = this.pos.length / 3, c = new Color(s.c);
    for (let i = 0; i < p.count; i++) { this.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c, s); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    if (m && m.determinant() < 0) for (let i = this.idx.length - (g.index ? g.index.count : p.count); i < this.idx.length; i += 3) { const t = this.idx[i]; this.idx[i] = this.idx[i + 1]; this.idx[i + 1] = t; }
    g.dispose();
    return this;
  }
  /** `alt` is a second colour with a signed distance: the shader paints it wherever that is above zero, with a crisp edge. `hd` marks the helmet. */
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Color, s: Skin, bones?: [number, number, number], alt?: [Color, number], hd?: Vector3) {
    if (alt) this.alt.push(alt[0].r, alt[0].g, alt[0].b, alt[1]); else this.alt.push(0, 0, 0, -1); if (hd) this.hd.push(hd.x, hd.y, hd.z); else this.hd.push(0, 0, 0);
    this.uv.push(0, 0, 1, this.fuzz);
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c.r, c.g, c.b); this.rme.push(s.r ?? 0.6, s.m ?? 0, s.e ?? 0);
    if (bones) { this.si.push(bones[0], bones[1], 0, 0); this.sw.push(1 - bones[2], bones[2], 0, 0); } else if (this.bone >= 0) { this.si.push(this.bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Point a vertex at a spot in the atlas, 0..1 both ways. */
  map(i: number, u: number, v: number) { this.uv[i * 4] = u; this.uv[i * 4 + 1] = v; }
  /** Weights for one vertex on up to two bones. */
  weigh(i: number, a: number, c: number, w: number) { this.si[i * 4] = a; this.si[i * 4 + 1] = c; this.si[i * 4 + 2] = this.si[i * 4 + 3] = 0; this.sw[i * 4] = 1 - w; this.sw[i * 4 + 1] = w; this.sw[i * 4 + 2] = this.sw[i * 4 + 3] = 0; }
  point(i: number, out: Vector3) { return out.fromArray(this.pos, i * 3); }
  /** Move everything added since `from`. */
  move(from: number, m: Matrix4) { const p = V(), n = V(), nm = new Matrix4().extractRotation(m); for (let i = from; i < this.count; i++) { p.fromArray(this.pos, i * 3).applyMatrix4(m).toArray(this.pos, i * 3); n.fromArray(this.nor, i * 3).applyMatrix4(nm).toArray(this.nor, i * 3); } }
  get count() { return this.pos.length / 3; }
  /** Attach everything added since `from` rigidly to one bone. */
  rig(from: number, bone: number) { for (let i = from; i < this.count; i++) { this.si[i * 4] = bone; this.si[i * 4 + 1] = this.si[i * 4 + 2] = this.si[i * 4 + 3] = 0; this.sw[i * 4] = 1; this.sw[i * 4 + 1] = this.sw[i * 4 + 2] = this.sw[i * 4 + 3] = 0; } }
  /** Smooth normals of everything added since `from`, welding shared positions. */
  smooth(from: number, tri0: number) {
    const key = (i: number) => (Math.round(this.pos[i * 3] * 4e3) + 16384) * 1073741824 + (Math.round(this.pos[i * 3 + 1] * 4e3) + 16384) * 32768 + Math.round(this.pos[i * 3 + 2] * 4e3) + 16384;
    const acc = new Map<number, Vector3>(), a = V(), b = V(), c = V();
    for (let t = tri0; t < this.idx.length; t += 3) {
      const [i, j, k] = [this.idx[t], this.idx[t + 1], this.idx[t + 2]];
      a.fromArray(this.pos, i * 3); b.fromArray(this.pos, j * 3).sub(a); c.fromArray(this.pos, k * 3).sub(a); const n = b.clone().cross(c);
      for (const v of [i, j, k]) { const q = key(v); const e = acc.get(q); if (e) e.add(n); else acc.set(q, n.clone()); }
    }
    for (let i = from; i < this.count; i++) { const n = acc.get(key(i)); if (n && n.lengthSq() > 1e-16) { a.copy(n).normalize(); this.nor[i * 3] = a.x; this.nor[i * 3 + 1] = a.y; this.nor[i * 3 + 2] = a.z; } }
  }
  get tris() { return this.idx.length; }
  /** The outermost surface on the left side, seen square from the side: a lookup for that part of the bike. */
  flank(z0: number, z1: number, y0: number, y1: number) {
    const { pos, nor, idx } = this, T: number[] = []; for (let t = 0; t < idx.length; t += 3) { const [i, j, k] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]; if (Math.max(pos[i], pos[j], pos[k]) > 0 && Math.min(pos[i + 2], pos[j + 2], pos[k + 2]) < z1 && Math.max(pos[i + 2], pos[j + 2], pos[k + 2]) > z0 && Math.min(pos[i + 1], pos[j + 1], pos[k + 1]) < y1 && Math.max(pos[i + 1], pos[j + 1], pos[k + 1]) > y0) T.push(i, j, k); }
    return (z: number, y: number, n: Vector3) => {
      let best = -1; for (let t = 0; t < T.length; t += 3) {
        const [i, j, k] = [T[t], T[t + 1], T[t + 2]], az = pos[i + 2], ay = pos[i + 1], bz = pos[j + 2] - az, by = pos[j + 1] - ay, cz = pos[k + 2] - az, cy = pos[k + 1] - ay, d = bz * cy - cz * by; if (Math.abs(d) < 1e-12) continue;
        const u = ((z - az) * cy - cz * (y - ay)) / d, v = (bz * (y - ay) - (z - az) * by) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const x = pos[i] * (1 - u - v) + pos[j] * u + pos[k] * v; if (x > best) { best = x; n.set(nor[i] * (1 - u - v) + nor[j] * u + nor[k] * v, nor[i + 1] * (1 - u - v) + nor[j + 1] * u + nor[k + 1] * v, nor[i + 2] * (1 - u - v) + nor[j + 2] * u + nor[k + 2] * v).normalize(); }
      } return best;
    };
  }
  /** Scale the colour of a vertex: cheap painted-in occlusion. */
  shade(i: number, k: number) { for (let c = 0; c < 3; c++) { this.col[i * 3 + c] *= k; this.alt[i * 4 + c] *= k; } this.uv[i * 4 + 2] *= k; }
  done() {
    const g = new BufferGeometry(), f = (a: number[], n: number) => new BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('aCol', f(this.col, 3)); g.setAttribute('aRme', f(this.rme, 3)); g.setAttribute('aAlt', f(this.alt, 4)); g.setAttribute('aHd', f(this.hd, 3)); g.setAttribute('aTex', f(this.uv, 4));
    if (this.si.length) { g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.si), 4)); g.setAttribute('skinWeight', f(this.sw, 4)); }
    g.setIndex(this.idx); return g;
  }
}

export const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

/** Round bar between two points. */
export function rod(a: Vector3, b: Vector3, r0: number, r1 = r0, seg = 14, open = false) {
  const d = V().subVectors(b, a), l = d.length(), g = new CylinderGeometry(r1, r0, l, seg, 1, open);
  g.applyMatrix4(_m.compose(V().addVectors(a, b).multiplyScalar(0.5), _q.setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
  return g;
}
/** Smooth bent tube through points. */
export const pipe = (pts: Vector3[], r: number, seg = 10, steps = 24, tension = 0.5) => new TubeGeometry(new CatmullRomCurve3(pts, false, 'catmullrom', tension), steps, r, seg);

/** Revolve a [radius, x] profile round the x axis (wheels, discs, motor covers). */
export function spin(profile: [number, number][], seg = 48) {
  const g = new LatheGeometry(profile.map(([r, x]) => new Vector2(r, x)), seg); g.rotateZ(-Math.PI / 2);
  return toCreasedNormals(g, 0.6);
}
/** Side-view outline in (z, y), extruded across x with rounded edges and centred on `x`. */
export function plate(outline: [number, number][], width: number, x = 0, bevel = 0.006, crease = 0.55, holes: (readonly [z: number, y: number, r: number])[] = []) {
  const s = new Shape(outline.map(([z, y]) => new Vector2(-z, y))); for (const [z, y, r] of holes) { const h = new Path(); h.absarc(-z, y, r, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new ExtrudeGeometry(s, { depth: Math.max(0.001, width - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: holes.length ? 40 : 6 });
  g.rotateY(Math.PI / 2); g.translate(x - width / 2 + bevel, 0, 0); g.deleteAttribute('uv');
  return toCreasedNormals(g, crease);
}
/** Box with softened edges. */
export const block = (w: number, h: number, l: number, bevel = 0.004) => plate([[-l / 2, -h / 2], [l / 2, -h / 2], [l / 2, h / 2], [-l / 2, h / 2]], w, 0, Math.min(bevel, w / 3, h / 3, l / 3), 0.5);
export const ball = (r: number, w = 18, h = 12) => new SphereGeometry(r, w, h);

/** Loft along z with rounded-rectangle sections: seats, pads, soles. */
export function loft(sec: { z: number; top: number; bot: number; w: number; sq?: number }[], seg = 20) {
  const g = new BufferGeometry(), pos: number[] = [], idx: number[] = [], sg = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;
  for (const s of sec) for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, p = s.sq ?? 0.6; pos.push(sg(Math.cos(a), p) * s.w / 2, (s.top + s.bot) / 2 + sg(Math.sin(a), p) * (s.top - s.bot) / 2, s.z); }
  for (let k = 0; k < sec.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  for (const [k, flip] of [[0, true], [sec.length - 1, false]] as const) { const s = sec[k], c = pos.length / 3; pos.push(0, (s.top + s.bot) / 2, s.z); for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; if (flip) idx.push(c, b, a); else idx.push(c, a, b); } }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Light arriving at the rider, sampled from the level's bake. */
export interface Probe { sky: { value: Vector3 }; ground: { value: Vector3 }; open: { value: number } }
export const newProbe = (): Probe => ({ sky: { value: V(0.3, 0.33, 0.38) }, ground: { value: V(0.4, 0.37, 0.32) }, open: { value: 1 } });

export function actorMaterial(sun: Sun, probe: Probe, o: { double?: boolean; cloth?: boolean; atlas?: Texture } = {}) {
  return new ShaderMaterial({
    side: o.double ? DoubleSide : FrontSide, defines: { ...(o.cloth ? { CLOTH: 1 } : {}), ...(o.atlas ? { ATLAS: 1 } : {}) },
    uniforms: { ...sun.uniforms, uSky: probe.sky, uGround: probe.ground, uOpen: probe.open, uGlow: { value: 0 }, uAtlas: { value: o.atlas ?? null }, uLining: { value: new Color(0xb01218) } },
    vertexShader: /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec3 aCol; attribute vec3 aRme; attribute vec4 aAlt; attribute vec3 aHd; attribute vec4 aTex; varying vec3 vW, vN, vC, vR, vH; varying vec4 vA, vT;
void main() {
  vec3 objectNormal = normal; vec3 transformed = position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * objectNormal; vC = aCol; vR = aRme; vA = aAlt; vH = aHd; vT = aTex;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vW, vN, vC, vR, vH; varying vec4 vA, vT; uniform vec3 uSky, uGround, uLining; uniform float uOpen, uGlow; uniform sampler2D uAtlas;
${SKY_GLSL}
${SHADOW_GLSL}
float edge(float d) { float w = fwidth(d) * 0.75 + 1e-5; return smoothstep(-w, w, d); }
/** Helmet livery: black shell with a widow's peak, bone face, angry red visor, grin with fangs. */
void livery(vec3 d, inout vec3 alb, inout float rough, inout float metal) {
  float x = atan(d.x, d.z), ax = abs(x), y = d.y;
  float hair = min(0.02 - 0.78 * smoothstep(0.98, 1.62, ax) - y, 1.70 - ax);
  alb = mix(alb, vec3(0.80, 0.75, 0.64), edge(hair)); rough = mix(0.16, 0.30, step(0.0, hair));
  // cheek hollows
  float hollow = 0.045 - abs(y + 0.21 - 0.20 * (ax - 0.95)) - 0.22 * smoothstep(1.15, 1.35, ax) - 0.22 * smoothstep(0.92, 0.72, ax);
  alb = mix(alb, vec3(0.30, 0.26, 0.23), edge(hollow) * step(0.0, hair));
  // nose slits
  float nose = 0.030 - abs(ax - 0.075 + 0.20 * (y + 0.20)) - 0.35 * max(0.0, abs(y + 0.185) - 0.035);
  alb = mix(alb, vec3(0.02, 0.012, 0.014), edge(nose));
  // grin
  float mc = -0.475 + 0.27 * ax * ax, open_ = 0.150 * (1.0 - pow(min(ax / 0.88, 1.2), 2.4)), mouth = open_ - abs(y - mc);
  float lip = edge(mouth + 0.026), in_ = edge(mouth);
  alb = mix(alb, vec3(0.02, 0.012, 0.014), lip); alb = mix(alb, vec3(0.26, 0.006, 0.010), in_);
  float top = mc + open_ - y, bot = y - mc + open_, fang = -1.0;
  fang = max(fang, 0.066 - abs(ax - 0.33) - top * 0.25);              // the two that matter
  fang = max(fang, 0.056 - abs(ax - 0.115) - top * 0.55);
  fang = max(fang, 0.050 - abs(ax - 0.50) - top * 0.50); fang = max(fang, 0.046 - abs(ax - 0.65) - top * 0.60);
  fang = max(fang, 0.050 - abs(ax - 0.22) - bot * 0.62); fang = max(fang, 0.046 - abs(ax - 0.42) - bot * 0.62); fang = max(fang, 0.050 - abs(x) - bot * 0.72);
  alb = mix(alb, vec3(0.88, 0.84, 0.74), edge(fang) * in_);
  // visor
  float lo = -0.055 + 0.03 * ax, hi = 0.120 + 0.34 * smoothstep(0.02, 0.95, ax), v = min(min(y - lo, hi - y), (1.13 - ax) * 0.55);
  float rim = edge(v + 0.034), vis = edge(v);
  alb = mix(alb, vec3(0.006), rim); rough = mix(rough, 0.6, rim);
  alb = mix(alb, mix(vec3(0.62, 0.012, 0.012), vec3(0.95, 0.16, 0.02), smoothstep(-0.1, 0.34, y)), vis); rough = mix(rough, 0.07, vis); metal = mix(0.0, 0.85, vis);
}
void main() {
  vec3 N = normalize(vN), toP = vW - cameraPosition, V = -normalize(toP);
  vec3 alb = vC, lit = vC; float rough = clamp(vR.x, 0.05, 1.0), metal = vR.y;
  #ifdef ATLAS
  vec4 tx = texture2D(uAtlas, vT.xy); if (vT.w < -0.5) { if (tx.a < 0.5) discard; alb = tx.rgb / tx.a; } else alb = alb * (1.0 - tx.a) + tx.rgb * vT.z; lit = alb; // below zero it's a sticker: only the ink is there
  #endif
  #ifdef CLOTH
  if (!gl_FrontFacing) { N = -N; alb = uLining; }
  #endif
  #ifndef CLOTH
  alb = mix(alb, vA.rgb, edge(vA.w));
  if (dot(vH, vH) > 0.2) livery(normalize(vH), alb, rough, metal);
  #endif
  float ndl = dot(N, SUN_DIR), sh = ndl > -0.25 ? sunShadow(vW, N) : 0.0;
  float d = max(ndl, 0.0);
  vec3 sun = SUN_COL * sh;
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(uGround, uSky, up * up * (3.0 - 2.0 * up));
  vec3 col = alb * (1.0 - metal) * (sun * d + amb);
  #ifdef CLOTH
  col += alb * sun * 0.35 * max(-ndl, 0.0);
  #endif
  vec3 H = normalize(SUN_DIR + V);
  float nh = max(dot(N, H), 0.0), nv = max(dot(N, V), 0.03), a2 = rough * rough; a2 *= a2;
  float q = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * q * q);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  col += sun * 3.14159 * d * F0 * min(D * 0.25 / max(0.1, nv), 14.0);
  vec3 R = reflect(-V, N);
  vec3 env = mix(uGround * 1.1, skyRadiance(normalize(vec3(R.x, abs(R.y) + 0.02, R.z))) * uOpen + uSky * (1.0 - uOpen), smoothstep(-0.12 - rough * 0.6, 0.14 + rough * 0.6, R.y));
  env = mix(env, vec3(dot(env, vec3(0.2126, 0.7152, 0.0722))), 0.55);         // black gear should not turn navy
  float fr = pow(1.0 - nv, 5.0);
  col += env * (F0 + (max(vec3(1.0 - rough), F0) - F0) * fr) * mix(1.0, 0.45, rough) * (1.0 - rough * rough * 0.55);
  col += uSky * 0.10 * pow(1.0 - nv, 3.0) * (0.4 + 0.6 * up);        // a little rim so black clothes keep their shape
  col += alb * max(vT.w, 0.0) * (amb * 0.55 + sun * (0.25 + 0.75 * d) * 0.6) * pow(1.0 - nv, 2.4);   // nap of wool and fur
  col = col * (1.0 - 0.8 * min(vR.z, 1.0)) + lit * vR.z * (1.0 + uGlow * 2.0);   // what glows is not lit twice, or it washes out
  gl_FragColor = vec4(aerial(col, toP), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
