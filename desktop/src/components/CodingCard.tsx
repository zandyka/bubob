import React, { useState } from 'react';
import { Code2, Flame, RefreshCw } from 'lucide-react';
import type { CodingStats } from '../../shared/types';
import { formatDuration, formatShortHours } from '../utils/format';

interface CodingCardProps {
  coding: CodingStats;
}

export const CodingCard: React.FC<CodingCardProps> = ({ coding }) => {
  const [syncing, setSyncing] = useState(false);
  const maxDaySec = Math.max(1800, ...coding.last7Days.map((d) => d.seconds));
  const wt = coding.wakatime;

  const handleSyncWakaTime = async () => {
    if (syncing || !window.bubob?.syncWakaTime) return;
    setSyncing(true);
    try {
      await window.bubob.syncWakaTime();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="py-2.5 border-b border-white/[0.07]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.5} />
          <span className="text-xl leading-none font-medium tracking-tight text-zinc-100 font-mono-num">
            {formatDuration(coding.todaySeconds)}
          </span>
          {coding.isCodingNow && (
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe shrink-0" title="Coding active" />
          )}
          {wt?.configured && (
            <button
              type="button"
              onClick={() => void handleSyncWakaTime()}
              title={
                wt.error
                  ? `WakaTime: ${wt.error} (klik untuk coba lagi)`
                  : wt.syncedAt
                    ? `WakaTime synced (${wt.source === 'cfg' ? '~/.wakatime.cfg' : 'API key'}) · klik untuk sync sekarang`
                    : 'Sync WakaTime sekarang'
              }
              className={`inline-flex items-center gap-1 h-5 px-1.5 rounded-full text-[9.5px] font-mono-num transition-colors ${
                wt.error
                  ? 'bg-red-500/15 text-red-300'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <RefreshCw className={`w-2.5 h-2.5 ${syncing ? 'animate-spin text-orange-400' : ''}`} strokeWidth={1.8} />
              WakaTime
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-[11px] font-mono-num text-zinc-400 shrink-0">
          {coding.activeApp && (
            <span className="text-zinc-300 truncate max-w-[96px]" title={coding.activeProject || coding.activeApp}>
              {coding.activeApp}
            </span>
          )}
          <span title="7-day total">{formatShortHours(coding.weekSeconds)}</span>
          <span className="inline-flex items-center gap-0.5 text-zinc-200" title="Daily streak">
            <Flame className="w-3 h-3 text-orange-400" strokeWidth={1.5} />
            {coding.streakDays}
          </span>
        </div>
      </div>

      {/* Minimal 7-day bar rhythm */}
      <div className="mt-2.5 grid grid-cols-7 gap-1.5 items-end h-8">
        {coding.last7Days.map((day, idx) => {
          const isToday = idx === coding.last7Days.length - 1;
          const pct = Math.max(12, Math.round((day.seconds / maxDaySec) * 100));
          return (
            <div
              key={day.date}
              className="flex flex-col items-center gap-1 h-full justify-end"
              title={`${day.date}: ${formatDuration(day.seconds)}`}
            >
              <div className="w-full flex items-end justify-center h-5">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-xs transition-[height,background-color] duration-300 ${
                    isToday
                      ? 'bg-orange-500'
                      : day.seconds > 0
                        ? 'bg-white/22 hover:bg-white/35'
                        : 'bg-white/[0.06]'
                  }`}
                />
              </div>
              <span className={`text-[9px] font-mono-num ${isToday ? 'text-zinc-200' : 'text-zinc-600'}`}>
                {day.label.slice(0, 1)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
