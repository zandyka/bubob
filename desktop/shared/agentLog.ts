import type {
  AgentKind,
  AgentLogKind,
  AgentLogLine,
  AgentRunStatus,
  VibecodeCommand,
  VibecodeDiff,
  VibecodeDiffLine,
  VibecodeProgress,
  VibecodeStep,
} from './types';

/**
 * Turns AI agent transcripts into short, human-readable log lines AND structured
 * VibecodeProgress snapshots (steps checklist, code diffs, command cards, focus)
 * for Antigravity, Claude Code, Codex, and Hermes.
 */

let counter = 0;
const nextId = () => `l${Date.now().toString(36)}${(counter++).toString(36)}`;

export function clip(raw: string, max = 220): string {
  const one = raw.replace(/\s+/g, ' ').trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}

function line(kind: AgentLogKind, text: string, at: number): AgentLogLine {
  return { id: nextId(), kind, text: clip(text), at };
}

function baseName(p: string): string {
  const clean = p.replace(/["']/g, '').trim();
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? clean;
}

/** Infer a human workspace/project folder name from an absolute file path. */
export function inferProjectFromPath(rawPath: string): string | null {
  const clean = rawPath.replace(/["']/g, '').trim();
  if (!clean) return null;
  const parts = clean.split(/[\\/]/).filter(Boolean);
  if (parts.length < 2) return null;
  const ignore = new Set([
    'c:', 'd:', 'e:', 'users', 'home', 'coding', 'code', 'projects', 'repos', 'workspace', 'workspaces', 'dev', 'src',
    'desktop', 'mobile', 'lib', 'app', 'shared', 'electron', 'services', 'components', 'widgets', 'screens', 'tests',
    'win-helper', 'node_modules', '.gemini', 'antigravity', 'brain', 'zacky', 'documents', 'downloads',
  ]);
  // Look for the directory directly under coding/projects/repos/dev/workspace first
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i].toLowerCase();
    if (['coding', 'code', 'projects', 'repos', 'workspace', 'workspaces', 'dev'].includes(seg) && parts[i + 1]) {
      return parts[i + 1];
    }
  }
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i];
    if (!ignore.has(seg.toLowerCase()) && !seg.startsWith('.')) return seg;
  }
  return null;
}

/** Antigravity transcript tool_calls store each arg as a JSON-encoded string. */
function decodeAgArg(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  const t = val.trim();
  if (!t) return '';
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith('[') && t.endsWith(']')) || (t.startsWith('{') && t.endsWith('}'))) {
    try {
      return JSON.parse(t);
    } catch {
      return val;
    }
  }
  return val;
}

function decodeAgArgs(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    out[k] = decodeAgArg(v);
  }
  return out;
}

function computeDiffSnippet(
  filePath: string,
  oldText: string,
  newText: string,
  maxPreviewLines = 6,
): VibecodeDiff {
  const oldLines = oldText ? oldText.replace(/\r\n/g, '\n').split('\n') : [];
  const newLines = newText ? newText.replace(/\r\n/g, '\n').split('\n') : [];

  // Trim identical prefix and suffix so the preview highlights the actual changed lines
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start++;
  }
  let endOld = oldLines.length - 1;
  let endNew = newLines.length - 1;
  while (endOld >= start && endNew >= start && oldLines[endOld] === newLines[endNew]) {
    endOld--;
    endNew--;
  }

  const delSlice = oldLines.slice(start, endOld + 1).map((l) => l.trimEnd());
  const addSlice = newLines.slice(start, endNew + 1).map((l) => l.trimEnd());

  const removed = delSlice.filter((l) => l.trim().length > 0).length;
  const added = addSlice.filter((l) => l.trim().length > 0).length;

  const preview: VibecodeDiffLine[] = [];
  const nonEmptyDel = delSlice.filter((l) => l.trim().length > 0);
  const nonEmptyAdd = addSlice.filter((l) => l.trim().length > 0);

  const maxDel = Math.min(nonEmptyDel.length, Math.max(1, Math.floor(maxPreviewLines / 2)));
  const maxAdd = Math.min(nonEmptyAdd.length, maxPreviewLines - maxDel);

  for (let i = 0; i < maxDel; i++) {
    preview.push({ kind: 'del', text: clip(nonEmptyDel[i].trim(), 90) });
  }
  for (let i = 0; i < maxAdd; i++) {
    preview.push({ kind: 'add', text: clip(nonEmptyAdd[i].trim(), 90) });
  }

  return {
    fileName: baseName(filePath),
    filePath,
    added,
    removed,
    lines: preview,
  };
}

