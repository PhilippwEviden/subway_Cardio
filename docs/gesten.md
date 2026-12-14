# Gesten

MediaPipe Pose liefert 33 Punkte mit x, y normiert auf 0..1 (y wächst nach unten).
Alle Abstände relativ zur **Schulterbreite** rechnen, damit der Abstand zur Kamera egal ist.

## Verwendete Landmarks

| Nr. | Punkt |
|---|---|
| 11 / 12 | linke / rechte Schulter |
| 15 / 16 | linkes / rechtes Handgelenk |
| 23 / 24 | linke / rechte Hüfte |
| 25 / 26 | linkes / rechtes Knie |

## Regeln

| Geste | Erkennung | Aktion | Startwerte (zu tunen) |
|---|---|---|---|
| Spur links/Mitte/rechts | Position der Hüftmitte im (gespiegelten) Kamerabild: linkes / mittleres / rechtes Drittel = Spur 0 / 1 / 2; weicht die Spielspur ab, wird `left`/`right` ausgelöst, bis sie passt | `left` / `right` | Drittel verlassen erst 0,03 Bildbreite hinter der Grenze (gegen Flackern) |
| Joggen | Handgelenke schwingen gegenläufig auf und ab relativ zu den Schultern; Richtungswechsel zählen | Status "joggt" | mind. 1,5 Richtungswechsel/s je Arm (Fenster 1,2 s), Amplitude ≥ 0,3 × Schulterbreite, aus nach 0,7 s ohne Wechsel, Korrelation beider Handgelenke < 0,3 (gegenläufig) |
| Sprung | Hüfte steht höher als die Grundlinie aus der Kalibrierung minus Abstand (egal wie schnell) | `up` | Abstand 0,25 × Schulterbreite |
| Hocke | Hüfte steht tiefer als die Grundlinie aus der Kalibrierung plus Abstand | `down` | Abstand 0,6 × Schulterbreite |
| Nicht joggen | Status "joggt" fällt weg | "Joggen!" + Countdown, danach Abbruch | Warnung erst nach 1 s ohne Joggen, dann Countdown 3 s; nach Rundenstart/Fortsetzen 2 s Schonfrist; nach Sprung/Hocke und solange die Hüfte ≥ 0,15 × Schulterbreite von der Grundhöhe weg ist 2 s keine Warnung |
| Tracking verloren | keine Person oder Hüfte/Schultern unsicher | Spiel pausieren, nach 1 s wieder sichtbar fortsetzen | Sichtbarkeit < 0,5 für > 0,5 s |

Joggen auf der Stelle darf weder Sprung noch Spurwechsel auslösen. Bei Sprung und Hocke kurz sperren (ca. 0,4 s), damit eine Bewegung nur einmal zählt.

## Kalibrierung

Vor jeder Runde 3 s ruhig in der Mitte stehen (Hüfte bewegt sich < 0,12 × Schulterbreite). Gespeichert werden: Hüftmitte (x), Grundlinie der Hüfte (y), Schulterhöhe, Schulterbreite.
Die Grundlinie der Hüfte bleibt die ganze Runde so wie kalibriert. Nur die Schulterbreite folgt langsamen Änderungen (Zeitkonstante 3 s), z. B. wenn man näher an die Kamera rückt. Die Spur hängt nicht von der Kalibrierung ab, sondern nur davon, in welchem Drittel des Bildes die Hüfte steht.
In der Kamera-Vorschau: weiße Linie = Grundlinie, blau = Sprung-Grenze, rot = Roll-Grenze.

Auf dem Ergebnis-Bildschirm (frühestens 3 s nach dem Crash): 1,5 s weiterjoggen oder 3 s ruhig stehen (neue Kalibrierung) startet die nächste Runde.

Alle Abstände werden in Bildhöhen-Einheiten gerechnet (x wird mit dem Seitenverhältnis multipliziert), damit Schulterbreite und Höhen vergleichbar sind.

## Tests ohne Webcam

`npm run test:gestures` schickt synthetische Bewegungen (Spurwechsel, Joggen, gleichläufige Arme, Sprung, Hocke, Vorbeugen) durch `src/pose/gestures.ts`.

## Änderungsprotokoll der Schwellen

| Datum | Wert | alt → neu | Grund |
|---|---|---|---|
| 2026-12-14 | Joggen: Haltezeit | 0,5 s → "aus nach 0,7 s ohne Richtungswechsel" | Ersetzt die Haltezeit; so verschwindet "joggt" innerhalb von 1 s nach dem Stoppen |
| 2026-12-14 | Joggen: Korrelation | neu < 0,3 | Gleichläufiges Armschwingen soll nicht als Joggen zählen |
| 2026-12-14 | Sprung/Hocke: Schultern | neu 0,15 / 0,3 | Nur Hüfte anheben bzw. nur Vorbeugen soll nicht auslösen |
| 2026-12-14 | Joggen!: Verzögerung `guard.warnDelay` | 0 → 1 s | User: "Joggen!" kam viel zu schnell |
| 2026-12-14 | Joggen!: Schonzeit `guard.afterMove` / `guard.holdRise` | neu 2 s / 0,15 | User: beim Springen und Bücken kam sofort "Joggen!", weil die Arme dabei stillstehen |
| 2026-12-14 | Spur: `lane.trigger`/`lane.back` (0,35/0,15 × Schulterbreite) | → Bilddrittel, `lane.margin` 0,03 | User: Seitwärtsbewegungen wurden manchmal nicht erkannt; Position statt Bewegung |
| 2026-12-14 | Sprung/Hocke: Tempo (0,3 s), Schultern, Knie, mitwandernde Grundhöhe | entfernt; nur noch Hüfte vs. feste Grundlinie ± 0,25 / 0,4 | User: Hüfthöhe beim Start nehmen, mit Abstand nach oben = Springen, nach unten = Rollen |
| 2026-12-14 | `detectEvery` (Erkennungsrate) | jedes Kamerabild (30/s) → jedes 2. (15/s) | Für 60 FPS im Spiel; Gesten-Tests laufen mit 15/s und bleiben grün |
| 2026-12-14 | `crouch.drop` (Roll-Grenze) | 0,4 → 0,6 × Schulterbreite | User: beim Ausholen zum Sprung kam man so tief, dass versehentlich gerollt wurde |
