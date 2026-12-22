/** A run: two minutes on the clock or none at all, a list of things worth doing, and records that survive a reload. */
import type { Ev, Sim } from './sim';
import { isWalk } from './tricks';

export type Kind = 'run' | 'free';
export interface Goal { id: string; text: string; done: boolean; /** 0..1, or undefined when it is all or nothing. */ at?: number }
export const RUN_TIME = 120;

const DEF: [string, string][] = [
  ['score1', 'Score 40,000'], ['score2', 'Score 150,000'], ['combo', 'Land a 50,000 combo'], ['cells', 'Grab all 5 battery cells'], ['wheelie', 'Wheelie for 150 m'],
  ['vamp', 'Vamp walk for 5 seconds'], ['bucket', 'Backflip off the Flip Bucket'], ['gaps', 'Land 5 different gaps'],
];
export interface Records { score: number; combo: number; wheelie: number; goals: string[]; gaps: string[]; learned: boolean }
const KEY = 'loopout.v1', blank = (): Records => ({ score: 0, combo: 0, wheelie: 0, goals: [], gaps: [], learned: false });

export class Session {
  kind: Kind = 'free'; left = RUN_TIME; over = false;
  goals: Goal[] = [];
  rec: Records;
  /** Records beaten in this run. */
  beat = { score: false, combo: false };
  private vamp = 0; private flipT = -9; private flipping = false; private bucketFrom = false;
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null, private onGoal: (g: Goal) => void = () => {}) {
    this.rec = blank(); try { const s = store?.getItem(KEY); if (s) this.rec = { ...blank(), ...JSON.parse(s) }; } catch { /* unreadable save: start clean */ }
    this.start('free');
  }
  save() { try { this.store?.setItem(KEY, JSON.stringify(this.rec)); } catch { /* private mode */ } }
  start(kind: Kind) {
    this.kind = kind; this.left = RUN_TIME; this.over = false; this.vamp = 0; this.flipT = -9; this.beat = { score: false, combo: false };
    this.goals = DEF.map(([id, text]) => ({ id, text, done: false }));
  }
  private win(id: string) { const g = this.goals.find((x) => x.id === id)!; if (g.done) return; g.done = true; g.at = undefined; if (!this.rec.goals.includes(id)) this.rec.goals.push(id); this.save(); this.onGoal(g); }
  private at(id: string, v: number) { const g = this.goals.find((x) => x.id === id)!; if (!g.done) g.at = Math.min(1, v); }

  event(e: Ev, s: Sim) {
    if (e.k === 'trick' && /Backflip/.test(e.name)) { this.flipping = true; this.flipT = s.time; }
    if (e.k === 'gap') { if (e.name === 'Flip Bucket' || e.name === 'Over the Sill') this.bucketFrom = true; if (!this.rec.gaps.includes(e.name)) { this.rec.gaps.push(e.name); this.save(); } this.at('gaps', s.gapsHit.size / 5); if (s.gapsHit.size >= 5) this.win('gaps'); }
    if (e.k === 'land') { if (this.flipping && this.bucketFrom && s.time - this.flipT < 4) this.win('bucket'); this.flipping = this.bucketFrom = false; }
    if (e.k === 'bail') this.flipping = this.bucketFrom = false;
    if (e.k === 'cell') { const n = s.cells.length; this.at('cells', (n - e.left) / n); if (!e.left) this.win('cells'); }
    if (e.k === 'wheelieEnd') { if (e.dist > this.rec.wheelie) { this.rec.wheelie = e.dist; this.save(); } }
    if (e.k === 'bank') {
      if (e.total > this.rec.combo) { this.rec.combo = e.total; this.beat.combo = true; this.save(); }
      if (e.total >= 50000) this.win('combo'); if (s.score >= 40000) this.win('score1'); if (s.score >= 150000) this.win('score2');
      this.at('score1', s.score / 40000); this.at('score2', s.score / 150000);
    }
  }
  /** Returns true on the frame the run ends. */
  tick(s: Sim, dt: number) {
    const id = s.trick && !s.trick.out ? s.trick.def.id : ''; if (isWalk(id)) { this.vamp += dt; this.at('vamp', this.vamp / 5); if (this.vamp >= 5) this.win('vamp'); }
    if (s.bal?.kind === 'wheelie' && !s.bal.end) { this.at('wheelie', s.bal.dist / 150); if (s.bal.dist >= 150) this.win('wheelie'); }
    if (this.kind !== 'run' || this.over) return false;
    this.left = Math.max(0, this.left - dt);
    // Like the old games: the buzzer lets you finish the combo you're in.
    if (this.left > 0 || s.combo.active || s.mode === 'air' || s.mode === 'vert' || s.mode === 'grind' || s.mode === 'bail') return false;
    this.over = true; if (s.score > this.rec.score) { this.rec.score = s.score; this.beat.score = true; } this.save(); return true;
  }
}
