import fs from 'fs';
import os from 'os';
import path from 'path';
import { DownloadItem } from '../../shared/types';

/** Browser partial-file suffixes (Chrome/Edge, Firefox, Safari-style, Opera, IDM-ish). */
const PARTIAL = /\.(crdownload|part|partial|download|opdownload|tmp)$/i;

/** "report.pdf.crdownload" → "report.pdf"; Chrome's "Unconfirmed 123456.crdownload" → "Downloading…" */
export function displayName(file: string): string {
  const base = file.replace(PARTIAL, '');
  if (/^Unconfirmed \d+$/i.test(base) || /^\.?com\.google\.Chrome/i.test(base)) return 'Downloading…';
  return base;
}

export function isPartial(file: string): boolean {
  return PARTIAL.test(file);
}

/**
 * Watches the Downloads folder (event-driven, not polling) so the notch can
 * show a live "downloading" activity and a finished notice — Zenith's
 * download live activity, the Windows way. File sizes are only stat'ed
 * every 2s while something is actually downloading.
 */
export class DownloadWatcher {
  private watcher: fs.FSWatcher | null = null;
  private active = new Map<string, DownloadItem>();
  private poll: NodeJS.Timeout | null = null;
  private readonly dir: string;

  constructor(
    private readonly onChange: (items: DownloadItem[]) => void,
    private readonly onFinished: (finalName: string, fullPath: string) => void,
    dir?: string,
  ) {
    this.dir = dir ?? path.join(os.homedir(), 'Downloads');
  }

  list(): DownloadItem[] {
    return [...this.active.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  }

  start(): void {
    if (this.watcher || !fs.existsSync(this.dir)) return;
    try {
      this.watcher = fs.watch(this.dir, { persistent: false }, (_event, name) => {
        if (name) this.touch(String(name));
      });
      this.watcher.on('error', () => this.stop());
    } catch {
      this.watcher = null;
    }
  }

  stop(): void {
    this.watcher?.close();
    this.watcher = null;
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  private touch(file: string): void {
    const full = path.join(this.dir, file);
    if (isPartial(file)) {
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        // partial removed (finished or cancelled) — handled below
        if (this.active.delete(file)) this.emit();
        this.checkFinished();
        return;
      }
      this.active.set(file, { name: displayName(file), sizeBytes: size, updatedAt: Date.now() });
      this.ensurePoll();
      this.emit();
      return;
    }
    // A non-partial file appeared: if it matches an active partial, the download finished.
    for (const key of this.active.keys()) {
      if (key.replace(PARTIAL, '') === file || displayName(key) === 'Downloading…') {
        if (!fs.existsSync(path.join(this.dir, key))) {
          this.active.delete(key);
          this.emit();
          if (fs.existsSync(full)) this.onFinished(file, full);
          break;
        }
      }
    }
  }

  private checkFinished(): void {
    if (this.active.size === 0 && this.poll) {
      clearInterval(this.poll);
      this.poll = null;
    }
  }

  private ensurePoll(): void {
    if (this.poll) return;
    this.poll = setInterval(() => {
      let changed = false;
      for (const [file, item] of this.active) {
        try {
          const size = fs.statSync(path.join(this.dir, file)).size;
          if (size !== item.sizeBytes) {
            this.active.set(file, { ...item, sizeBytes: size, updatedAt: Date.now() });
            changed = true;
          }
        } catch {
          this.active.delete(file);
          changed = true;
        }
      }
      // Stale partials (browser crashed) stop showing after 10 minutes without growth.
      for (const [file, item] of this.active) {
        if (Date.now() - item.updatedAt > 10 * 60_000) {
          this.active.delete(file);
          changed = true;
        }
      }
      if (changed) this.emit();
      this.checkFinished();
    }, 2000);
  }

  private emit(): void {
    this.onChange(this.list());
  }
}