/** Best one-line description of a tool call, e.g. `Bash · npm test` or `Edit · src/App.tsx`. */
export function describeTool(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const pick =
    (typeof i.command === 'string' && i.command) ||
    (typeof i.CommandLine === 'string' && i.CommandLine) ||
    (typeof i.toolSummary === 'string' && i.toolSummary) ||
    (typeof i.file_path === 'string' && i.file_path) ||
    (typeof i.Path === 'string' && i.Path) ||
    (typeof i.path === 'string' && i.path) ||
    (typeof i.pattern === 'string' && i.pattern) ||
    (typeof i.url === 'string' && i.url) ||
    (typeof i.description === 'string' && i.description) ||
    (typeof i.prompt === 'string' && i.prompt) ||
    '';
  return pick ? `${name} · ${pick}` : name;
}

interface ClaudeBlock {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
  is_error?: boolean;
}

interface ClaudeEvent {
  type?: string;
  subtype?: string;
  timestamp?: string;
  message?: { role?: string; content?: unknown };
  result?: string;
  is_error?: boolean;
  total_cost_usd?: number;
  model?: string;
}

function blockText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((c) => (typeof c === 'string' ? c : typeof (c as ClaudeBlock)?.text === 'string' ? (c as ClaudeBlock).text : ''))
      .join(' ');
  }
  return '';
}

/** One Claude event (session JSONL row or stream-json frame) → zero or more log lines. */
export function claudeEventToLines(ev: ClaudeEvent, fallbackAt = Date.now()): AgentLogLine[] {
  const at = ev.timestamp ? Date.parse(ev.timestamp) || fallbackAt : fallbackAt;
  const out: AgentLogLine[] = [];

  if (ev.type === 'system' && ev.subtype === 'init') {
    out.push(line('status', `Session started${ev.model ? ` · ${ev.model}` : ''}`, at));
    return out;
  }
  if (ev.type === 'result') {
    const cost = typeof ev.total_cost_usd === 'number' ? ` · $${ev.total_cost_usd.toFixed(3)}` : '';
    if (ev.is_error) out.push(line('error', ev.result || 'Run failed', at));
    else out.push(line('result', `${ev.result ? clip(ev.result, 160) : 'Done'}${cost}`, at));
    return out;
  }

  const role = ev.message?.role ?? ev.type;
  const content = ev.message?.content;
  if (role === 'user') {
    if (typeof content === 'string') {
      if (content.trim() && !content.startsWith('<')) out.push(line('prompt', content, at));
      return out;
    }
    if (Array.isArray(content)) {
      for (const b of content as ClaudeBlock[]) {
        if (b?.type === 'text' && b.text?.trim() && !b.text.startsWith('<')) out.push(line('prompt', b.text, at));
        if (b?.type === 'tool_result' && b.is_error) out.push(line('error', blockText(b.content) || 'Tool error', at));
      }
    }
    return out;
  }
  if (role === 'assistant' && Array.isArray(content)) {
    for (const b of content as ClaudeBlock[]) {
      if (b?.type === 'text' && b.text?.trim()) out.push(line('text', b.text, at));
      if (b?.type === 'tool_use') out.push(line('tool', describeTool(b.name ?? 'tool', b.input), at));
    }
  }
  return out;
}

/** Parse raw JSONL rows (oldest → newest) and keep the last `max` readable lines. */
export function parseClaudeJsonl(rows: string[], max = 40, now = Date.now()): AgentLogLine[] {
  const out: AgentLogLine[] = [];
  for (const row of rows) {
    try {
      out.push(...claudeEventToLines(JSON.parse(row) as ClaudeEvent, now));
    } catch {
      // partial line at the start of a tail read — skip
    }
  }
  return out.slice(-max);
}

/* ───────────────────────── Antigravity Structured Vibecode Parser ───────────────────────── */

interface AgToolCall {
  name?: string;
  args?: Record<string, unknown>;
}

