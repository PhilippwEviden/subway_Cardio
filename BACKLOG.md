# Backlog: Subway-Surfers-Klon per Webcam steuern

Ziel: Am PC vor der Webcam joggen und einen Subway-Surfers-Klon mit dem Körper steuern.
Hüfte nach links oder rechts = Spurwechsel, Arme schwingen wie beim Joggen = Charakter läuft,
echter Sprung = Springen, echte Hocke = Rollen. Wer aufhört zu joggen, wird gewarnt und dann abgebrochen.

## Spiel

Wir nutzen den Open-Source-Klon [DanielLin0516/SUBWAY-SURFERS](https://github.com/DanielLin0516/SUBWAY-SURFERS):
ein 3-Spuren-Endless-Runner mit three.js, TypeScript und Vite.

- Online-Version: <https://subway-surfers-threejs.vercel.app/> (laut README noch eine **ältere** Version)
- Lokal: `npm install`, dann `npm run dev` → <http://localhost:5173>
- Tasten: ← → (Spur), ↑ / Leertaste (Springen), ↓ (Rollen), Esc / P (Pause)
- Im Code laufen alle Eingaben über `onAction('left' | 'right' | 'up' | 'down' | 'pause')` in `src/main.ts`.
  Spielende passiert über das `crash`-Ereignis, das den Ergebnis-Bildschirm zeigt.
- Das Repo hat keine Lizenzdatei. Für privaten Gebrauch unproblematisch, vor einer Veröffentlichung den Autor fragen.

Weil wir den Code haben, bauen wir die Körpersteuerung **direkt ins Spiel** ein, statt Tasten von außen zu simulieren.
Das macht den Abbruch bei Nicht-Joggen einfach und vermeidet Probleme mit dem Fensterfokus.

## Technik

| Baustein | Wahl | Warum |
|---|---|---|
| Spiel | Fork des Klons (TypeScript, three.js, Vite) | Läuft im Browser, Code anpassbar |
| Körpererkennung | Google MediaPipe Pose Landmarker für das Web (`@mediapipe/tasks-vision`) | 33 Körperpunkte in Echtzeit, läuft lokal im Browser (WebGL/GPU), kostenlos |
| Webcam | `getUserMedia` im Browser | Kein zusätzliches Programm nötig |
| Einstellungen | `src/pose/config.ts` | Alle Schwellenwerte an einer Stelle |

Ablauf pro Frame: Webcam-Bild → Pose Landmarker → Punkte glätten → Gesten erkennen → `onAction(...)` bzw. Joggen-Status ans Spiel.

## Stand (2026-12-14)

Erste spielbare Version mit Körpersteuerung steht (`src/pose/`). Starten: `npm install`, `npm run dev`, Kamera erlauben,
3 s ruhig in der Mitte stehen → Runde startet. `K` schaltet auf Tastatur, `?debug` zeigt Messwerte.

- Geprüft: Type-Check, Build, Gesten-Tests mit synthetischen Bewegungen (`npm run test:gestures`), Spiel startet mit Webcam,
  Kalibrierung und Ergebnis-Bildschirm laufen, Tastatur und `K` funktionieren, 51 FPS mit Kamera.
- Noch offen: Akzeptanzkriterien mit echtem Joggen vor der Kamera (2 bis 3 m) prüfen und Schwellen in `src/pose/config.ts` tunen,
  Story 6.2 (Licht, halbe Person, zweite Person).

## Prioritäten

- **P1** = nötig für ein erstes spielbares Ergebnis (MVP)
- **P2** = macht es gut spielbar
- **P3** = nice to have

---

## Epic 1: Grundgerüst und Körpererkennung (P1)

### 1.1 Spiel übernehmen und lokal starten (P1)
- [x] Repo forken bzw. nach `C:\Sources\subway surfer` klonen (Node 22)
- [x] `npm install` und `npm run dev`, Spiel per Tastatur testen

**Akzeptanz:** Das Spiel läuft lokal unter `localhost:5173` und lässt sich mit den Pfeiltasten spielen.

### 1.2 Webcam und Pose einbinden (P1)
- [x] `@mediapipe/tasks-vision` installieren, Pose Landmarker (Modell `lite`) im Modus `VIDEO` starten
- [x] Webcam-Zugriff per `getUserMedia`, Hinweis, wenn die Kamera verweigert wird
- [x] Kleines Kamera-Vorschaufenster mit Skelett-Overlay in einer Ecke

**Akzeptanz:** Skelett folgt dem Körper flüssig bei 2 bis 3 m Abstand. Das Spiel bleibt dabei bei mindestens 45 FPS.

### 1.3 Punkte glätten (P1)
- [x] Glättung der Hüft-, Schulter- und Handgelenkspunkte (z. B. One-Euro-Filter)

**Akzeptanz:** Bei Stillstand zittern die Punkte sichtbar weniger als ungefiltert.

### 1.4 Startkalibrierung (P1)
- [x] Vor dem Start 3 Sekunden ruhig in der Mitte stehen → Mitte, Schulterbreite und Grundhöhe der Hüfte speichern
- [x] Countdown im Bild, Spiel startet danach automatisch

**Akzeptanz:** Nach der Kalibrierung startet die Runde ohne Tastatur.

---

## Epic 2: Spurwechsel über die Hüfte (P1)

### 2.1 Spurwechsel auslösen (P1)
- [x] Hüftmitte = Mittelpunkt aus linker und rechter Hüfte (Landmarks 23 und 24)
- [x] Spur nach Position statt Bewegung (2026-12-14, Wunsch des Users): Kamerabild in drei Drittel geteilt, Hüfte im linken / mittleren / rechten Drittel = linke / mittlere / rechte Spur. Weicht die Spielspur ab, wird `onAction('left' | 'right')` ausgelöst, bis sie passt.
- [x] Kleine Überlappung an den Drittelgrenzen, damit die Spur auf der Grenze nicht flackert
- [x] Drittel und aktive Spur in der Kamera-Vorschau eingezeichnet
- [x] Bild gespiegelt auswerten, damit links für den Spieler auch links im Spiel ist

**Akzeptanz:** Steht die Hüfte in einem Drittel, läuft die Figur auf der zugehörigen Spur, auch nach verpassten oder langsamen Bewegungen. Kein Flackern an den Grenzen, keine Fehlauslösung beim Joggen auf der Stelle.

---

## Epic 3: Joggen mit den Armen (P1)

### 3.1 Armschwung erkennen (P1)
- [x] Handgelenke (15, 16) relativ zu den Schultern (11, 12) verfolgen
- [x] Joggen erkannt, wenn die Arme gegenläufig auf und ab schwingen (Richtungswechsel pro Sekunde über Schwelle)
- [x] Status mit kurzer Verzögerung (ca. 0,5 s), damit eine kurze Pause nicht sofort zählt

**Akzeptanz:** Status "joggt" erscheint innerhalb von 1 s nach Beginn des Armschwungs und verschwindet innerhalb von 1 s nach Ende.

### 3.2 Joggen-Pflicht: Warnung, dann Abbruch (P1)
- [x] Hört der Spieler auf zu joggen, erscheint groß "Joggen!" mit Countdown (3 s, in `src/pose/config.ts` einstellbar)
- [x] Wird im Countdown wieder gejoggt, verschwindet die Warnung, das Spiel läuft weiter
- [x] Läuft der Countdown ab, endet die Runde wie bei einem Crash (gleicher Weg wie das `crash`-Ereignis), mit Hinweis "Du hast aufgehört zu joggen"
- [x] Neue Runde nach erneuter Kalibrierung bzw. durch Weiterjoggen auf dem Ergebnis-Bildschirm

**Akzeptanz:** Aufhören zu joggen zeigt nach etwa 1 bis 2 s "Joggen!" (Verzögerung `guard.warnDelay`, auf Wunsch des Users, 2026-12-14). Nach Sprung oder Hocke kommt 2 s lang keine Warnung. Nach Ablauf des Countdowns zeigt das Spiel den Ergebnis-Bildschirm. Weiterjoggen innerhalb des Countdowns beendet nichts.

---

## Epic 4: Springen und Rollen mit echtem Sprung und echter Hocke (P2)

### 4.1 Sprung erkennen (P2)
- [x] Hüfte höher als Grundlinie (Hüfthöhe aus der Kalibrierung) minus Abstand → `onAction('up')` (vereinfacht 2026-12-14, Wunsch des Users)

**Akzeptanz:** Echter Sprung löst aus, Joggen auf der Stelle nicht.

### 4.2 Hocke erkennen (P2)
- [x] Hüfte tiefer als Grundlinie plus Abstand → `onAction('down')`

**Akzeptanz:** Kniebeuge löst Rollen aus, Vorbeugen ohne Hocke nicht.

---

## Epic 5: Bedienung und Feintuning (P2)

### 5.1 Status-Anzeige (P2)
- [x] Im Spiel anzeigen: Person erkannt / joggt / Hüfte links-mitte-rechts / Steuerung aktiv

### 5.2 Steuerung umschalten (P2)
- [x] Taste (z. B. `K`) schaltet zwischen Körper- und Tastatursteuerung um, zum Testen

### 5.3 Debug-Modus (P2)
- [x] Mit `?debug` in der URL Messwerte und Schwellen einblenden

---

## Epic 6: Qualität (P2)

### 6.1 Latenz messen (P2)
- [x] Zeit von Bewegung bis Aktion im Spiel loggen

**Akzeptanz:** Unter 150 ms im Mittel.

### 6.2 Robustheit (P2)
- [ ] Verhalten bei schlechtem Licht, Person halb im Bild, zweite Person im Bild
- [x] Bei verlorenem Tracking: Spiel pausieren statt Aktionen auszulösen

### 6.3 Gesten-Tests (P3)
- [x] Gestenerkennung mit aufgezeichneten Landmark-Sequenzen testen (ohne Webcam), z. B. über den vorhandenen `?test`-Modus

---

## Später (P3)

- Laufgeschwindigkeit im Spiel an das Jogging-Tempo koppeln (über `speedAt` in `src/config.ts`)
- Cardio-Statistiken (Dauer, Schritte, geschätzte Kalorien)
- Eigene Online-Version deployen
- Mehrere Profile mit eigener Kalibrierung

## Entscheidungen

- Spiel: Klon DanielLin0516/SUBWAY-SURFERS, Steuerung wird direkt im Spiel eingebaut.
- Springen nur durch echten Sprung, Rollen nur durch echte Hocke.
- Nicht joggen führt zur Warnung "Joggen!" mit 3 s Countdown und danach zum Abbruch der Runde.
- Weitere Entscheidungen: `docs/entscheidungen.md`
