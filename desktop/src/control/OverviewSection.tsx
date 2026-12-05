import React from 'react';
import type { HubSnapshot } from '../../shared/types';
import { AgentLiveCard } from '../components/AgentLiveCard';
import { AiTokenCard } from '../components/AiTokenCard';
import { CodingCard } from '../components/CodingCard';
import { MediaCard } from '../components/MediaCard';
import { PomodoroBar } from '../components/PomodoroBar';
import { formatShortHours, formatTokens, formatUsd } from '../utils/format';

function untilLabel(ts: number | null): string {
  if (!ts) return 'rolling window';
  const mins = Math.max(0, Math.round((ts - Date.now()) / 60000));
  if (mins < 60) return `resets in ${mins}m`;
  return `resets in ${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function Figure({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="flex-1 min-w-0 px-6 first:pl-0">
      <div className="text-[12px] text-zinc-500">{label}</div>
      <div className={`mt-1.5 font-mono-num text-[30px] leading-none tracking-[-0.02em] ${tone ?? 'text-zinc-50'}`}>{value}</div>
      <div className="mt-2 text-[12px] text-zinc-500 truncate">{sub}</div>
    </div>
  );
}

export function OverviewSection({ snapshot }: { snapshot: HubSnapshot }) {
  const q = snapshot.ai.antigravityQuota;
  const t = snapshot.telemetry;

  return (
    <div className="space-y-8">
      <div className="flex items-stretch divide-x divide-white/[0.07]">
        <Figure
          label="Coding today"
          value={formatShortHours(snapshot.coding.todaySeconds)}
          sub={`${snapshot.coding.streakDays} day streak${snapshot.coding.activeProject ? ` · ${snapshot.coding.activeProject}` : ''}`}
          tone={snapshot.coding.isCodingNow ? 'text-orange-300' : undefined}
        />
        <Figure
          label="AI tokens today"
          value={formatTokens(snapshot.ai.todayTokens)}
          sub={`${formatUsd(snapshot.ai.todayCostUsd)} today · ${formatUsd(snapshot.ai.monthCostUsd)} this month`}
        />
        <Figure
          label="Antigravity quota"
          value={`${q.remainingPercent}%`}
          sub={untilLabel(q.resetAt)}
          tone={q.remainingPercent <= 20 ? 'text-red-300' : undefined}
        />
        <Figure
          label="This PC"
          value={`${Math.round(t.cpuPercent)}%`}
          sub={`CPU · RAM ${t.ramUsedGb.toFixed(1)}/${Math.round(t.ramTotalGb)} GB${t.hasBattery ? ` · ${t.batteryPercent}%` : ''}`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-2 items-start">
        <div>
          <AgentLiveCard
            agents={snapshot.agents}
            pendingApprovals={snapshot.pendingApprovals}
            onResolveApproval={(id, decision) => void window.bubob?.resolveApproval(id, decision)}
          />
          <MediaCard
            media={snapshot.media}
            lyrics={snapshot.lyrics}
            albumTint={snapshot.albumTint}
            progressStyle={snapshot.mediaProgressStyle}
            visualizerStyle={snapshot.visualizerStyle}
            showLyrics={snapshot.showLyrics}
            onControl={(act) => void window.bubob?.mediaControl(act)}
          />
          <PomodoroBar pomodoro={snapshot.pomodoro} onAction={(act) => void window.bubob?.pomodoroAction(act)} />
          {snapshot.topProcesses.length > 0 && (
            <div className="my-3">
              <div className="mb-2 px-1 text-[13px] font-medium text-zinc-400">Heaviest apps</div>
              <div className="rounded-2xl bg-white/[0.028] ring-1 ring-inset ring-white/[0.06] divide-y divide-white/[0.055]">
                {snapshot.topProcesses.slice(0, 5).map((p) => (
                  <div key={p.pid} className="px-4 py-2 flex items-center justify-between text-[13px]">
                    <span className="text-zinc-200 truncate">{p.name}</span>
                    <span className="font-mono-num text-zinc-500">{Math.round(p.memMb)} MB</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div>
          <CodingCard coding={snapshot.coding} />
          <AiTokenCard
            ai={snapshot.ai}
            onRefresh={async () => {
              await window.bubob?.refreshAiStats();
            }}
            onQuickLog={async (entry) => {
              await window.bubob?.addManualAiLog(entry);
            }}
            onCalibrateQuota={async (opts) => {
              await window.bubob?.calibrateAntigravityQuota(opts);
            }}
          />
        </div>
      </div>
    </div>
  );
}
