/** The level material: every surface on the dam is painted by this one shader, driven by a per-vertex material id. */
import {
  LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from 'three';
import { SHADOW_GLSL, SKY_GLSL, type Sun } from './light';

/** Bake encoding: indirect light is stored as sqrt(value / BAKE_MAX) in 8 bits. */
export const BAKE_MAX = 2;

/**
 * Tiling noise drawn once on the GPU.
 * r: soft clouds, g: fine grain, b: distance to a warped crack network, a: ridged blotches.
 */
export function makeNoise(r: WebGLRenderer, size = 1024): Texture {
  const rt = new WebGLRenderTarget(size, size, {
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false,
  });
  rt.texture.anisotropy = 4; // half the cost of the level shader is these lookups
  const mat = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      float h1(vec2 p){ return h2(p).x; }
      float vn(vec2 p, float per){
        vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
        #define H(o) h1(mod(i + o, per) + per * 1.7)
        return mix(mix(H(vec2(0,0)), H(vec2(1,0)), f.x), mix(H(vec2(0,1)), H(vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 u, float per, int oct){ float a = 0.5, s = 0.0, n = 0.0; for (int i = 0; i < 9; i++){ if (i >= oct) break; s += a * vn(u * per, per); n += a; a *= 0.52; per *= 2.0; } return s / n; }
      float cracks(vec2 u, float per){
        vec2 p = u * per, i = floor(p), f = fract(p), mr = vec2(0); float md = 9.0; vec2 mg = vec2(0);
        for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(x,y), o = h2(mod(i+g, per)+9.1); vec2 r = g+o-f; float d = dot(r,r); if (d<md){ md=d; mr=r; mg=g; } }
        md = 9.0;
        for (int y=-2;y<=2;y++) for (int x=-2;x<=2;x++){ vec2 g = mg+vec2(x,y), o = h2(mod(i+g, per)+9.1); vec2 r = g+o-f; if (dot(mr-r,mr-r)>1e-5) md = min(md, dot(0.5*(mr+r), normalize(r-mr))); }
        return md;
      }
      void main(){
        vec2 u = vUv;
        float c = fbm(u, 4.0, 8);
        float g = 0.55 * vn(u * 256.0, 256.0) + 0.45 * vn(u * 97.0 + 3.0, 97.0);
        vec2 w = vec2(fbm(u + 0.31, 8.0, 5), fbm(u + 0.73, 8.0, 5)) - 0.5;
        float k = cracks(u + w * 0.10, 5.0);
        float rg = 1.0 - abs(2.0 * fbm(u + 0.17, 6.0, 7) - 1.0);
        gl_FragColor = vec4(smoothstep(0.22, 0.78, c), g, clamp(k * 2.2, 0.0, 1.0), rg * rg);
      }`,
  });
  const s = new Scene(), q = new Mesh(new PlaneGeometry(2, 2), mat); q.frustumCulled = false; s.add(q);
  const prev = r.getRenderTarget();
  r.setRenderTarget(rt); r.render(s, new OrthographicCamera(-1, 1, 1, -1, 0, 1)); r.setRenderTarget(prev);
  mat.dispose(); q.geometry.dispose();
  return rt.texture;
}

const VERT = /* glsl */ `
attribute vec3 aTint; attribute float aMat; attribute vec4 aBake; attribute vec2 aSt;
varying vec3 vW, vN, vT; varying vec4 vB; varying vec2 vSt; flat varying float vM;
#ifdef DECAL
varying vec2 vUvD;
#endif
void main() {
  vW = position; vN = normal; vT = aTint; vB = aBake; vSt = aSt; vM = aMat;
  #ifdef DECAL
  vUvD = uv;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uNoise; uniform float uTime;
#if PUDDLES > 0
uniform vec3 uPuddles[PUDDLES];
#endif
#ifdef DECAL
uniform sampler2D uAtlas; varying vec2 vUvD;
#endif
varying vec3 vW, vN, vT; varying vec4 vB; varying vec2 vSt; flat varying float vM;
${SKY_GLSL}
${SHADOW_GLSL}
#if LAMPS > 0
uniform vec4 uLampP[LAMPS]; uniform vec3 uLampC[LAMPS];
vec3 lamplight(vec3 w, vec3 n) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) {
    vec3 l = uLampP[i].xyz - w; float d2 = dot(l, l), k = 1.0 - d2 / (uLampP[i].w * uLampP[i].w);
    if (k <= 0.0) continue;
    l *= inversesqrt(d2); if (uLampP[i].w < 0.0) k *= sqrt(smoothstep(0.34, 0.92, l.y));     // shaded lamps only throw light downward
    s += uLampC[i] * (k * k * max(0.0, dot(n, l) * 0.86 + 0.14) / (1.22 + d2 * 0.075));
  }
  return s;
}
#endif
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 nz(vec2 p) { return texture2D(uNoise, p); }
/** Two rotated copies cross-faded by a much larger pattern, so big areas never show the tile. */
vec4 nzr(vec2 p) {
  vec2 q = mat2(0.788, -0.616, 0.616, 0.788) * p * 0.81 + 0.37;
  return mix(texture2D(uNoise, p), texture2D(uNoise, q), smoothstep(0.38, 0.62, texture2D(uNoise, p * 0.137 + 0.21).r));
}
/** Anti-aliased groove: 1 on the line, fading out as it gets thinner than a pixel. */
float groove(float x, float period, float w) {
  float f = abs(fract(x / period + 0.5) - 0.5) * period, aa = fwidth(x);
  return (1.0 - smoothstep(w, w + aa * 1.2 + 0.004, f)) * min(1.0, w * 2.5 / max(aa, 1e-4));
}
vec3 bumped(vec3 n, float h) {
  vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
void main() {
  vec3 N = normalize(vN), toP = vW - cameraPosition, Vd = -normalize(toP);
  float dist = length(toP), detail = 1.0 - smoothstep(14.0, 60.0, dist);
  int m = int(vM + 0.5);
  vec2 st = vSt;
  float up = N.y, wall = 1.0 - smoothstep(0.3, 0.6, abs(up));
  vec3 alb = vec3(0.5); float rough = 0.9, metal = 0.0, h = 0.0, refl = 0.0, alpha = 1.0, mirror = 0.0;

#ifdef DECAL
  // Painted artwork: worn through where the concrete is rough.
  vec4 tex = texture2D(uAtlas, vUvD);
  vec4 a = nz(st * 0.093), b = nz(st * 0.41 + 0.3);
  alb = tex.rgb;
  float wear = smoothstep(0.92, 0.60, b.a * 0.6 + a.r * 0.45);
  alpha = tex.a * mix(0.42, 1.0, wear) * (0.84 + 0.16 * smoothstep(0.32, 0.55, nz(st * 1.7).g));
  alb *= 0.86 + 0.26 * b.r; rough = 0.62; refl = 0.02;
  if (alpha < 0.02) discard;
#else
  if (m == 0) {                                   // ---- cast concrete
    vec4 a = nzr(st / 23.0), b = nz(st / 5.1 + 0.37), c = nz(st / 1.15);
    alb = vec3(0.505, 0.482, 0.442) * vT;
    alb *= 0.76 + 0.36 * a.r + 0.18 * (b.r - 0.5);
    // walls: lift lines, tie holes, weeping stains
    float lift = floor(st.y / 1.62 + 0.5);
    float lv = groove(st.y + 0.81, 1.62, 0.012), jv = groove(st.x, 6.5, 0.012);
    alb *= mix(1.0, 0.95 + 0.10 * hash(lift + floor(st.x / 6.5) * 7.0), wall);
    vec2 tie = vec2(fract(st.x / 1.625 + 0.5) - 0.5, fract(st.y / 1.62) - 0.5) * 1.62;
    float hole = wall * (1.0 - smoothstep(0.028, 0.045, length(tie))) * detail;
    // Biased lookups keep only the broad shapes: fine streaks read as timber.
    float weep = texture2D(uNoise, vec2(st.x / 9.0, st.y / 150.0 + 0.2), 2.2).a * texture2D(uNoise, vec2(st.x / 5.0, st.y / 110.0), 2.4).r;
    alb *= mix(1.0, 1.0 - 0.42 * smoothstep(0.20, 0.62, weep), wall);
    float iron = texture2D(uNoise, vec2(st.x / 14.0 + 0.4, st.y / 170.0), 2.0).a;
    alb = mix(alb, alb * vec3(1.10, 0.84, 0.60), wall * 0.42 * smoothstep(0.50, 0.85, iron));
    // ridable faces: saw cuts and rubber
    float ride = 1.0 - wall;
    float cut = max(groove(st.x, 3.6, 0.007), groove(st.y, 3.6, 0.007) * step(0.85, abs(up)));
    float rub = texture2D(uNoise, vec2(st.x / 5.2, st.y / 34.0) + 0.6, 1.2).a;
    alb *= 1.0 - 0.13 * ride * smoothstep(0.35, 0.9, rub);
    float pit = smoothstep(0.70, 0.88, c.g) * detail;
    float crack = (1.0 - smoothstep(0.004, 0.018 + 0.02 * a.a, nz(st / 14.0 + 0.11).b)) * smoothstep(0.45, 0.7, a.a) * (0.35 + 0.65 * detail);
    float dark = max(max(wall * max(lv, jv * 0.8), ride * cut), max(hole, crack));
    alb *= (1.0 - 0.46 * dark) * (1.0 - 0.14 * pit);
    h = 0.0022 * c.r * detail + 0.005 * b.r;
    rough = 0.88 - 0.12 * ride;
  } else if (m == 1) {                            // ---- slab floor
    vec4 a = nzr(st / 31.0), b = nzr(st / 6.3 + 0.2), c = nz(st / 1.3);
    vec2 q = floor(st / 4.0);
    alb = vec3(0.440, 0.420, 0.386) * vT * (0.76 + 0.36 * a.r + 0.18 * (b.r - 0.5)) * (0.94 + 0.12 * hash2(q));
    float jt = max(groove(st.x, 4.0, 0.011), groove(st.y, 4.0, 0.011));
    float crack = (1.0 - smoothstep(0.004, 0.026, nz(st / 17.0).b)) * smoothstep(0.35, 0.6, a.a);
    alb = mix(alb, alb * vec3(0.66, 0.64, 0.63), 0.55 * smoothstep(0.40, 1.05, b.a * 0.6 + a.a * 0.6));
    float dust = smoothstep(0.35, 0.95, nz(st / 12.0 + 0.5).r * 0.7 + b.r * 0.4);
    alb = mix(alb, vec3(0.49, 0.395, 0.285), dust * 0.36);
    float pit = smoothstep(0.72, 0.9, c.g) * detail;
    alb *= (1.0 - 0.46 * max(jt, crack)) * (1.0 - 0.12 * pit);
    h = 0.0018 * c.r * detail + 0.003 * b.r;
    rough = 0.62 + 0.3 * dust; refl = 0.03 * (1.0 - dust);
#if PUDDLES > 0
    if (vW.y < 1.0) {                             // standing water, with a damp margin
      float wet = -9.0;
      for (int i = 0; i < PUDDLES; i++) { vec2 d = (vW.xz - uPuddles[i].xy) / uPuddles[i].z; wet = max(wet, 1.0 - dot(d, d)); }
      if (wet > -1.2) {
        wet += 1.5 * (nz(vW.xz / 11.0).r - 0.5) + 0.35 * (b.r - 0.5);
        float damp = smoothstep(-0.15, 0.42, wet), pool = smoothstep(0.42, 0.50, wet);
        alb *= 1.0 - 0.52 * damp; rough = mix(rough, 0.34, damp); refl = max(refl, 0.05 * damp); h *= 1.0 - pool;
        if (pool > 0.0) {
          alb = mix(alb, vec3(0.06, 0.054, 0.044), pool); rough = mix(rough, 0.03, pool); mirror = pool;
          h += pool * (0.0009 * sin(vW.x * 5.0 + uTime * 1.3 + a.r * 9.0) + 0.0008 * sin(vW.z * 7.3 - uTime * 1.7));
        }
      }
    }
#endif
  } else if (m == 2) {                            // ---- asphalt
    vec4 a = nzr(st / 19.0), b = nz(st / 3.1), c = nz(st / 0.62);
    alb = vec3(0.122, 0.117, 0.113) * (0.74 + 0.46 * a.r) * (0.88 + 0.24 * b.r);
    alb += 0.06 * smoothstep(0.55, 0.95, c.g) * detail;
    float cr = nz(st / 11.0 + 0.3).b;
    float seal = (1.0 - smoothstep(0.02, 0.05, cr)) * smoothstep(0.4, 0.62, a.a);
    alb = mix(alb, vec3(0.03), seal * 0.75);
    alb = mix(alb, vec3(0.40, 0.32, 0.23), 0.26 * smoothstep(0.45, 1.0, a.r * 0.6 + b.a * 0.5));
    h = 0.003 * c.g * detail; rough = mix(0.9, 0.5, seal);
  } else if (m == 3) {                            // ---- canyon sandstone
    vec3 w = vW; vec3 an = abs(N);
    vec2 uvw = an.x > an.z ? w.zy : w.xy;
    float flatTop = smoothstep(0.5, 0.8, up);
    vec4 a = mix(nzr(uvw / 41.0), nzr(w.xz / 41.0), flatTop), b = mix(nzr(uvw / 7.3), nzr(w.xz / 7.3), flatTop), c = nz(uvw / 1.7);
    float y = w.y + 5.5 * (a.r - 0.5) + 1.3 * (b.r - 0.5);
    float bands = nz(vec2(0.13, y / 34.0)).r, fine = nz(vec2(0.61, y / 7.5)).r;
    vec3 k = mix(vec3(0.44, 0.215, 0.115), vec3(0.62, 0.39, 0.225), smoothstep(0.25, 0.75, bands));
    k = mix(k, vec3(0.66, 0.51, 0.36), smoothstep(0.62, 0.92, fine) * 0.7);
    k = mix(k, vec3(0.27, 0.125, 0.08), smoothstep(0.62, 1.0, 1.0 - fine) * 0.55);
    k *= 0.72 + 0.50 * b.r;
    k = mix(k, k * vec3(0.50, 0.44, 0.43), (1.0 - smoothstep(0.01, 0.10, b.b)) * 0.55 * smoothstep(0.35, 0.65, a.a));     // joints
    k = mix(k, vec3(0.125, 0.080, 0.064), smoothstep(0.55, 0.95, texture2D(uNoise, vec2(uvw.x / 17.0, uvw.y / 150.0), 1.5).a) * wall * 0.60); // desert varnish
    k = mix(k, vec3(0.53, 0.38, 0.25) * (0.66 + 0.40 * nzr(w.xz / 97.0).r + 0.28 * mix(0.5, b.r, 1.0 - 0.75 * smoothstep(40.0, 140.0, dist))), smoothstep(0.55, 0.85, up) * 0.85);
    alb = k * vT; h = 0.10 * b.r + 0.028 * c.r * detail; rough = 0.95;
  } else if (m == 4) {                            // ---- dust and gravel
    float near = 1.0 - smoothstep(5.0, 18.0, dist), mid = 1.0 - smoothstep(18.0, 70.0, dist);
    vec4 a = nzr(st / 61.0 + 0.13), b = nzr(st / 8.3), c = mix(vec4(0.5, 0.45, 0.8, 0.3), nzr(st / 1.7), near); b = mix(vec4(0.5, 0.5, 0.8, 0.3), b, 0.25 + 0.75 * mid);
    alb = mix(vec3(0.46, 0.325, 0.215), vec3(0.57, 0.44, 0.31), smoothstep(0.15, 0.85, a.r)) * vT * (0.86 + 0.26 * b.r);
    float stone = smoothstep(0.62, 0.84, c.g) * smoothstep(0.35, 0.7, b.a);
    alb = mix(alb, vec3(0.42, 0.37, 0.32), stone * 0.6 * detail);
    alb *= 0.92 + 0.16 * c.r;
    h = 0.02 * b.r + 0.006 * c.r * detail; rough = 0.97;
  } else if (m == 5) {                            // ---- steel, rusting softly from the joints
    vec4 a = nzr(st / 4.6), b = nz(st / 1.1);
    alb = vec3(0.50, 0.49, 0.47) * vT * (0.84 + 0.26 * a.r); rough = 0.46 + 0.20 * b.r;
    vec4 e = texture2D(uNoise, vec2(st.x / 3.1, st.y / 19.0) + 0.3, 1.0);
    float ru = smoothstep(0.30, 1.05, a.r * 0.42 + e.a * 0.42 + b.r * 0.30);
    alb = mix(alb, vec3(0.38, 0.235, 0.145) * (0.75 + 0.4 * b.r), ru * 0.55); metal = 0.35 * (1.0 - ru); rough = mix(rough, 0.85, ru);
  } else if (m == 6) {                            // ---- weathered pipe
    vec4 a = nzr(st / 9.0), b = nz(st / 2.6 + 0.4);
    float run = texture2D(uNoise, vec2(st.x / 6.0, st.y / 34.0), 1.4).a;
    alb = mix(vec3(0.27, 0.125, 0.065), vec3(0.46, 0.235, 0.12), a.r) * vT;
    alb = mix(alb, vec3(0.58, 0.34, 0.18), smoothstep(0.35, 1.0, b.a) * 0.38);
    alb = mix(alb, vec3(0.14, 0.075, 0.05), smoothstep(0.4, 0.95, run) * 0.5);
    metal = 0.1; rough = 0.78; h = 0.004 * b.r;
  } else if (m == 7) {                            // ---- paint
    vec4 a = nz(st / 5.0), b = nz(st / 0.9 + 0.2);
    alb = vT * (0.88 + 0.16 * a.r); rough = 0.46 + 0.2 * a.a; refl = 0.045;
    float chip = smoothstep(0.84, 0.90, a.a * 0.62 + b.a * 0.5);
    alb = mix(alb, vec3(0.30, 0.17, 0.10), chip * 0.7); rough = mix(rough, 0.95, chip); refl *= 1.0 - chip;
  } else if (m == 8) {                            // ---- glass
    vec4 a = nz(st / 2.0);
    alb = vec3(0.025, 0.035, 0.035) + 0.05 * a.r; rough = 0.08; refl = 0.10;
  } else if (m == 9) {                            // ---- copper
    vec4 a = nz(st / 2.4);
    alb = mix(vec3(0.88, 0.40, 0.21), vec3(0.62, 0.23, 0.12), a.a); metal = 0.95; rough = 0.30 + 0.25 * a.r;
    alb = mix(alb, vec3(0.20, 0.45, 0.37), smoothstep(0.55, 0.98, a.r) * 0.4);
  } else if (m == 10) {                           // ---- timber
    vec4 a = nz(vec2(st.x / 6.0, st.y / 0.75)), b = nz(st / 3.0);
    float pl = groove(st.y, 0.2, 0.006); float id = floor(st.y / 0.2 + 0.5);
    alb = mix(vec3(0.33, 0.22, 0.13), vec3(0.50, 0.38, 0.25), a.r) * (0.8 + 0.35 * hash(id)) * (0.85 + 0.3 * b.r);
    alb *= 1.0 - 0.6 * pl; h = 0.002 * a.a; rough = 0.85;
  } else {                                        // ---- corrugated roof
    vec4 a = nzr(vW.xz / 13.0), b = nz(vec2(vW.z / 3.0, vW.x / 26.0));
    alb = mix(vec3(0.33, 0.34, 0.33), vec3(0.42, 0.25, 0.16), smoothstep(0.30, 0.95, a.a * 0.55 + b.a * 0.45)) * vT * (0.84 + 0.24 * a.r);
    h = 0.03 * sin(vW.z * 21.0) * detail; metal = 0.15; rough = 0.6;
  }
#endif
  vec3 Nb = h == 0.0 ? N : bumped(N, h * detail);
  float ndl = dot(Nb, SUN_DIR), geo = smoothstep(-0.02, 0.10, dot(N, SUN_DIR));
  float sh = ndl > 0.0 ? sunShadow(vW, N) * geo : 0.0;
  vec3 sun = SUN_COL * max(ndl, 0.0) * sh;
  vec3 amb = vB.rgb * vB.rgb * ${BAKE_MAX.toFixed(1)};
  // Eyes adapt: lift the dim interiors, and take some of the sky's blue out of the shade.
  float al = max(dot(amb, vec3(0.30, 0.59, 0.11)), 1e-4);
  amb = mix(vec3(al) * vec3(1.05, 1.0, 0.94), amb, 0.22 + 0.30 * smoothstep(0.02, 0.22, al)) * (0.545 * pow(al, -0.54));
  amb *= 0.86 + 0.28 * clamp(dot(Nb, vec3(0.0, 1.0, 0.0)) - up + 0.5, 0.0, 1.0);
#if LAMPS > 0
  float inside = 1.0 - smoothstep(0.45, 0.8, vB.a);
  if (inside > 0.0) amb += lamplight(vW, Nb) * inside;
#endif
  vec3 diff = alb * (1.0 - metal);
  vec3 col = diff * (sun + amb);
  // one GGX lobe for the sun, a mirrored sky for everything shiny
  vec3 H = normalize(SUN_DIR + Vd);
  float nh = max(dot(Nb, H), 0.0), nv = max(dot(Nb, Vd), 0.02), a2 = rough * rough; a2 *= a2;
  float dd = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * dd * dd);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  col += SUN_COL * 3.14159 * sh * max(ndl, 0.0) * F0 * min(D * 0.25 / max(0.12, nv), 12.0);
  float fr = pow(1.0 - nv, 5.0) * (1.0 - rough);
  float env = max(refl, metal * 0.9) > 0.0 ? 1.0 : 0.0;
  if (env > 0.0) {
    vec3 R = reflect(-Vd, Nb);
    vec3 sky = skyRadiance(normalize(vec3(R.x, abs(R.y) + 0.03, R.z)));
    vec3 ground = vec3(0.34, 0.28, 0.215);
    float hz = smoothstep(-0.10 - rough * 0.4, 0.16 + rough * 0.4, R.y);
    vec3 e = mix(ground, sky, hz) * mix(0.10, 1.0, vB.a);
    e = mix(amb * 0.85, e, smoothstep(0.10, 0.62, vB.a));                                                                      // indoors, shiny things mirror the room
    e = mix(e, mix(vec3(0.46, 0.43, 0.38) * (0.35 + 0.65 * vB.a), sky, smoothstep(0.12, 0.42, R.y)), mirror);  // puddles mirror the dam, not the horizon
    col += e * mix(vec3(max(refl, 0.02) + 0.9 * fr), F0, metal);
  }
  col = aerial(col, toP);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface LampU { uLampP: { value: Vector4[] }; uLampC: { value: Vector3[] } }
export function levelMaterial(sun: Sun, noise: Texture, o: { atlas?: Texture; puddles?: [number, number, number][]; lamps?: LampU } = {}) {
  const { atlas, puddles = [], lamps } = o;
  const m = new ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, ...(atlas ? { uAtlas: { value: atlas } } : {}), uPuddles: { value: puddles.map((p) => new Vector3(...p)) }, ...(lamps ?? {}), ...sun.uniforms },
    defines: { PUDDLES: puddles.length, LAMPS: lamps?.uLampP.value.length ?? 0, ...(atlas ? { DECAL: 1 } : {}) },
  });
  if (atlas) Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  return m;
}
