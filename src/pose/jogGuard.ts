// "Joggen!" countdown: when the runner stops jogging, warn, and end the round when the countdown runs out.
import { POSE } from './config';

export interface GuardState {
  warning: boolean;
  /** seconds left on the countdown */
  left: number;
  abort: boolean;
}

export class JogGuard {
  private grace = 0;
  private hold = 0;
  private idle = 0;
  private left: number = POSE.guard.countdown;

  /** Call at the start of a round and after a resume. */
  reset(grace: number = POSE.guard.startGrace) {
    this.grace = grace;
    this.hold = 0;
    this.idle = 0;
    this.left = POSE.guard.countdown;
  }

  /** No warning for the next `seconds` (e.g. after a jump or squat); a running countdown starts over. */
  pause(seconds: number = POSE.guard.afterMove) {
    this.hold = Math.max(this.hold, seconds);
    this.idle = 0;
    this.left = POSE.guard.countdown;
  }

  update(dt: number, jogging: boolean): GuardState {
    const calm = { warning: false, left: POSE.guard.countdown, abort: false };
    if (jogging) {
      this.grace = 0;
      this.idle = 0;
      this.left = POSE.guard.countdown;
      return calm;
    }
    if (this.hold > 0) { this.hold -= dt; return calm; }
    if (this.grace > 0) { this.grace -= dt; return calm; }
    this.idle += dt;
    if (this.idle < POSE.guard.warnDelay) return calm;
    this.left = Math.max(0, this.left - dt);
    return { warning: true, left: this.left, abort: this.left === 0 };
  }
}
