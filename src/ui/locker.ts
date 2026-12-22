/**
 * The locker: who rides, what they wear and what they ride. Everything changes on the rider standing there while you pick.
 *
 * It is a stack of rows. Up and down move between them, left and right change what is in them; a mouse or a finger can go
 * straight to anything. Rows that belong to one piece of clothing fold out while you are on it.
 */
import { css } from '../core/color';
import { BIKES, MODELS, paintOf, ride, type Ride } from '../actors/garage';
import { COLOURS, HAIRS, LABELS, WHO, choices, dress, hides, item, shuffle, type Look, type Piece, type Slot } from '../actors/look';
import bikes from './bikes.webp';
import faces from './faces.webp';
import type { Act } from './input';

/** What the camera should be looking at. */
export type View = 'rider' | 'head' | 'body' | 'legs' | 'feet' | 'back' | 'bike';
export interface Host { look: Look; ride: Ride; wear(l: Look): void; mount(r: Ride): void; view(v: View): void; spin(d: number): void; zoom(d: number): void; done(): void; click(): void }

interface Row {
  el: HTMLElement; view?: View;
  /** Left and right. */
  turn?: (d: 1 | -1) => void;
  /** Up and down inside the row: false when there's nowhere left to go in it. */
  climb?: (d: 1 | -1) => boolean;
  go?: () => void; draw?: () => void; when?: () => boolean; hint?: () => string;
  /** The piece of clothing it folds out with. */
  slot?: Slot;
}
const TABS = ['Rider', 'Head', 'Clothes', 'Bike'] as const;
const HEAD: Slot[] = ['hat', 'hair', 'face', 'beard', 'eyes'], BODY: Slot[] = ['top', 'coat', 'legs', 'feet', 'hands', 'back'];
const NAME: Record<Slot, string> = { hat: 'Hat', hair: 'Hair', face: 'Face', beard: 'Beard', eyes: 'Glasses', top: 'Shirt', coat: 'Jacket', legs: 'Pants', feet: 'Shoes', hands: 'Gloves', back: 'On the back' };
const LOOKAT: Record<Slot, View> = { hat: 'head', hair: 'head', face: 'head', beard: 'head', eyes: 'head', top: 'body', coat: 'body', legs: 'legs', feet: 'feet', hands: 'body', back: 'back' };
const HIDE = { skin: 'Skin', bone: 'Bone', fur: 'Fur', steel: 'Paint', wrap: 'Wrapping', smooth: 'Skin', husk: 'Sacking', feather: 'Feathers', stone: 'Stone' } as const;
/** Faces with something on them that has a colour of its own. */
const PAINTED = ['stripe', 'ski', 'bandana'];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, to?: HTMLElement, text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; to?.append(e); return e; };
const copy = (l: Look): Look => structuredClone(l);

export class Locker {
  readonly root = el('div', 'locker'); private panel = el('div', 'panel', this.root); private bar = el('div', 'tabs', this.panel); private page = el('div', 'page', this.panel); private hint = el('p', 'hint', this.panel); private foot = el('div', 'foot', this.panel);
  private rows: Row[] = []; private at = 1; private tab = 0; private tabs: HTMLElement[] = []; private last = 0;
  /** Colours and labels somebody has chosen stay with the slot while they go through what else there is. */
  private dyed: Partial<Record<Slot, number>> = {}; private sewn: Partial<Record<Slot, [string, boolean]>> = {};

