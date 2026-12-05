import fs from 'fs';
import os from 'os';
import path from 'path';
import { AgentFeed, AgentKind, AgentRunStatus, LiveAgentSession, VibecodeProgress } from '../../shared/types';
import {
  extractAntigravityVibecode,
  extractClaudeVibecode,
  parseAntigravityJsonl,
  parseClaudeJsonl,
  parseGenericJsonl,
} from '../../shared/agentLog';

export interface AgentMonitorPaths {
  antigravityBrainDir: string;
  claudeProjectsDir: string;
  codexSessionsDir: string;
  hermesDir: string;
}

function readTailLines(filePath: string, maxBytes = 24 * 1024): string[] {
  const fd = fs.openSync(filePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const len = Math.min(stat.size, maxBytes);
    const offset = Math.max(0, stat.size - len);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, offset);
    return buf
      .toString('utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  } finally {
    fs.closeSync(fd);
  }
}

function cleanSnippet(raw: string, maxLen = 96): string {
  const oneLine = raw.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, maxLen - 1)}…`;
}

export class AgentMonitorService {
  private readonly paths: AgentMonitorPaths;
  private prevStatuses = new Map<string, AgentRunStatus>();
  private latestSessions: LiveAgentSession[] = [];
  private externalSessions = new Map<string, LiveAgentSession>();
  /** Transcript file behind each detected session, for the notch AI console feed. */
  private sessionFiles = new Map<string, { file: string; format: 'claude' | 'antigravity' | 'generic' }>();
  private feedCache: { key: string; feed: AgentFeed } | null = null;

  constructor(
    customPaths?: Partial<AgentMonitorPaths>,
    private readonly onAgentCompleted?: (session: LiveAgentSession) => void,
  ) {
    const home = os.homedir();
    this.paths = {
      antigravityBrainDir: customPaths?.antigravityBrainDir ?? path.join(home, '.gemini', 'antigravity', 'brain'),
      claudeProjectsDir: customPaths?.claudeProjectsDir ?? path.join(home, '.claude', 'projects'),
      codexSessionsDir: customPaths?.codexSessionsDir ?? path.join(home, '.codex', 'sessions'),
      hermesDir: customPaths?.hermesDir ?? path.join(home, '.hermes', 'sessions'),
    };
  }

  pushExternalSession(session: Omit<LiveAgentSession, 'updatedAt'>): LiveAgentSession[] {
    const item: LiveAgentSession = { ...session, updatedAt: Date.now() };
    const prev = this.prevStatuses.get(item.id);
    if (prev === 'working' && item.status === 'completed') {
      this.onAgentCompleted?.(item);
    }
    this.prevStatuses.set(item.id, item.status);
    this.externalSessions.set(item.id, item);
    return this.poll();
  }

  getSessions(): LiveAgentSession[] {
    return [...this.latestSessions];
  }

  /** Readable tail (prompts, replies, tool calls) + structured VibecodeProgress of the most recent session on disk. */
  getFeed(maxLines = 40): AgentFeed {
    const top = this.latestSessions.find((s) => this.sessionFiles.has(s.id));
    if (!top) return { label: '', sessionId: null, lines: [], vibecode: null };
    const src = this.sessionFiles.get(top.id)!;
    const key = `${top.id}:${top.updatedAt}:${top.status}`;
    if (this.feedCache?.key === key) return this.feedCache.feed;
    let lines: AgentFeed['lines'] = [];
    let vibecode: VibecodeProgress | null = top.vibecode ?? null;
    try {
      const rows = readTailLines(src.file, 128 * 1024);
      if (src.format === 'antigravity') {
        lines = parseAntigravityJsonl(rows, maxLines, top.updatedAt);
        vibecode = extractAntigravityVibecode(rows, {
          status: top.status,
          updatedAt: top.updatedAt,
          fallbackProject: top.project,
        });
      } else if (src.format === 'claude') {
        lines = parseClaudeJsonl(rows, maxLines, top.updatedAt);
        vibecode = extractClaudeVibecode(rows, {
          status: top.status,
          updatedAt: top.updatedAt,
          fallbackProject: top.project,
        });
      } else {
        lines = parseGenericJsonl(rows, maxLines, top.updatedAt);
      }
    } catch {
      lines = [];
    }
    const label = vibecode ? `${vibecode.ideLabel} · ${vibecode.project}` : `${top.label} · ${top.project}`;
    const feed: AgentFeed = { label, sessionId: top.id, lines, vibecode };
    this.feedCache = { key, feed };
    return feed;
  }

  poll(nowMs = Date.now()): LiveAgentSession[] {
    const candidates: LiveAgentSession[] = [];

    const ag = this.detectLatestAntigravity(nowMs);
    if (ag) candidates.push(ag);

    const claude = this.detectLatestClaudeCode(nowMs);
    if (claude) candidates.push(claude);

    const codex = this.detectLatestCodex(nowMs);
    if (codex) candidates.push(codex);

    const hermes = this.detectLatestHermes(nowMs);
    if (hermes) candidates.push(hermes);

    for (const [id, ext] of this.externalSessions.entries()) {
      if (nowMs - ext.updatedAt > 60 * 60 * 1000) {
        this.externalSessions.delete(id);
      } else if (!candidates.some((c) => c.id === ext.id)) {
        candidates.push(ext);
      }
    }

    candidates.sort((a, b) => b.updatedAt - a.updatedAt);

    for (const s of candidates) {
      const prev = this.prevStatuses.get(s.id);
      if (prev === 'working' && s.status === 'completed') {
        this.onAgentCompleted?.(s);
      }
      this.prevStatuses.set(s.id, s.status);
    }

    this.latestSessions = candidates;
    return this.getSessions();
  }

  private detectLatestAntigravity(nowMs: number): LiveAgentSession | null {
    const root = this.paths.antigravityBrainDir;
    if (!fs.existsSync(root)) return null;

    let best: { id: string; file: string; mtimeMs: number } | null = null;
    try {
      for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
        if (!dir.isDirectory()) continue;
        const transcript = path.join(root, dir.name, '.system_generated', 'logs', 'transcript.jsonl');
        if (!fs.existsSync(transcript)) continue;
        const st = fs.statSync(transcript);
        if (!best || st.mtimeMs > best.mtimeMs) {
          best = { id: dir.name, file: transcript, mtimeMs: st.mtimeMs };
        }
      }
    } catch {
      return null;
    }

    if (!best) return null;
    const ageMs = nowMs - best.mtimeMs;
    if (ageMs > 60 * 60 * 1000) return null; // Ignore stale sessions older than 1 hour

    let latestSummary = 'Active Antigravity session';
    let lastType = '';
    let lastSource = '';
    let lastHasTools = false;
    let vibecode: VibecodeProgress | null = null;

    try {
      const lines = readTailLines(best.file, 128 * 1024);
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const obj = JSON.parse(lines[i]) as {
            source?: string;
            type?: string;
            tool_calls?: unknown;
          };
          if (!lastType && obj.type) lastType = obj.type;
          if (!lastSource && obj.source) lastSource = obj.source;
          if (obj.type === 'PLANNER_RESPONSE') {
            lastHasTools = Boolean(obj.tool_calls);
            break;
          }
          if (obj.type === 'USER_INPUT') break;
        } catch {
          // skip
        }
      }
      const isWorkingGuess =
        ageMs < 22_000 || lastType === 'USER_INPUT' || (ageMs < 90_000 && lastHasTools && lastType !== 'PLANNER_RESPONSE');
      const statusGuess: AgentRunStatus = isWorkingGuess ? 'working' : ageMs < 10 * 60 * 1000 ? 'completed' : 'idle';
      vibecode = extractAntigravityVibecode(lines, {
        status: statusGuess,
        updatedAt: best.mtimeMs,
        fallbackProject: best.id.slice(0, 8),
        nowMs,
      });
      latestSummary = cleanSnippet(vibecode.focus || vibecode.latestReply || latestSummary);
    } catch {
      // ignore read failure
    }

    const isWorking =
      ageMs < 22_000 ||
      lastType === 'USER_INPUT' ||
      (ageMs < 90_000 && (lastHasTools || vibecode?.latestCommand?.status === 'running'));
    const status: AgentRunStatus = isWorking ? 'working' : ageMs < 10 * 60 * 1000 ? 'completed' : 'idle';
    if (vibecode) vibecode.status = status;
    this.sessionFiles.set(`antigravity:${best.id}`, { file: best.file, format: 'antigravity' });

    return {
      id: `antigravity:${best.id}`,
      agent: 'antigravity',
      label: 'Antigravity',
      project: vibecode?.project || best.id.slice(0, 8),
      status,
      latestSummary,
      updatedAt: best.mtimeMs,
      vibecode,
    };
  }

  private detectLatestClaudeCode(nowMs: number): LiveAgentSession | null {
    const root = this.paths.claudeProjectsDir;
    if (!fs.existsSync(root)) return null;

    let best: { project: string; file: string; mtimeMs: number } | null = null;
    try {
      for (const projDir of fs.readdirSync(root, { withFileTypes: true })) {
        if (!projDir.isDirectory()) continue;
        const fullProj = path.join(root, projDir.name);
        for (const entry of fs.readdirSync(fullProj, { withFileTypes: true })) {
          if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
          const filePath = path.join(fullProj, entry.name);
          const st = fs.statSync(filePath);
          if (!best || st.mtimeMs > best.mtimeMs) {
            best = { project: projDir.name, file: filePath, mtimeMs: st.mtimeMs };
          }
        }
      }
    } catch {
      return null;
    }

    if (!best) return null;
    const ageMs = nowMs - best.mtimeMs;
    if (ageMs > 60 * 60 * 1000) return null;

    let latestSummary = 'Claude Code session';
    let lastRole = '';
    let hasToolUse = false;

    try {
      const lines = readTailLines(best.file);
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const obj = JSON.parse(lines[i]) as {
            type?: string;
            message?: { role?: string; content?: unknown };
          };
          const role = obj.message?.role ?? obj.type ?? '';
          if (!lastRole && role) lastRole = role;
          const content = obj.message?.content;
          if (Array.isArray(content)) {
            for (let j = content.length - 1; j >= 0; j--) {
              const block = content[j] as { type?: string; text?: string; name?: string };
              if (block?.type === 'tool_use') {
                hasToolUse = true;
                latestSummary = cleanSnippet(`Running ${block.name ?? 'tool'}…`);
                break;
              }
              if (block?.type === 'text' && block.text?.trim()) {
                latestSummary = cleanSnippet(block.text);
                break;
              }
            }
            if (latestSummary !== 'Claude Code session') break;
          } else if (typeof content === 'string' && content.trim()) {
            latestSummary = cleanSnippet(content);
            break;
          }
        } catch {
          // skip
        }
      }
    } catch {
      // ignore
    }

    const isWorking = ageMs < 18_000 && (hasToolUse || lastRole === 'user');
    const status: AgentRunStatus = isWorking ? 'working' : ageMs < 10 * 60 * 1000 ? 'completed' : 'idle';
    const prettyProject = best.project.split(/--|-/).filter(Boolean).slice(-1)[0] ?? 'workspace';
    let vibecode: VibecodeProgress | null = null;
    try {
      const rows = readTailLines(best.file, 96 * 1024);
      vibecode = extractClaudeVibecode(rows, {
        status,
        updatedAt: best.mtimeMs,
        fallbackProject: prettyProject,
        nowMs,
      });
      if (vibecode.focus) latestSummary = cleanSnippet(vibecode.focus);
    } catch {
      // ignore
    }
    this.sessionFiles.set(`claude_code:${path.basename(best.file, '.jsonl')}`, { file: best.file, format: 'claude' });

    return {
      id: `claude_code:${path.basename(best.file, '.jsonl')}`,
      agent: 'claude_code',
      label: 'Claude Code',
      project: vibecode?.project || prettyProject,
      status,
      latestSummary,
      updatedAt: best.mtimeMs,
      vibecode,
    };
  }

  private detectLatestCodex(nowMs: number): LiveAgentSession | null {
    const root = this.paths.codexSessionsDir;
    if (!fs.existsSync(root)) return null;

    let best: { file: string; mtimeMs: number } | null = null;
    const walk = (dir: string, depth: number) => {
      if (depth > 4) return;
      try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full, depth + 1);
          else if (e.isFile() && e.name.endsWith('.jsonl')) {
            const st = fs.statSync(full);
            if (!best || st.mtimeMs > best.mtimeMs) best = { file: full, mtimeMs: st.mtimeMs };
          }
        }
      } catch {
        // ignore
      }
    };
    walk(root, 0);

    if (!best) return null;
    const found = best as { file: string; mtimeMs: number };
    const ageMs = nowMs - found.mtimeMs;
    if (ageMs > 60 * 60 * 1000) return null;

    let latestSummary = 'OpenAI Codex session';
    try {
      const lines = readTailLines(found.file);
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const obj = JSON.parse(lines[i]) as { payload?: { text?: string; message?: string }; text?: string };
          const txt = obj.payload?.text ?? obj.payload?.message ?? obj.text;
          if (typeof txt === 'string' && txt.trim()) {
            latestSummary = cleanSnippet(txt);
            break;
          }
        } catch {
          // skip
        }
      }
    } catch {
      // ignore
    }

    const status: AgentRunStatus = ageMs < 18_000 ? 'working' : ageMs < 10 * 60 * 1000 ? 'completed' : 'idle';
    this.sessionFiles.set(`codex:${path.basename(found.file, '.jsonl')}`, { file: found.file, format: 'generic' });
    return {
      id: `codex:${path.basename(found.file, '.jsonl')}`,
      agent: 'codex' as AgentKind,
      label: 'Codex',
      project: 'session',
      status,
      latestSummary,
      updatedAt: found.mtimeMs,
    };
  }

  private detectLatestHermes(nowMs: number): LiveAgentSession | null {
    const root = this.paths.hermesDir;
    if (!fs.existsSync(root)) return null;

    let best: { file: string; mtimeMs: number } | null = null;
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        if (!e.isFile() || (!e.name.endsWith('.jsonl') && !e.name.endsWith('.log'))) continue;
        const full = path.join(root, e.name);
        const st = fs.statSync(full);
        if (!best || st.mtimeMs > best.mtimeMs) best = { file: full, mtimeMs: st.mtimeMs };
      }
    } catch {
      return null;
    }

    if (!best) return null;
    const ageMs = nowMs - best.mtimeMs;
    if (ageMs > 60 * 60 * 1000) return null;

    let latestSummary = 'Hermes agent session';
    try {
      const lines = readTailLines(best.file);
      const last = lines[lines.length - 1];
      if (last) latestSummary = cleanSnippet(last);
    } catch {
      // ignore
    }

    const status: AgentRunStatus = ageMs < 18_000 ? 'working' : ageMs < 10 * 60 * 1000 ? 'completed' : 'idle';
    this.sessionFiles.set(`hermes:${path.basename(best.file)}`, { file: best.file, format: 'generic' });
    return {
      id: `hermes:${path.basename(best.file)}`,
      agent: 'hermes',
      label: 'Hermes',
      project: 'agent',
      status,
      latestSummary,
      updatedAt: best.mtimeMs,
    };
  }
}
