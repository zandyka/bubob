import { spawn } from 'child_process';
import type { WingetState, WingetUpdate } from '../../shared/types';

/**
 * App updates through winget (Zenith's "brew outdated" panel, Windows edition).
 * Runs only when the user presses Check / Update; nothing polls.
 */

/**
 * Parses the table printed by `winget upgrade`:
 *
 *   Name        Id            Version  Available  Source
 *   ---------------------------------------------------
 *   Git         Git.Git       2.44.0   2.45.1     winget
 *   2 upgrades available.
 *
 * Column positions come from the header line, so names with spaces are fine.
 * Spinner frames and progress bars before the header (written with \r) are ignored.
 * Ids that winget shortened with "…" are flagged so we never upgrade the wrong package.
 */
export function parseWingetUpgrade(text: string): WingetUpdate[] {
  const lines = text.split(/\r\n|\n|\r/).map((l) => l.replace(/\s+$/, ''));
  const headerIdx = lines.findIndex((l) => /\bId\b/.test(l) && /\bVersion\b/.test(l) && /\bAvailable\b/.test(l));
  if (headerIdx < 0) return [];
  const header = lines[headerIdx];
  const col = (name: string) => header.search(new RegExp(`\\b${name}\\b`));
  const cId = col('Id');
  const cVer = col('Version');
  const cAvail = col('Available');
  const cSrc = col('Source');
  if (cId <= 0 || cVer <= cId || cAvail <= cVer) return [];

  const out: WingetUpdate[] = [];
  let i = headerIdx + 1;
  if (/^-{5,}/.test(lines[i]?.trim() ?? '')) i++;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) break; // a blank line ends the first table ("require explicit targeting" comes after)
    if (/^\d+\s+\S+.*\.$/.test(line.trim()) && line.length < cVer) break; // "3 upgrades available."
    if (line.length < cAvail) continue;
    const name = line.slice(0, cId).trim();
    const id = line.slice(cId, cVer).trim();
    const version = line.slice(cVer, cAvail).trim();
    const available = (cSrc > cAvail ? line.slice(cAvail, cSrc) : line.slice(cAvail)).trim();
    const source = cSrc > cAvail ? line.slice(cSrc).trim() : '';
    if (!id || !available || /\s/.test(id)) continue;
    out.push({ name: name || id, id, version, available, source, truncated: id.endsWith('…') });
  }
  return out;
}

/** Safe winget id: letters, digits and . - _ + only. Blocks argument injection. */
export function isSafeWingetId(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9.\-_+]{0,127}$/.test(id);
}

type RunFn = (args: string[], timeoutMs: number) => Promise<{ code: number; out: string }>;

function runWinget(args: string[], timeoutMs: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = spawn('winget', args, { windowsHide: true });
    } catch {
      resolve({ code: -1, out: 'winget not found' });
      return;
    }
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout?.on('data', (d) => { if (out.length < 2_000_000) out += d.toString(); });
    child.stderr?.on('data', (d) => { if (out.length < 2_000_000) out += d.toString(); });
    child.on('error', () => { clearTimeout(timer); resolve({ code: -1, out: 'winget not found' }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out }); });
  });
}

const COMMON = ['--accept-source-agreements', '--disable-interactivity'];

export class WingetService {
  private state: WingetState = { status: 'idle', items: [], checkedAt: null, running: null, message: '' };

  constructor(
    private readonly onChange: (s: WingetState) => void = () => {},
    private readonly run: RunFn = runWinget,
  ) {}

  getState(): WingetState {
    return this.state;
  }

  private set(partial: Partial<WingetState>): void {
    this.state = { ...this.state, ...partial };
    this.onChange(this.state);
  }

  async check(): Promise<WingetState> {
    if (this.state.status === 'checking' || this.state.status === 'upgrading') return this.state;
    this.set({ status: 'checking', message: '' });
    const res = await this.run(['upgrade', ...COMMON], 90_000);
    if (res.code === -1 && /not found/.test(res.out)) {
      this.set({ status: 'missing', items: [], message: 'winget is not installed (get "App Installer" from the Microsoft Store).' });
      return this.state;
    }
    const items = parseWingetUpgrade(res.out);
    this.set({
      status: 'idle',
      items,
      checkedAt: Date.now(),
      message: items.length ? '' : 'Everything is up to date.',
    });
    return this.state;
  }

  /** Upgrades one package (by exact id) or everything ("all"). winget raises its own UAC prompt when needed. */
  async upgrade(target: string): Promise<WingetState> {
    if (this.state.status === 'upgrading' || this.state.status === 'checking') return this.state;
    const all = target === 'all';
    if (!all && !isSafeWingetId(target)) {
      this.set({ message: 'That package id looks odd, so Bubob skipped it.' });
      return this.state;
    }
    const args = all
      ? ['upgrade', '--all', '--silent', '--accept-package-agreements', ...COMMON]
      : ['upgrade', '--id', target, '--exact', '--silent', '--accept-package-agreements', ...COMMON];
    this.set({ status: 'upgrading', running: target, message: '' });
    const res = await this.run(args, 20 * 60_000);
    const ok = res.code === 0;
    const items = ok ? (all ? [] : this.state.items.filter((i) => i.id !== target)) : this.state.items;
    this.set({
      status: 'idle',
      running: null,
      items,
      message: ok
        ? all ? 'All updates installed.' : `${target} updated.`
        : `Update did not finish (code ${res.code}). Try again or run winget in a terminal.`,
    });
    return this.state;
  }
}