  constructor(to: HTMLElement, private h: Host) {
    TABS.forEach((t, i) => { const b = el('button', '', this.bar, t); b.addEventListener('click', (e) => { e.stopPropagation(); this.show(i); }); this.tabs.push(b); });
    this.press(this.foot, 'Done', () => h.done()); this.press(this.foot, 'Surprise me', () => this.random()); this.press(this.foot, 'Reset', () => this.plain());
    // drag the rider round
    let x = 0, id = -1; this.root.addEventListener('pointerdown', (e) => { if (e.target !== this.root) return; x = e.clientX; id = e.pointerId; this.root.setPointerCapture(id); this.root.classList.add('held'); });
    this.root.addEventListener('pointermove', (e) => { if (e.pointerId === id) { h.spin((e.clientX - x) / 190); x = e.clientX; } }); for (const k of ['pointerup', 'pointercancel'] as const) this.root.addEventListener(k, (e) => { if (e.pointerId === id) { id = -1; this.root.classList.remove('held'); } });
    this.root.addEventListener('wheel', (e) => { if (e.target === this.root) h.zoom(Math.sign(e.deltaY)); }, { passive: true });
    to.append(this.root); this.show(0);
  }
  private press(to: HTMLElement, text: string, go: () => void) { const b = el('button', '', to, text); b.addEventListener('click', (e) => { e.stopPropagation(); go(); }); return b; }
  close() { this.root.remove(); }

  // ------------------------------------------------------------------ moving about
  act(a: Act, held = false) {
    const t = performance.now(); if (held && t - this.last < 120) return; this.last = t; const r = this.rows[this.at];
    if (a === 'thr' || a === 'brk') { const d = a === 'thr' ? -1 : 1; if (!r.climb?.(d)) this.step(d); this.h.click(); }
    else if (a === 'left' || a === 'right') { r.turn?.(a === 'left' ? -1 : 1); this.h.click(); }
    else if (held) return; else if (a === 'bflip' || a === 'fflip') { this.show((this.tab + (a === 'fflip' ? 1 : TABS.length - 1)) % TABS.length); this.h.click(); }
    else if (a === 'hop' || a === 'ok') { if (r.go) r.go(); else r.turn?.(1); this.h.click(); } else if (a === 'pause' || a === 'back') this.h.done();
  }
  private seen(r: Row) { return (!r.when || r.when()) && (!r.slot || r.el.classList.contains('head') || r.slot === this.rows[this.at]?.slot); }
  private step(d: 1 | -1) { const n = this.rows.length; let i = this.at; do i = (i + d + n) % n; while (!this.seen(this.rows[i])); this.focus(i); }
  private focus(i: number) { this.at = i; const v = this.rows[i].view; if (v) this.h.view(v); this.draw(); this.rows[i].el.scrollIntoView({ block: 'nearest' }); }
  private draw() { this.rows.forEach((r, i) => { r.draw?.(); r.el.classList.toggle('sel', i === this.at); r.el.classList.toggle('gone', !this.seen(r)); }); this.hint.textContent = this.rows[this.at].hint?.() ?? ''; }

  show(tab: number) {
    const kept = this.at === 0 && this.rows.length; this.tab = tab; this.page.textContent = ''; this.page.scrollTop = 0; this.tabs.forEach((b, i) => b.classList.toggle('on', i === tab));
    this.rows = [{ el: this.bar, turn: (d) => this.show((this.tab + d + TABS.length) % TABS.length), go: () => this.step(1) }]; [this.riders, this.head, this.clothes, this.bikes][tab].call(this);
    let k = 0; const B = [...this.foot.children] as HTMLButtonElement[], mark = () => B.forEach((b, i) => b.classList.toggle('sel', i === k)); this.rows.push({ el: this.foot, turn: (d) => { k = (k + d + B.length) % B.length; mark(); }, go: () => B[k].click() }); mark();
    this.h.view((['rider', 'head', 'rider', 'bike'] as const)[tab]); this.at = kept ? 0 : 1; if (!kept) while (!this.seen(this.rows[this.at])) this.at++; this.draw();
  }

