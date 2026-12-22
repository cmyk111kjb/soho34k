/**
 * Everything a rider can be and wear, as data. Shapes live in `heads.ts` and `wear.ts`, prints in `print.ts`.
 * The characters and the fashion houses are invented for this game, or come from folklore, myth and history.
 */
export type Slot = 'hat' | 'hair' | 'face' | 'beard' | 'eyes' | 'top' | 'coat' | 'legs' | 'feet' | 'hands' | 'back';
export const SLOTS: Slot[] = ['hat', 'hair', 'face', 'beard', 'eyes', 'top', 'coat', 'legs', 'feet', 'hands', 'back'];
/** One thing worn: which, its colour, whose label, and whether the label's print covers all of it. */
export interface Piece { id: string; c: number; l: string; all: boolean }
export type Look = { who: string; skin: number } & Record<Slot, Piece>;

/** How bare arms, legs and hands are made. */
export type Flesh = 'skin' | 'bone' | 'fur' | 'steel' | 'wrap' | 'smooth' | 'husk' | 'feather' | 'stone';
export interface Who {
  name: string; line: string;
  /** Human faces take hair, faces and beards; the rest bring their own head. */
  human?: boolean;
  flesh: Flesh;
  /** Skin, fur, paint or stone, first one by default. */
  tints: number[];
  /** Build: 1 is average. */
  bulk?: number;
  wear: Partial<Record<Slot, [id: string, c?: number, label?: string, all?: boolean]>>;
}

const INK = 0x15151a, COAL = 0x36383f, ASH = 0x8b8f96, BONE = 0xe8e2d2, SNOW = 0xf3f2ee, RED = 0xb91d17, RUST = 0xd4591c, GOLD = 0xd99c1f, OLIVE = 0x59612f, PINE = 0x1d4636, TEAL = 0x1d8286, SKY = 0x7fbde2, COBALT = 0x2145b0, NAVY = 0x182040, PLUM = 0x5f389b, ROSE = 0xe386ad, TAN = 0xb88c5c, BROWN = 0x57371f, WINE = 0x571526, LIME = 0xa9d135;
export const COLOURS = [INK, COAL, ASH, BONE, SNOW, RED, RUST, GOLD, LIME, OLIVE, PINE, TEAL, SKY, COBALT, NAVY, PLUM, ROSE, WINE, TAN, BROWN];
const SKIN = [0xd3a078, 0xf1d2b8, 0xe6ba94, 0xb88052, 0x95603e, 0x774830, 0x583423, 0x3a2218];
const from = (i: number) => [SKIN[i], ...SKIN.filter((_, k) => k !== i)];
export const HAIRS = [0x17130f, 0x33231a, 0x69401f, 0xb0521e, 0xd6b062, 0xe9e2cc, 0x98989a, 0xab1f1a, 0xe57fae, 0x2e5fd2, 0x3aa858, 0x763dba];

