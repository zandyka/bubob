import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  CircleAlert,
  FileDiff,
  GitBranch,
  ListChecks,
  Loader2,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { HubSnapshot, LiveAgentSession, VibecodeProgress } from '../../shared/types';
import { formatShortHours } from '../utils/format';

type PaneMode = 'auto' | 'diff' | 'steps' | 'cmd';

function formatWorked(sec: number): string {
  if (sec <= 0) return 'now';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 && m < 10 ? `${m}m ${s}s` : `${m}m`;
}

function pickAutoPane(v: VibecodeProgress): 'diff' | 'steps' | 'cmd' | 'reply' {
  if (v.latestCommand && v.latestCommand.status === 'running') return 'cmd';
  if (v.latestDiff && v.latestDiff.lines.length > 0) return 'diff';
  if (v.steps.length > 0) return 'steps';
  if (v.latestCommand) return 'cmd';
  return 'reply';
}

/**
 * Compact Bento Hero Vibecode view (matches Image 5) — renders the right half of
 * the left Hero Card beside Bubob's glowing mascot on the expanded Home Notch.
 */
export function VibecodeHeroBody({
  snapshot,
  onOpenAi,
  onAsk,
}: {
  snapshot: HubSnapshot;
  onOpenAi: () => void;
  onAsk: () => void;
}) {
  const [sessionIdx, setSessionIdx] = useState(0);
  const [paneOverride, setPaneOverride] = useState<PaneMode>('auto');

  const sessions = useMemo<LiveAgentSession[]>(() => {
    return snapshot.agents.length > 0 ? snapshot.agents : [];
  }, [snapshot.agents]);

  const safeIdx = sessions.length > 0 ? sessionIdx % sessions.length : 0;
  const activeSession = sessions[safeIdx] ?? null;
  const vibecode: VibecodeProgress | null =
    activeSession?.vibecode ?? snapshot.agentFeed.vibecode ?? null;

  if (!vibecode) {
    return (
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                snapshot.coding.isCodingNow ? 'bg-orange-400 bubob-led-breathe' : 'bg-zinc-600'
              }`}
            />
            <span className="text-[12.5px] font-semibold text-zinc-100 truncate">
              {snapshot.coding.activeProject || snapshot.brand.appName}
            </span>
            <span className="text-[11px] text-zinc-500 truncate">
              {snapshot.coding.activeApp || 'Standby'}
            </span>
          </div>
          <span className="text-[10.5px] font-mono-num text-zinc-500 shrink-0">
            {snapshot.coding.streakDays > 0 ? `${snapshot.coding.streakDays}d` : 'ready'}
          </span>
        </div>

        <div className="rounded-xl bg-[#09090b] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Coding today</span>
            <span className="font-mono-num font-semibold text-zinc-100">
              {formatShortHours(snapshot.coding.todaySeconds)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-zinc-500 truncate">
              Waiting for Antigravity / Claude
            </span>
            <button
              type="button"
              onClick={onAsk}
              className="shrink-0 inline-flex items-center gap-1 h-5 px-2 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[10px] font-medium text-zinc-200 transition-colors"
            >
              <Sparkles className="w-2.5 h-2.5 text-orange-400" /> Ask
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isWorking = vibecode.status === 'working';
  const doneSteps = vibecode.steps.filter((s) => s.status === 'done').length;
  const availablePanes: Array<{ id: 'diff' | 'steps' | 'cmd'; label: string }> = [];
  if (vibecode.latestDiff && vibecode.latestDiff.lines.length > 0) availablePanes.push({ id: 'diff', label: 'Diff' });
  if (vibecode.steps.length > 0) availablePanes.push({ id: 'steps', label: `${doneSteps}/${vibecode.steps.length}` });
  if (vibecode.latestCommand) availablePanes.push({ id: 'cmd', label: 'Cmd' });

  const resolvedPane =
    paneOverride !== 'auto' && availablePanes.some((p) => p.id === paneOverride)
      ? paneOverride
      : pickAutoPane(vibecode);

  const visibleSteps = (() => {
    if (vibecode.steps.length <= 3) return vibecode.steps;
    const activeAt = vibecode.steps.findIndex((s) => s.status === 'in_progress');
    if (activeAt <= 0) return vibecode.steps.slice(0, 3);
    if (activeAt >= vibecode.steps.length - 1) return vibecode.steps.slice(-3);
    return vibecode.steps.slice(activeAt - 1, activeAt + 2);
  })();

  const heroDiffLines = (() => {
    const all = vibecode.latestDiff?.lines ?? [];
    if (all.length <= 3) return all;
    const dels = all.filter((l) => l.kind === 'del');
    const adds = all.filter((l) => l.kind === 'add');
    if (dels.length > 0 && adds.length > 0) {
      return [...dels.slice(0, 1), ...adds.slice(0, 2)];
    }
    return all.slice(0, 3);
  })();

  return (
    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
      {/* Row 1: LED + Project + IDE + Session Counter */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isWorking
                ? 'bg-orange-400 bubob-led-breathe'
                : vibecode.status === 'completed'
                  ? 'bg-emerald-400'
                  : 'bg-zinc-500'
            }`}
          />
          <span className="text-[11.5px] font-semibold text-zinc-50 truncate">{vibecode.project}</span>
          <span className="text-[10px] text-zinc-500 truncate">{vibecode.ideLabel}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {availablePanes.length > 1 && (
            <div className="inline-flex items-center rounded-md bg-white/[0.04] p-0.5">
              {availablePanes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPaneOverride(p.id);
                  }}
                  className={`px-1.5 py-[1px] rounded text-[9px] font-mono-num transition-colors ${
                    resolvedPane === p.id ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {sessions.length > 1 ? (
            <button
              type="button"
              title="Switch active AI session"
              onClick={(e) => {
                e.stopPropagation();
                setSessionIdx((i) => (i + 1) % sessions.length);
              }}
              className="text-[10px] font-mono-num text-zinc-500 hover:text-zinc-200 px-0.5"
            >
              {safeIdx + 1}/{sessions.length}
            </button>
          ) : vibecode.workedSec > 0 ? (
            <span className="text-[9.5px] font-mono-num text-zinc-500">{formatWorked(vibecode.workedSec)}</span>
          ) : null}
        </div>
      </div>

      {/* Row 2: Live Focus Headline */}
      <button
        type="button"
        onClick={onOpenAi}
        title="Open full Vibecode progress"
        className="flex items-center gap-1.5 text-left group min-w-0"
      >
        {resolvedPane === 'cmd' ? (
          <Terminal className="w-3 h-3 text-zinc-400 shrink-0" strokeWidth={1.8} />
        ) : resolvedPane === 'steps' ? (
          <ListChecks className="w-3 h-3 text-orange-400 shrink-0" strokeWidth={1.8} />
        ) : (
          <GitBranch className="w-3 h-3 text-zinc-400 shrink-0" strokeWidth={1.8} />
        )}
        <span className="text-[11px] font-medium text-zinc-200 group-hover:text-white truncate">
          {vibecode.focus}
        </span>
      </button>

      {/* Row 3: Recessed Code Diff / Steps Checklist / Command Box (Image 5!) */}
      <button
        type="button"
        onClick={onOpenAi}
        className="w-full text-left rounded-xl bg-[#09090b] hover:bg-[#0c0c10] ring-1 ring-inset ring-white/[0.06] px-2.5 py-1.5 transition-colors overflow-hidden"
      >
        {resolvedPane === 'diff' && vibecode.latestDiff ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] font-code leading-tight">
              <span className="text-sky-300/90 truncate">{vibecode.latestDiff.fileName}</span>
              <span className="font-mono-num shrink-0 flex items-center gap-1 text-[9.5px]">
                {vibecode.totalAdded > 0 && <span className="text-emerald-400">+{vibecode.totalAdded}</span>}
                {vibecode.totalRemoved > 0 && <span className="text-red-400">-{vibecode.totalRemoved}</span>}
              </span>
            </div>
            <div className="space-y-[2px] font-code text-[10px] leading-[1.3]">
              {heroDiffLines.map((ln, idx) => (
                <div
                  key={idx}
                  className={`px-1.5 py-[1px] rounded-[4px] truncate ${
                    ln.kind === 'del'
                      ? 'bg-red-500/[0.14] text-red-300/95'
                      : 'bg-emerald-500/[0.13] text-emerald-300/95'
                  }`}
                >
                  <span className="opacity-70 mr-1">{ln.kind === 'del' ? '-' : '+'}</span>
                  {ln.text}
                </div>
              ))}
            </div>
          </div>
        ) : resolvedPane === 'steps' && vibecode.steps.length > 0 ? (
          <div className="space-y-1">
            {visibleSteps.map((s, idx) => (
              <div key={idx} className="flex items-center gap-1.5 text-[10.5px] leading-tight min-w-0">
                {s.status === 'done' ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" strokeWidth={2} />
                ) : s.status === 'in_progress' ? (
                  <Loader2 className="w-3 h-3 text-orange-400 animate-spin shrink-0" strokeWidth={2.2} />
                ) : s.status === 'failed' ? (
                  <CircleAlert className="w-3 h-3 text-red-400 shrink-0" strokeWidth={2} />
                ) : (
                  <Circle className="w-3 h-3 text-zinc-600 shrink-0" strokeWidth={1.8} />
                )}
                <span
                  className={`truncate ${
                    s.status === 'in_progress'
                      ? 'text-zinc-100 font-medium'
                      : s.status === 'done'
                        ? 'text-zinc-400'
                        : 'text-zinc-500'
                  }`}
                >
                  {s.title}
                </span>
              </div>
            ))}
          </div>
        ) : resolvedPane === 'cmd' && vibecode.latestCommand ? (
          <div className="space-y-1 font-code text-[10.5px] leading-[1.35]">
            <div className="flex items-center gap-1.5 text-zinc-300 truncate">
              <span className="text-orange-400">$</span>
              <span className="truncate">{vibecode.latestCommand.command || vibecode.latestCommand.summary}</span>
            </div>
            {vibecode.latestCommand.outputTail ? (
              <div className="text-zinc-500 truncate text-[10px]">
                {vibecode.latestCommand.outputTail.split('\n').pop()}
              </div>
            ) : (
              <div className="text-orange-300/80 text-[10px]">
                {vibecode.latestCommand.status === 'running' ? 'Running…' : 'Finished'}
              </div>
            )}
          </div>
        ) : (
          <div className="text-[11px] leading-snug text-zinc-300 line-clamp-2">
            {vibecode.latestReply || vibecode.focus}
          </div>
        )}
      </button>
    </div>
  );
}

/**
 * Full Antigravity-style Vibecode Progress view (matches Images 1, 2, and 3)
 * rendered inside the Notch AI tab.
 */
export function VibecodeDetailPanel({ vibecode }: { vibecode: VibecodeProgress | null }) {
  if (!vibecode) {
    return (
      <div className="h-[196px] rounded-2xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.05] flex flex-col items-center justify-center gap-1.5 text-center px-4">
        <Terminal className="w-5 h-5 text-zinc-600" strokeWidth={1.5} />
        <div className="text-[12px] text-zinc-400">Belum ada sesi vibecoding aktif</div>
        <div className="text-[11px] text-zinc-600">
          Saat Antigravity atau Claude Code bekerja, steps, diff kode, dan command tampil live di sini.
        </div>
      </div>
    );
  }

  const doneCount = vibecode.steps.filter((s) => s.status === 'done').length;

  return (
    <div className="max-h-[240px] overflow-y-auto island-scroll space-y-2 pr-0.5">
      {/* Header summary strip: Worked for 1m · 4/4 steps · +7 -19 */}
      <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              vibecode.status === 'working' ? 'bg-orange-400 bubob-led-breathe' : 'bg-emerald-400'
            }`}
          />
          <span className="text-zinc-400 truncate">
            {vibecode.workedSec > 0 ? `Worked for ${formatWorked(vibecode.workedSec)}` : vibecode.ideLabel}
          </span>
          {vibecode.steps.length > 0 && (
            <span className="font-mono-num text-zinc-200 font-medium">
              {doneCount}/{vibecode.steps.length} steps
            </span>
          )}
        </div>
        {vibecode.changedFilesCount > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/[0.05] ring-1 ring-inset ring-white/[0.07] font-mono-num text-[10.5px] shrink-0">
            <FileDiff className="w-3 h-3 text-zinc-400" />
            <span className="text-zinc-300">
              {vibecode.changedFilesCount} file{vibecode.changedFilesCount > 1 ? 's' : ''}
            </span>
            {vibecode.totalAdded > 0 && <span className="text-emerald-400">+{vibecode.totalAdded}</span>}
            {vibecode.totalRemoved > 0 && <span className="text-red-400">-{vibecode.totalRemoved}</span>}
          </span>
        )}
      </div>

      {/* Steps checklist card (Image 3) */}
      {vibecode.steps.length > 0 && (
        <div className="rounded-xl bg-[#0c0c0f] ring-1 ring-inset ring-white/[0.06] px-3 py-2 space-y-1.5">
          {vibecode.steps.map((s, idx) => (
            <div key={idx} className="flex items-center gap-2 text-[11.5px] leading-snug">
              {s.status === 'done' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" strokeWidth={1.9} />
              ) : s.status === 'in_progress' ? (
                <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" strokeWidth={2.2} />
              ) : s.status === 'failed' ? (
                <CircleAlert className="w-3.5 h-3.5 text-red-400 shrink-0" strokeWidth={1.9} />
              ) : (
                <Circle className="w-3.5 h-3.5 text-zinc-600 shrink-0" strokeWidth={1.8} />
              )}
              <span
                className={`min-w-0 truncate ${
                  s.status === 'in_progress'
                    ? 'text-zinc-50 font-medium'
                    : s.status === 'done'
                      ? 'text-zinc-400'
                      : 'text-zinc-500'
                }`}
              >
                {s.title}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Command block card (Image 2) */}
      {vibecode.latestCommand && (
        <div className="rounded-xl bg-[#0c0c0f] ring-1 ring-inset ring-white/[0.06] overflow-hidden">
          <div className="px-3 py-1.5 border-b border-white/[0.05] flex items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-300 font-medium truncate">{vibecode.latestCommand.summary}</span>
            <span
              className={`font-mono-num text-[10px] shrink-0 ${
                vibecode.latestCommand.status === 'running'
                  ? 'text-orange-400'
                  : vibecode.latestCommand.status === 'failed'
                    ? 'text-red-400'
                    : 'text-emerald-400'
              }`}
            >
              {vibecode.latestCommand.status}
            </span>
          </div>
          <div className="px-3 py-2 font-code text-[10.5px] space-y-1 bg-[#08080a]">
            {vibecode.latestCommand.command && (
              <div className="text-zinc-200 break-all line-clamp-2">
                <span className="text-zinc-500 mr-1.5">$</span>
                {vibecode.latestCommand.command}
              </div>
            )}
            {vibecode.latestCommand.outputTail && (
              <pre className="text-zinc-500 whitespace-pre-wrap break-words text-[10px] leading-[1.35] m-0">
                {vibecode.latestCommand.outputTail}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* Latest file diff card (Image 1 & Image 5) */}
      {vibecode.latestDiff && vibecode.latestDiff.lines.length > 0 && (
        <div className="rounded-xl bg-[#0c0c0f] ring-1 ring-inset ring-white/[0.06] overflow-hidden">
          <div className="px-2.5 py-1 border-b border-white/[0.05] flex items-center justify-between text-[10.5px] font-code">
            <span className="text-sky-300 truncate">{vibecode.latestDiff.fileName}</span>
            <span className="font-mono-num flex items-center gap-1.5 shrink-0 text-[10px]">
              <span className="text-emerald-400">+{vibecode.latestDiff.added}</span>
              <span className="text-red-400">-{vibecode.latestDiff.removed}</span>
            </span>
          </div>
          <div className="p-1.5 space-y-[2px] font-code text-[10.5px] leading-[1.35] bg-[#08080a]">
            {vibecode.latestDiff.lines.map((ln, idx) => (
              <div
                key={idx}
                className={`px-1.5 py-[2px] rounded-[4px] truncate ${
                  ln.kind === 'del'
                    ? 'bg-red-500/[0.14] text-red-300'
                    : 'bg-emerald-500/[0.13] text-emerald-300'
                }`}
              >
                <span className="opacity-70 mr-1">{ln.kind === 'del' ? '-' : '+'}</span>
                {ln.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Latest prose summary snippet (Image 1) */}
      {vibecode.latestReply && (
        <div className="rounded-xl bg-white/[0.03] px-3 py-2 text-[11.5px] leading-relaxed text-zinc-300">
          {vibecode.latestReply}
        </div>
      )}
    </div>
  );
}
