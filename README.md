# Subway Run – played with your body

A three-lane endless runner (three.js, TypeScript, Vite) that you control by jogging in front of your webcam.
Body tracking uses Google MediaPipe Pose Landmarker and runs entirely in the browser: no backend, and camera pictures are never stored or sent.

Based on the open-source clone [DanielLin0516/SUBWAY-SURFERS](https://github.com/DanielLin0516/SUBWAY-SURFERS).
The original has no license file: fine for private use, ask the author before publishing anything.

## Play

1. `npm install`, then `npm run dev` and open <http://localhost:5173>
2. Allow camera access. Stand 2–3 m away so your whole upper body and hips are in the picture.
3. Stand still in the middle for 3 s. This calibrates your hip height, then the round starts by itself.

| Action | Body | Keyboard |
|---|---|---|
| Change lane | Hip in the left / middle / right third of the camera picture | ← → or A D |
| Run | Swing your arms like when jogging | – |
| Jump | Hip above the calibrated base line by a margin (jump up) | ↑, W or Space |
| Roll | Hip below the base line by a larger margin (squat) | ↓ or S |
| Pause | Leave the picture (resumes when you are back for 1 s) | Esc or P |
| Body / keyboard control | – | K |
| Sound on/off | – | M |

**Keep jogging:** when you stop swinging your arms for about 1 s, a big **"Joggen!"** appears with a 3 s countdown. Jog again to keep going, otherwise the round ends like a crash. Right after a jump or roll there is a 2 s grace period.
On the result screen, jog for 1.5 s or stand still for 3 s to start the next round.

The camera preview in the bottom-left corner shows your skeleton, the three lane thirds (yours is highlighted) and the jump (blue), base (white) and roll (red) lines.

## Develop

```bash
npm install            # also copies the MediaPipe WASM and downloads the pose model to public/mediapipe/
npm run dev            # http://localhost:5173  (add ?debug for live measurements)
npm run build          # type-check + build to dist/
npm run type-check     # tsc only
npm run test:gestures  # gesture tests without a webcam (tests/gestures.mjs)
npm run preview        # serve dist/ on http://localhost:4173
```

### Tuning

All thresholds and times are in [`src/pose/config.ts`](src/pose/config.ts), for example:

| Setting | Meaning |
|---|---|
| `lane.margin` | how far past a third's border the hip must go before the lane changes |
| `jump.rise` / `crouch.drop` | jump / roll margins above / below the calibrated hip height (in shoulder widths) |
| `jog.*` | arm swing needed to count as jogging |
| `guard.*` | warning delay, countdown, grace periods |
| `detectEvery` | run pose detection on every n-th camera frame |

Open the game with `?debug` to see FPS, detection time, latency and the current values. Rules and the change log of the thresholds are in [`docs/gesten.md`](docs/gesten.md).

### Performance

Pose detection runs in a Web Worker ([`src/pose/poseWorker.ts`](src/pose/poseWorker.ts)) on every second camera frame, so it never blocks drawing: the game holds 60 FPS with the camera on.
The worker is an ES module (`worker.format: 'es'` in `vite.config.ts`), which MediaPipe needs to load its WASM loader there.

### Tests

- `npm run test:gestures` feeds synthetic landmark sequences through the gesture code (lanes, jogging, jump, roll, "Joggen!" guard).
- The original game tests drive the built game in headless Chrome through the DevTools protocol. Open the page with `?test` to get `window.__run`; body control is off in this mode.

```bash
npm run build && npm run preview &
chrome --headless=new --remote-debugging-port=9222 &
CDP_PORT=9222 GAME_URL=http://127.0.0.1:4173/ node tests/e2e.mjs     # collision, feel, map, pools, shaders
CDP_PORT=9222 GAME_URL=http://127.0.0.1:4173/ node tests/input.mjs   # swipes and keys
```

The 3D models in `public/assets/` are prebuilt (`npm run assets` needs Blender on macOS and is not needed).

## Layout

```
src/pose/     body control: config.ts, camera.ts, landmarker.ts + poseWorker.ts (MediaPipe), smoothing.ts,
              calibration.ts, gestures.ts (pure functions), jogGuard.ts, overlay.ts, index.ts (glue to main.ts)
src/sim/      game rules, no three.js: sim.ts (runner, collision, pickups), track.ts (map + path search)
src/view/     three.js: world.ts (scene, camera), player.ts, pools.ts (instancing), fx.ts, textures.ts
src/          main.ts (states, loop, test hook), ui.ts, input.ts, audio.ts, i18n.ts, storage.ts
tools/        pose_assets.mjs (MediaPipe files), build_assets.py (Blender), slim_glb.mjs
tests/        gestures.mjs, browser tests
docs/         architecture, gestures, decisions (German)
```

Changes to the original game are kept small and marked with `// pose:` so updates from upstream stay easy.
See [`BACKLOG.md`](BACKLOG.md) for what is done and what is next.