export interface Item { id: string; name: string; c: number; /** Can carry a label. */ l?: boolean; /** Colour can't be changed. */ own?: boolean }
const I = (id: string, name: string, c = INK, l = false, own = false): Item => ({ id, name, c, l, own });
export const ITEMS: Record<Slot, Item[]> = {
  hat: [I('none', 'None', INK, false, true), I('night', 'Nightcap', INK), I('mx', 'Full-face lid', BONE, true), I('skid', 'Skate lid', RED, true), I('cap', 'Cap', INK, true), I('capback', 'Cap, backwards', RED, true), I('beanie', 'Beanie', RUST, true), I('bucket', 'Bucket hat', PINE, true), I('trapper', 'Trapper', BROWN), I('band', 'Headband', SNOW, true), I('phones', 'Headphones', SNOW), I('cowboy', 'Cowboy hat', TAN), I('straw', 'Straw hat', 0xd9b45c), I('stove', 'Stovepipe', INK), I('tri', 'Tricorn', INK), I('hood', 'Hood', INK), I('crown', 'Crown', 0xe2ac2c), I('halo', 'Halo', 0xffd66b), I('horns', 'Horns', RED), I('cone', 'Traffic cone', 0xf0571a)],
  hair: [I('bald', 'Bald', INK, false, true), I('buzz', 'Buzz cut'), I('fade', 'Fade'), I('curls', 'Curls'), I('afro', 'Afro'), I('locs', 'Locs'), I('braids', 'Braids'), I('puffs', 'Two puffs'), I('mohawk', 'Mohawk'), I('spikes', 'Liberty spikes'), I('sweep', 'Side sweep'), I('bowl', 'Bowl cut'), I('mullet', 'Mullet'), I('long', 'Long'), I('pony', 'Ponytail'), I('bun', 'Bun')],
  face: [I('calm', 'Calm'), I('smirk', 'Smirk'), I('grin', 'Big grin'), I('grill', 'Gold grill'), I('mean', 'Mean'), I('sleepy', 'Half asleep'), I('shock', 'Shocked'), I('tongue', 'Tongue out'), I('glam', 'Glam'), I('bones', 'Skull paint'), I('stripe', 'War stripes', RED), I('ski', 'Ski mask', INK), I('bandana', 'Bandana', RED)],
  beard: [I('none', 'Clean', INK, false, true), I('stubble', 'Stubble'), I('tache', 'Moustache'), I('goatee', 'Goatee'), I('chin', 'Chin curtain'), I('full', 'Full beard'), I('long', 'Long beard')],
  eyes: [I('none', 'None', INK, false, true), I('shades', 'Shades'), I('round', 'Round glasses', GOLD), I('goggles', 'Goggles', RUST), I('visor', 'Light visor', 0x39e0ff), I('hearts', 'Hearts', ROSE), I('patch', 'Eye patch')],
  top: [I('bare', 'Bare', INK, false, true), I('tee', 'T-shirt', SNOW, true), I('long', 'Long sleeve', COAL, true), I('hoodie', 'Hoodie', ASH, true), I('sweater', 'Sweater', RUST, true), I('roll', 'Roll neck', INK, true), I('shirt', 'Flannel shirt', RED, true), I('resort', 'Resort shirt', TEAL, true), I('jersey', 'Jersey', COBALT, true)],
  coat: [I('none', 'None', INK, false, true), I('puffer', 'Puffer', INK, true), I('gilet', 'Puffer vest', RUST, true), I('varsity', 'Varsity', NAVY, true), I('denim', 'Denim jacket', 0x3f6186, true), I('moto', 'Leather moto', INK, true), I('track', 'Track jacket', COBALT, true), I('bomber', 'Bomber', OLIVE, true), I('trench', 'Trench coat', TAN, true), I('shag', 'Shag coat', WINE), I('suit', 'Tailcoat', INK, true), I('robe', 'Robe', INK)],
  legs: [I('stack', 'Stacked', COAL, true), I('baggy', 'Baggy jeans', 0x46688e, true), I('rips', 'Ripped jeans', 0x2a2d34, true), I('cargo', 'Cargos', OLIVE, true), I('track', 'Track pants', INK, true), I('sweats', 'Sweatpants', ASH, true), I('plaid', 'Plaid trousers', PINE, true), I('leather', 'Leathers', INK, true), I('moto', 'Moto pants', INK, true), I('shorts', 'Mesh shorts', RED, true), I('bare', 'Bare', INK, false, true)],
  feet: [I('boot', 'Moto boots', INK, true), I('low', 'Skate shoes', INK, true), I('high', 'High tops', RED, true), I('runner', 'Chunky runners', SNOW, true), I('work', 'Work boots', 0xb9813f, true), I('cowboy', 'Cowboy boots', BROWN), I('slides', 'Slides and socks', INK, true), I('bare', 'Bare', INK, false, true)],
  hands: [I('glove', 'Gloves', BONE), I('half', 'Fingerless', INK), I('bare', 'Bare', INK, false, true)],
  back: [I('none', 'None', INK, false, true), I('cape', 'Cape', INK, true), I('pack', 'Backpack', RUST, true), I('cell', 'Battery pack', GOLD), I('scarf', 'Scarf', RED, true), I('wings', 'Moth wings', 0x6d5a48), I('scythe', 'Scythe', 0x4a3524)],
};
/** Closed helmets are made to one size, and only these heads outside the human ones are that size. */
const LIDS = ['night', 'mx', 'hood'], ROUND = ['rattle', 'reaper', 'hay', 'mummy'];
/** What somebody can choose from in one slot. Nothing at all if the slot isn't theirs: hair on a pigeon, glasses on a moth. */
export function choices(who: string, s: Slot): Item[] {
  if (!W[who].human && (s === 'hair' || s === 'face' || s === 'beard')) return []; if (who === 'moth' && s === 'eyes') return [];
  return s === 'hat' && !W[who].human && !ROUND.includes(who) ? ITEMS.hat.filter((i) => !LIDS.includes(i.id)) : ITEMS[s];
}
/** What hides a piece from view: a closed helmet over the face, a zipped jacket over the shirt. */
export function hides(l: Look, s: Slot): Slot | null {
  if ((l.hat.id === 'night' || l.hat.id === 'mx') && (s === 'hair' || s === 'face' || s === 'beard' || s === 'eyes')) return 'hat';
  if (s === 'top' && ['puffer', 'track', 'robe'].includes(l.coat.id)) return 'coat'; if (s === 'beard' && (l.face.id === 'ski' || l.face.id === 'bandana')) return 'face'; return null;
}
export const item = (s: Slot, id: string) => ITEMS[s].find((i) => i.id === id) ?? ITEMS[s][0];

