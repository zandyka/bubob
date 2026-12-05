import { ChildProcess, spawn } from 'child_process';
import os from 'os';
import path from 'path';
import { AgentCli, AgentLogLine, AgentRun } from '../../shared/types';
import { claudeEventToLines, clip, textToLines } from '../../shared/agentLog';

const MAX_LINES_PER_RUN = 400;
const MAX_RUNS = 8;
const RUN_TIMEOUT_MS = 20 * 60 * 1000;

interface CliSpec {
  command: string;
  args: string[];
  json: boolean;
}

/**
 * Prompts are written to stdin, never interpolated into the command line, so a
 * prompt can't inject shell syntax. `shell: true` is only needed so Windows can
 * resolve npm `.cmd` shims; the args themselves are fixed constants.
 */
export const CLI_SPECS: Record<AgentCli, CliSpec> = {
  claude_code: { command: 'claude', args: ['-p', '--output-format', 'stream-json', '--verbose'], json: true },
  codex: { command: 'codex', args: ['exec', '--skip-git-repo-check', '-'], json: false },
  gemini: { command: 'gemini', args: [], json: false },
};

export const CLI_LABEL: Record<AgentCli, string> = {
  claude_code: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
};

let runCounter = 0;

export class AgentRunnerService {
  private runs: AgentRun[] = [];
  private children = new Map<string, ChildProcess>();
  private notifyTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly onChange: (runs: AgentRun[]) => void,
    private readonly onFinished?: (run: AgentRun) => void,
    private readonly spawnFn: typeof spawn = spawn,
  ) {}

  list(): AgentRun[] {
    return this.runs.map((r) => ({ ...r, lines: r.lines.slice(-80) }));
  }

  /** Resolve a working folder: must be one of the owner's allowed workspaces (or home if none set). */
  static resolveCwd(requested: string | undefined, workspaces: string[]): string {
    if (workspaces.length === 0) return os.homedir();
    if (!requested) return workspaces[0];
    const norm = (p: string) => path.resolve(p).toLowerCase();
    const match = workspaces.find((w) => norm(w) === norm(requested));
    if (!match) throw new Error('That folder is not in your Bubob agent workspaces.');
    return match;
  }

  run(cli: AgentCli, prompt: string, cwd: string): AgentRun {
    const text = prompt.trim();
    if (!text) throw new Error('Prompt is empty.');
    if (text.length > 8000) throw new Error('Prompt is too long (8000 characters max).');
    if (this.runs.some((r) => r.status === 'running' && r.cwd === cwd && r.cli === cli)) {
      throw new Error(`${CLI_LABEL[cli]} is already running in this folder.`);
    }

    const spec = CLI_SPECS[cli];
    const run: AgentRun = {
      id: `run-${Date.now().toString(36)}-${(runCounter++).toString(36)}`,
      cli,
      prompt: clip(text, 400),
      cwd,
      status: 'running',
      startedAt: Date.now(),
      endedAt: null,
      costUsd: null,
      lines: [],
    };
    this.push(run, [{ id: `${run.id}-p`, kind: 'prompt', text: clip(text), at: run.startedAt }]);
    this.runs = [run, ...this.runs].slice(0, MAX_RUNS);

    let child: ChildProcess;
    try {
      child = this.spawnFn(spec.command, spec.args, {
        cwd,
        shell: process.platform === 'win32',
        windowsHide: true,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      });
    } catch (err) {
      this.finish(run, 'error', `Could not start ${CLI_LABEL[cli]}: ${err instanceof Error ? err.message : String(err)}`);
      return run;
    }
    this.children.set(run.id, child);

    let stdoutBuf = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      if (!spec.json) {
        this.push(run, textToLines(chunk, 'text'));
        return;
      }
      stdoutBuf += chunk;
      const parts = stdoutBuf.split('\n');
      stdoutBuf = parts.pop() ?? '';
      for (const raw of parts) this.handleJsonLine(run, raw);
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => this.push(run, textToLines(chunk, 'status')));

    child.on('error', (err) => {
      const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
      this.finish(
        run,
        'error',
        missing ? `${CLI_LABEL[cli]} isn't installed or not on PATH.` : `${CLI_LABEL[cli]} failed: ${err.message}`,
      );
    });
    child.on('close', (code) => {
      if (spec.json && stdoutBuf.trim()) this.handleJsonLine(run, stdoutBuf);
      if (run.status !== 'running') return;
      if (code === 0) this.finish(run, 'done');
      else if (code === 9009 || code === 127) this.finish(run, 'error', `${CLI_LABEL[cli]} isn't installed or not on PATH.`);
      else this.finish(run, 'error', `${CLI_LABEL[cli]} exited with code ${code}`);
    });

    child.stdin?.on('error', () => undefined);
    child.stdin?.end(`${text}\n`);

    const timeout = setTimeout(() => {
      if (run.status === 'running') this.stop(run.id, 'Stopped after 20 minutes.');
    }, RUN_TIMEOUT_MS);
    child.on('close', () => clearTimeout(timeout));

    this.scheduleNotify(true);
    return run;
  }

  stop(id: string, reason = 'Stopped.'): boolean {
    const run = this.runs.find((r) => r.id === id);
    const child = this.children.get(id);
    if (!run || run.status !== 'running') return false;
    if (child?.pid) {
      if (process.platform === 'win32') {
        // shell:true wraps the CLI in cmd.exe — kill the whole tree.
        try {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        } catch {
          child.kill();
        }
      } else {
        child.kill('SIGTERM');
      }
    }
    this.finish(run, 'stopped', reason);
    return true;
  }

  stopAll(): void {
    for (const r of this.runs) if (r.status === 'running') this.stop(r.id);
  }

  private handleJsonLine(run: AgentRun, raw: string): void {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const ev = JSON.parse(trimmed) as { type?: string; total_cost_usd?: number };
      if (ev.type === 'result' && typeof ev.total_cost_usd === 'number') run.costUsd = ev.total_cost_usd;
      this.push(run, claudeEventToLines(ev));
    } catch {
      this.push(run, textToLines(trimmed, 'text'));
    }
  }

  private push(run: AgentRun, lines: AgentLogLine[]): void {
    if (lines.length === 0) return;
    run.lines.push(...lines);
    if (run.lines.length > MAX_LINES_PER_RUN) run.lines.splice(0, run.lines.length - MAX_LINES_PER_RUN);
    this.scheduleNotify();
  }

  private finish(run: AgentRun, status: AgentRun['status'], message?: string): void {
    if (run.status !== 'running') return;
    run.status = status;
    run.endedAt = Date.now();
    if (message) {
      run.lines.push({
        id: `${run.id}-end`,
        kind: status === 'error' ? 'error' : 'status',
        text: message,
        at: run.endedAt,
      });
    }
    this.children.delete(run.id);
    this.scheduleNotify(true);
    this.onFinished?.(run);
  }

  /** Coalesce bursts of output into ≤4 UI pushes per second. */
  private scheduleNotify(immediate = false): void {
    if (immediate) {
      if (this.notifyTimer) clearTimeout(this.notifyTimer);
      this.notifyTimer = null;
      this.onChange(this.list());
      return;
    }
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      this.onChange(this.list());
    }, 250);
  }
}
