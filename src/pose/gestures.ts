// Gesture recognition as plain logic: body points in, events out. No DOM, no camera, so it can be fed
// with recorded landmark sequences in tests.
import { POSE } from './config';
import { logger } from './logger';
import type { Pt } from './smoothing';

export const LM = {
  lShoulder: 11, rShoulder: 12,
  lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24,
  lKnee: 25, rKnee: 26,
} as const;
export const USED = Object.values(LM);

/** Everything the gestures look at, in one frame. Units: image height (x is scaled by the aspect ratio). */
export interface Body {
  t: number;
  /** hip centre seen from the player: grows to the player's right (the camera image is mirrored here) */
  hipX: number;
  /** hip centre across the camera picture seen from the player: 0 = left edge, 1 = right edge */
  hipU: number;
  hipY: number;
  shoulderY: number;
  sw: number;
  /** wrist height relative to its shoulder, in shoulder widths (down is positive) */
  wristL: number;
  wristR: number;
}

export interface Calib {
  hipX: number;
  hipY: number;
  shoulderY: number;
  sw: number;
}

export type Move = 'left' | 'right' | 'up' | 'down';

const avg = (a: number, b: number) => (a + b) / 2;

/** Picks out the body from raw landmarks (x, y in 0..1, y down). Returns null when shoulders or hips are unsure. */
export function readBody(lm: Pt[] | undefined, t: number, aspect: number): Body | null {
  logger.startTimer('readBody');
  if (!lm || lm.length < 25) {
    logger.endTimer('readBody', { result: 'invalid_landmarks' });
    return null;
  }
  const minV = POSE.tracking.minVisibility;
  for (const i of [LM.lShoulder, LM.rShoulder, LM.lHip, LM.rHip]) if (!(lm[i].v >= minV)) {
    logger.endTimer('readBody', { result: 'low_visibility' });
    return null;
  }
  const X = (i: number) => -lm[i].x * aspect;
  const Y = (i: number) => lm[i].y;
  const sw = Math.hypot(X(LM.lShoulder) - X(LM.rShoulder), Y(LM.lShoulder) - Y(LM.rShoulder));
  if (sw < 1e-3) {
    logger.endTimer('readBody', { result: 'invalid_shoulder_width' });
    return null;
  }
  const body: Body = {
    t,
    hipX: avg(X(LM.lHip), X(LM.rHip)),
    hipU: 1 - avg(lm[LM.lHip].x, lm[LM.rHip].x),
    hipY: avg(Y(LM.lHip), Y(LM.rHip)),
    shoulderY: avg(Y(LM.lShoulder), Y(LM.rShoulder)),
    sw,
    wristL: (Y(LM.lWrist) - Y(LM.lShoulder)) / sw,
    wristR: (Y(LM.rWrist) - Y(LM.rShoulder)) / sw,
  };
  logger.endTimer('readBody', { result: 'success', sw: sw.toFixed(3) });
  return body;
}

/** Where the hip stands in the camera picture picks the lane: left third, middle third, right third. */
export class LaneGesture {
  /** wanted lane: 0 left, 1 middle, 2 right */
  zone = 1;
  pos = 0.5;

  update(b: Body): number {
    this.pos = b.hipU;
    const lo = this.zone / 3, hi = (this.zone + 1) / 3, m = POSE.lane.margin;
    // leave the current third only once clearly past its border, so standing on a border does not flicker
    if (this.pos < lo - m || this.pos > hi + m) this.zone = Math.max(0, Math.min(2, Math.floor(this.pos * 3)));
    return this.zone;
  }

  get side(): -1 | 0 | 1 { return (this.zone - 1) as -1 | 0 | 1; }

  reset() { this.zone = 1; this.pos = 0.5; }
}

/** Finds turning points of one wrist's up-and-down swing. */
class Swing {
  private dir = 0;
  private peak = 0;
  private lo = Infinity;
  private hi = -Infinity;
  turns: number[] = [];

  update(v: number, t: number) {
    const amp = POSE.jog.amplitude;
    if (this.dir === 0) {
      this.lo = Math.min(this.lo, v);
      this.hi = Math.max(this.hi, v);
      if (this.hi - this.lo >= amp) { this.dir = v === this.hi ? 1 : -1; this.peak = v; }
    } else if (this.dir > 0) {
      if (v > this.peak) this.peak = v;
      else if (this.peak - v >= amp) { this.turns.push(t); this.dir = -1; this.peak = v; }
    } else {
      if (v < this.peak) this.peak = v;
      else if (v - this.peak >= amp) { this.turns.push(t); this.dir = 1; this.peak = v; }
    }
    while (this.turns.length && this.turns[0] < t - POSE.jog.window) this.turns.shift();
  }

  active(t: number) {
    const { minRate, window, maxGap } = POSE.jog;
    const last = this.turns[this.turns.length - 1];
    return this.turns.length >= Math.ceil(minRate * window) && last !== undefined && t - last <= maxGap;
  }

  reset() { this.dir = 0; this.peak = 0; this.lo = Infinity; this.hi = -Infinity; this.turns = []; }
}

/** Arms swing up and down in opposite directions, like when jogging. */
export class JogDetector {
  private l = new Swing();
  private r = new Swing();
  private hist: { t: number; l: number; r: number }[] = [];
  jogging = false;
  private previousJogging = false;
  /** correlation of both wrists over the window: about -1 when jogging, +1 when both arms move together */
  sync = 0;