  // ------------------------------------------------------------------ kinds of row
  private add(r: Row) { this.rows.push(r); this.page.append(r.el); return r; }
  private choose(r: Row, f: () => void) { const i = this.rows.indexOf(r); this.at = i; if (r.view) this.h.view(r.view); f(); this.draw(); this.h.click(); }
  /** Pictures to pick from. */
  private grid(cls: string, sheet: string, cols: number, names: string[], get: () => number, set: (i: number) => void, view: View, hint: () => string) {
    const box = el('div', `grid ${cls}`), rows = Math.ceil(names.length / cols), b = names.map((n, i) => { const t = el('button', '', box); t.title = n; t.setAttribute('aria-label', n); const p = el('i', '', t); p.style.backgroundImage = `url(${sheet})`; p.style.backgroundSize = `${cols * 100}% ${rows * 100}%`; p.style.backgroundPosition = `${((i % cols) / (cols - 1)) * 100}% ${(Math.floor(i / cols) / (rows - 1)) * 100}%`; t.addEventListener('click', (e) => { e.stopPropagation(); this.choose(r, () => set(i)); }); return t; });
    const go = (i: number) => { set(i); this.draw(); b[i].scrollIntoView({ block: 'nearest' }); };
    const r = this.add({ el: box, view, hint, turn: (d) => go((get() + d + names.length) % names.length), climb: (d) => { const i = get(), x = b[i].offsetLeft, y = b[i].offsetTop; let to = -1, best = 1e9; b.forEach((e, k) => { const dy = (e.offsetTop - y) * d, c = Math.abs(e.offsetLeft - x); if (dy > 2 && dy * 4 + c < best) { best = dy * 4 + c; to = k; } }); if (to < 0) return false; go(to); return true; }, go: () => this.step(1), draw: () => { const i = get(); b.forEach((e, k) => e.classList.toggle('on', k === i)); } }); return r;
  }
  /** A name with an arrow on either side. */
  private pick(cls: string, name: string, value: () => string, turn: (d: 1 | -1) => void, o: Partial<Row> & { dot?: () => number | null } = {}) {
    const box = el('div', `row pick ${cls}`); el('span', 'k', box, name); const L = el('button', 'ar', box, '‹'), v = el('span', 'v', box), R = el('button', 'ar', box, '›'), dot = o.dot && el('i', 'dot', box); L.tabIndex = R.tabIndex = -1;
    const r = this.add({ el: box, turn, ...o, draw: () => { v.textContent = value(); const c = o.dot?.(); if (dot) { dot.style.background = c === null || c === undefined ? 'none' : css(c); } } });
    for (const [b, d] of [[L, -1], [R, 1]] as const) b.addEventListener('click', (e) => { e.stopPropagation(); this.choose(r, () => turn(d)); }); box.addEventListener('click', () => this.choose(r, () => {})); return r;
  }
  /** Colours to pick from. A folded one shows only what is picked until you are on it. */
  private swatches(cls: string, name: string, list: () => number[], get: () => number, set: (c: number) => void, o: Partial<Row> = {}) {
    const box = el('div', `row dye ${cls}`); el('span', 'k', box, name); const wrap = el('div', 'sw', box), dot = cls === 'fold' ? el('i', 'dot', box) : null; let was = ''; if (dot) box.addEventListener('click', () => this.choose(r, () => {}));
    const r = this.add({ el: box, ...o, turn: (d) => { const l = list(), i = l.indexOf(get()); set(l[(i + d + l.length) % l.length]); this.draw(); }, draw: () => {
      const l = list(), key = l.join(); if (key !== was) { was = key; wrap.textContent = ''; for (const c of l) { const b = el('button', '', wrap); b.tabIndex = -1; b.style.background = css(c); b.addEventListener('click', (e) => { e.stopPropagation(); this.choose(r, () => set(c)); }); } } const c = get(); if (dot) dot.style.background = css(c); l.forEach((q, i) => wrap.children[i].classList.toggle('on', q === c));
    } }); return r;
  }
  private title(name: () => string, line: () => string) { const t = el('div', 'who'), n = el('h2', '', t), p = el('p', '', t); this.page.append(t); return () => { n.textContent = name(); p.textContent = line(); }; }