export interface Label { name: string; line: string; /** Main ink, second ink, accent. */ pal: [number, number, number] }
export const LABELS: Record<string, Label> = {
  '': { name: 'Plain', line: 'No label', pal: [BONE, INK, RED] },
  nox: { name: 'Nox & Thorn', line: 'Evening wear for things that sleep all day', pal: [0xd9d2c0, 0x1a0d12, 0x9c1420] },
  volt: { name: 'Maison Volt', line: 'Couture, 60 volts', pal: [0xe9c54a, 0x2c1a44, 0x58dccb] },
  harrow: { name: 'Harrow & Vane', line: 'Country cloth since last Tuesday', pal: [0xe9dfc2, 0x1b3a2f, 0xd08a1e] },
  crev: { name: 'Crevasse', line: 'Down jackets for very tall problems', pal: [0xe4f1ee, 0x12494f, 0xf2743a] },
  cinder: { name: 'Cinder Street', line: 'Sold pre-burnt', pal: [0xf08a24, 0x1a1412, 0xd8301a] },
  drain: { name: 'Drain', line: 'Spillway skate goods', pal: [0xb8f03a, 0x14181a, 0x7b4ae0] },
  kilo: { name: 'Kilowatt', line: 'Work gear, never worked in', pal: [0xff7a14, 0x14233f, 0xe8f04a] },
  carp: { name: 'Lucky Carp', line: 'Printed by the river', pal: [0xf2ead8, 0x1c4d78, 0xe2482a] },
  loop: { name: 'Loopout', line: 'The home team', pal: [0xece6d6, 0x15140f, 0xd23a1e] },
};

