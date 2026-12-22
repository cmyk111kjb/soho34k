/** Everything drawn over the game: score, combo, balance arc, dash, shouts, lessons and menus. */
import { clamp, damp } from '../core/math';
import type { Goal, Session } from '../game/session';
import type { Ev, Sim } from '../game/sim';
import { isWalk } from '../game/tricks';
import { canFull, isFull, onFull } from './full';
import type { Input } from './input';
import { drawLogo } from './logo';
import './style.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', to?: Element) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; to?.append(e); return e; };
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!);
/** Restart a CSS animation. */
const again = (e: Element, c: string) => { e.classList.remove(c); void (e as HTMLElement).offsetWidth; e.classList.add(c); };

const K = (s: string) => s.split(' ').map((k) => `<kbd>${k}</kbd>`).join(' ');
/** Button names per device. */
const NAMES = {
  keys: { thr: K('W'), bal: `${K('W')} / ${K('S')}`, hop: K('Space'), wheelie: K('Shift'), flick: K('Z'), style: K('X'), grind: K('F'), vamp: K('V'), turn: K('C'), whip: K('R'), back: K('Q'), front: K('E') },
  pad: { thr: K('RT'), bal: `${K('RT')} / ${K('LT')}`, hop: K('A'), wheelie: K('LB'), flick: K('X'), style: K('B'), grind: K('Y'), vamp: K('RB'), turn: 'right stick right', whip: 'right stick left', back: 'right stick down', front: 'right stick up' },
  touch: { thr: K('GO'), bal: `${K('GO')} / ${K('STOP')}`, hop: K('HOP'), wheelie: K('WHEELIE'), flick: K('FLICK'), style: K('STYLE'), grind: K('GRIND'), vamp: K('VAMP'), turn: K('TURN'), whip: K('WHIP'), back: K('FLIP'), front: `${K('FLIP')} with your thumb pushed up` },
};
type N = (typeof NAMES)['keys'];
const LESSONS: { id: string; head: string; text: (n: N) => string }[] = [
  { id: 'ride', head: 'Get moving', text: (n) => `Hold ${n.thr} for throttle. Drop down the spillway.` },
  { id: 'hop', head: 'Hop', text: (n) => `Hold ${n.hop} to crouch, let go to jump. Longer hold, higher hop.` },
  { id: 'flip', head: 'Flip it', text: (n) => `${n.back} backflips, ${n.front} frontflips. Works off flat ground and off any ramp.` },
  { id: 'air', head: 'Air tricks', text: (n) => `In the air: ${n.flick} spins the bars, ${n.whip} whips the tail, ${n.style} throws a shape. Add a direction for a different move, and let go before you land.` },
  { id: 'wheelie', head: 'Wheelie', text: (n) => `Hold ${n.wheelie}. Tap ${n.bal} to keep the needle in the middle for 3 seconds.` },
  { id: 'vamp', head: 'Vamp walk', text: (n) => `Hold ${n.vamp}. You stand up between the bars and the seat and the bike swings back and forth under your feet. Let go to ride on.` },
  { id: 'fakie', head: 'Go backwards', text: (n) => `Tap ${n.turn} while you roll to spin round. Hops, ramps, grinds and landings all work backwards, for more points.` },
  { id: 'grind', head: 'Grind', text: (n) => `Hop at a rail or the lip of a ramp and hold ${n.grind}. Steer to stay on.` },
  { id: 'combo', head: 'Link it up', text: (n) => `Hold ${n.wheelie} as you land to wheelie out of it. The combo keeps growing until you put the front wheel down.` },
];

export interface Item { label: string | (() => string); note?: string; go: () => void }
const text = (i: Item) => (typeof i.label === 'string' ? i.label : i.label());

