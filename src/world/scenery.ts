/** Everything around the level mesh: sky, reservoir, scrub, coil glow and the collectable battery cells. */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, Vector4, type Material, type Texture,
} from 'three';
import { TAU, UP, V, noise3, rng } from '../core/math';
import type { Lamp, Level } from './level';
import type { LampU } from './surface';
import { SHADOW_GLSL, SKY_GLSL, type Sun } from './light';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';

export function makeSky(noise: Texture) {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: true, uniforms: { uNoise: { value: noise } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `varying vec3 vD; uniform sampler2D uNoise; ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vD); vec3 c = skyRadiance(d);
        if (d.y > 0.015) {                       // high, thin, wind-combed cloud
          vec2 p = d.xz / (d.y + 0.16);
          vec2 w = vec2(texture2D(uNoise, p * 0.045).r, texture2D(uNoise, p * 0.045 + 0.4).r) - 0.5;
          float a = texture2D(uNoise, vec2(p.x * 0.055 + p.y * 0.03, p.y * 0.21) + w * 0.22).r;
          float b = texture2D(uNoise, vec2(p.x * 0.21, p.y * 0.62) + w * 0.5).a;
          float k = smoothstep(0.52, 0.98, a * 0.78 + b * 0.34) * smoothstep(0.015, 0.22, d.y);
          float s = max(dot(d, SUN_DIR), 0.0);
          c = mix(c, vec3(1.10, 1.06, 1.0) + 0.7 * pow(s, 12.0) * vec3(1.0, 0.9, 0.7), k * 0.62);
        }
        float s = dot(d, SUN_DIR);
        c += vec3(1.0, 0.86, 0.62) * (0.55 * pow(max(s, 0.0), 220.0) + 14.0 * smoothstep(0.99985, 0.99994, s));
        gl_FragColor = vec4(c, 1.0); ${OUT}
      }`,
  });
  const m = new Mesh(new SphereGeometry(10, 40, 24), mat); m.frustumCulled = false; m.renderOrder = -5;
  return m;
}

