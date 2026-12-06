import { execFile } from 'child_process';
import { PortItem } from '../../shared/types';

/**
 * Port manager (Zenith's "dev servers / port manager"), Windows edition:
 * `netstat -ano` for listening TCP ports + `tasklist` for process names.
 * Runs only when asked — nothing polls in the background.
 */

const SYSTEM_PIDS = new Set([0, 4]);

/** Parses `netstat -ano -p TCP` (any locale: we only rely on columns and the numeric state-less layout). */
export function parseNetstat(text: string): Array<{ address: string; port: number; pid: number }> {
  const out: Array<{ address: string; port: number; pid: number }> = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    // Proto  Local Address  Foreign Address  State  PID
    if (cols.length < 5 || cols[0].toUpperCase() !== 'TCP') continue;
    const state = cols[3].toUpperCase();
    if (state !== 'LISTENING' && state !== 'ABHÖREN' && state !== 'ESCUCHANDO' && !/LISTEN/.test(state)) continue;
    const local = cols[1];
    const idx = local.lastIndexOf(':');
    const port = Number(local.slice(idx + 1));
    const pid = Number(cols[4]);
    if (!Number.isFinite(port) || !Number.isFinite(pid)) continue;
    const key = `${port}:${pid}`;
    if (seen.has(key)) continue; // IPv4 + IPv6 duplicates
    seen.add(key);
    out.push({ address: local.slice(0, idx), port, pid });
  }
  return out.sort((a, b) => a.port - b.port);
}

/** Parses `tasklist /fo csv /nh` into pid → image name. */
export function parseTasklist(text: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^"([^"]*)","(\d+)"/.exec(line.trim());
    if (m) map.set(Number(m[2]), m[1]);
  }
  return map;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.toString());
    });
  });
}

export class PortService {
  constructor(private readonly runFn: (cmd: string, args: string[]) => Promise<string> = run) {}

  async list(): Promise<PortItem[]> {
    if (process.platform !== 'win32' && this.runFn === run) return [];
    const [net, tasks] = await Promise.all([
      this.runFn('netstat', ['-ano', '-p', 'TCP']),
      this.runFn('tasklist', ['/fo', 'csv', '/nh']),
    ]);
    const names = parseTasklist(tasks);
    return parseNetstat(net).map((p) => ({
      port: p.port,
      pid: p.pid,
      address: p.address,
      protocol: 'TCP' as const,
      process: names.get(p.pid) ?? (SYSTEM_PIDS.has(p.pid) ? 'System' : `PID ${p.pid}`),
    }));
  }

  /** Stops a process (and its children). Refuses Windows' own system processes and Bubob itself. */
  async kill(pid: number): Promise<void> {
    if (!Number.isInteger(pid) || pid <= 0 || SYSTEM_PIDS.has(pid) || pid === process.pid || pid === process.ppid) {
      throw new Error("That process can't be stopped from Bubob.");
    }
    await this.runFn('taskkill', ['/PID', String(pid), '/T', '/F']);
  }

  async killPort(port: number): Promise<PortItem[]> {
    const victims = (await this.list()).filter((p) => p.port === port && !SYSTEM_PIDS.has(p.pid));
    for (const v of victims) await this.kill(v.pid);
    return victims;
  }
}
