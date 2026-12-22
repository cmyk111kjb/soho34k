/** Sun, sky and shadow maps. One lighting model shared by the dam, the bike, the rider and the offline bake. */
import {
  BufferGeometry, Color, DepthTexture, DoubleSide, LessEqualCompare, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, NearestFilter,
  OrthographicCamera, Scene, UnsignedIntType, Vector3, WebGLRenderTarget, type Object3D, type WebGLRenderer,
} from 'three';
import { V, sat } from '../core/math';

/** Points toward the sun: south-west, low enough to rake the dam face and reach in through the powerhouse windows. */
export const SUN_DIR = V(-0.5, 0.62, 0.605).normalize();
/** Linear irradiance at normal incidence, divided by pi: a white wall facing the sun has this radiance. */
export const SUN: readonly [number, number, number] = [1.52, 1.34, 1.08];

// Kept in step with SKY_GLSL below; the bake runs in Node and needs the same numbers.
const ZEN = [0.085, 0.215, 0.50], MID = [0.27, 0.47, 0.74], HOR = [0.74, 0.77, 0.76];
export function skyRadiance(d: Vector3, out: number[]) {
  const h = Math.max(d.y, 0), a = 1 - Math.exp(-h * 6), b = 1 - Math.exp(-h * 1.9);
  const s = Math.max(0, d.dot(SUN_DIR)), g = 0.3 * Math.pow(s, 6) + 0.12 * s;
  for (let i = 0; i < 3; i++) {
    const c = HOR[i] + (MID[i] - HOR[i]) * a;
    out[i] = c + (ZEN[i] - c) * b + g * [1, 0.82, 0.58][i];
  }
  return out;
}

const f = (n: number) => n.toFixed(5);
const vec = (a: readonly number[]) => `vec3(${a.map(f).join(',')})`;

export const SKY_GLSL = /* glsl */ `
const vec3 SUN_DIR = ${vec([SUN_DIR.x, SUN_DIR.y, SUN_DIR.z])};
const vec3 SUN_COL = ${vec(SUN)};
vec3 skyRadiance(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(${vec(HOR)}, ${vec(MID)}, 1.0 - exp(-h * 6.0));
  c = mix(c, ${vec(ZEN)}, 1.0 - exp(-h * 1.9));
  float s = max(dot(d, SUN_DIR), 0.0), s2 = s * s;
  return c + (0.3 * s2 * s2 * s2 + 0.12 * s) * vec3(1.0, 0.82, 0.58);
}
vec3 aerial(vec3 col, vec3 toPoint) {
  float d = length(toPoint);
  float k = 1.0 - exp(-max(0.0, d - 30.0) * 0.00105);
  return mix(col, skyRadiance(normalize(vec3(toPoint.x, 0.05 * d, toPoint.z))) * 0.92, k);
}`;

