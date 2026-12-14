# CLAUDE.md

Anleitung für Claude in diesem Projekt. Sprache im Projekt: **Deutsch** (Antworten, Doku, Commit-Messages). Code-Bezeichner auf Englisch.

## Projekt in einem Satz

Ein Subway-Surfers-Klon im Browser, der per Webcam mit dem Körper gesteuert wird: Hüfte links/rechts = Spur wechseln, Arme schwingen wie beim Joggen = laufen, echter Sprung = springen, echte Hocke = rollen. Wer aufhört zu joggen, bekommt "Joggen!" und nach 3 s endet die Runde.

## Wichtige Dateien

- `BACKLOG.md`: Epics, Stories, Prioritäten (P1 zuerst). Erledigte Punkte dort abhaken.
- `docs/architektur.md`: Aufbau, Datenfluss, wo unser Code ins Spiel greift
- `docs/gesten.md`: Landmarks, Gesten-Regeln und Schwellenwerte
- `docs/entscheidungen.md`: bereits getroffene Entscheidungen (nicht neu aufrollen)

## Stack

- Spiel: Fork von [DanielLin0516/SUBWAY-SURFERS](https://github.com/DanielLin0516/SUBWAY-SURFERS), three.js 0.155, TypeScript 5.3, Vite 5, Node 22
- Körpererkennung: Google MediaPipe Pose Landmarker fürs Web, `@mediapipe/tasks-vision`, läuft lokal im Browser
- Webcam: `navigator.mediaDevices.getUserMedia`
- Kein Python, kein Backend, keine simulierten Tastendrücke

## Befehle

```bash
npm install          # lädt auch MediaPipe-WASM und Pose-Modell nach public/mediapipe/ (postinstall)
npm run dev          # http://localhost:5173  (?debug zeigt Messwerte)
npm run build        # Type-Check + Build nach dist/
npm run type-check   # nur tsc
npm run test:gestures # Gesten-Tests ohne Webcam (tests/gestures.mjs)
npm run preview      # dist/ auf http://localhost:4173
```

Tests des Originals laufen über Headless Chrome und die DevTools (siehe README des Spiels, `tests/e2e.mjs`, `tests/input.mjs`). Die Seite mit `?test` öffnen, dann gibt es `window.__run`.
`npm run assets` braucht Blender unter macOS: nicht ausführen, die fertigen Modelle liegen in `public/assets/`.

## Regeln für Änderungen

- Unser Code kommt nach `src/pose/`. Am Originalspiel nur kleine, klar markierte Eingriffe (Kommentar `// pose:`), damit Updates vom Original leicht bleiben.
- Gesten lösen dieselben Aktionen aus wie die Tastatur: `onAction('left' | 'right' | 'up' | 'down')` in `src/main.ts`. Keine Tastendrücke simulieren.
- Abbruch bei Nicht-Joggen läuft über denselben Weg wie das `crash`-Ereignis (Ergebnis-Bildschirm, Bestwert speichern).
- Die Tastatur muss immer weiter funktionieren (zum Testen und als Fallback).
- Alle Schwellenwerte zentral in `src/pose/config.ts`, nie als Zahlen im Code verstreut.
- Gesten-Logik als reine Funktionen (Landmarks rein, Ereignis raus), damit sie ohne Webcam testbar ist.
- Performance: Pose-Erkennung höchstens einmal pro Video-Frame, Spiel soll mit Kamera mindestens 45 FPS halten.
- Gespiegelte Kamera beachten: Bewegung des Spielers nach links muss im Spiel links sein.

## Nicht machen

- Keine Cardio-Statistiken, Kalorien oder Profile (erst "Später" im Backlog).
- Nichts veröffentlichen oder deployen: Das Original hat keine Lizenzdatei, vor einer Veröffentlichung muss der User den Autor fragen.
- Keine Webcam-Bilder speichern oder versenden.

## Arbeitsweise

- Vor einer Story die Akzeptanzkriterien im `BACKLOG.md` lesen und am Ende dagegen prüfen.
- Nach Änderungen `npm run type-check` laufen lassen.
- Schwellenwerte, die beim Testen angepasst wurden, mit Begründung in `docs/gesten.md` nachtragen.