  update(b: Body): boolean {
    logger.startTimer('jogDetector_update');
    this.l.update(b.wristL, b.t);
    this.r.update(b.wristR, b.t);
    this.hist.push({ t: b.t, l: b.wristL, r: b.wristR });
    while (this.hist.length && this.hist[0].t < b.t - POSE.jog.window) this.hist.shift();
    this.sync = correlation(this.hist);
    this.jogging = this.l.active(b.t) && this.r.active(b.t) && this.sync < POSE.jog.maxCorrelation;
    if (!this.previousJogging && this.jogging) logger.log('jog_started', { rate: this.rate.toFixed(2), sync: this.sync.toFixed(2) });
    if (this.previousJogging && !this.jogging) logger.log('jog_stopped', { rate: this.rate.toFixed(2) });
    this.previousJogging = this.jogging;
    logger.endTimer('jogDetector_update', { jogging: this.jogging, sync: this.sync.toFixed(2) });
    return this.jogging;
  }

  /** No body this frame: arms count as still. */
  idle(t: number) {
    this.jogging = this.jogging && this.l.active(t) && this.r.active(t);
    return this.jogging;
  }

  get rate() { return Math.min(this.l.turns.length, this.r.turns.length) / POSE.jog.window; }

  reset() { this.l.reset(); this.r.reset(); this.hist = []; this.jogging = false; this.previousJogging = false; this.sync = 0; }
}

function correlation(h: { l: number; r: number }[]) {
  const n = h.length;
  if (n < 3) return 0;
  let ml = 0, mr = 0;
  for (const s of h) { ml += s.l; mr += s.r; }
  ml /= n; mr /= n;
  let cov = 0, vl = 0, vr = 0;
  for (const s of h) {
    const a = s.l - ml, b = s.r - mr;
    cov += a * b; vl += a * a; vr += b * b;
  }
  return vl > 1e-9 && vr > 1e-9 ? cov / Math.sqrt(vl * vr) : 0;
}

/** Hip above the calibrated base line by a margin → jump, below by a margin → roll. Fires once per move:
 *  the hip must come back near the base line before the next one. */
export class JumpCrouch {
  private lastT = -1;
  private lock = 0;
  private armed = true;
  /** hip above the base line, in shoulder widths (negative = below) */
  rise = 0;

  update(b: Body, c: Calib): Move | null {
    logger.startTimer('jumpCrouch_update');
    const { jump, crouch } = POSE;
    const dt = this.lastT < 0 ? 0 : b.t - this.lastT;
    this.lastT = b.t;
    this.lock = Math.max(0, this.lock - dt);
    this.rise = (c.hipY - b.hipY) / c.sw;
    if (!this.armed && Math.abs(this.rise) < Math.min(jump.rise, crouch.drop) / 2) this.armed = true;
    if (this.lock > 0 || !this.armed) {
      logger.endTimer('jumpCrouch_update', { result: 'locked_or_disarmed' });
      return null;
    }
    if (this.rise >= jump.rise) {
      logger.log('jump_detected', { rise: this.rise.toFixed(3), threshold: jump.rise.toFixed(3) });
      logger.endTimer('jumpCrouch_update', { result: 'jump' });
      return this.fire(jump.lock, 'up');
    }
    if (-this.rise >= crouch.drop) {
      logger.log('crouch_detected', { drop: (-this.rise).toFixed(3), threshold: crouch.drop.toFixed(3) });
      logger.endTimer('jumpCrouch_update', { result: 'crouch' });
      return this.fire(crouch.lock, 'down');
    }
    logger.endTimer('jumpCrouch_update', { result: 'no_move', rise: this.rise.toFixed(3) });
    return null;
  }

  private fire(lock: number, m: Move): Move {
    this.lock = lock;
    this.armed = false;
    return m;
  }

  reset() { this.lastT = -1; this.lock = 0; this.armed = true; this.rise = 0; }
}

/** Lets the shoulder width follow slow drift (the player steps closer or further away). The hip base line stays fixed. */
export function adaptCalib(c: Calib, b: Body, dt: number): void {
  const k = Math.min(1, dt / POSE.baseline.tau);
  if (b.sw > c.sw * 0.8 && b.sw < c.sw * 1.25) c.sw += (b.sw - c.sw) * k;
}

/** All gestures together. */
export class Gestures {
  lane = new LaneGesture();
  jog = new JogDetector();
  jc = new JumpCrouch();
  private lastT = -1;

  /** Jump/squat moves of this frame. The wanted lane is in `lane.zone`. */
  update(b: Body, c: Calib): Move[] {
    logger.startTimer('gestures_update');
    const dt = this.lastT < 0 ? 0 : b.t - this.lastT;
    this.lastT = b.t;
    const out: Move[] = [];
    this.jog.update(b);
    const v = this.jc.update(b, c);
    if (v) out.push(v);
    this.lane.update(b);
    if (!v && Math.abs(this.jc.rise) < POSE.jump.rise / 2) adaptCalib(c, b, dt);
    logger.endTimer('gestures_update', { moves: out.length, lane: this.lane.zone });
    return out;
  }

  reset() { this.lane.reset(); this.jog.reset(); this.jc.reset(); this.lastT = -1; }
}
