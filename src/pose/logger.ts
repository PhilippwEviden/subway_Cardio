// Logging system for performance optimization, only active when VITE_LOGGING=true
/// <reference types="vite/client" />

interface LogEntry {
  timestamp: number;
  time: string;
  step: string;
  duration?: number;
  details?: Record<string, unknown>;
}

class Logger {
  private logs: LogEntry[] = [];
  private enabled = import.meta.env.VITE_LOGGING === 'true';
  private timers = new Map<string, number>();
  private lastLogTime = performance.now();

  log(step: string, details?: Record<string, unknown>) {
    if (!this.enabled) return;

    const now = performance.now();
    const duration = now - this.lastLogTime;
    this.lastLogTime = now;

    const entry: LogEntry = {
      timestamp: now,
      time: new Date().toISOString(),
      step,
      duration,
      details,
    };

    this.logs.push(entry);
    console.log(
      `[${entry.time}] ${step}${duration > 0 ? ` (+${duration.toFixed(2)}ms)` : ''}`,
      details ? details : ''
    );
  }

  startTimer(id: string) {
    if (!this.enabled) return;
    this.timers.set(id, performance.now());
  }

  endTimer(id: string, details?: Record<string, unknown>) {
    if (!this.enabled) return;

    const start = this.timers.get(id);
    if (!start) {
      console.warn(`Timer "${id}" not found`);
      return;
    }

    const duration = performance.now() - start;
    this.timers.delete(id);

    this.log(`Timer: ${id}`, { duration: duration.toFixed(2), ...details });
  }

  getLogs(): LogEntry[] {
    return this.logs;
  }

  exportLogs(): string {
    const header = `Logging Export - ${new Date().toISOString()}\n${'='.repeat(80)}\n`;
    const lines = this.logs.map(
      (l) =>
        `${l.time} | ${l.step.padEnd(40)} | ${l.duration?.toFixed(2).padStart(8)}ms` +
        (l.details ? ` | ${JSON.stringify(l.details)}` : '')
    );

    return header + lines.join('\n');
  }

  downloadLogs() {
    if (!this.enabled) {
      console.warn('Logging is not enabled');
      return;
    }

    const csv = this.logsToCSV();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  exportToMarkdown(): string {
    if (this.logs.length === 0) return '# Keine Logs vorhanden';

    const summary = this.getSummary();
    const timestamp = new Date().toISOString();

    let markdown = `# Spielrunden-Logs\n\n`;
    markdown += `**Exportiert:** ${timestamp}\n`;
    markdown += `**Einträge:** ${this.logs.length}\n`;

    if (summary) {
      markdown += `**Gesamtzeit:** ${summary.totalTime}ms\n\n`;

      markdown += `## 📊 Statistik\n\n`;
      markdown += `| Schritt | Häufigkeit | Ø Dauer (ms) |\n`;
      markdown += `|--------|-----------|---------------|\n`;

      Object.entries(summary.stepCounts).forEach(([step, count]) => {
        const avgDuration = summary.avgDurations[step] || '—';
        markdown += `| ${step} | ${count} | ${avgDuration} |\n`;
      });
    }

    markdown += `\n## 📝 Detaillierte Logs\n\n`;
    markdown += `| Zeit | Schritt | Dauer (ms) | Details |\n`;
    markdown += `|------|---------|-----------|----------|\n`;

    this.logs.forEach((log) => {
      const time = new Date(log.time).toLocaleTimeString('de-DE');
      const duration = log.duration?.toFixed(2) || '—';
      const details = log.details ? JSON.stringify(log.details) : '—';
      markdown += `| ${time} | ${log.step} | ${duration} | ${details} |\n`;
    });

    return markdown;
  }

  downloadLogsAsMarkdown() {
    if (!this.enabled) {
      console.warn('Logging is not enabled');
      return;
    }

    const markdown = this.exportToMarkdown();
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `game-logs-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private logsToCSV(): string {
    const header = 'Time,Step,Duration (ms),Details\n';
    const rows = this.logs.map((l) => {
      const details = l.details ? JSON.stringify(l.details).replace(/"/g, '""') : '';
      return `"${l.time}","${l.step.replace(/"/g, '""')}","${l.duration?.toFixed(2) || ''}","${details}"`;
    });

    return header + rows.join('\n');
  }

  clear() {
    this.logs = [];
    this.timers.clear();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getSummary() {
    if (!this.enabled || this.logs.length === 0) return null;

    const totalTime = this.logs.length > 0
      ? this.logs[this.logs.length - 1].timestamp - this.logs[0].timestamp
      : 0;

    const stepCounts = this.logs.reduce(
      (acc, log) => {
        acc[log.step] = (acc[log.step] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    );

    const avgDurations = this.logs.reduce(
      (acc, log) => {
        if (log.duration !== undefined) {
          acc[log.step] = acc[log.step] || { total: 0, count: 0 };
          acc[log.step].total += log.duration;
          acc[log.step].count += 1;
        }
        return acc;
      },
      {} as Record<string, { total: number; count: number }>
    );

    return {
      totalEntries: this.logs.length,
      totalTime: totalTime.toFixed(2),
      stepCounts,
      avgDurations: Object.entries(avgDurations).reduce(
        (acc, [step, { total, count }]) => {
          acc[step] = (total / count).toFixed(2);
          return acc;
        },
        {} as Record<string, string>
      ),
    };
  }

  printSummary() {
    if (!this.enabled) return;
    const summary = this.getSummary();
    if (summary) {
      console.table(summary);
    }
  }
}

// Global logger instance
export const logger = new Logger();

// Window global for browser console access
declare global {
  interface Window {
    __logger?: Logger;
  }
}
if (typeof window !== 'undefined') {
  window.__logger = logger;
}