export const SHADOW_GLSL = /* glsl */ `
uniform highp sampler2DShadow uSunStatic;
uniform highp sampler2DShadow uSunActor;
uniform mat4 uSunStaticM;
uniform mat4 uSunActorM;
uniform float uSunTexel;
float sunShadow(vec3 w, vec3 n) {
  vec3 a = (uSunStaticM * vec4(w + n * 0.09, 1.0)).xyz;
  float s = 1.0;
  if (a.x > 0.002 && a.y > 0.002 && a.x < 0.998 && a.y < 0.998 && a.z < 1.0) {
    float t = uSunTexel;
    s = (texture(uSunStatic, a) * 2.0
       + texture(uSunStatic, a + vec3(-0.9 * t, -0.4 * t, 0.0)) + texture(uSunStatic, a + vec3(0.4 * t, -0.9 * t, 0.0))
       + texture(uSunStatic, a + vec3(0.9 * t, 0.4 * t, 0.0)) + texture(uSunStatic, a + vec3(-0.4 * t, 0.9 * t, 0.0))) / 6.0;
  }
  vec3 b = (uSunActorM * vec4(w + n * 0.012, 1.0)).xyz;
  if (b.x > 0.01 && b.y > 0.01 && b.x < 0.99 && b.y < 0.99 && b.z < 1.0) {
    float t = 1.3 / 1024.0;
    s = min(s, (texture(uSunActor, b)
       + texture(uSunActor, b + vec3(-t, -0.4 * t, 0.0)) + texture(uSunActor, b + vec3(0.4 * t, -t, 0.0))
       + texture(uSunActor, b + vec3(t, 0.4 * t, 0.0)) + texture(uSunActor, b + vec3(-0.4 * t, t, 0.0))) * 0.2);
  }
  return s;
}`;

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function depthTarget(size: number) {
  const depth = new DepthTexture(size, size, UnsignedIntType);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = depth.magFilter = LinearFilter;
  const rt = new WebGLRenderTarget(size, size, { depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
  return rt;
}

/**
 * Two depth maps from the same sun: a big one for the dam, rendered once, and a small sharp one that follows the
 * rider every frame. Nothing static is ever redrawn for shadows.
 */
export class Sun {
  readonly uniforms: Record<string, { value: unknown }>;
  private cam = new OrthographicCamera();
  private actorCam = new OrthographicCamera(-3.4, 3.4, 3.4, -3.4, 0.1, 90);
  private staticRT: WebGLRenderTarget;
  private actorRT = depthTarget(1024);
  private staticM = new Matrix4();
  private actorM = new Matrix4();
  private actorScene = new Scene();
  constructor(size: number) {
    this.staticRT = depthTarget(size);
    this.uniforms = {
      uSunStatic: { value: this.staticRT.depthTexture }, uSunActor: { value: this.actorRT.depthTexture },
      uSunStaticM: { value: this.staticM }, uSunActorM: { value: this.actorM }, uSunTexel: { value: 1 / size },
    };
    this.actorScene.matrixWorldAutoUpdate = false;
  }
  private depthMat = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });

  /** Fit the light camera round the playable box and render the level's depth once. */
  renderStatic(r: WebGLRenderer, geo: BufferGeometry, min: Vector3, max: Vector3) {
    const c = this.cam, mid = min.clone().add(max).multiplyScalar(0.5);
    c.position.copy(mid).addScaledVector(SUN_DIR, 260); c.up.set(0, 1, 0); c.lookAt(mid); c.updateMatrixWorld(true);
    const inv = c.matrixWorld.clone().invert(), p = V();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    Object.assign(c, { left: x0, right: x1, bottom: y0, top: y1, near: 1, far: 560 }); c.updateProjectionMatrix();
    this.staticM.copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse.copy(inv));
    const s = new Scene(), m = new Mesh(geo, this.depthMat); m.frustumCulled = false; s.add(m);
    this.draw(r, this.staticRT, s, c);
  }
  /** Render only the bike and rider, in a small box that travels with them. */
  renderActors(r: WebGLRenderer, focus: Vector3, objs: Object3D[]) {
    const c = this.actorCam;
    c.position.copy(focus).addScaledVector(SUN_DIR, 40); c.up.set(0, 1, 0); c.lookAt(focus); c.updateMatrixWorld(true); c.updateProjectionMatrix();
    this.actorM.copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.actorScene.children = objs;
    this.actorScene.overrideMaterial = this.depthMat;
    this.draw(r, this.actorRT, this.actorScene, c);
  }
  private draw(r: WebGLRenderer, rt: WebGLRenderTarget, s: Scene, c: OrthographicCamera) {
    const prev = r.getRenderTarget();
    r.setRenderTarget(rt); r.clear(true, true, false); r.render(s, c); r.setRenderTarget(prev);
  }
}

export const lin = (hex: number) => { const c = new Color(hex); return [c.r, c.g, c.b] as [number, number, number]; };
export { sat };