  // ------------------------------------------------------------------ pages
  private riders() {
    const ids = Object.keys(WHO), h = this.h, say = this.title(() => WHO[h.look.who].name, () => WHO[h.look.who].line);
    this.grid('faces', faces, 6, ids.map((i) => WHO[i].name), () => ids.indexOf(h.look.who), (i) => { if (ids[i] !== h.look.who) { this.dyed = {}; this.sewn = {}; h.wear(dress(ids[i])); } say(); }, 'rider', () => 'Drag to turn them round. Hair, clothes and the bike are next door.'); this.skin('rider'); say(); this.after = say;
  }
  private skin(view: View) { const h = this.h; this.swatches('', HIDE[WHO[h.look.who].flesh], () => WHO[h.look.who].tints, () => h.look.skin, (c) => { const l = copy(h.look); l.skin = c; h.wear(l); }, { view }).when = () => WHO[h.look.who].tints.length > 1; const r = this.rows[this.rows.length - 1], k = r.el.querySelector('.k')!, d = r.draw!; r.draw = () => { k.textContent = HIDE[WHO[h.look.who].flesh]; d(); }; }
  private after: () => void = () => {};
  private head() { this.skin('head'); for (const s of HEAD) this.piece(s); }
  private clothes() { for (const s of BODY) this.piece(s); }

