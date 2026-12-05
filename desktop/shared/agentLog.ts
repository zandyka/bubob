import type { AgentLogKind, AgentLogLine } from './types';

/**
 * Turns AI agent transcripts into short, human-readable log lines for the
 * notch AI console. Handles Claude Code's on-disk session JSONL and its
 * `--output-format stream-json` events (same message shape), plus plain text.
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

/** Best one-line description of a tool call, e.g. `Bash · npm test` or `Edit · src/App.tsx`. */
export function describeTool(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const pick =
    (typeof i.command === 'string' && i.command) ||
    (typeof i.file_path === 'string' && i.file_path) ||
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

/** Generic transcripts (Antigravity / Codex / Hermes): take any string content per row. */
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
