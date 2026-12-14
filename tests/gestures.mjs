// Gesture tests without a webcam: synthetic landmark sequences go through the real gesture code.
// Run: npm run test:gestures
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const out = await build({
  stdin: {
    contents: `export * from './src/pose/gestures'; export * from './src/pose/calibration'; export * from './src/pose/jogGuard'; export { POSE } from './src/pose/config';`,
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, format: 'esm', write: false, platform: 'node',
});
const G = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { Gestures, Calibrator, JogGuard, readBody, POSE } = G;

const FPS = POSE.camera.fps / POSE.detectEvery, ASPECT = 4 / 3, SW = 0.15; // detections per second; shoulder width in image units
/** One frame of landmarks. dx: player moves to their right (in sw), up: body goes up (in sw). */
function frame({ dx = 0, at = 0.5, up = 0, shUp = up, wl = 0.8, wr = 0.8, knee = 0 } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0.99 }));
  const cx = 1 - at - (dx * SW) / ASPECT; // at: hip across the picture seen by the player; player's right = image left
  const set = (i, x, y) => (lm[i] = { x, y, v: 0.99 });
  const half = SW / 2 / ASPECT;
  const shY = 0.35 - shUp * SW, hipY = 0.6 - up * SW;
  set(11, cx + half, shY); set(12, cx - half, shY);
  set(23, cx + half * 0.7, hipY); set(24, cx - half * 0.7, hipY);
  set(15, cx + half, shY + wl * SW); set(16, cx - half, shY + wr * SW);
  const kneeY = hipY + (0.18 - knee) ; // knee: thigh gets shorter when squatting
  set(25, cx + half * 0.7, kneeY); set(26, cx - half * 0.7, kneeY);
  return lm;
}
function run(seconds, f, { g = new Gestures(), calib } = {}) {
  const n = Math.round(seconds * FPS);
  const moves = [], jog = [];
  for (let i = 0; i < n; i++) {
    const t = run.t; run.t += 1 / FPS;
    const b = readBody(f(t), t, ASPECT);
    moves.push(...g.update(b, calib).map((m) => ({ m, t })));
    jog.push({ t, on: g.jog.jogging });
  }
  return { moves, jog, g };
}
run.t = 0;
const calibrate = () => {
  const c = new Calibrator();
  let res = null;
  for (let i = 0; i < 4 * FPS && !res; i++) { const t = run.t; run.t += 1 / FPS; res = c.add(readBody(frame(), t, ASPECT)); }
  return res;
};
const jogArms = (t, hz = 1.5) => ({ wl: 0.8 + 0.4 * Math.sin(2 * Math.PI * hz * t), wr: 0.8 - 0.4 * Math.sin(2 * Math.PI * hz * t) });
const jogging = (t) => ({ ...jogArms(t), up: 0.08 * Math.abs(Math.sin(2 * Math.PI * 1.5 * t)), dx: 0.08 * Math.sin(2 * Math.PI * 0.75 * t) });

