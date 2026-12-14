# Architektur

## Datenfluss pro Frame

```
Webcam (getUserMedia, <video>)
  → jedes n-te Kamerabild (POSE.detectEvery) als ImageBitmap an den Pose-Worker
  → PoseLandmarker.detectForVideo()  (MediaPipe im Web Worker, Modell "lite", Modus VIDEO)
  → Punkte zurück an den Haupt-Thread
  → Glättung (One-Euro-Filter)
  → Gesten-Erkennung (Spur, Joggen, Sprung, Hocke)
  → onAction(...) im Spiel  bzw.  Joggen-Wächter (Warnung, Abbruch)
```

## Ordnerstruktur (unser Code)

```
src/pose/
  config.ts        Schwellenwerte und Zeiten
  camera.ts        Webcam starten/stoppen, Fehler bei verweigertem Zugriff
  landmarker.ts    schickt Kamerabilder (ImageBitmap) an den Worker, jedes n-te Bild, nie zwei gleichzeitig
  poseWorker.ts    MediaPipe im Web Worker (Modul-Worker, eigener Thread), damit das Spiel nie blockiert
  smoothing.ts     One-Euro-Filter
  calibration.ts   3 s ruhig stehen → Mitte, Schulterbreite, Grundhöhe
  gestures.ts      reine Funktionen: Spur, Joggen, Sprung, Hocke
  jogGuard.ts      "Joggen!"-Countdown und Abbruch
  overlay.ts       Kamera-Vorschau mit Skelett, Statusanzeige, Debug (?debug)
  index.ts         verbindet alles mit main.ts
```

## Andockpunkte im Originalspiel

| Stelle | Datei | Zweck |
|---|---|---|
| `onAction(a: Action)` | `src/main.ts` | Gesten lösen hierüber left/right/up/down aus |
| `state` (`'start' \| 'play' \| 'pause' \| 'over'`) | `src/main.ts` | Joggen-Wächter nur bei `play` aktiv |
| `handle(ev)` Fall `'crash'` | `src/main.ts` | Vorbild für den Abbruch bei Nicht-Joggen (Ergebnis, Bestwert) |
| `play()`, `pause()`, `resume()` | `src/main.ts` | Start nach Kalibrierung, Pause bei verlorenem Tracking |
| `bindInput(...)` | `src/input.ts` | Tastatur bleibt unverändert aktiv |
| `ui.toast`, `ui.flash`, `ui.result` | `src/ui.ts` | Hinweise wie "Joggen!" anzeigen |
| `SPEED`, `speedAt` | `src/config.ts` | später: Tempo ans Joggen koppeln |
| `?test` und `window.__run` | `src/main.ts` | automatische Tests ohne Webcam |

Hinweis: Das Spiel pausiert automatisch, wenn der Tab unsichtbar wird (`visibilitychange`).

## Eingriffe ins Original (markiert mit `// pose:`)

- `src/main.ts`: `startPose({...})` nach `bindInput`, bekommt `state`, `onAction`, `play/pause/resume`, Neustart, Abbruch und `overTimer`.
- `src/sim/sim.ts`: `quit()` beendet die Runde mit demselben `crash`-Ereignis wie ein Unfall (Ergebnis, Bestwert).
- `package.json`: `postinstall`/`pose-assets` (`tools/pose_assets.mjs` kopiert MediaPipe-WASM und lädt das Modell nach `public/mediapipe/`, nicht im Git), `test:gestures`.
- `vite.config.ts`: `worker.format: 'es'`. Der Pose-Worker muss ein ES-Modul sein, weil MediaPipe dort seinen Loader per `import()` lädt (`FilesetResolver.forVisionTasks(pfad, true)`).

## Performance

Die Erkennung läuft im Web Worker und blockiert das Zeichnen nicht mehr. Gemessen am 2026-12-14: Spiel 60 FPS mit Kamera (vorher 31–51 FPS, als die Erkennung im Haupt-Thread lief), Erkennung ca. 75–80 ms pro Bild im Worker, Latenz Bewegung → Aktion ca. 80 ms.

Im `?test`-Modus startet die Körpersteuerung nicht, damit die automatischen Tests ohne Webcam laufen.
