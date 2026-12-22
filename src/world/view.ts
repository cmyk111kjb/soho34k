/** Assembles the visible world from level data and the stored light bake. */
import { BufferAttribute, BufferGeometry, Group, Mesh, type ShaderMaterial, type WebGLRenderer } from 'three';
import { V } from '../core/math';
import { buildAtlas } from './atlas';
import type { Level } from './level';
import { Sun } from './light';
import { Cells, Coils, Lamps, makeShrubs, makeSky, makeWater } from './scenery';
import { buildStatics } from './statics';
import { LightField } from './probe';
import { BAKE_MAX, levelMaterial, makeNoise } from './surface';

export interface World { group: Group; sun: Sun; coils: Coils; cells: Cells; noise: ReturnType<typeof makeNoise>; light: LightField; update(t: number, dt: number): void }

const loadBake = async (hash: number, n: number) => {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}bake.bin`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = await r.arrayBuffer(), d = new DataView(buf);
    if (d.getUint32(0, true) !== hash || d.getUint32(4, true) !== n) throw new Error('made for a different version of the level, run `npm run bake`');
    return new Uint8Array(buf, 8);
  } catch (e) {
    console.warn(`Light bake unavailable (${(e as Error).message}). Falling back to flat sky light.`);
    const b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) b.set([118, 124, 132, 190], i * 4);
    return b;
  }
};

export async function buildWorld(level: Level, r: WebGLRenderer): Promise<World> {
  const s = buildStatics(level), nMain = s.pos.length / 3, nDec = s.dPos.length / 3;
  const [bake, atlas] = await Promise.all([loadBake(s.hash, nMain + nDec), buildAtlas(Math.min(8, r.capabilities.getMaxAnisotropy()))]);
  const sun = new Sun(Math.min(4096, r.capabilities.maxTextureSize)), noise = makeNoise(r), group = new Group();
  const lit: ShaderMaterial[] = [], lamps = new Lamps(level);

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(s.pos, 3)); geo.setAttribute('normal', new BufferAttribute(s.nor, 3));
  geo.setAttribute('aTint', new BufferAttribute(s.tint, 3)); geo.setAttribute('aMat', new BufferAttribute(s.mat, 1)); geo.setAttribute('aSt', new BufferAttribute(s.st, 2));
  geo.setAttribute('aBake', new BufferAttribute(bake.slice(0, nMain * 4), 4, true)); geo.setIndex(new BufferAttribute(s.idx, 1));
  const lm = levelMaterial(sun, noise, { puddles: level.puddles, lamps: lamps.uniforms }), mesh = new Mesh(geo, lm); mesh.frustumCulled = false; group.add(mesh); lit.push(lm);

  const dg = new BufferGeometry(), uv = new Float32Array(nDec * 2);
  s.dKey.forEach((k, i) => { const [x, y, w, h] = atlas.rect[k]; uv[i * 2] = x + s.dUv[i * 2] * w; uv[i * 2 + 1] = y + s.dUv[i * 2 + 1] * h; });
  dg.setAttribute('position', new BufferAttribute(s.dPos, 3)); dg.setAttribute('normal', new BufferAttribute(s.dNor, 3)); dg.setAttribute('uv', new BufferAttribute(uv, 2)); dg.setAttribute('aSt', new BufferAttribute(s.dSt, 2));
  dg.setAttribute('aBake', new BufferAttribute(bake.slice(nMain * 4), 4, true)); dg.setIndex(new BufferAttribute(s.dIdx, 1));
  const dm = levelMaterial(sun, noise, { atlas: atlas.tex, lamps: lamps.uniforms }), dec = new Mesh(dg, dm); dec.frustumCulled = false; dec.renderOrder = 1; group.add(dec);

  const water = makeWater(noise, level.waterY, sun), shrubs = makeShrubs(level, sun), coils = new Coils(level), cells = new Cells(level);
  group.add(makeSky(noise), water, shrubs, coils.group, cells.group, lamps.group);
  lit.push(water.material as ShaderMaterial, shrubs.material as ShaderMaterial);

  sun.renderStatic(r, geo, V(-150, -2, -75), V(150, 46, 140));
  sun.renderActors(r, V(0, -50, 0), []); // allocate it, so the first frame has something to sample
  return {
    group, sun, coils, cells, noise, light: new LightField(s.pos, bake, BAKE_MAX, lamps.uniforms),
    update(t, dt) { for (const m of lit) m.uniforms.uTime.value = t; coils.update(t, dt); lamps.update(coils.heat); cells.update(t); },
  };
}
