import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, CircleAlert, CircleCheck, FolderOpen, Square, TerminalSquare, Wrench } from 'lucide-react';
import type { AgentCli, AgentLogLine, AgentRun, HubSnapshot } from '../../shared/types';
import { VibecodeDetailPanel } from './VibecodeCard';

export const CLI_OPTIONS: Array<{ id: AgentCli; label: string; short: string }> = [
  { id: 'antigravity', label: 'Antigravity', short: 'Antigravity' },
  { id: 'claude_code', label: 'Claude Code', short: 'Claude' },
  { id: 'codex', label: 'Codex', short: 'Codex' },
  { id: 'gemini', label: 'Gemini CLI', short: 'Gemini' },
];

function folderName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

function elapsed(run: AgentRun, now: number): string {
  const s = Math.max(0, Math.floor(((run.endedAt ?? now) - run.startedAt) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** One readable log row — tool calls look like code, results and errors get a status glyph. */
export function LogRow({ line, dense = false }: { line: AgentLogLine; dense?: boolean }) {
  const size = dense ? 'text-[11.5px]' : 'text-[12.5px]';
  switch (line.kind) {
    case 'prompt':
      return (
        <div className={`${size} leading-snug text-orange-200 flex gap-2`}>
          <span className="text-orange-400 shrink-0">›</span>
          <span className="min-w-0 break-words">{line.text}</span>
        </div>
      );
    case 'tool':
      return (
        <div className={`${size} leading-snug text-zinc-400 flex gap-2 items-start`}>
          <Wrench className="w-3 h-3 mt-[3px] shrink-0 text-zinc-600" strokeWidth={1.8} />
          <span className="font-code min-w-0 truncate">{line.text}</span>
        </div>
      );
    case 'result':
      return (
        <div className={`${size} leading-snug text-emerald-300 flex gap-2 items-start`}>
          <CircleCheck className="w-3.5 h-3.5 mt-[2px] shrink-0" strokeWidth={1.8} />
          <span className="min-w-0 break-words">{line.text}</span>
        </div>
      );
    case 'error':
      return (
        <div className={`${size} leading-snug text-red-300 flex gap-2 items-start`}>
          <CircleAlert className="w-3.5 h-3.5 mt-[2px] shrink-0" strokeWidth={1.8} />
          <span className="min-w-0 break-words">{line.text}</span>
        </div>
      );
    case 'status':
      return <div className={`${dense ? 'text-[11px]' : 'text-[11.5px]'} leading-snug text-zinc-600 truncate`}>{line.text}</div>;
    default:
      return <div className={`${size} leading-snug text-zinc-200 break-words`}>{line.text}</div>;
  }
}

/** Agent picker + folder picker + prompt box; shared by the notch and the Control Center. */
export function useAgentComposer(snapshot: HubSnapshot) {
  const [cli, setCli] = useState<AgentCli>(snapshot.defaultAgentCli ?? 'antigravity');
  const [cwd, setCwd] = useState<string>(snapshot.agentWorkspaces[0] ?? '');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!cwd && snapshot.agentWorkspaces[0]) setCwd(snapshot.agentWorkspaces[0]);
    if (cwd && !snapshot.agentWorkspaces.includes(cwd)) setCwd(snapshot.agentWorkspaces[0] ?? '');
  }, [snapshot.agentWorkspaces, cwd]);

  const send = async () => {
    const text = prompt.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await window.bubob?.runAgent({ cli, prompt: text, cwd: cwd || undefined });
      setPrompt('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setSending(false);
    }
  };

  return { cli, setCli, cwd, setCwd, prompt, setPrompt, error, setError, sending, send };
}

