// Connects camera, pose detection, gestures and the "Joggen!" guard with the game in main.ts.
import { POSE } from './config';
import { logger } from './logger';
import { startCamera } from './camera';
import { Landmarker } from './landmarker';
import { PointSmoother, type Pt } from './smoothing';
import { Calibrator } from './calibration';
import { Gestures, readBody, USED, type Body, type Calib, type Move } from './gestures';
import { JogGuard } from './jogGuard';
import { Overlay } from './overlay';

type Screen = 'start' | 'play' | 'pause' | 'over';

/** What the pose control needs from the game. */
export interface GameHooks {
  state(): Screen;
  /** lane the runner is in: 0 left, 1 middle, 2 right */
  lane(): number;
  action(a: Move): void;
  play(): void;
  pause(): void;
  resume(): void;
  /** start the next round from the result screen */
  restart(): void;
  /** end the round the same way a crash does */
  abort(): void;
  /** seconds since the round ended */
  overFor(): number;
}

export function startPose(game: GameHooks) {
  const debug = new URLSearchParams(location.search).has('debug');
  const overlay = new Overlay(debug);
  const ctl = new Control(game, overlay, debug);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyK' && !e.repeat) ctl.toggle();
  });
  ctl.init().catch((e) => ctl.fail(e));
}

class Control {
  private video = document.createElement('video');
  private lm: Landmarker | null = null;
  private smoother = new PointSmoother(USED);
  private calibrator = new Calibrator();
  private gestures = new Gestures();
  private guard = new JogGuard();
  private calib: Calib | null = null;
  private enabled = true;
  private ready = false;
  private error = '';
  private lastT = -1;
  private lastState: Screen = 'start';
  private seenFor = 0;
  private lostFor = 0;
  private pausedByPose = false;
  private stoppedJogging = false;
  private overJog = 0;
  private body: Body | null = null;
  private raw: Pt[] | undefined;
  // measurements for ?debug
  private detectMs = 0;
  private latency: number[] = [];
  private fps = 0;

  constructor(private game: GameHooks, private overlay: Overlay, private debugOn: boolean) {
    this.overlay.setBanner('Kamera wird gestartet …');
    this.overlay.setStatus(this.status());
  }

  async init() {
    await startCamera(this.video);
    logger.log('camera_started');
    this.overlay.setBanner('Körpererkennung wird geladen …');
    this.lm = await Landmarker.create((lm, t) => this.frame(t, lm));
    logger.log('pose_model_loaded');
    this.ready = true;
    this.overlay.setBanner('');
    this.loop();
    if (this.debugOn) this.countFps();
  }

  fail(e: unknown) {
    console.error('pose', e);
    this.error = e instanceof Error ? e.message : String(e);
    this.enabled = false;
    this.overlay.setBanner('Körpersteuerung nicht verfügbar', this.error + ' Tastatur funktioniert weiter.');
    this.overlay.setStatus(this.status());
    setTimeout(() => this.overlay.setBanner(''), 8000);
  }

  toggle() {
    if (!this.ready) return;
    this.enabled = !this.enabled;
    this.guard.reset();
    this.overlay.setWarning(-1);
    if (!this.enabled) this.overlay.setBanner('');
    this.overlay.setStatus(this.status());
  }