interface AgRow {
  step_index?: number;
  source?: string;
  type?: string;
  status?: string;
  created_at?: string;
  content?: unknown;
  thinking?: string;
  tool_calls?: AgToolCall | AgToolCall[];
}

function normalizeToolCalls(tc: AgRow['tool_calls']): AgToolCall[] {
  if (!tc) return [];
  return Array.isArray(tc) ? tc : [tc];
}

function parseCommandResultContent(raw: string): { exitCode: number | null; outputTail: string } {
  const codeMatch = raw.match(/Command exited with code (-?\d+)/i);
  const exitCode = codeMatch ? Number(codeMatch[1]) : null;
  const outIdx = raw.indexOf('Command output:');
  const body = outIdx >= 0 ? raw.slice(outIdx + 'Command output:'.length) : raw;
  const cleaned = body
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0 && !l.startsWith('Created At:') && !l.startsWith('Completed At:'));
  return { exitCode, outputTail: cleaned.slice(-4).join('\n') };
}

function isBoilerplateGeneric(content: string): boolean {
  return (
    content.includes('Showing lines ') ||
    content.trim() === 'OK' ||
    /^Created At:\s.*\nCompleted At:\s.*\nOK$/s.test(content.trim())
  );
}

function stripMarkdownBrief(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_#>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses Antigravity `transcript.jsonl` into clean, structured vibecoding log lines
 * (hiding noisy `read_file` dumps & `Created At:` metadata).
 */
export function parseAntigravityJsonl(rows: string[], max = 40, now = Date.now()): AgentLogLine[] {
  const out: AgentLogLine[] = [];
  for (const row of rows) {
    let obj: AgRow;
    try {
      obj = JSON.parse(row) as AgRow;
    } catch {
      continue;
    }
    const at = obj.created_at ? Date.parse(obj.created_at) || now : now;

    if (obj.type === 'USER_INPUT' && typeof obj.content === 'string' && obj.content.trim()) {
      out.push(line('prompt', obj.content, at));
      continue;
    }

    if (obj.type === 'PLANNER_RESPONSE') {
      const calls = normalizeToolCalls(obj.tool_calls);
      for (const call of calls) {
        const name = call.name ?? 'tool';
        const args = decodeAgArgs(call.args);
        if (name === 'update_focus' && typeof args.focus === 'string' && args.focus.trim()) {
          out.push(line('status', args.focus, at));
        } else if (name === 'update_steps' && Array.isArray(args.steps)) {
          const steps = args.steps as Array<{ status?: string; title?: string }>;
          const done = steps.filter((s) => s.status === 'done').length;
          const active = steps.find((s) => s.status === 'in_progress')?.title;
          out.push(line('status', active ? `${done}/${steps.length} steps · ${active}` : `${done}/${steps.length} steps done`, at));
        } else if (name === 'edit_file' || name === 'write_file') {
          const file = typeof args.Path === 'string' ? baseName(args.Path) : 'file';
          out.push(line('tool', `${name === 'edit_file' ? 'Editing' : 'Writing'} ${file}`, at));
        } else if (name === 'run_command') {
          const label =
            (typeof args.toolSummary === 'string' && args.toolSummary) ||
            (typeof args.CommandLine === 'string' && clip(args.CommandLine, 70)) ||
            'command';
          out.push(line('tool', `Run · ${label}`, at));
        } else if (name === 'read_file') {
          const file = typeof args.Path === 'string' ? baseName(args.Path) : 'file';
          out.push(line('tool', `Read · ${file}`, at));
        } else {
          out.push(line('tool', describeTool(name, args), at));
        }
      }
      if (typeof obj.content === 'string' && obj.content.trim()) {
        out.push(line('text', stripMarkdownBrief(obj.content), at));
      }
      continue;
    }

    if (obj.type === 'GENERIC' && typeof obj.content === 'string') {
      if (obj.content.includes('Command exited with code')) {
        const res = parseCommandResultContent(obj.content);
        if (res.exitCode !== null && res.exitCode !== 0) {
          out.push(line('error', `Exit ${res.exitCode}: ${clip(res.outputTail || 'command failed', 120)}`, at));
        } else if (res.outputTail) {
          out.push(line('result', clip(res.outputTail.split('\n').pop() || 'Command succeeded', 120), at));
        }
      } else if (!isBoilerplateGeneric(obj.content) && /error|failed|exception/i.test(obj.content)) {
        out.push(line('error', clip(obj.content, 160), at));
      }
    }
  }
  return out.slice(-max);
}

/**
 * Extracts rich Antigravity vibecoding progress (steps checklist, code diff,
 * running command + output tail, focus, elapsed time) directly from `transcript.jsonl`.
 */
export function extractAntigravityVibecode(
  rows: string[],
  meta: { status: AgentRunStatus; updatedAt: number; fallbackProject: string; nowMs?: number },
): VibecodeProgress {
  const nowMs = meta.nowMs ?? Date.now();
  let project: string | null = null;
  let focus = '';
  let steps: VibecodeStep[] = [];
  let latestDiff: VibecodeDiff | null = null;
  let latestCommand: VibecodeCommand | null = null;
  let latestReply = '';
  let turnStartMs = 0;

  const changedFiles = new Map<string, { added: number; removed: number }>();
  let awaitingCommandResult = false;

  for (const row of rows) {
    let obj: AgRow;
    try {
      obj = JSON.parse(row) as AgRow;
    } catch {
      continue;
    }
    const at = obj.created_at ? Date.parse(obj.created_at) || meta.updatedAt : meta.updatedAt;

    if (obj.type === 'USER_INPUT') {
      turnStartMs = at;
      changedFiles.clear();
      latestDiff = null;
      latestCommand = null;
      latestReply = '';
      awaitingCommandResult = false;
      continue;
    }

    if (obj.type === 'PLANNER_RESPONSE') {
      const calls = normalizeToolCalls(obj.tool_calls);
      for (const call of calls) {
        const name = call.name ?? '';
        const args = decodeAgArgs(call.args);

        // Opportunistically learn the real workspace/project name from any file path or Set-Location
        if (typeof args.Path === 'string') {
          const p = inferProjectFromPath(args.Path);
          if (p) project = p;
        } else if (typeof args.CommandLine === 'string') {
          const locMatch = args.CommandLine.match(/Set-Location\s+['"]([^'"]+)['"]/i);
          if (locMatch?.[1]) {
            const p = inferProjectFromPath(`${locMatch[1]}\\file`);
            if (p) project = p;
          }
        }

        if (name === 'update_focus' && typeof args.focus === 'string' && args.focus.trim()) {
          focus = clip(args.focus, 96);
        } else if (name === 'update_steps' && Array.isArray(args.steps)) {
          steps = (args.steps as Array<{ title?: string; status?: string }>)
            .filter((s) => typeof s?.title === 'string' && s.title.trim())
            .map((s) => ({
              title: clip(String(s.title), 72),
              status: (['done', 'in_progress', 'pending', 'failed', 'skipped'].includes(String(s.status))
                ? s.status
                : 'pending') as VibecodeStep['status'],
            }));
        } else if (name === 'edit_file' && typeof args.Path === 'string') {
          let oldText = typeof args.Target === 'string' ? args.Target : '';
          let newText = typeof args.Replacement === 'string' ? args.Replacement : '';
          if ((!oldText && !newText) && Array.isArray(args.Edits) && args.Edits.length > 0) {
            const edits = args.Edits as Array<{ Target?: string; Replacement?: string }>;
            oldText = edits.map((e) => e.Target ?? '').join('\n');
            newText = edits.map((e) => e.Replacement ?? '').join('\n');
          }
          const diff = computeDiffSnippet(args.Path, oldText, newText);
          latestDiff = diff;
          const prev = changedFiles.get(args.Path) ?? { added: 0, removed: 0 };
          changedFiles.set(args.Path, { added: prev.added + diff.added, removed: prev.removed + diff.removed });
          focus = `Editing ${diff.fileName}`;
        } else if (name === 'write_file' && typeof args.Path === 'string') {
          const content = typeof args.Content === 'string' ? args.Content : '';
          const diff = computeDiffSnippet(args.Path, '', content);
          latestDiff = diff;
          const prev = changedFiles.get(args.Path) ?? { added: 0, removed: 0 };
          changedFiles.set(args.Path, { added: prev.added + diff.added, removed: prev.removed });
          focus = `Writing ${diff.fileName}`;
        } else if (name === 'run_command') {
          const summary =
            (typeof args.toolSummary === 'string' && args.toolSummary.trim()) ||
            'Running command';
          const command = typeof args.CommandLine === 'string' ? clip(args.CommandLine, 140) : '';
          latestCommand = {
            summary: clip(summary, 76),
            command,
            outputTail: '',
            status: 'running',
          };
          awaitingCommandResult = true;
          focus = clip(summary, 96);
        } else if (name === 'read_file' && typeof args.Path === 'string' && !focus) {
          focus = `Reading ${baseName(args.Path)}`;
        }
      }

      if (typeof obj.content === 'string' && obj.content.trim()) {
        latestReply = clip(stripMarkdownBrief(obj.content), 160);
      }
      continue;
    }

    if (obj.type === 'GENERIC' && typeof obj.content === 'string' && awaitingCommandResult && latestCommand) {
      if (obj.content.includes('Command exited with code')) {
        const res = parseCommandResultContent(obj.content);
        latestCommand = {
          ...latestCommand,
          outputTail: res.outputTail,
          status: res.exitCode === 0 ? 'done' : 'failed',
        };
        awaitingCommandResult = false;
      }
    }
  }

  let totalAdded = 0;
  let totalRemoved = 0;
  for (const v of changedFiles.values()) {
    totalAdded += v.added;
    totalRemoved += v.removed;
  }

  if (!focus) {
    const activeStep = steps.find((s) => s.status === 'in_progress');
    if (activeStep) focus = activeStep.title;
    else if (latestDiff) focus = `Edited ${latestDiff.fileName}`;
    else if (latestCommand) focus = latestCommand.summary;
    else if (latestReply) focus = clip(latestReply, 80);
    else focus = 'Antigravity active';
  }

  const endMs = meta.status === 'working' ? nowMs : meta.updatedAt;
  const workedSec = turnStartMs > 0 ? Math.max(0, Math.min(7200, Math.floor((endMs - turnStartMs) / 1000))) : 0;

  return {
    agent: 'antigravity',
    ideLabel: 'Antigravity',
    project: project ?? meta.fallbackProject,
    status: meta.status,
    focus,
    workedSec,
    steps,
    latestDiff,
    changedFilesCount: changedFiles.size,
    totalAdded,
    totalRemoved,
    latestCommand,
    latestReply,
    updatedAt: meta.updatedAt,
  };
}

/**
 * Extracts structured vibecode progress from Claude Code JSONL transcripts
 * (`Edit` / `Write` diffs, `Bash` commands, `TodoWrite` steps).
 */
export function extractClaudeVibecode(
  rows: string[],
  meta: { status: AgentRunStatus; updatedAt: number; fallbackProject: string; nowMs?: number },
): VibecodeProgress {
  const nowMs = meta.nowMs ?? Date.now();
  let project: string | null = null;
  let focus = '';
  let steps: VibecodeStep[] = [];
  let latestDiff: VibecodeDiff | null = null;
  let latestCommand: VibecodeCommand | null = null;
  let latestReply = '';
  let turnStartMs = 0;
  const changedFiles = new Map<string, { added: number; removed: number }>();

  for (const row of rows) {
    let ev: ClaudeEvent;
    try {
      ev = JSON.parse(row) as ClaudeEvent;
    } catch {
      continue;
    }
    const at = ev.timestamp ? Date.parse(ev.timestamp) || meta.updatedAt : meta.updatedAt;
    const role = ev.message?.role ?? ev.type;
    const content = ev.message?.content;

    if (role === 'user' && typeof content === 'string' && !content.startsWith('<')) {
      turnStartMs = at;
      changedFiles.clear();
      latestDiff = null;
      latestCommand = null;
      latestReply = '';
      continue;
    }

    if (role === 'assistant' && Array.isArray(content)) {
      for (const b of content as ClaudeBlock[]) {
        if (b?.type === 'text' && b.text?.trim()) {
          latestReply = clip(stripMarkdownBrief(b.text), 160);
        }
        if (b?.type === 'tool_use') {
          const inp = (b.input ?? {}) as Record<string, unknown>;
          const toolName = b.name ?? '';
          const fp = (typeof inp.file_path === 'string' && inp.file_path) || (typeof inp.path === 'string' && inp.path) || '';
          if (fp) {
            const p = inferProjectFromPath(fp);
            if (p) project = p;
          }
          if ((toolName === 'Edit' || toolName === 'MultiEdit') && fp) {
            const oldStr = typeof inp.old_string === 'string' ? inp.old_string : '';
            const newStr = typeof inp.new_string === 'string' ? inp.new_string : '';
            const diff = computeDiffSnippet(fp, oldStr, newStr);
            latestDiff = diff;
            const prev = changedFiles.get(fp) ?? { added: 0, removed: 0 };
            changedFiles.set(fp, { added: prev.added + diff.added, removed: prev.removed + diff.removed });
            focus = `Editing ${diff.fileName}`;
          } else if (toolName === 'Write' && fp) {
            const newStr = typeof inp.content === 'string' ? inp.content : '';
            const diff = computeDiffSnippet(fp, '', newStr);
            latestDiff = diff;
            const prev = changedFiles.get(fp) ?? { added: 0, removed: 0 };
            changedFiles.set(fp, { added: prev.added + diff.added, removed: prev.removed });
            focus = `Writing ${diff.fileName}`;
          } else if (toolName === 'Bash') {
            const cmd = typeof inp.command === 'string' ? clip(inp.command, 140) : '';
            const desc = typeof inp.description === 'string' ? clip(inp.description, 76) : 'Running shell command';
            latestCommand = { summary: desc, command: cmd, outputTail: '', status: 'done' };
            focus = desc;
          } else if (toolName === 'TodoWrite' && Array.isArray(inp.todos)) {
            steps = (inp.todos as Array<{ content?: string; status?: string }>)
              .filter((t) => typeof t?.content === 'string')
              .map((t) => ({
                title: clip(String(t.content), 72),
                status: (t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'in_progress' : 'pending') as VibecodeStep['status'],
              }));
          } else if (toolName) {
            focus = clip(describeTool(toolName, inp), 80);
          }
        }
      }
    }
  }

  let totalAdded = 0;
  let totalRemoved = 0;
  for (const v of changedFiles.values()) {
    totalAdded += v.added;
    totalRemoved += v.removed;
  }

  const endMs = meta.status === 'working' ? nowMs : meta.updatedAt;
  const workedSec = turnStartMs > 0 ? Math.max(0, Math.min(7200, Math.floor((endMs - turnStartMs) / 1000))) : 0;

  return {
    agent: 'claude_code' as AgentKind,
    ideLabel: 'Claude Code',
    project: project ?? meta.fallbackProject,
    status: meta.status,
    focus: focus || latestReply || 'Claude Code active',
    workedSec,
    steps,
    latestDiff,
    changedFilesCount: changedFiles.size,
    totalAdded,
    totalRemoved,
    latestCommand,
    latestReply,
    updatedAt: meta.updatedAt,
  };
}

/** Generic transcripts (Codex / Hermes): take any string content per row. */
export function parseGenericJsonl(rows: string[], max = 40, now = Date.now()): AgentLogLine[] {
  const out: AgentLogLine[] = [];
  for (const row of rows) {
    let text = '';
    let kind: AgentLogKind = 'text';
    try {
      const obj = JSON.parse(row) as Record<string, any>;
      const payload = obj.payload ?? {};
      text =
        (typeof obj.content === 'string' && obj.content) ||
        (typeof payload.text === 'string' && payload.text) ||
        (typeof payload.message === 'string' && payload.message) ||
        (typeof obj.text === 'string' && obj.text) ||
        '';
      const type = String(obj.type ?? payload.type ?? '');
      if (/tool|function|exec/i.test(type)) kind = 'tool';
      else if (obj.source === 'user' || obj.role === 'user' || payload.role === 'user') kind = 'prompt';
      else if (/error/i.test(type)) kind = 'error';
    } catch {
      text = row;
    }
    if (text.trim().length > 1) out.push(line(kind, text, now));
  }
  return out.slice(-max);
}

/** Plain stdout/stderr text from CLIs that don't speak JSON. */
export function textToLines(chunk: string, kind: AgentLogKind = 'text', now = Date.now()): AgentLogLine[] {
  return chunk
    .split(/\r?\n/)
    // strip ANSI color codes
    .map((l) => l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').trimEnd())
    .filter((l) => l.trim().length > 0)
    .map((l) => line(kind, l, now));
}