const W: Record<string, Who> = {
  vesper: { name: 'Vesper', line: 'Night shift, every night', human: true, flesh: 'skin', tints: from(1), wear: { hat: ['night', INK], hair: ['sweep', 0x17130f], face: ['smirk'], top: ['roll', INK], coat: ['puffer', 0x1b1b20], legs: ['moto', 0x26262d], feet: ['boot', 0x141417], hands: ['glove', BONE], back: ['cape', INK] } },
  dez: { name: 'Dez', line: 'Has never once worn a helmet', human: true, flesh: 'skin', tints: from(5), wear: { hair: ['locs', 0x17130f], face: ['grill'], eyes: ['shades', INK], top: ['tee', INK, 'nox'], coat: ['puffer', RED, 'crev'], legs: ['rips', 0x2a2d34, 'cinder'], feet: ['high', INK, 'nox'], hands: ['bare'] } },
  juno: { name: 'Juno', line: 'Two puffs, zero brakes', human: true, flesh: 'skin', tints: from(4), wear: { hat: ['phones', LIME], hair: ['puffs', 0x17130f], face: ['glam'], top: ['hoodie', PLUM, 'drain'], legs: ['cargo', OLIVE], feet: ['runner', SNOW, 'drain'], hands: ['half', INK] } },
  marisol: { name: 'Marisol', line: 'Actually works at the dam', human: true, flesh: 'skin', tints: from(3), wear: { hat: ['skid', 0xf2c21c, 'kilo'], hair: ['pony', 0x33231a], face: ['calm'], top: ['long', BONE, 'kilo'], coat: ['gilet', 0xff7a14, 'kilo'], legs: ['cargo', NAVY, 'kilo'], feet: ['work', 0xb9813f], hands: ['glove', TAN] } },
  kiko: { name: 'Kiko', line: 'Dressed for a much nicer place', human: true, flesh: 'skin', tints: from(2), wear: { hair: ['bowl', 0xe57fae], face: ['tongue'], eyes: ['hearts', ROSE], top: ['resort', 0x1c4d78, 'carp', true], legs: ['baggy', SNOW], feet: ['slides', SNOW, 'carp'], hands: ['bare'] } },
  walt: { name: 'Big Walt', line: 'Sold his truck for this', human: true, flesh: 'skin', tints: from(2), bulk: 1.12, wear: { hat: ['cowboy', TAN], hair: ['mullet', 0xb0521e], face: ['mean'], beard: ['full', 0xb0521e], top: ['shirt', RED, 'harrow', true], coat: ['denim', 0x3f6186], legs: ['baggy', 0x2f4a6a], feet: ['cowboy', BROWN], hands: ['bare'] } },
  nan: { name: 'Nan', line: '84. Double backflip', human: true, flesh: 'skin', tints: from(1), wear: { hair: ['bun', 0x98989a], face: ['grin'], eyes: ['round', GOLD], top: ['sweater', ROSE, 'harrow'], legs: ['track', NAVY, 'loop'], feet: ['runner', SNOW, 'volt'], hands: ['bare'], back: ['scarf', TEAL] } },
  abe: { name: 'Honest Abe', line: '16th president, first wheelie', human: true, flesh: 'skin', tints: from(2), wear: { hat: ['stove', INK], hair: ['sweep', 0x33231a], face: ['calm'], beard: ['chin', 0x33231a], top: ['shirt', SNOW], coat: ['suit', INK], legs: ['plaid', COAL], feet: ['boot', INK], hands: ['bare'] } },
  teach: { name: 'Blackbeard', line: 'Lit fuses in his beard, 1717', human: true, flesh: 'skin', tints: from(0), bulk: 1.08, wear: { hat: ['tri', INK], hair: ['long', 0x17130f], face: ['mean'], beard: ['long', 0x17130f], eyes: ['patch', INK], top: ['shirt', BONE], coat: ['trench', WINE], legs: ['leather', BROWN], feet: ['boot', 0x2a1a10], hands: ['half', BROWN] } },
  cleo: { name: 'Cleopatra', line: 'Last pharaoh, first in line', human: true, flesh: 'skin', tints: from(3), wear: { hat: ['band', 0xe2ac2c], hair: ['bowl', 0x17130f], face: ['glam'], top: ['jersey', SNOW, 'volt'], legs: ['leather', 0xb98a2a], feet: ['high', 0xe2ac2c, 'volt'], hands: ['glove', 0xe2ac2c], back: ['cape', 0x1b4f8f] } },
  rattle: { name: 'Rattle', line: 'All bones, no brakes', flesh: 'bone', tints: [0xe6dfca, 0xb9e0c2, 0xd8a24a, 0x2a2a30, 0xd9a5b8], bulk: 0.94, wear: { hat: ['capback', INK, 'loop'], top: ['tee', INK, 'cinder'], legs: ['shorts', COAL], feet: ['high', INK, 'cinder'], hands: ['bare'] } },
  merle: { name: 'Sasquatch', line: 'Blurry in every photo', flesh: 'fur', tints: [0x5b3a22, 0x7d4a24, 0x2e2520, 0x8d8a84, 0xa8703a], bulk: 1.2, wear: { hat: ['cap', RUST, 'loop'], top: ['bare'], coat: ['gilet', OLIVE, 'crev'], legs: ['bare'], feet: ['bare'], hands: ['bare'] } },
  yeti: { name: 'Yeti', line: 'Down from the snow line', flesh: 'fur', tints: [0xe4ebef, 0xbcd6e4, 0xd8d0c2, 0x8fb2c8], bulk: 1.18, wear: { top: ['bare'], legs: ['shorts', SKY, 'crev'], feet: ['bare'], hands: ['bare'], back: ['scarf', RED] } },
  reaper: { name: 'Grim Reaper', line: 'You were going to bail anyway', flesh: 'bone', tints: [0xd9d3c0, 0xb7c7b0, 0x8f8a80], bulk: 0.94, wear: { hat: ['hood', 0x141418], top: ['bare'], coat: ['robe', 0x141418], legs: ['stack', INK], feet: ['boot', INK], hands: ['bare'], back: ['scythe', 0x4a3524] } },
  moth: { name: 'Mothman', line: 'Likes lamps', flesh: 'fur', tints: [0x35302e, 0x57483a, 0x6b6a70, 0x4a2c30], bulk: 1.02, wear: { top: ['bare'], legs: ['stack', INK], feet: ['low', INK], hands: ['glove', COAL], back: ['wings', 0x6d5a48] } },
  hollow: { name: 'Headless Horseman', line: 'Traded the horse in', flesh: 'skin', tints: [0xe0691a, 0xd8d2c0, 0x7a9a3a, 0x8c2f1c], wear: { top: ['shirt', BONE], coat: ['suit', 0x2a1f2e], legs: ['leather', INK], feet: ['boot', INK], hands: ['glove', INK], back: ['cape', INK] } },
  hay: { name: 'Haywire', line: 'Outstanding in his field', flesh: 'husk', tints: [0xc6a368, 0xa98a5c, 0xb8b09a], bulk: 0.96, wear: { hat: ['straw', 0xd9b45c], top: ['shirt', 0x2f5a86, 'harrow', true], legs: ['rips', 0x46688e], feet: ['work', BROWN], hands: ['glove', TAN], back: ['scarf', RED] } },
  medusa: { name: 'Medusa', line: 'Do not make eye contact', flesh: 'smooth', tints: [0x7fa27a, 0xa9b89a, 0x4f8a86, 0xc7bfa8], wear: { eyes: ['shades', INK], top: ['jersey', SNOW, 'volt'], coat: ['none'], legs: ['leather', PINE], feet: ['high', GOLD, 'volt'], hands: ['bare'] } },
  mino: { name: 'Minotaur', line: 'Never found the exit', flesh: 'fur', tints: [0x4a2d1d, 0x241c1a, 0x8a5a34, 0xd8cfc0], bulk: 1.2, wear: { top: ['jersey', WINE, 'loop'], legs: ['cargo', INK], feet: ['bare'], hands: ['half', INK] } },
  anubis: { name: 'Anubis', line: 'Weighs hearts, checks tyre pressure', flesh: 'smooth', tints: [0x1c1b20, 0x3a2c22, 0x7a6a50], bulk: 1.05, wear: { top: ['bare'], coat: ['track', 0x1b4f8f, 'volt'], legs: ['plaid', SNOW], feet: ['low', 0xe2ac2c, 'volt'], hands: ['bare'] } },
  mummy: { name: 'Ramses', line: 'Well preserved', flesh: 'wrap', tints: [0xd8c9a2, 0xb5b0a2, 0xc0a47c, 0x9fb29a], wear: { top: ['tee', TEAL, 'carp'], legs: ['shorts', NAVY], feet: ['bare'], hands: ['bare'] } },
  monkey: { name: 'Monkey King', line: 'Born from a rock, still rolling', flesh: 'fur', tints: [0xb8742c, 0x8a5226, 0xd9b27a, 0x5a4a44], bulk: 1, wear: { hat: ['band', 0xe2ac2c], top: ['resort', RED, 'carp', true], legs: ['sweats', 0xd99c1f], feet: ['low', RED], hands: ['bare'], back: ['scarf', RED] } },
  grey: { name: 'The Grey', line: 'Here about the reservoir', flesh: 'smooth', tints: [0x9fa8a6, 0x86b08a, 0x8f9cc0, 0xd6d4cc], bulk: 0.86, wear: { top: ['tee', INK, 'drain'], coat: ['varsity', PINE, 'loop'], legs: ['baggy', 0x46688e], feet: ['runner', LIME, 'drain'], hands: ['bare'] } },
  breaker: { name: 'Breaker', line: 'Trips at 40 amps', flesh: 'steel', tints: [0x5d6b72, 0xc2a032, 0x3e5f86, 0x8a3a2c, 0xd5d6d2], bulk: 1.04, wear: { top: ['bare'], coat: ['none'], legs: ['cargo', 0x3a3d30, 'kilo'], feet: ['work', INK], hands: ['bare'], back: ['cell', GOLD] } },
  tube: { name: 'Static', line: 'Nothing good on', flesh: 'steel', tints: [0x6b4a2e, 0xd8cfb4, 0x3c3f46, 0xa5341f], wear: { top: ['sweater', GOLD, 'carp'], legs: ['plaid', BROWN], feet: ['low', BONE], hands: ['bare'] } },
  pylon: { name: 'Pylon', line: 'Do not park here', flesh: 'skin', tints: [0xf0571a, 0xe8d21c, 0x2b9c4c, 0xe57fae], wear: { top: ['long', INK, 'kilo'], coat: ['gilet', 0xe8f04a, 'kilo'], legs: ['track', INK, 'kilo'], feet: ['work', 0xb9813f], hands: ['glove', 0xf0571a] } },
  chum: { name: 'Chum', line: 'Smells one drop of ambition', flesh: 'smooth', tints: [0x6f8794, 0x3f5364, 0x9aa7a4, 0x4a6f8c], bulk: 1.12, wear: { top: ['tee', SNOW, 'crev'], legs: ['shorts', NAVY, 'carp'], feet: ['slides', INK, 'drain'], hands: ['bare'] } },
  dart: { name: 'Dart', line: 'Look, don’t lick', flesh: 'smooth', tints: [0x1f5fd0, 0xe8b81c, 0x3fae4a, 0xd8432a], bulk: 0.98, wear: { top: ['hoodie', 0xe8b81c, 'drain'], legs: ['baggy', INK], feet: ['high', SNOW], hands: ['bare'] } },
  coo: { name: 'Coo', line: 'Owns this dam', flesh: 'feather', tints: [0x7f8894, 0x4b4f59, 0xe8e6e0, 0xa8785a], wear: { hat: ['beanie', RUST, 'loop'], top: ['long', COAL], coat: ['bomber', OLIVE, 'nox'], legs: ['stack', INK], feet: ['runner', SNOW, 'loop'], hands: ['bare'] } },
  morel: { name: 'Morel', line: 'Came up after the rain', flesh: 'smooth', tints: [0xe2d3b2, 0xcbb491, 0xb8a5a8], bulk: 0.98, wear: { top: ['sweater', OLIVE], legs: ['baggy', TAN], feet: ['work', 0x7a4f2a], hands: ['half', BROWN] } },
  sal: { name: 'Saguaro Sal', line: 'Hugs are discouraged', flesh: 'smooth', tints: [0x4f8a4a, 0x7aa35a, 0x3a6a5c, 0xb08a4a], bulk: 1.08, wear: { top: ['resort', RUST, 'carp', true], legs: ['shorts', TAN], feet: ['cowboy', BROWN], hands: ['bare'] } },
  gill: { name: 'Gills', line: 'Grows back whatever falls off', flesh: 'smooth', tints: [0xf0b8bc, 0xd8d2cc, 0x4a4a52, 0xe8d08a], wear: { eyes: ['none'], top: ['tee', TEAL, 'drain', true], legs: ['sweats', ROSE], feet: ['runner', SNOW, 'volt'], hands: ['bare'], back: ['pack', PLUM, 'drain'] } },
  kiln: { name: 'Kiln', line: 'Runs hot', flesh: 'stone', tints: [0x2d2a2c, 0x54463e, 0x4a525a], bulk: 1.16, wear: { top: ['bare'], legs: ['leather', 0x2a1a14, 'cinder'], feet: ['work', INK], hands: ['bare'], back: ['none'] } },
};
export const WHO: Readonly<Record<string, Who>> = W;