const tests = {
  'Kalibrierung nach 3 s ruhig stehen'() {
    const c = calibrate();
    assert.ok(c, 'keine Kalibrierung');
    assert.ok(Math.abs(c.sw - SW) < 0.01);
  },
  'Spur = Drittel der Hüfte im Bild, Grenze flackert nicht'() {
    const calib = calibrate();
    const g = new Gestures();
    const zoneAt = (at) => { run(0.3, () => frame({ at }), { g, calib }); return g.lane.zone; };
    assert.equal(zoneAt(0.5), 1);
    assert.equal(zoneAt(0.15), 0, 'links (aus Spielersicht)');
    assert.equal(zoneAt(0.85), 2, 'rechts');
    assert.equal(zoneAt(0.5), 1);
    assert.equal(zoneAt(0.85), 2);
    assert.equal(zoneAt(0.15), 0, 'direkt von rechts nach links');
    // standing right on the border between left and middle third: stays where it was
    const zones = new Set();
    run(1, (t) => frame({ at: 1 / 3 + 0.015 * Math.sin(t * 20) }), { g, calib });
    for (let i = 0; i < 30; i++) { run(1 / FPS, (t) => frame({ at: 1 / 3 + 0.015 * Math.sin(t * 20) }), { g, calib }); zones.add(g.lane.zone); }
    assert.equal(zones.size, 1, 'Spur flackert an der Grenze');
    // jogging on the spot in the middle keeps the middle lane
    const j = new Gestures();
    run(3, (t) => frame(jogging(t)), { g: j, calib });
    assert.equal(j.lane.zone, 1);
  },
  'Joggen auf der Stelle: erkannt in < 1 s, keine Aktionen, aus in < 1 s'() {
    const calib = calibrate();
    const t0 = run.t;
    const r = run(4, (t) => frame(jogging(t)), { calib });
    assert.deepEqual(r.moves, [], 'Joggen löst Aktionen aus: ' + JSON.stringify(r.moves));
    const on = r.jog.find((x) => x.on);
    assert.ok(on && on.t - t0 < 1, 'Joggen zu spät erkannt: ' + (on && on.t - t0));
    assert.ok(r.jog.filter((x) => x.t > t0 + 1).every((x) => x.on), 'Joggen zwischendurch verloren');
    const t1 = run.t;
    const s = run(2, () => frame(), { g: r.g, calib });
    const off = s.jog.find((x) => !x.on);
    assert.ok(off && off.t - t1 < 1, 'Joggen-Ende zu spät erkannt');
  },
  'Arme gleichläufig schwingen ist kein Joggen'() {
    const calib = calibrate();
    const r = run(3, (t) => { const a = jogArms(t); return frame({ wl: a.wl, wr: a.wl }); }, { calib });
    assert.ok(r.jog.every((x) => !x.on));
  },
  'Echter Sprung = einmal up'() {
    const calib = calibrate();
    const g = new Gestures();
    run(0.5, () => frame(), { g, calib });
    const t0 = run.t;
    const r = run(1.2, (t) => { const p = (t - t0) / 0.5; const h = p < 1 ? 0.6 * Math.sin(Math.PI * p) : 0; return frame({ up: h }); }, { g, calib });
    assert.deepEqual(r.moves.map((x) => x.m), ['up']);
  },
  'Kniebeuge = einmal down, Vorbeugen nicht'() {
    const calib = calibrate();
    const g = new Gestures();
    const t0 = run.t;
    const r = run(1.5, (t) => (t - t0 < 0.8 ? frame({ up: -0.8, knee: 0.08 }) : frame()), { g, calib });
    assert.deepEqual(r.moves.map((x) => x.m), ['down']);
    const lean = run(1.5, () => frame({ up: 0, shUp: -0.6 }), { calib });
    assert.deepEqual(lean.moves, []);
  },
  'Hüfte über/unter Grundlinie ± Abstand = Sprung/Rollen, auch langsam; erst nach Rückkehr erneut'() {
    const calib = calibrate();
    const g = new Gestures();
    const t0 = run.t;
    // slowly up over 1 s, hold, back, slowly down, hold, back
    const r = run(5, (t) => {
      const s = t - t0;
      const up = s < 1 ? 0.4 * s : s < 1.5 ? 0.4 : s < 2 ? 0 : s < 3 ? -0.8 * (s - 2) : s < 4 ? -0.8 : 0;
      return frame({ up, shUp: 0 });
    }, { g, calib });
    assert.deepEqual(r.moves.map((x) => x.m), ['up', 'down']);
    assert.ok(r.moves[0].t - t0 > 0.5 && r.moves[0].t - t0 < 0.75, 'Sprung nicht an der Grenze ausgelöst');
  },
  'Ausholen zum Sprung (Hüfte kurz 0,45 runter, dann hoch) = nur Sprung, kein Rollen'() {
    const calib = calibrate();
    const g = new Gestures();
    const t0 = run.t;
    const r = run(1.5, (t) => {
      const s = t - t0;
      const up = s < 0.3 ? -0.45 * Math.sin((Math.PI / 2) * (s / 0.3)) : s < 0.5 ? -0.45 + 1.05 * ((s - 0.3) / 0.2) : s < 0.9 ? 0.6 * (1 - (s - 0.5) / 0.4) : 0;
      return frame({ up });
    }, { g, calib });
    assert.deepEqual(r.moves.map((x) => x.m), ['up']);
  },
  'Joggen-Wächter: Warnung erst nach Verzögerung, Abbruch nach Countdown, Weiterjoggen rettet'() {
    const guard = new JogGuard();
    guard.reset(0);
    let s;
    for (let i = 0; i < (POSE.guard.warnDelay - 0.1) * FPS; i++) s = guard.update(1 / FPS, false);
    assert.ok(!s.warning, 'Warnung kommt zu früh');
    for (let i = 0; i < 1 * FPS; i++) s = guard.update(1 / FPS, false);
    assert.ok(s.warning && !s.abort);
    s = guard.update(1 / FPS, true);
    assert.ok(!s.warning);
    for (let i = 0; i < (POSE.guard.warnDelay + POSE.guard.countdown + 0.1) * FPS && !s.abort; i++) s = guard.update(1 / FPS, false);
    assert.ok(s.abort);
  },
  'Joggen-Wächter: nach Sprung/Hocke keine Warnung während der Schonzeit'() {
    const guard = new JogGuard();
    guard.reset(0);
    let s;
    for (let i = 0; i < (POSE.guard.warnDelay + 1) * FPS; i++) s = guard.update(1 / FPS, false);
    assert.ok(s.warning);
    guard.pause();
    for (let i = 0; i < (POSE.guard.afterMove - 0.1) * FPS; i++) {
      s = guard.update(1 / FPS, false);
      assert.ok(!s.warning, 'Warnung in der Schonzeit');
    }
    for (let i = 0; i < (POSE.guard.warnDelay + 0.3) * FPS; i++) s = guard.update(1 / FPS, false);
    assert.ok(s.warning && s.left > POSE.guard.countdown - 0.5, 'Countdown nicht neu gestartet');
  },
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('FAIL ', name, '\n     ', e.message); }
}
process.exit(failed ? 1 : 0);
