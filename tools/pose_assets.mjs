// pose: copies the MediaPipe WASM files and downloads the pose model into public/mediapipe/,
// so the game loads everything from its own server. Runs automatically after `npm install`.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

const out = 'public/mediapipe';
const model = `${out}/pose_landmarker_lite.task`;
const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

mkdirSync(out, { recursive: true });
cpSync('node_modules/@mediapipe/tasks-vision/wasm', `${out}/wasm`, { recursive: true });
if (!existsSync(model)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model download failed: HTTP ${res.status}`);
  writeFileSync(model, Buffer.from(await res.arrayBuffer()));
}
console.log('pose assets ready in', out);
