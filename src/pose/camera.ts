// Webcam via getUserMedia. Pictures stay in the browser: nothing is stored or sent.
import { POSE } from './config';

export class CameraError extends Error {}

export async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('Dieser Browser kann nicht auf die Kamera zugreifen.');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: POSE.camera.width }, height: { ideal: POSE.camera.height }, frameRate: { ideal: POSE.camera.fps }, facingMode: 'user' },
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new CameraError('Kamera-Zugriff verweigert. Bitte in der Adressleiste erlauben und neu laden.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new CameraError('Keine Kamera gefunden.');
    if (name === 'NotReadableError') throw new CameraError('Die Kamera wird gerade von einem anderen Programm benutzt.');
    throw new CameraError('Kamera konnte nicht gestartet werden.');
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  return stream;
}