export function makeWater(noise: Texture, y: number, sun: Sun) {
  const g = new PlaneGeometry(760, 420, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, y, -262);
  const mat = new ShaderMaterial({
    uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, ...sun.uniforms },
    vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform sampler2D uNoise; uniform float uTime; ${SKY_GLSL} ${SHADOW_GLSL}
      void main(){
        vec3 to = vW - cameraPosition; float d = length(to); vec3 V = -to / d; vec2 p = vW.xz;
        float t = uTime * 0.035;
        mat2 r = mat2(0.788, -0.616, 0.616, 0.788);
        vec2 a = texture2D(uNoise, r * p * 0.0087 + vec2(t, t * 0.6)).ra - 0.5, b = texture2D(uNoise, p * 0.043 + vec2(-t * 1.7, t)).ra - 0.5, c = texture2D(uNoise, r * p * 0.23 + vec2(t * 2.6, -t * 1.9)).ra - 0.5;
        float near = exp(-d * 0.012);
        vec2 s = a * 0.035 + b * 0.075 * (0.35 + 0.65 * near) + c * 0.085 * near;
        vec3 N = normalize(vec3(s.x, 1.0, s.y)); float nv = max(dot(N, V), 0.02);
        float fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
        vec3 R = reflect(-V, N);
        vec3 deep = mix(vec3(0.018, 0.085, 0.085), vec3(0.05, 0.17, 0.155), smoothstep(-0.4, 0.4, a.x));
        // Mirror the canyon walls as well as the sky.
        float rim = smoothstep(0.03, 0.20 + 0.10 * a.y, R.y);
        vec3 col = mix(deep * (0.7 + 0.3 * SUN_COL), mix(vec3(0.40, 0.29, 0.21), skyRadiance(normalize(vec3(R.x, abs(R.y) + 0.02, R.z))), rim), fr);
        float sh = sunShadow(vW, vec3(0.0, 1.0, 0.0));
        col += SUN_COL * 9.0 * pow(max(dot(R, SUN_DIR), 0.0), 420.0) * sh;
        gl_FragColor = vec4(aerial(col, to), 1.0); ${OUT}
      }`,
  });
  return new Mesh(g, mat);
}

/** Sagebrush: a splay of narrow leaves, instanced a few hundred times. */
export function makeShrubs(level: Level, sun: Sun) {
  const r = rng(4), pos: number[] = [], tip: number[] = [], nor: number[] = [];
  for (let i = 0; i < 120; i++) {
    const a = r() * TAU, el = 0.25 + r() * 1.2, len = 0.38 + r() * 0.5, w = 0.022 + r() * 0.03, c = Math.cos(el), root = 0.12 * r();
    const d = V(Math.cos(a) * c, Math.sin(el), Math.sin(a) * c), s = V(-Math.sin(a), 0.3 * (r() - 0.5), Math.cos(a)).multiplyScalar(w);
    const o = V(d.x * root, 0, d.z * root), mid = o.clone().addScaledVector(d, len * 0.6), end = o.clone().addScaledVector(d, len).add(V(0, -0.05 * r(), 0));
    for (const [p, t] of [[o, 0], [mid.clone().add(s), 0.6], [mid.clone().sub(s), 0.6], [mid.clone().add(s), 0.6], [end, 1], [mid.clone().sub(s), 0.6]] as [Vector3, number][]) {
      pos.push(p.x, p.y, p.z); tip.push(t); const n = V(p.x, p.y + 0.25, p.z).normalize(); nor.push(n.x, n.y, n.z);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aTip', new BufferAttribute(new Float32Array(tip), 1));
  const mat = new ShaderMaterial({
    side: DoubleSide, uniforms: { uTime: { value: 0 }, ...sun.uniforms },
    vertexShader: /* glsl */ `attribute float aTip; varying vec3 vW, vN; varying float vT, vR; uniform float uTime;
      void main(){ vec4 w = instanceMatrix * vec4(position, 1.0); vR = fract(sin(instanceMatrix[3].x * 12.9 + instanceMatrix[3].z * 78.2) * 43758.5);
        w.xz += aTip * 0.03 * sin(uTime * 2.1 + w.x * 0.7 + w.z); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vT = aTip; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying vec3 vW, vN; varying float vT, vR; ${SKY_GLSL} ${SHADOW_GLSL}
      void main(){ vec3 N = normalize(vN); vec3 alb = mix(vec3(0.16, 0.165, 0.10), mix(vec3(0.38, 0.40, 0.25), vec3(0.50, 0.41, 0.23), vR), vT);
        float sh = sunShadow(vW, N); vec3 c = alb * (SUN_COL * (0.25 + 0.75 * max(dot(N, SUN_DIR), 0.0)) * sh + vec3(0.36, 0.42, 0.50) * (0.4 + 0.6 * vT));
        gl_FragColor = vec4(aerial(c, vW - cameraPosition), 1.0); ${OUT} }`,
  });
  const inst = new InstancedMesh(g, mat, level.shrubs.length), m = new Matrix4(), q = new Quaternion();
  level.shrubs.forEach((s, i) => inst.setMatrixAt(i, m.compose(s.p, q.setFromAxisAngle(UP, s.r), V(s.s * 1.35, s.s * (0.9 + 0.4 * noise3(s.p.x, 0, s.p.z)), s.s * 1.35))));
  inst.frustumCulled = false;
  return inst;
}

/** Soft additive rings that chase up the penstock while its coils are live. */
export class Coils {
  group = new Group();
  private mats: MeshBasicMaterial[] = [];
  readonly heat: number[] = [];
  constructor(level: Level) {
    for (const c of level.coils) {
      const mat = new MeshBasicMaterial({ color: new Color(0.25, 0.75, 1.0), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
      const q = new Quaternion().setFromUnitVectors(V(0, 0, 1), c.dir);
      for (const off of [-0.5, 0, 0.5]) { const t = new Mesh(new TorusGeometry(c.r - 0.05, 0.05, 6, 56), mat); t.position.copy(c.p).addScaledVector(c.dir, off); t.quaternion.copy(q); this.group.add(t); }
      const h = new Mesh(new RingGeometry(c.r - 0.45, c.r - 0.02, 56), mat); h.position.copy(c.p); h.quaternion.copy(q); this.group.add(h);
      this.mats.push(mat); this.heat.push(0);
    }
  }
  fire(i: number) { this.heat[i] = 1; }
  update(t: number, dt: number) {
    this.mats.forEach((m, i) => { this.heat[i] *= Math.exp(-2.4 * dt); m.opacity = 0.10 + 0.08 * Math.sin(t * 5 - i * 1.3) + this.heat[i] * 0.8; });
  }
}

/** Lamps in the turbine hall and the glow of the coils. The level and rider shaders read `uniforms`. */
export class Lamps {
  group = new Group();
  readonly uniforms: LampU;
  private base: Vector3[];
  constructor(private level: Level) {
    const L = level.lamps; this.uniforms = { uLampP: { value: L.map((l) => new Vector4(l.p.x, l.p.y, l.p.z, l.hang ? -l.r : l.r)) }, uLampC: { value: L.map((l) => new Vector3(...l.col)) } }; this.base = L.map((l) => new Vector3(...l.col));
    const hung = L.filter((l) => l.hang), shade = new LatheGeometry([[0.06, 0.34], [0.10, 0.30], [0.16, 0.17], [0.44, 0.02], [0.52, -0.08], [0.50, -0.08], [0.41, 0.0], [0.13, 0.13], [0.0, 0.14]].map(([x, y]) => new Vector2(x, y)), 24);
    const mat = new ShaderMaterial({ vertexShader: 'varying vec3 vN; varying float vI; void main(){ vN = normal; vI = step(-0.079, position.y) * step(normal.y, -0.25); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vN; varying float vI; void main(){ vec3 c = mix(vec3(0.03, 0.075, 0.062) * (1.0 + 0.8 * vN.y), vec3(1.7, 1.15, 0.62), vI); gl_FragColor = vec4(c, 1.0); ${OUT} }` });
    const bulb = new SphereGeometry(0.13, 16, 10), glow = new CylinderGeometry(0.46, 3.5, 7.2, 28, 1, true), rod = new CylinderGeometry(0.018, 0.018, 1, 6);
    const beam = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, vertexShader: 'varying float vY, vF; void main(){ vY = uv.y; vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.0); vF = abs(dot(normalize(mat3(viewMatrix) * vec3(normal.x, 0.0, normal.z)), normalize(vec3(p.x, 0.0, p.z)))); gl_Position = projectionMatrix * p; }', fragmentShader: `varying float vY, vF; void main(){ gl_FragColor = vec4(vec3(1.0, 0.66, 0.34) * 0.085 * vY * vY * vF * vF, 1.0); ${OUT} }` });
    const put = (g: BufferGeometry, m: Material, f: (l: Lamp) => Matrix4) => { const o = new InstancedMesh(g, m, hung.length); hung.forEach((l, i) => o.setMatrixAt(i, f(l))); o.frustumCulled = false; this.group.add(o); return o; };
    put(shade, mat, (l) => new Matrix4().setPosition(l.p)); put(bulb, new MeshBasicMaterial({ color: new Color(2.6, 1.9, 1.1) }), (l) => new Matrix4().setPosition(l.p.x, l.p.y + 0.02, l.p.z)); put(rod, new MeshBasicMaterial({ color: 0x15140f }), (l) => new Matrix4().makeScale(1, l.hang! - l.p.y - 0.3, 1).setPosition(l.p.x, (l.hang! + l.p.y + 0.3) / 2, l.p.z));
    put(glow, beam, (l) => new Matrix4().setPosition(l.p.x, l.p.y - 3.7, l.p.z)).renderOrder = 3;
  }
  update(heat: number[]) { this.level.lamps.forEach((l, i) => { if (l.coil !== undefined) this.uniforms.uLampC.value[i].copy(this.base[i]).multiplyScalar(1 + 3.5 * heat[l.coil]); }); }
}