export class Hud {
  readonly root = el('div'); private play = el('div', '', '', this.root);
  private score: HTMLElement; private scoreN: HTMLElement; private best: HTMLElement; private clock: HTMLElement; private goals: HTMLElement; private goalEls: HTMLElement[] = [];
  private combo: HTMLElement; private val: HTMLElement; private mult: HTMLElement; private str: HTMLElement; private ghosts: HTMLElement[] = [];
  private bal: SVGSVGElement; private needle: SVGGElement; private arc: SVGGElement; private balT: SVGTextElement;
  private mph: HTMLElement; private juice: HTMLElement; private segs: HTMLElement[] = [];
  private shout: HTMLElement; private slam: HTMLElement; private note: HTMLElement; private learn: HTMLElement;
  private shown = 0; private lastMult = 0; private lastStr = ''; private cache = new Map<string, string>(); private lesson = 0; private lessonT = 0; private lessonOk = 0; private wheelT = 0; private learned = new Set<string>(); private flipped = false; private backT = 0; private queue: [string, string][] = []; private shoutT = 0; private goalT = 0;
  private menu: HTMLElement | null = null; private items: Item[] = []; private sel = 0; private btns: HTMLElement[] = [];

  constructor(private input: Input) {
    this.root.id = 'ui'; document.body.append(this.root); const p = this.play;
    this.score = el('div', 'score', '<b class="num">0</b><span class="lab"><span></span></span>', p); this.scoreN = this.score.querySelector('b')!; this.best = this.score.querySelector('.lab span')!;
    this.clock = el('div', 'clock num', '', p); this.goals = el('div', 'goals', '', p);
    this.combo = el('div', 'combo hide', '<div class="val num"><span></span><em></em></div><div class="str"></div>', p); this.val = this.combo.querySelector('.val span')!; this.mult = this.combo.querySelector('em')!; this.str = this.combo.querySelector('.str')!;
    const A = (a: number, r: number) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`, R = 92, seg = (a: number, b: number, c: string, w = 13) => `<path d="M${A(a, R)}A${R} ${R} 0 0 1 ${A(b, R)}" fill="none" stroke="${c}" stroke-width="${w}"/>`, D = Math.PI / 180;
    p.insertAdjacentHTML('beforeend', `<svg class="bal hide" viewBox="-105 -105 210 210"><g class="arc">${seg(-53 * D, 53 * D, '#15140f', 21)}${seg(-50 * D, -30 * D, '#d23a1e')}${seg(-30 * D, -13 * D, '#f0b429')}${seg(-13 * D, 13 * D, '#ece6d6')}${seg(13 * D, 30 * D, '#f0b429')}${seg(30 * D, 50 * D, '#d23a1e')}<g class="needle"><path d="M74 0L98 -8.5L98 8.5Z" fill="#fff" stroke="#15140f" stroke-width="3.5" stroke-linejoin="round"/></g></g><text class="t" x="112" y="6" font-size="24"></text></svg>`);
    this.bal = p.querySelector('.bal')!; this.needle = p.querySelector('.needle')!; this.arc = p.querySelector('.arc')!; this.balT = p.querySelector('.t')!;
    const dash = el('div', 'dash', '', p); this.juice = el('div', 'juice', '<i></i>'.repeat(8), dash); this.segs = [...this.juice.children] as HTMLElement[]; this.mph = el('div', 'mph num', '0', dash); el('div', 'lab', 'mph', dash);
    this.shout = el('div', 'shout', '<div class="tape"></div><div class="in"><div class="num"></div><div class="lab"></div></div>', p); this.slam = el('div', 'slam num', '', p); this.note = el('div', 'note num', '', p); this.learn = el('div', 'learn hide', '', p);
    p.classList.add('hide');
    if (canFull() !== 'no') { const f = el('button', 'fs', '<svg viewBox="0 0 24 24"><path class="o" d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/><path class="i" d="M9 3v6H3M21 9h-6V3M15 21v-6h6M3 15h6v6"/></svg>', this.root); f.title = 'Full screen (O)'; f.setAttribute('aria-label', 'Full screen'); f.tabIndex = -1; f.addEventListener('click', (e) => { e.stopPropagation(); f.blur(); this.input.onAct('full'); }); onFull(() => { this.root.classList.toggle('full', isFull()); this.relabel(); }); }
  }
  private set(e: Element, k: string, v: string) { const id = k; if (this.cache.get(id) === v) return false; this.cache.set(id, v); e.textContent = v; return true; }

  begin(s: Session) {
    this.play.classList.remove('hide'); this.shown = 0; this.lastStr = ''; this.lastMult = 0; this.combo.className = 'combo hide'; this.ghosts.forEach((g) => g.remove()); this.ghosts = []; this.queue = []; this.shoutT = 0; for (const e of [this.shout, this.slam, this.note]) e.classList.remove('on'); this.goalT = 9;
    this.clock.classList.toggle('hide', s.kind !== 'run'); this.goals.innerHTML = ''; this.goalEls = s.goals.map((g) => el('div', '', `${esc(g.text)}<i></i>`, this.goals)); this.goals.classList.remove('hide'); this.learned = new Set(s.rec.learned ? LESSONS.map((l) => l.id) : []); this.lesson = s.rec.learned ? LESSONS.length : 0; this.lessonOk = 0; this.showLesson();
  }
  hide() { this.play.classList.add('hide'); }

  frame(s: Sim, ses: Session, at: { x: number; y: number; k: number }, dt: number) {
    // ---- score counts up
    this.shown = Math.abs(s.score - this.shown) < 2 ? s.score : damp(this.shown, s.score, 9, dt); this.set(this.scoreN, 'score', fmt(this.shown)); this.set(this.best, 'best', `Best combo ${fmt(ses.rec.combo)}`);
    if (ses.kind === 'run') { const t = Math.ceil(ses.left), low = t <= 10; this.set(this.clock, 'clock', ses.left <= 0 ? 'LAST COMBO' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); this.clock.classList.toggle('low', low); }
    // ---- goals: shown at the start and whenever one moves on
    this.goalT -= dt; const open = this.goalT > 0 || Math.abs(s.speed) < 0.5; this.goals.style.opacity = open ? '1' : '0'; ses.goals.forEach((g, i) => { const e = this.goalEls[i]; if (!e) return; if (g.done) e.className = 'done'; const w = g.done ? 0 : g.at ?? 0; const v = `scaleX(${w.toFixed(3)})`; if (this.cache.get(`g${i}`) !== v) { this.cache.set(`g${i}`, v); (e.firstElementChild as HTMLElement).style.transform = v; } });
    // ---- combo
    const c = s.combo;
    if (c.active) {
      this.combo.classList.remove('hide'); this.set(this.val, 'val', fmt(c.base)); if (this.set(this.mult, 'mult', `× ${c.mult}`) && c.mult > this.lastMult) again(this.mult, 'pop'); this.lastMult = c.mult;
      const L = c.links, from = Math.max(0, L.length - 9), h = (from ? '…<s>+</s>' : '') + L.slice(from).map((l) => `<b${l.gap ? ' class="gap"' : ''}>${esc(l.name)}${l.n > 1 ? ` ×${l.n}` : ''}</b>`).join('<s>+</s>'); if (h !== this.lastStr) { this.lastStr = h; this.str.innerHTML = h; }
    } else if (this.lastMult) { this.lastMult = 0; this.combo.classList.add('hide'); this.lastStr = ''; }
    // ---- balance arc hugs the rider
    const b = s.bal && !s.bal.end ? s.bal : null, g = s.grind, on = !!(b || g); this.bal.classList.toggle('hide', !on);
    if (on) {
      const a = clamp(b ? b.a : g!.b, -1, 1), rot = b ? 0 : -90, flip = b ? -1 : 1, left = b && this.root.classList.contains('touching') && innerWidth > innerHeight; // sideways, the buttons need the right-hand side
      this.bal.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) scale(${at.k.toFixed(3)})`; this.arc.setAttribute('transform', left ? 'scale(-1 1)' : `rotate(${rot})`); this.needle.setAttribute('transform', `rotate(${(a * 48 * flip).toFixed(2)})`);
      this.set(this.balT, 'balt', b ? `${Math.floor(b.dist)} m` : ''); this.balT.setAttribute('x', left ? '-112' : '112'); this.balT.setAttribute('text-anchor', left ? 'end' : 'start');
    }
    // ---- dash
    this.set(this.mph, 'mph', String(Math.round(Math.abs(s.mode === 'air' || s.mode === 'vert' ? s.vel.length() : s.speed) * 2.237))); const lit = Math.ceil(s.charge * 8 - 0.05); this.segs.forEach((e, i) => e.classList.toggle('on', i < lit)); this.juice.classList.toggle('hot', s.boosting); this.juice.classList.toggle('full', s.charge > 0.99);
    // ---- queued banners
    this.shoutT -= dt; if (this.shoutT <= 0 && this.queue.length) { const [a, t] = this.queue.shift()!; this.shout.querySelector('.num')!.textContent = a; this.shout.querySelector('.lab')!.textContent = t; again(this.shout, 'on'); this.shoutT = 2.2; }
    this.lessons(s, ses, dt);
  }
  private say(a: string, b: string) { this.queue.push([a, b]); if (this.queue.length > 4) this.queue.shift(); }
  goal(g: Goal) { this.say('Goal complete', g.text); this.goalT = 5; }
  tell(t: string) { this.note.textContent = t; again(this.note, 'on'); }

  event(e: Ev, s: Sim) {
    if (e.k === 'bank' || e.k === 'drop') { // leave a copy behind to fly off or fall
      const g = this.combo.cloneNode(true) as HTMLElement; g.className = `combo ${e.k === 'bank' ? 'bank' : 'lost'}`; this.play.append(g); this.ghosts.push(g); g.addEventListener('animationend', () => { g.remove(); this.ghosts = this.ghosts.filter((x) => x !== g); });
      if (e.k === 'bank') { g.querySelector('.val')!.textContent = `+${fmt(e.total)}`; if (e.total > 4000) again(this.scoreN, 'pop'); if (e.total >= 100000) this.tell('Unholy'); else if (e.total >= 50000) this.tell('Filthy'); else if (e.total >= 20000) this.tell('Nasty'); }
      this.combo.classList.add('hide'); this.lastMult = 0; this.lastStr = '';
    }
    if (e.k === 'bail') { this.slam.textContent = e.why; this.slam.style.fontSize = e.why.length > 17 ? '5.2em' : ''; again(this.slam, 'on'); }
    if (e.k === 'gap') this.say(e.name, `${e.first ? 'New gap' : 'Gap'}  +${fmt(e.pts)}  ·  ${s.gapsHit.size} of ${s.level.gaps.length}`);
    if (e.k === 'cell') this.say(e.left ? `Battery cell ${s.cells.length - e.left} of ${s.cells.length}` : 'All cells found', 'Boost refilled');
    if (e.k === 'gap' || e.k === 'cell') this.goalT = 4;
    // ---- lessons are ticked off by doing them
    if (e.k === 'hop') this.pass('hop'); if (e.k === 'grind') this.pass('grind'); if (e.k === 'trick' && /flip$/i.test(e.name) && !/Kick/.test(e.name)) this.flipped = true; if (e.k === 'bail') this.flipped = false; if (e.k === 'land') { if (this.flipped) this.pass('flip'); else if (s.air.tricks > 0) this.pass('air'); this.flipped = false; } if (e.k === 'bank' && e.mult >= 3) this.pass('combo');
  }
  /** Doing something early counts too; it just won't be asked for later. */
  private pass(id: string) { if (this.learned.has(id)) return; this.learned.add(id); if (LESSONS[this.lesson]?.id === id) { this.lessonOk = 1.1; this.learn.classList.add('done'); } }
  private showLesson() { const l = LESSONS[this.lesson]; this.learn.classList.toggle('hide', !l); this.learn.classList.remove('done'); this.lessonT = 0; this.wheelT = 0; if (l) this.learn.innerHTML = `<b>${l.head}</b>${l.text(NAMES[this.input.device])}`; }
  private lessons(s: Sim, ses: Session, dt: number) {
    const l = LESSONS[this.lesson]; if (!l) return; this.lessonT += dt;
    if (this.lessonOk > 0) { this.lessonOk -= dt; if (this.lessonOk <= 0) { this.lessonOk = 0; while (this.lesson < LESSONS.length && this.learned.has(LESSONS[this.lesson].id)) this.lesson++; if (this.lesson >= LESSONS.length) { ses.rec.learned = true; ses.save(); } this.showLesson(); } return; }
    if (Math.abs(s.speed) > 9) this.pass('ride'); this.backT = s.fakie && Math.abs(s.speed) > 3 ? this.backT + dt : 0; if (this.backT > 1.2) this.pass('fakie'); if (s.bal?.kind === 'wheelie' && !s.bal.end && s.bal.t > 3) this.pass('wheelie');
    const id = s.trick?.def.id; this.wheelT = isWalk(id) ? this.wheelT + dt : 0; if (this.wheelT > 1.6) this.pass('vamp');
    const dev = this.input.device; if (this.cache.get('dev') !== dev) { this.cache.set('dev', dev); this.learn.innerHTML = `<b>${l.head}</b>${l.text(NAMES[dev])}`; }
  }

  // ---------------------------------------------------------------------------------------------- menus
  open(items: Item[], o: { html?: string; logo?: boolean; dim?: boolean; fine?: string }) {
    this.close(); this.root.classList.add('inmenu'); const m = el('div', `menu${o.dim ? ' dim' : ''}`); if (o.logo) { const c = document.createElement('canvas'); drawLogo(c); m.append(c); } if (o.html) m.insertAdjacentHTML('beforeend', o.html);
    const nav = el('nav', '', '', m); this.items = items; this.sel = 0; this.btns = items.map((it, i) => { const b = el('button', '', `<span>${esc(text(it))}</span>${it.note ? `<small>${esc(it.note)}</small>` : ''}`, nav); b.addEventListener('pointerenter', () => this.pick(i)); b.addEventListener('click', (e) => { e.stopPropagation(); it.go(); }); return b; });
    if (o.fine) el('p', 'fine', o.fine, m); this.root.append(m); this.menu = m; this.pick(0);
  }
  relabel() { this.btns.forEach((b, i) => { const s = b.querySelector('span'); if (s && this.items[i]) s.textContent = text(this.items[i]); }); }
  close() { this.menu?.remove(); this.menu = null; this.root.classList.remove('inmenu'); }
  get inMenu() { return !!this.menu; }
  private pick(i: number) { this.sel = (i + this.items.length) % this.items.length; this.btns.forEach((b, k) => b.classList.toggle('sel', k === this.sel)); }
  nav(d: number) { this.pick(this.sel + d); }
  choose() { this.items[this.sel]?.go(); }
  /** Leave a page that has somewhere to go back to. False if this one hasn't. */
  back() { const i = this.items.find((q) => q.label === 'Back'); i?.go(); return !!i; }

  static controls(on: 'keys' | 'pad' | 'touch' = 'keys') {
    const row = (k: string, t: string) => `<dt>${k}</dt><dd>${t}</dd>`;
    if (on === 'touch') return `<h2>Controls</h2><div class="cols"><div><h3>Riding</h3><dl>${row('Left thumb', 'Steer. In the air, spin. It also picks the trick: push it up, down or to a side')}${row('<kbd>Go</kbd> <kbd>Stop</kbd>', 'Throttle, brake. Hold Stop to back up')}${row('<kbd>Hop</kbd>', 'Hold and let go. Pumps you up ramps')}${row('<kbd>Turn</kbd>', 'Turn round and roll backwards')}${row('<kbd>Boost</kbd>', 'Combos refill the battery')}</dl></div>
      <div><h3>In the air</h3><dl>${row('<kbd>Flip</kbd>', 'Backflip. Thumb up, frontflip. To a side, cork')}${row('<kbd>Whip</kbd>', 'Tailwhip')}${row('<kbd>Flick</kbd>', 'Barspin, kickflip (left), shuvit (right), decade (up), X-up (down)')}${row('<kbd>Style</kbd>', 'No hander, can-can (left), tabletop (right), superman (up), nothing (down)')}${row('<kbd>Turn</kbd>', 'Heel clicker, nac-nac (left), whip it (right), kiss of death (up), lazy boy (down)')}${row('<kbd>Vamp</kbd>', 'Vamp air')}</dl></div>
      <div><h3>Wheelies and grinds</h3><dl>${row('<kbd>Wheelie</kbd>', 'Hold it. Go lifts, Stop drops')}${row('<kbd>Vamp</kbd>', 'Vamp walk. Thumb up, strut. Thumb down, moonwalk')}${row('<kbd>Turn</kbd>', 'In a wheelie, half cab')}${row('<kbd>Stop</kbd> + <kbd>Wheelie</kbd>', 'Stoppie')}${row('<kbd>Grind</kbd>', 'Hold near a rail or lip. Turn swaps ends')}</dl></div></div>`;
    return `<h2>Controls</h2><div class="cols"><div><h3>Riding</h3><dl>${row(K('W S'), 'Throttle, brake. Hold the brake to back up')}${row(K('A D'), 'Steer. In the air, spin')}${row(K('Space'), 'Hold and let go to hop. Pumps you up ramps')}${row(K('C'), 'Turn round and roll backwards')}${row(`${K('S')} in the air`, 'Off a ramp: come back in tail first')}${row(K('G'), 'Boost. Combos refill the battery')}${row(`${K('S')} + steer`, 'Slide')}</dl></div>
      <div><h3>In the air</h3><dl>${row(K('Q'), 'Backflip. With left or right, cork')}${row(K('E'), 'Frontflip')}${row(K('R'), 'Tailwhip')}${row(K('Z'), 'Barspin, kickflip (left), shuvit (right), decade (up), X-up (down)')}${row(K('X'), 'No hander, can-can (left), tabletop (right), superman (up), nothing (down)')}${row(K('C'), 'Heel clicker, nac-nac (left), whip it (right), kiss of death (up), lazy boy (down)')}${row(K('V'), 'Vamp air')}${row('Tap again', 'Doubles and triples')}</dl></div>
      <div><h3>Wheelies and grinds</h3><dl>${row(K('Shift'), `Hold to wheelie. ${K('W')} lifts, ${K('S')} drops`)}${row(K('V'), 'Vamp walk. With up, strut. With down, moonwalk')}${row(K('C'), 'In a wheelie, half cab')}${row(K('Z'), 'In a wheelie, bar twist and more')}${row(K('X'), 'In a wheelie, no hands and more')}${row(`${K('S')} + ${K('Shift')}`, 'Stoppie')}${row(K('F'), `Hold near a rail or lip to grind. ${K('C')} swaps ends`)}</dl></div>
      <div><h3>Everything else</h3><dl>${row(K('O'), 'Full screen')}${row(K('T'), 'Back to the last safe spot')}${row(`${K('M')} ${K('Esc')}`, 'Music, pause')}${row('Right hand', `${K('J K L I U')} also do flick, style, grind, vamp, boost`)}${row('Gamepad', 'RT, LT, stick. A hop, X flick, B style, Y grind, LB wheelie, RB vamp, L3 boost. Right stick: down backflip, up frontflip, left tailwhip, right turn')}</dl></div></div>`;
  }
}
export { fmt };