  /** Change one piece, and take off whatever would keep it out of sight. */
  private put(s: Slot, p: Partial<Piece>) { const l = copy(this.h.look); Object.assign(l[s], p); for (let k = hides(l, s), n = 0; k && n < 4; k = hides(l, s), n++) l[k] = { ...l[k], id: k === 'face' ? 'calm' : 'none', l: '', all: false }; this.h.wear(l); }
  private piece(s: Slot) {
    const h = this.h, list = () => choices(h.look.who, s), p = () => h.look[s], it = () => item(s, p().id), view = LOOKAT[s]; if (!list().length) return;
    const hint = () => { const k = hides(h.look, s); return k ? `Under the ${item(k, h.look[k].id).name.toLowerCase()}. Changing it takes that off.` : ''; };
    this.pick('head', NAME[s], () => it().name, (d) => {
      const l = list(), i = l.findIndex((q) => q.id === p().id), n = l[(i + d + l.length) % l.length], [lab, all] = this.sewn[s] ?? [p().l, p().all]; if (it().l) this.sewn[s] = [p().l, p().all];
      this.put(s, { id: n.id, c: n.own ? n.c : this.dyed[s] ?? (s === 'hair' || s === 'beard' ? (it().own ? h.look.hair.c : p().c) : n.c), l: n.l ? lab : '', all: n.l ? all : false }); this.draw();
    }, { slot: s, view, hint, dot: () => (it().own || (s === 'face' && !PAINTED.includes(p().id)) ? null : p().c) });
    const own = (s: Slot) => { const pal = s === 'hair' || s === 'beard' ? HAIRS : COLOURS, d = dress(h.look.who)[s], base = [...new Set([...(d.id === p().id ? [d.c] : []), it().c])].filter((c) => !pal.includes(c)), all = [...base, ...pal]; return all.includes(p().c) ? all : [p().c, ...all]; };
    this.swatches('sub', 'Colour', () => own(s), () => p().c, (c) => { this.dyed[s] = c; this.put(s, { c }); }, { slot: s, view, when: () => !it().own && (s !== 'face' || PAINTED.includes(p().id)) });
    const labs = Object.keys(LABELS), sew = (l: string, all: boolean) => { this.sewn[s] = [l, all]; this.put(s, { l, all }); this.draw(); };
    this.pick('sub', 'Label', () => LABELS[p().l].name, (d) => sew(labs[(labs.indexOf(p().l) + d + labs.length) % labs.length], p().all), { slot: s, view, when: () => !!it().l, hint: () => LABELS[p().l].line });
    this.pick('sub', 'Print', () => (p().all ? 'All over' : 'Just the logo'), () => sew(p().l, !p().all), { slot: s, view, when: () => !!it().l && !!p().l });
  }
  private bikes() {
    const h = this.h, say = this.title(() => MODELS[h.ride.id].name, () => MODELS[h.ride.id].line), m = () => MODELS[h.ride.id];
    this.grid('rides', bikes, 4, BIKES.map((i) => MODELS[i].name), () => BIKES.indexOf(h.ride.id), (i) => { if (BIKES[i] !== h.ride.id) h.mount(ride(BIKES[i])); say(); }, 'bike', () => ''); this.after = say;
    const box = el('div', 'stats4', this.page), S = ([['Speed', 'top'], ['Hop', 'hop'], ['Spin', 'spin'], ['Balance', 'hold']] as const).map(([t, k]) => { const s = el('div', '', box); el('span', '', s, t); const w = el('b', '', s); for (let i = 0; i < 5; i++) el('i', '', w); return [w, k] as const; }), r = this.rows[this.rows.length - 1], d = r.draw!; r.draw = () => { d(); for (const [w, k] of S) [...w.children].forEach((e, i) => e.classList.toggle('on', i < m()[k] + 3)); };
    { const b = el('div', 'row dye paint'); el('span', 'k', b, 'Paint'); const w = el('div', 'sw', b); let was = ''; const at = () => paintOf(h.ride), set = (i: number) => { h.mount(ride(h.ride.id, i)); this.draw(); }, r = this.add({ el: b, view: 'bike', turn: (d) => { const n = m().paints.length; set((Math.max(0, at()) + d + n) % n); }, draw: () => { if (was !== h.ride.id) { was = h.ride.id; w.textContent = ''; m().paints.forEach((p, i) => { const c = el('button', '', w); c.tabIndex = -1; c.style.background = `linear-gradient(100deg, ${css(p[0])} 0 46%, ${css(p[1])} 46% 76%, ${css(p[2])} 76%)`; c.addEventListener('click', (e) => { e.stopPropagation(); this.choose(r, () => set(i)); }); }); } const k = at(); [...w.children].forEach((e, i) => e.classList.toggle('on', i === k)); } }); }
    (['a', 'b', 'c'] as const).forEach((k, i) => this.swatches('fold', ['Frame', 'Second', 'Accent'][i], () => { const own = [...new Set(m().paints.map((p) => p[i]))].filter((c) => !COLOURS.includes(c)), all = [...own, ...COLOURS]; return all.includes(h.ride[k]) ? all : [h.ride[k], ...all]; }, () => h.ride[k], (c) => h.mount({ ...h.ride, [k]: c }), { view: 'bike' })); say();
  }

  // ------------------------------------------------------------------ the two shortcuts
  private random() {
    const h = this.h; if (this.tab === 3) { const id = BIKES[Math.floor(Math.random() * BIKES.length)]; h.mount(ride(id, Math.floor(Math.random() * MODELS[id].paints.length))); }
    else { const n = this.tab ? shuffle(h.look.who) : shuffle(); if (this.tab) { const l = copy(h.look); if (this.tab === 1) l.skin = n.skin; for (const s of this.tab === 1 ? HEAD : BODY) l[s] = n[s]; h.wear(l); } else h.wear(n); } this.fresh();
  }
  private plain() { const h = this.h; if (this.tab === 3) h.mount(ride(h.ride.id)); else { const d = dress(h.look.who), l = this.tab ? copy(h.look) : d; if (this.tab === 1) l.skin = d.skin; if (this.tab) for (const s of this.tab === 1 ? HEAD : BODY) l[s] = d[s]; h.wear(l); } this.fresh(); }
  private fresh() { this.dyed = {}; this.sewn = {}; if (this.tab === 0 || this.tab === 3) this.after(); this.draw(); }
}
