/** Every move in the game. Animation lives in actors/poses.ts, keyed by `id`. */

export type Dir = 'n' | 'u' | 'd' | 'l' | 'r';
/** The trick buttons. On a keyboard they sit round WASD: Q E R Z X C V. */
export type Key = 'flick' | 'style' | 'turn' | 'whip' | 'fflip' | 'bflip' | 'vamp';
export const TRICK_KEYS: readonly Key[] = ['bflip', 'fflip', 'whip', 'flick', 'style', 'turn', 'vamp'];

export interface Trick {
  id: string;
  name: string;
  /** Points for doing it at all. */
  pts: number;
  /** Seconds for a one-shot move. Leave out for moves that last as long as the button is held. */
  dur?: number;
  /** Points per second while held. */
  rate?: number;
  /** Bike turns over: 1 = back, -1 = front. */
  flip?: 1 | -1;
  /** Ends facing the other way. */
  half?: boolean;
  /** Shove given to the wheelie balance when it starts, and how much twitchier it gets while it lasts. */
  kick?: number;
  shaky?: number;
}
/** One button's moves. A held direction picks another one; anything not listed falls back to `n`. */
export type Moves = { n: Trick } & Partial<Record<Dir, Trick>>;
export const pick = (m: Moves, d: Dir) => m[d] ?? m.n;

const BACKFLIP: Trick = { id: 'backflip', name: 'Backflip', pts: 800, dur: 0.92, flip: 1 }, FRONTFLIP: Trick = { id: 'frontflip', name: 'Frontflip', pts: 900, dur: 0.94, flip: -1 };
const CORK: Trick = { id: 'cork', name: 'Cork', pts: 1000, dur: 0.96, flip: 1 }, WHIP: Trick = { id: 'tailwhip', name: 'Tailwhip', pts: 450, dur: 0.62 };

export const AIR: Record<Key, Moves> = {
  flick: {
    n: { id: 'barspin', name: 'Barspin', pts: 250, dur: 0.46 },
    l: { id: 'kickflip', name: 'Kickflip', pts: 600, dur: 0.66 },
    r: { id: 'shuvit', name: 'Shuvit', pts: 550, dur: 0.66 },
    u: { id: 'decade', name: 'Decade', pts: 550, dur: 0.72 },
    d: { id: 'xup', name: 'X-Up', pts: 300, dur: 0.56 },
  },
  style: {
    n: { id: 'nohander', name: 'No Hander', pts: 200, rate: 500 },
    u: { id: 'superman', name: 'Superman', pts: 350, rate: 700 },
    d: { id: 'nothing', name: 'Nothing', pts: 400, rate: 800 },
    l: { id: 'cancan', name: 'Can-Can', pts: 250, rate: 550 },
    r: { id: 'table', name: 'Tabletop', pts: 250, rate: 550 },
  },
  turn: {
    n: { id: 'heelclick', name: 'Heel Clicker', pts: 300, rate: 600 },
    u: { id: 'kiss', name: 'Kiss of Death', pts: 450, rate: 850 },
    d: { id: 'lazyboy', name: 'Lazy Boy', pts: 350, rate: 700 },
    l: { id: 'nacnac', name: 'Nac-Nac', pts: 250, rate: 550 },
    r: { id: 'layover', name: 'Whip It', pts: 250, rate: 550 },
  },
  whip: { n: WHIP },
  fflip: { n: FRONTFLIP },
  bflip: { n: BACKFLIP, l: CORK, r: CORK },
  vamp: { n: { id: 'vampair', name: 'Vamp Air', pts: 500, rate: 900 } },
};

const PIROUETTE: Trick = { id: 'w-pirouette', name: 'Pirouette', pts: 500, dur: 0.85, kick: 0.35 };
const VARIAL: Trick = { id: 'w-varial', name: 'Body Varial', pts: 600, dur: 0.8, kick: -0.4 }, TWELVE: Trick = { id: 'w-twelve', name: "12 O'Clock", pts: 700, dur: 0.95, kick: 0 };
/** The walk itself, and two older ways to do it on foot. */
export const VAMP: Moves & { u: Trick; d: Trick } = {
  n: { id: 'vampwalk', name: 'Vamp Walk', pts: 500, rate: 700, kick: 0.05, shaky: 1.1 },
  u: { id: 'strut', name: 'Strut', pts: 500, rate: 650, kick: 0.1, shaky: 1.15 },
  d: { id: 'moonwalk', name: 'Moonwalk', pts: 650, rate: 800, kick: 0.15, shaky: 1.35 },
};
export const isWalk = (id: string | undefined) => id === 'vampwalk' || id === 'strut' || id === 'moonwalk';

/** On the back wheel. */
export const WHEELIE: Record<Key, Moves> = {
  flick: { n: { id: 'w-barspin', name: 'Bar Twist', pts: 300, dur: 0.55, kick: 0.25 }, l: PIROUETTE, r: PIROUETTE, u: VARIAL, d: TWELVE },
  style: {
    n: { id: 'w-nohands', name: 'No Hands', pts: 200, rate: 320, kick: 0.15, shaky: 1.5 },
    u: { id: 'w-stand', name: 'Seat Stand', pts: 300, rate: 420, kick: -0.3, shaky: 1.7 },
    d: { id: 'w-coffin', name: 'Coffin', pts: 350, rate: 460, kick: 0.35, shaky: 1.6 },
    l: { id: 'w-drag', name: 'Hand Drag', pts: 250, rate: 380, kick: 0.3, shaky: 1.4 },
    r: { id: 'w-legover', name: 'Leg Over', pts: 250, rate: 380, kick: -0.25, shaky: 1.4 },
  },
  turn: { n: { id: 'w-half', name: 'Half Cab', pts: 400, dur: 0.55, kick: 0.1, half: true } },
  whip: { n: PIROUETTE },
  fflip: { n: VARIAL },
  bflip: { n: TWELVE },
  vamp: VAMP,
};
/** On the front wheel. */
const NOSE_SPIN: Trick = { id: 's-spin', name: 'Nose Spin', pts: 550, dur: 0.85, kick: 0.3 };
export const STOPPIE: Partial<Record<Key, Moves>> = { flick: { n: NOSE_SPIN }, whip: { n: NOSE_SPIN } };

export interface GrindType { id: string; name: string; pts: number; rate: number }
export const GRINDS: Record<Dir | 'x', GrindType> = {
  n: { id: 'g-peg', name: 'Double Peg', pts: 150, rate: 260 },
  u: { id: 'g-tooth', name: 'Toothpick', pts: 250, rate: 330 },
  d: { id: 'g-ice', name: 'Icepick', pts: 250, rate: 330 },
  l: { id: 'g-smith', name: 'Smith', pts: 200, rate: 300 },
  r: { id: 'g-feeble', name: 'Feeble', pts: 200, rate: 300 },
  x: { id: 'g-skid', name: 'Skidplate', pts: 200, rate: 300 },
};

/** Every trick once, by id. */
export const ALL: Record<string, Trick> = {};
for (const table of [AIR, WHEELIE, STOPPIE]) for (const m of Object.values(table)) for (const t of Object.values(m as Moves)) ALL[t.id] = t;
