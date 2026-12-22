/**
 * SLACKWATER DAM
 * A drained hydro dam laid out as one continuous line. Everything is generated from code: no imported
 * meshes, no borrowed maps. Units are metres; +x east, +z south, +y up.
 *
 *   crest road (22 m) -> spillway + flip bucket -> basin (0 m) -> snake run -> yard (5 m)
 *        ^  ^_____________________ service road _______________________________|
 *        |________ penstock full pipe <- powerhouse <- apron <- basin
 */
import type { Vector3 } from 'three';
import { DEG, V } from '../../core/math';
import type { Geo } from '../geo';
import type { Rail } from '../rail';
import { buildBasin } from './basin';
import { buildCanyon } from './canyon';
import { buildDam } from './dam';
import { Kit, TOP, YARD, arc, zAt, type Coil, type Decal, type Gap, type Lamp, type Shrub, type Spawn, type Zone } from './kit';
import { buildPowerhouse } from './powerhouse';
import { buildGround, buildPenstock, buildServiceRoad, buildSnakeRun } from './routes';
import { buildYard } from './yard';

export type { Coil, Decal, Gap, Lamp, Shrub, Spawn, Zone };

export interface Level {
  geo: Geo;
  rails: Rail[];
  gaps: Gap[];
  decals: Decal[];
  /** Collectable battery cells. */
  cells: Vector3[];
  coils: Coil[];
  lamps: Lamp[];
  spawns: Spawn[];
  shrubs: Shrub[];
  puddles: [number, number, number][];
  /** Reservoir surface. Only the upstream side of the dam is wet. */
  waterY: number;
}

export function buildLevel(): Level {
  const k = new Kit();
  buildDam(k);
  const lips = buildBasin(k);
  const snake = buildSnakeRun(k);
  const pen = buildPenstock(k);
  buildGround(k, lips, snake, pen);
  buildServiceRoad(k);
  buildYard(k);
  buildPowerhouse(k);
  buildCanyon(k, snake.path);

  k.cells.push(V(0, 13.2, -8), V(-62, 24.1, zAt(141.4, -62)), V(70, 6.1, -4.5), V(-23.2, 7.8, 113.8)); // the fifth is in the penstock
  k.coils.forEach((c, coil) => k.lamps.push({ p: c.p, col: [0.35, 1.25, 1.75], r: 12.5, coil }));
  const th = -35 * DEG;
  const spawns: Spawn[] = [
    { name: 'Crest', pos: arc(150, th, TOP), dir: V(Math.cos(th), 0, Math.sin(th)) },
    { name: 'Basin', pos: V(0, 0, 36), dir: V(0, 0, -1) },
    { name: 'Yard', pos: V(-57, YARD, 38), dir: V(0, 0, -1) },
    { name: 'Powerhouse', pos: V(57, 0, 32), dir: V(0, 0, -1) },
  ];
  return { geo: k.g, rails: k.rails, gaps: k.gaps, decals: k.decals, cells: k.cells, coils: k.coils, lamps: k.lamps, spawns, shrubs: k.shrubs, puddles: k.puddles, waterY: 17 };
}