const START: Record<Slot, string> = { hat: 'none', hair: 'fade', face: 'calm', beard: 'none', eyes: 'none', top: 'tee', coat: 'none', legs: 'baggy', feet: 'low', hands: 'bare', back: 'none' };
/** A character as they come. */
export function dress(who: string): Look {
  const w = W[who] ?? W.vesper, out = { who: W[who] ? who : 'vesper', skin: w.tints[0] } as Look;
  for (const s of SLOTS) { const [id = START[s], c, l = '', all = false] = w.wear[s] ?? []; out[s] = { id, c: c ?? item(s, id).c, l, all }; }
  return out;
}
const pickOf = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
/** Somebody new. Keeps `who` if given. */
export function shuffle(who = pickOf(Object.keys(W))): Look {
  const out = dress(who), labels = Object.keys(LABELS), hair = pickOf(HAIRS); out.skin = pickOf(W[who].tints);
  const odds: Partial<Record<Slot, number>> = { hat: 0.55, eyes: 0.35, coat: 0.6, back: 0.3, beard: 0.35 };
  for (const s of SLOTS) {
    let list = choices(who, s).filter((i) => i.id !== 'bare' || W[who].flesh !== 'skin' || s === 'hands'); if (!list.length) continue; if (odds[s] !== undefined && Math.random() > odds[s]!) list = list.slice(0, 1);
    const i = pickOf(list), c = s === 'hair' || s === 'beard' ? hair : Math.random() < 0.35 ? i.c : pickOf(COLOURS); out[s] = { id: i.id, c: i.own ? i.c : c, l: i.l && Math.random() < 0.7 ? pickOf(labels) : '', all: Math.random() < 0.25 };
  }
  return out;
}
/** Read a saved look back, ignoring anything that no longer exists. */
export function mend(raw: unknown): Look {
  const r = raw as Partial<Look> | null, out = dress(typeof r?.who === 'string' ? r.who : 'vesper'); if (!r) return out;
  if (Number.isInteger(r.skin)) out.skin = r.skin!;
  for (const s of SLOTS) { const p = r[s]; if (!p || !choices(out.who, s).some((i) => i.id === p.id)) continue; out[s] = { id: p.id, c: Number.isInteger(p.c) ? p.c & 0xffffff : item(s, p.id).c, l: LABELS[p.l] ? p.l : '', all: !!p.all }; }
  return out;
}
export const same = (a: Look, b: Look) => a.who === b.who && a.skin === b.skin && SLOTS.every((s) => a[s].id === b[s].id && a[s].c === b[s].c && a[s].l === b[s].l && a[s].all === b[s].all);
