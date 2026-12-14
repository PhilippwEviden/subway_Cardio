// Runs the MediaPipe Pose Landmarker off the main thread, so detection never blocks the game's drawing.
// In: { type: 'init', wasm, model } once, then { type: 'frame', bitmap, t } per camera picture.
// Out: { type: 'ready', delegate } | { type: 'result', lm, t, ms } | { type: 'error', message }.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

interface Ctx {
  postMessage(m: unknown): void;
  onmessage: ((e: MessageEvent) => void) | null;
}
const ctx = self as unknown as Ctx;
let pl: PoseLandmarker | null = null;

async function init(wasm: string, model: string) {
  // the ES-module loader works in module workers (the classic one needs importScripts)
  const files = await FilesetResolver.forVisionTasks(wasm, true);
  const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    pl = await make('GPU');
    return 'GPU';
  } catch (e) {
    console.warn('pose worker: GPU delegate failed, using CPU', e);
    pl = await make('CPU');
    return 'CPU';
  }
}

ctx.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      ctx.postMessage({ type: 'ready', delegate: await init(msg.wasm, msg.model) });
    } catch (err) {
      ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  if (msg.type === 'frame') {
    const bitmap = msg.bitmap as ImageBitmap;
    try {
      if (!pl) return;
      const t0 = performance.now();
      const res = pl.detectForVideo(bitmap, msg.t);
      const lm = res.landmarks[0]?.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 0 }));
      ctx.postMessage({ type: 'result', lm, t: msg.t, ms: performance.now() - t0 });
    } catch (err) {
      ctx.postMessage({ type: 'result', lm: undefined, t: msg.t, ms: 0 });
      console.warn('pose worker', err);
    } finally {
      bitmap.close();
    }
  }
};
