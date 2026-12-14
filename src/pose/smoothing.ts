// One-Euro filter (Casiez et al. 2012): little smoothing on fast moves, strong smoothing when still.
import { POSE } from './config';

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(
    private minCutoff: number = POSE.smoothing.minCutoff,
    private beta: number = POSE.smoothing.beta,
    private dCutoff: number = POSE.smoothing.dCutoff,
  ) {}

  filter(value: number, dt: number): number {
    if (this.x === null || dt <= 0) {
      this.x = value;
      return value;
    }
    const d = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  reset() {
    this.x = null;
    this.dx = 0;
  }
}

export interface Pt { x: number; y: number; v: number }

/** Smooths x and y of every landmark of interest. */
export class PointSmoother {
  private fx = new Map<number, OneEuro>();
  private fy = new Map<number, OneEuro>();
  constructor(private ids: readonly number[]) {}

  apply(lm: Pt[], dt: number): Pt[] {
    const out = lm.slice();
    for (const i of this.ids) {
      const p = lm[i];
      if (!p) continue;
      if (!this.fx.has(i)) { this.fx.set(i, new OneEuro()); this.fy.set(i, new OneEuro()); }
      out[i] = { x: this.fx.get(i)!.filter(p.x, dt), y: this.fy.get(i)!.filter(p.y, dt), v: p.v };
    }
    return out;
  }

  reset() {
    for (const f of this.fx.values()) f.reset();
    for (const f of this.fy.values()) f.reset();
  }
}