  private loop() {
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number) => void) => number };
    // each new camera frame is offered to the worker (which takes at most one, see POSE.detectEvery)
    const offer = (now: number) => this.lm?.offer(this.video, now);
    if (v.requestVideoFrameCallback) {
      const cb = (now: number) => { offer(now); v.requestVideoFrameCallback!(cb); };
      v.requestVideoFrameCallback(cb);
    } else {
      let lastTime = -1;
      const cb = (now: number) => {
        if (v.currentTime !== lastTime) { lastTime = v.currentTime; offer(now); }
        requestAnimationFrame(cb);
      };
      requestAnimationFrame(cb);
    }
  }

  private countFps() {
    let n = 0, t0 = performance.now();
    const cb = (now: number) => {
      n++;
      if (now - t0 >= 1000) { this.fps = (n * 1000) / (now - t0); n = 0; t0 = now; }
      requestAnimationFrame(cb);
    };
    requestAnimationFrame(cb);
  }

  /** A detection result came back from the worker for the camera frame taken at nowMs. */
  private frame(nowMs: number, raw: Pt[] | undefined) {
    logger.startTimer('pose_frame_processing');
    if (!this.lm) return;
    const t = nowMs / 1000;
    const dt = this.lastT < 0 ? 0 : Math.min(0.2, t - this.lastT);
    this.lastT = t;
    this.raw = raw;
    this.detectMs = this.lm.detectMs;
    const smooth = this.raw ? this.smoother.apply(this.raw, dt) : undefined;
    if (!this.raw) this.smoother.reset();
    const aspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
    this.body = readBody(smooth, t, aspect);
    if (this.body) { this.seenFor += dt; this.lostFor = 0; } else { this.lostFor += dt; this.seenFor = 0; }

    if (this.enabled) this.control(dt, nowMs);
    if (this.body) this.gestures.lane.update(this.body);
    const c = this.enabled ? this.calib : null;
    const levels = c ? { base: c.hipY, jump: c.hipY - POSE.jump.rise * c.sw, roll: c.hipY + POSE.crouch.drop * c.sw } : undefined;
    this.overlay.draw(this.video, smooth, !!this.body, this.body && this.enabled ? this.gestures.lane.zone : -1, levels);
    this.overlay.setStatus(this.status());
    if (this.debugOn) this.overlay.debug(this.debugText());
    logger.endTimer('pose_frame_processing', { body_found: !!this.body, detect_ms: this.detectMs.toFixed(1) });
  }

  private control(dt: number, frameMs: number) {
    const state = this.game.state();
    const prev = this.lastState;
    const entered = state !== prev;
    this.lastState = state;
    const b = this.body;

    if (state !== 'play') this.overlay.setWarning(-1);

    if (state === 'start') {
      this.stoppedJogging = false;
      this.calibrate(b, 'Stell dich ruhig in die Mitte', 'Kalibrierung, danach startet die Runde automatisch.');
      return;
    }

    if (state === 'over') {
      if (entered) { this.calibrator.reset(); this.gestures.jog.reset(); this.overJog = 0; }
      const head = this.stoppedJogging ? 'Du hast aufgehört zu joggen' : 'Runde vorbei';
      if (this.game.overFor() < POSE.overDelay) { this.overlay.setBanner(head); return; }
      if (b) {
        this.overJog = this.gestures.jog.update(b) ? this.overJog + dt : 0;
        if (this.calib && this.overJog >= POSE.restartJog) { this.newRound(); this.game.restart(); return; }
      } else this.overJog = 0;
      const sub = 'Weiterjoggen oder 3 s ruhig in der Mitte stehen startet die nächste Runde.';
      if (this.overJog > 0) { this.calibrator.reset(); this.overlay.setBanner(head, sub, this.overJog / POSE.restartJog); return; }
      this.calibrate(b, head, sub, () => this.game.restart());
      return;
    }

    if (state === 'pause') {
      if (this.pausedByPose) {
        this.overlay.setBanner('Pausiert: Person nicht erkannt', 'Stell dich wieder vor die Kamera.');
        if (this.seenFor >= POSE.tracking.backAfter) {
          this.pausedByPose = false;
          this.overlay.setBanner('');
          this.guard.reset();
          this.game.resume();
        }
      }
      return;
    }

    // play
    if (entered) {
      this.overlay.setBanner('');
      if (prev === 'pause') this.guard.reset();
      else this.newRound();
    }
    if (!b) {
      this.gestures.jog.idle(this.lastT);
      if (this.lostFor >= POSE.tracking.lostAfter) {
        this.pausedByPose = true;
        this.overlay.setWarning(-1);
        this.game.pause();
      }
      return;
    }
    // started with the keyboard before any calibration: take the current stance as the middle
    if (!this.calib) this.calib = { hipX: b.hipX, hipY: b.hipY, shoulderY: b.shoulderY, sw: b.sw };
    for (const m of this.gestures.update(b, this.calib)) {
      if (m === 'up' || m === 'down') this.guard.pause();
      this.act(m, frameMs);
    }
    // the hip's third of the picture is the lane: step towards it, one lane per frame
    const want = this.gestures.lane.zone, have = this.game.lane();
    if (want !== have) this.act(want < have ? 'left' : 'right', frameMs);
    // jumping or squatting right now (also before the gesture fires): the arms may stop, that is fine
    if (Math.abs(this.gestures.jc.rise) >= POSE.guard.holdRise) this.guard.pause();
    const g = this.guard.update(dt, this.gestures.jog.jogging);
    this.overlay.setWarning(g.warning ? g.left : -1);
    if (g.abort) {
      this.stoppedJogging = true;
      this.overlay.setWarning(-1);
      this.game.abort();
    }
  }

  private act(m: Move, frameMs: number) {
    this.game.action(m);
    this.latency.push(performance.now() - frameMs);
    if (this.latency.length > 30) this.latency.shift();
  }

  /** Stand still → calibrate → onDone (default: start the round). */
  private calibrate(b: Body | null, head: string, sub: string, onDone: () => void = () => this.game.play()) {
    const c = this.calibrator.add(b);
    if (c) {
      this.calib = c;
      logger.log('calibration_complete', { hipY: c.hipY.toFixed(3), shoulderY: c.shoulderY.toFixed(3), sw: c.sw.toFixed(3) });
      this.newRound();
      this.overlay.setBanner('');
      onDone();
      return;
    }
    if (!b) { this.overlay.setBanner(head, 'Keine Person erkannt: ganz ins Bild stellen, 2 bis 3 m Abstand.'); return; }
    const left = Math.ceil(POSE.calibration.duration * (1 - this.calibrator.progress));
    this.overlay.setBanner(`${head} … ${left}`, sub, this.calibrator.progress);
  }

  private newRound() {
    logger.log('round_started');
    this.gestures.reset();
    this.guard.reset();
    this.stoppedJogging = false;
    this.pausedByPose = false;
  }

  private status() {
    return {
      enabled: this.enabled,
      person: !!this.body,
      jogging: this.gestures.jog.jogging,
      side: this.gestures.lane.side,
      calibrated: !!this.calib,
    };
  }

  private debugText() {
    const f = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '–');
    const g = this.gestures;
    const lat = this.latency.length ? this.latency.reduce((a, x) => a + x, 0) / this.latency.length : NaN;
    const c = this.calib;
    return [
      `FPS Spiel        ${this.fps.toFixed(0)}`,
      `Erkennung        ${this.detectMs.toFixed(1)} ms im Worker (${this.lm?.delegate}, jedes ${POSE.detectEvery}. Kamerabild)`,
      `Latenz Aktion    ${f(lat)} ms (Mittel, ab Video-Frame)`,
      `Hüfte im Bild    ${f(g.lane.pos)}  (Drittel ${g.lane.zone}, Grenzen 0.33/0.67 ± ${POSE.lane.margin})`,
      `Hüfte hoch       ${f(g.jc.rise)}  (Sprung ≥ ${POSE.jump.rise}, Hocke ≤ -${POSE.crouch.drop})`,
      `Armwechsel/s     ${f(g.jog.rate)}  (≥ ${POSE.jog.minRate})`,
      `Arm-Korrelation  ${f(g.jog.sync)}  (< ${POSE.jog.maxCorrelation})`,
      `Handgelenk L/R   ${f(this.body?.wristL ?? NaN)} / ${f(this.body?.wristR ?? NaN)}`,
      `Schulterbreite   ${f(this.body?.sw ?? NaN)}  kalibriert ${f(c?.sw ?? NaN)}`,
      `Status           ${this.game.state()}${this.pausedByPose ? ' (Tracking weg)' : ''}`,
    ].join('\n');
  }
}
