import type { LrcLine } from '../types';

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export interface ParsedLyrics {
  synced: boolean;
  lines: LrcLine[];
  plainLines: string[];
}

export function parseLrc(raw?: string): ParsedLyrics {
  if (!raw || !raw.trim()) {
    return { synced: false, lines: [], plainLines: [] };
  }

  const lines: LrcLine[] = [];
  const plainLines: string[] = [];
  const cleanedRaw = raw.replace(/^\uFEFF/, '');
  const rawLines = cleanedRaw.replace(/\r\n/g, '\n').split('\n');

  let offsetMs = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Check [offset:+/-ms]
    const offsetMatch = trimmed.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offsetMatch) {
      offsetMs = parseInt(offsetMatch[1], 10) || 0;
      continue;
    }

    // Skip metadata tags like [ar:...], [ti:...], [al:...], [by:...]
    if (/^\[(ar|ti|al|au|length|by|re|ve):.*\]$/i.test(trimmed)) {
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    TIMESTAMP_REGEX.lastIndex = 0;

    while ((match = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fracStr = match[3] || '0';
      const frac =
        fracStr.length === 1
          ? parseInt(fracStr, 10) / 10
          : fracStr.length === 2
            ? parseInt(fracStr, 10) / 100
            : parseInt(fracStr, 10) / 1000;
      timestamps.push(minutes * 60 + seconds + frac);
    }

    if (timestamps.length > 0) {
      const text = trimmed.replace(TIMESTAMP_REGEX, '').trim();
      for (const t of timestamps) {
        lines.push({
          time: Math.max(0, t + offsetMs / 1000),
          text: text || '♪ • • • ♪',
        });
      }
    } else {
      plainLines.push(trimmed);
    }
  }

  if (lines.length > 0) {
    lines.sort((a, b) => a.time - b.time);
    return { synced: true, lines, plainLines: lines.map((l) => l.text) };
  }

  return { synced: false, lines: [], plainLines };
}

export function findActiveLyricIndex(lines: LrcLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (currentTime >= lines[i].time - 0.08) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalCs = Math.round(safe * 100);
  const mins = Math.floor(totalCs / 6000);
  const secs = ((totalCs % 6000) / 100).toFixed(2).padStart(5, '0');
  return `[${String(mins).padStart(2, '0')}:${secs}]`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
