# Logging-System zur Optimierung

Das Logging-System ermöglicht es, jeden Schritt im Programm mit Timestamps zu verfolgen und Leistungsbottlenecks zu identifizieren.

## Aktivierung

Das Logging ist standardmäßig **deaktiviert**. Zum Aktivieren:

1. `.env` öffnen (im Root des Projekts)
2. `VITE_LOGGING` auf `true` setzen:
   ```
   VITE_LOGGING=true
   ```
3. Dev-Server neu starten: `npm run dev`

## Verwendung im Code

Logger importieren:
```typescript
import { logger } from './pose/logger';
```

### Einfaches Logging
```typescript
// Ein einzelner Schritt mit automatischer Dauer
logger.log('pose_detection_complete', { fps: 30, landmarkCount: 33 });
logger.log('gesture_recognized', { gesture: 'jump' });
```

### Mit Timer für längere Operationen
```typescript
// Timer starten
logger.startTimer('video_frame_processing');

// ... komplexe Operation ...

// Timer beenden und Dauer messen
logger.endTimer('video_frame_processing', { framesProcessed: 100 });
```

### Logs exportieren

Im Browser-Console:
```javascript
// Aktuelle Logs anschauen
console.log(__logger.getLogs());

// Logs als CSV herunterladen
__logger.downloadLogs();

// Logs als Markdown herunterladen
__logger.downloadLogsAsMarkdown();

// Zusammenfassung mit Statistiken anzeigen
__logger.printSummary();

// Logs als formatierter Text anschauen
console.log(__logger.exportLogs());

// Logs als Markdown anschauen
console.log(__logger.exportToMarkdown());

// Logs löschen
__logger.clear();
```

## Automatisches Speichern nach Spielrunde

Wenn Logging aktiviert ist (`VITE_LOGGING=true`), wird nach jeder Spielrunde automatisch:
1. Eine Markdown-Datei mit allen Logs heruntergeladen
2. Der Dateiname: `game-logs-{TIMESTAMP}.md`
3. Die Datei enthält Statistiken und alle Log-Einträge in einer Tabelle

## Beispielintegration

In `src/pose/gestures.ts` oder anderen Pose-Erkennungs-Modulen:

```typescript
import { logger } from './logger';

export function detectJump(landmarks: Landmark[]): boolean {
  logger.startTimer('jump_detection');
  
  const hips = getHips(landmarks);
  const isJump = calculateHeight(hips) > THRESHOLD;
  
  logger.endTimer('jump_detection', { 
    hipHeight: hips.y,
    isJump 
  });
  
  return isJump;
}
```

## Logs in der Konsole

Wenn Logging aktiv ist, sieht die Browser-Konsole etwa so aus:

```
[2026-12-17T14:30:45.123Z] camera_initialized (+0.45ms)
[2026-12-17T14:30:45.234Z] pose_model_loaded (+111.00ms)
[2026-12-17T14:30:45.456Z] calibration_started (+222.00ms) | { duration: "3000.00" }
[2026-12-17T14:30:48.567Z] gesture_jog_detected (+3111.00ms) | { wrist_amp: 0.35 }
```

## Performance-Analyse

Mit `__logger.printSummary()` erhält man eine Tabelle:
- **totalEntries**: Anzahl geloggter Einträge
- **totalTime**: Gesamtzeit seit dem ersten Log
- **stepCounts**: Wie oft jeder Schritt aufgerufen wurde
- **avgDurations**: Durchschnittliche Dauer pro Schritt in ms

Damit lassen sich Performance-Bottlenecks schnell identifizieren.

## Best Practices

1. **Aussagekräftige Schritt-Namen** verwenden: `pose_detection_complete` statt `done`
2. **Details als Objekt mitgeben**: Wichtige Metriken und Zustände für Kontext
3. **Timer für längere Operationen**: Erkennt Performance-Probleme
4. **Nach dem Debuggen deaktivieren**: Performance-Impact ist minimal, aber trotzdem `VITE_LOGGING=false` setzen

## Dateistruktur

- `src/pose/logger.ts` — Die Logger-Implementierung
- `.env` — Konfiguration (VITE_LOGGING)
- `src/pose/config.ts` — Zentrale Config (auch `LOGGING` exportiert)
