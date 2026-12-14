// Stand still in the middle for a few seconds: gives the centre, the base height and the shoulder width.
import { POSE } from './config';
import type { Body, Calib } from './gestures';

export class Calibrator {
  private samples: Body[] = [];
  progress = 0;

  reset() { this.samples = []; this.progress = 0; }

  /** Feed one frame (or null when nobody is seen). Returns the calibration once done. */
  add(b: Body | null): Calib | null {
    if (!b) { this.reset(); return null; }
    const first = this.samples[0];
    if (first && Math.hypot(b.hipX - first.hipX, b.hipY - first.hipY) > POSE.calibration.maxMotion * first.sw) this.samples = [];
    this.samples.push(b);
    const span = b.t - this.samples[0].t;
    this.progress = Math.min(1, span / POSE.calibration.duration);
    if (span < POSE.calibration.duration) return null;
    const n = this.samples.length;
    const mean = (f: (s: Body) => number) => this.samples.reduce((a, s) => a + f(s), 0) / n;
    const calib: Calib = {
      hipX: mean((s) => s.hipX),
      hipY: mean((s) => s.hipY),
      shoulderY: mean((s) => s.shoulderY),
      sw: mean((s) => s.sw),
    };
    this.reset();
    return calib;
  }
}
