// Sends camera pictures to the pose worker (poseWorker.ts) and hands the body points back.
// Only one picture is in flight at a time, and only every n-th camera frame is sent (POSE.detectEvery).
import { POSE } from './config';
import { logger } from './logger';
import type { Pt } from './smoothing';

export type OnResult = (lm: Pt[] | undefined, timeMs: number) => void;

export class Landmarker {
  delegate = '';
  /** time the worker spent on the last picture */
  detectMs = 0;
  private busy = false;
  private frameNo = 0;
  private inferenceTimer = '';

  private constructor(private worker: Worker, private onResult: OnResult) {
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type !== 'result') return;
      this.busy = false;
      this.detectMs = m.ms;
      if (this.inferenceTimer) {
        logger.endTimer(this.inferenceTimer, { inference_ms: m.ms, landmarks: m.lm?.length || 0 });
        this.inferenceTimer = '';
      }
      this.onResult(m.lm, m.t);
    };
  }

  static create(onResult: OnResult): Promise<Landmarker> {
    const worker = new Worker(new URL('./poseWorker.ts', import.meta.url), { type: 'module' });
    const abs = (p: string) => new URL(p, document.baseURI).href;
    return new Promise((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        if (e.data.type === 'ready') {
          const lm = new Landmarker(worker, onResult);
          lm.delegate = e.data.delegate;
          resolve(lm);
        } else if (e.data.type === 'error') {
          worker.terminate();
          reject(new Error('Körpererkennung konnte nicht geladen werden: ' + e.data.message));
        }
      };
      worker.onerror = (e) => { worker.terminate(); reject(new Error('Pose-Worker: ' + e.message)); };
      worker.postMessage({ type: 'init', wasm: abs(POSE.wasm), model: abs(POSE.model) });
    });
  }

  /** Call once per camera frame. Sends it to the worker unless it is skipped or the worker is still busy. */
  offer(video: HTMLVideoElement, timeMs: number) {
    if (this.frameNo++ % POSE.detectEvery !== 0 || this.busy) return;
    this.busy = true;
    this.inferenceTimer = `pose_inference_${timeMs}`;
    logger.startTimer(this.inferenceTimer);
    createImageBitmap(video).then(
      (bitmap) => this.worker.postMessage({ type: 'frame', bitmap, t: timeMs }, [bitmap]),
      () => {
        this.busy = false;
        if (this.inferenceTimer) {
          logger.endTimer(this.inferenceTimer, { result: 'bitmap_creation_failed' });
          this.inferenceTimer = '';
        }
      },
    );
  }
}
