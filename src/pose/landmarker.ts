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
  private frameNo = 0;
  private inferenceTimer = '';
  private frameStartTime = 0;
  private pendingFrame: { video: HTMLVideoElement; timeMs: number } | null = null;
  private processingFrame = false;

  private constructor(private worker: Worker, private onResult: OnResult) {
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type !== 'result') return;
      this.detectMs = m.ms;
      if (this.inferenceTimer) {
        const totalTime = performance.now() - this.frameStartTime;
        const workerOverhead = totalTime - m.ms;
        logger.endTimer(this.inferenceTimer, {
          inference_ms: m.ms.toFixed(2),
          total_ms: totalTime.toFixed(2),
          overhead_ms: workerOverhead.toFixed(2),
          landmarks: m.lm?.length || 0,
          queued: this.pendingFrame ? 'yes' : 'no'
        });
        this.inferenceTimer = '';
      }
      this.onResult(m.lm, m.t);
      this.processingFrame = false;

      // Wenn eine Frame in der Queue wartet, sofort verarbeiten
      if (this.pendingFrame) {
        const pf = this.pendingFrame;
        this.pendingFrame = null;
        this.send(pf.video, pf.timeMs);
      }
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

  /** Call once per camera frame. Sends it to the worker unless skipped. Queue frames if worker is busy. */
  offer(video: HTMLVideoElement, timeMs: number) {
    if (this.frameNo++ % POSE.detectEvery !== 0) return;
    if (!this.processingFrame) {
      this.send(video, timeMs);
    } else {
      logger.log('frame_queued', { timeMs });
      this.pendingFrame = { video, timeMs };
    }
  }

  private send(video: HTMLVideoElement, timeMs: number) {
    this.processingFrame = true;
    this.inferenceTimer = `pose_inference_${timeMs}`;
    this.frameStartTime = performance.now();
    logger.startTimer(this.inferenceTimer);
    logger.startTimer('createImageBitmap');
    createImageBitmap(video).then(
      (bitmap) => {
        logger.endTimer('createImageBitmap', { result: 'success' });
        logger.startTimer('postMessage_to_worker');
        this.worker.postMessage({ type: 'frame', bitmap, t: timeMs }, [bitmap]);
        logger.endTimer('postMessage_to_worker', { result: 'sent' });
      },
      () => {
        this.processingFrame = false;
        logger.endTimer('createImageBitmap', { result: 'failed' });
        if (this.inferenceTimer) {
          logger.endTimer(this.inferenceTimer, { result: 'bitmap_creation_failed' });
          this.inferenceTimer = '';
        }
      },
    );
  }
}