/** Collectable cells: a chunky battery canister with a light column so they can be spotted from across the map. */
export class Cells {
  group = new Group();
  taken: boolean[];
  private items: Group[] = []; private beams: Mesh[] = []; private y0: number[] = [];
  constructor(level: Level) {
    const shell = new MeshBasicMaterial({ color: new Color(0.95, 0.62, 0.08) }), dark = new MeshBasicMaterial({ color: 0x15140f }), core = new MeshBasicMaterial({ color: new Color(1.4, 1.15, 0.5) });
    const beam = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, vertexShader: 'varying float vY, vF; void main(){ vY = uv.y; vec4 p = modelViewMatrix * vec4(position,1.0); vF = abs(dot(normalize(normalMatrix * vec3(normal.x, 0.0, normal.z)), normalize(vec3(p.x, 0.0, p.z)))); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float vY, vF; void main(){ gl_FragColor = vec4(vec3(1.0,0.70,0.2) * 0.34 * pow(1.0 - vY, 2.2) * vF * vF, 1.0); }' });
    this.taken = level.cells.map(() => false);
    for (const p of level.cells) {
      const g = new Group(), add = (geo: BufferGeometry, m: MeshBasicMaterial, y: number) => { const o = new Mesh(geo, m); o.position.y = y; g.add(o); };
      add(new CylinderGeometry(0.34, 0.34, 0.62, 20), shell, 0); add(new CylinderGeometry(0.36, 0.36, 0.1, 20), dark, 0.34); add(new CylinderGeometry(0.36, 0.36, 0.1, 20), dark, -0.34);
      add(new CylinderGeometry(0.345, 0.345, 0.12, 20), core, 0.05); add(new CylinderGeometry(0.13, 0.13, 0.12, 14), core, 0.45);
      const b = new Mesh(new CylinderGeometry(0.10, 0.42, 14, 16, 1, true), beam); b.position.copy(p); b.position.y += 7.2; this.group.add(b); this.beams.push(b);
      g.position.copy(p); g.scale.setScalar(1.15); this.group.add(g); this.items.push(g); this.y0.push(p.y);
    }
  }
  update(t: number) { this.items.forEach((g, i) => { g.rotation.set(0.25, t * 1.6 + i, 0); g.position.y = this.y0[i] + Math.sin(t * 2 + i) * 0.09; g.visible = this.beams[i].visible = !this.taken[i]; }); }
  take(i: number) { this.taken[i] = true; }
  reset() { this.taken.fill(false); }
}