export function NotchAI({ snapshot, runs }: { snapshot: HubSnapshot; runs: AgentRun[] }) {
  const c = useAgentComposer(snapshot);
  const latest = runs[0];
  const running = runs.find((r) => r.status === 'running');
  const recentRun = latest && (latest.status === 'running' || Date.now() - (latest.endedAt ?? 0) < 15 * 60_000);
  const vibecode = snapshot.agents[0]?.vibecode ?? snapshot.agentFeed.vibecode ?? null;
  const [view, setView] = useState<'progress' | 'live' | 'run'>(recentRun ? 'run' : 'progress');
  const [now, setNow] = useState(Date.now());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    if (running) setView('run');
  }, [running?.id]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const lines = useMemo(
    () => (view === 'run' && latest ? latest.lines : snapshot.agentFeed.lines).slice(-60),
    [view, latest, snapshot.agentFeed.lines],
  );

  // Stay pinned to the newest line unless the owner scrolled up to read.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const source =
    view === 'run' && latest
      ? `${CLI_OPTIONS.find((o) => o.id === latest.cli)?.label} · ${folderName(latest.cwd)} · ${elapsed(latest, now)}`
      : vibecode
        ? `${vibecode.ideLabel} · ${vibecode.project}`
        : snapshot.agentFeed.label || 'No live session in the last hour';

  return (
    <div className="px-4 pb-3.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="inline-flex rounded-full bg-white/[0.05] p-0.5">
          {(['progress', 'live', 'run'] as const).map((v) => (
            <button
              key={v}
              type="button"
              disabled={v === 'run' && !latest}
              onClick={() => setView(v)}
              className={`h-6 px-2.5 rounded-full text-[11.5px] transition-colors duration-150 disabled:opacity-40 ${
                view === v ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {v === 'progress' ? 'Vibecode' : v === 'live' ? 'Activity' : 'My runs'}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-zinc-500 truncate min-w-0">{source}</span>
      </div>

      {view === 'progress' ? (
        <VibecodeDetailPanel vibecode={vibecode} />
      ) : (
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
          className="h-[196px] overflow-y-auto island-scroll rounded-2xl bg-white/[0.035] ring-1 ring-inset ring-white/[0.05] px-3 py-2.5 space-y-1.5"
        >
          {lines.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center">
              <TerminalSquare className="w-5 h-5 text-zinc-600" strokeWidth={1.5} />
              <span className="text-[12px] text-zinc-500">
                {view === 'run' ? 'Your prompts and their replies show up here.' : 'When an agent works, its steps stream in here.'}
              </span>
            </div>
          ) : (
            lines.map((l) => <LogRow key={l.id} line={l} dense />)
          )}
          {running && view === 'run' && <span className="thinking-dots ml-1"><i /><i /><i /></span>}
        </div>
      )}

      <div className="mt-2.5 rounded-2xl bg-black ring-1 ring-inset ring-white/[0.09] focus-within:ring-orange-500/50 transition-[box-shadow] duration-150">
        <textarea
          value={c.prompt}
          onChange={(e) => c.setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void c.send();
            }
          }}
          rows={2}
          placeholder={`Ask ${CLI_OPTIONS.find((o) => o.id === c.cli)?.label} to…`}
          className="block w-full resize-none bg-transparent px-3.5 pt-2.5 text-[12.5px] leading-snug text-zinc-100 placeholder:text-zinc-600 outline-none"
        />
        <div className="flex items-center gap-1.5 px-2 pb-2">
          <select
            value={c.cli}
            onChange={(e) => c.setCli(e.target.value as AgentCli)}
            className="h-7 rounded-full bg-white/[0.06] px-2.5 text-[11.5px] text-zinc-200 outline-none"
          >
            {CLI_OPTIONS.map((o) => (
              <option key={o.id} value={o.id} className="bg-zinc-950">
                {o.short}
              </option>
            ))}
          </select>
          {snapshot.agentWorkspaces.length > 0 ? (
            <div className="flex items-center gap-1">
              <select
                value={c.cwd}
                onChange={(e) => c.setCwd(e.target.value)}
                title={c.cwd}
                className="h-7 max-w-[175px] rounded-full bg-white/[0.06] px-2.5 text-[11.5px] text-zinc-200 outline-none"
              >
                {snapshot.agentWorkspaces.map((w) => (
                  <option key={w} value={w} className="bg-zinc-950">
                    {folderName(w)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                title="Add another project folder"
                onClick={() => void window.bubob?.addAgentWorkspace()}
                className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-zinc-300 inline-flex items-center justify-center transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void window.bubob?.addAgentWorkspace()}
              className="h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-[11.5px] text-zinc-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.6} /> Pick folder
            </button>
          )}
          <span className="flex-1" />
          {running ? (
            <button
              type="button"
              title="Stop"
              onClick={() => void window.bubob?.stopAgentRun(running.id)}
              className="w-8 h-8 rounded-full bg-red-500/20 text-red-300 hover:bg-red-500/30 flex items-center justify-center transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              title="Send (Enter)"
              disabled={!c.prompt.trim() || c.sending}
              onClick={() => void c.send()}
              className="w-8 h-8 rounded-full bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-white/10 disabled:text-zinc-600 flex items-center justify-center active:scale-90 transition-[transform,background-color] duration-150"
            >
              <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
      {c.error && <div className="mt-1.5 text-[11.5px] text-red-300">{c.error}</div>}
    </div>
  );
}
