// Camera preview with skeleton, status chips, big messages and the ?debug readout.
import type { Pt } from './smoothing';

const CSS = `
#pose{position:fixed;inset:0;pointer-events:none;z-index:20;font-family:inherit}
#pose-cam{position:absolute;left:12px;bottom:12px;width:240px;height:180px;border-radius:14px;background:rgba(10,16,30,.7);border:2px solid rgba(255,255,255,.25)}
#pose-status{position:absolute;left:12px;bottom:200px;display:flex;flex-wrap:wrap;gap:6px;width:240px}
#pose-status span{background:rgba(18,26,44,.78);border-radius:10px;padding:4px 9px;font-size:13px;font-weight:700}
#pose-status .ok{background:#2fb36b}#pose-status .bad{background:#ff5a64}#pose-status .off{opacity:.6}
#pose-banner{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:rgba(18,26,44,.85);border-radius:16px;padding:10px 20px;font-size:clamp(16px,2.4vw,22px);font-weight:800;text-align:center;max-width:90vw;display:none}
#pose-banner.on{display:block}
#pose-banner small{display:block;font-size:14px;font-weight:600;opacity:.85;margin-top:4px}
#pose-banner i{display:block;height:6px;border-radius:3px;background:#ffc23d;margin-top:8px;transform-origin:left}
#pose-big{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);text-align:center;font-weight:900;color:#fff;text-shadow:0 4px 0 rgba(0,0,0,.35);display:none}
#pose-big.on{display:block;animation:posepulse .6s ease-in-out infinite alternate}
#pose-big b{display:block;font-size:clamp(54px,12vw,120px);color:#ff5a64}
#pose-big span{font-size:clamp(40px,8vw,80px)}
@keyframes posepulse{to{transform:translate(-50%,-50%) scale(1.08)}}
#pose-debug{position:absolute;right:12px;bottom:12px;margin:0;background:rgba(0,0,0,.7);padding:8px 10px;border-radius:10px;font:12px/1.4 ui-monospace,Consolas,monospace;white-space:pre;display:none}
#pose-debug.on{display:block}
`;

const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
];

export interface Status {
  enabled: boolean;
  person: boolean;
  jogging: boolean;
  side: -1 | 0 | 1;
  calibrated: boolean;
}

export class Overlay {
  private cam: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private status: HTMLElement;
  private banner: HTMLElement;
  private big: HTMLElement;
  private dbg: HTMLElement;
  private last = { status: '', banner: '', big: '' };

  constructor(debug: boolean) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'pose';
    root.innerHTML = `<canvas id="pose-cam" width="320" height="240"></canvas><div id="pose-status"></div>
      <div id="pose-banner"></div><div id="pose-big"></div><pre id="pose-debug"></pre>`;
    document.body.appendChild(root);
    this.cam = root.querySelector('#pose-cam')!;
    this.ctx = this.cam.getContext('2d')!;
    this.status = root.querySelector('#pose-status')!;
    this.banner = root.querySelector('#pose-banner')!;
    this.big = root.querySelector('#pose-big')!;
    this.dbg = root.querySelector('#pose-debug')!;
    this.dbg.classList.toggle('on', debug);
  }

  /** Mirrored camera picture with the skeleton on top; zone (0..2) marks the hip's third, -1 for none.
   *  levels: hip base line and the jump / roll lines (y in 0..1 of the picture). */
  draw(video: HTMLVideoElement | null, lm: Pt[] | undefined, good: boolean, zone = -1, levels?: { base: number; jump: number; roll: number }) {
    const { ctx, cam } = this;
    const w = cam.width, h = cam.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    if (video && video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h);
    if (lm) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = good ? '#3dff9a' : '#ffc23d';
      ctx.beginPath();
      for (const [a, b] of BONES) {
        if (!lm[a] || !lm[b] || lm[a].v < 0.3 || lm[b].v < 0.3) continue;
        ctx.moveTo(lm[a].x * w, lm[a].y * h);
        ctx.lineTo(lm[b].x * w, lm[b].y * h);
      }
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const i of [11, 12, 15, 16, 23, 24, 25, 26]) {
        if (!lm[i] || lm[i].v < 0.3) continue;
        ctx.beginPath();
        ctx.arc(lm[i].x * w, lm[i].y * h, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // lane thirds (the preview is mirrored, so left here is the player's left)
    if (zone >= 0) {
      ctx.fillStyle = 'rgba(61,255,154,.18)';
      ctx.fillRect((zone * w) / 3, 0, w / 3, h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    for (const x of [w / 3, (2 * w) / 3]) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    ctx.stroke();
    ctx.setLineDash([]);
    if (levels) {
      const line = (y: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, y * h);
        ctx.lineTo(w, y * h);
        ctx.stroke();
      };
      line(levels.jump, 'rgba(61,170,255,.9)');
      line(levels.base, 'rgba(255,255,255,.5)');
      line(levels.roll, 'rgba(255,90,100,.9)');
    }
  }

  setStatus(s: Status) {
    const chip = (cls: string, text: string) => `<span class="${cls}">${text}</span>`;
    const html = s.enabled
      ? chip(s.person ? 'ok' : 'bad', s.person ? 'Person erkannt' : 'Keine Person')
        + chip(s.jogging ? 'ok' : 'off', s.jogging ? 'joggt' : 'joggt nicht')
        + chip('', 'Hüfte ' + (s.side < 0 ? 'links' : s.side > 0 ? 'rechts' : 'Mitte'))
        + chip(s.calibrated ? 'ok' : 'off', s.calibrated ? 'kalibriert' : 'nicht kalibriert')
        + chip('', 'Körper (K)')
      : chip('off', 'Tastatur (K)');
    if (html !== this.last.status) { this.status.innerHTML = html; this.last.status = html; }
  }

  /** Message at the top; progress 0..1 draws a bar. Empty text hides it. */
  setBanner(text: string, sub = '', progress = -1) {
    const html = text ? text + (sub ? `<small>${sub}</small>` : '') + (progress >= 0 ? `<i style="transform:scaleX(${progress.toFixed(3)})"></i>` : '') : '';
    if (html === this.last.banner) return;
    this.last.banner = html;
    this.banner.innerHTML = html;
    this.banner.classList.toggle('on', !!text);
  }

  /** The big "Joggen!" warning with the seconds left; negative hides it. */
  setWarning(left: number) {
    const html = left >= 0 ? `<b>Joggen!</b><span>${Math.ceil(left)}</span>` : '';
    if (html === this.last.big) return;
    this.last.big = html;
    this.big.innerHTML = html;
    this.big.classList.toggle('on', left >= 0);
  }

  debug(text: string) {
    if (this.dbg.classList.contains('on')) this.dbg.textContent = text;
  }
}
