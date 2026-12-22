/** Points on the table: base x multiplier, banked on a clean landing, gone on a bail. */

export interface Link { name: string; n: number; gap?: boolean }

/** Repeating yourself pays less each time. */
const STALE = [1, 0.75, 0.5, 0.3, 0.2];

export class Combo {
  base = 0;
  mult = 0;
  links: Link[] = [];
  private used = new Map<string, number>();
  get active() { return this.mult > 0; }
  get value() { return Math.round(this.base) * this.mult; }

  /** A new move: adds its points and one multiplier. */
  add(name: string, pts: number, gap = false) {
    const n = this.used.get(name) ?? 0;
    this.used.set(name, n + 1);
    this.base += pts * STALE[Math.min(n, STALE.length - 1)];
    this.mult++;
    const last = this.links[this.links.length - 1];
    if (last && last.name === name) last.n++; else this.links.push({ name, n: 1, gap });
  }
  /** Points that accrue while something is held. They fade with staleness too. */
  hold(name: string, pts: number) { this.base += pts * STALE[Math.min((this.used.get(name) ?? 1) - 1, STALE.length - 1)]; }
  /** Rename the latest link, e.g. once a spin is known. */
  prefix(p: string) { const l = this.links[this.links.length - 1]; if (l && !l.gap) l.name = `${p} ${l.name}`; }
  clear() { this.base = 0; this.mult = 0; this.links = []; this.used.clear(); }
}
