import React, { useEffect, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Bot,
  Code2,
  Cpu,
  Disc3,
  FileText,
  Gauge,
  Lock,
  MemoryStick,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Unlock,
} from 'lucide-react';
import type { HubSnapshot } from '../../shared/types';
import { formatDuration } from '../utils/format';
import { NotchFace } from '../notch/NotchFace';
import { BubobAvatar, CompanionMood } from './BubobAvatar';

/**
 * Bubob Full-Screen Standby / Ambient Lock Display (`#standby`).
 * Optical smoked-glass full-screen dashboard featuring animated Bubob Avatar,
 * live Spotify + synced lyrics, Antigravity quota, coding & PC monitoring, and briefs.
 * Dismiss via Esc, Unlock button, or remotely from the Bubob Android app.
 */
export const StandbyLockScreenApp: React.FC = () => {
  const [snap, setSnap] = useState<HubSnapshot | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [pokeMood, setPokeMood] = useState<CompanionMood | null>(null);

  useEffect(() => {
    void window.bubob?.getSnapshot().then(setSnap);
    const unsub = window.bubob?.onSnapshot(setSnap);
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.bubob?.setStandbyMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub?.();
      window.clearInterval(clock);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!snap) return null;

  const isPlaying = snap.media.active && snap.media.status === 'playing';
  const workingAgent = snap.agents.find((a) => a.status === 'working');
  const q = snap.ai.antigravityQuota;
  const remPct = q?.remainingPercent ?? 100;
  const liveMood: CompanionMood =
    pokeMood ?? (workingAgent || snap.coding.isCodingNow ? 'focused' : isPlaying ? 'in_love' : 'happy');

  const latestBrief = snap.meetings[0];

  return (
    <div className="w-screen h-screen bg-[#070709] text-zinc-100 relative overflow-hidden select-none flex flex-col justify-between p-10">
      {/* Real ambient blurred album-art refraction */}
      {snap.media.active && snap.media.thumbnailDataUrl && (
        <img
          src={snap.media.thumbnailDataUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-[0.16] blur-3xl scale-125 saturate-125"
        />
      )}

      {/* Subtle top-down optical gradient vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 25%, rgba(255,255,255,0.04) 0%, rgba(7,7,9,0.65) 55%, rgba(7,7,9,0.96) 100%)',
        }}
      />

      {/* Top Subtle Status & Exit Controls */}
      <header className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs font-mono-num text-zinc-400">
          <span className={`w-2 h-2 rounded-full ${snap.connectedPhones > 0 ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
          <span>{snap.brand.appName}</span>
          {snap.widgets.weather && (
            <span className="text-zinc-500">
              · {snap.widgets.weather.tempC}°C {snap.widgets.weather.city}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void window.bubob?.lockWindowsOs()}
            title="Lock Windows OS (Win+L)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-3 py-2 text-xs text-zinc-300 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>OS Lock</span>
          </button>
          <button
            type="button"
            onClick={() => void window.bubob?.setStandbyMode(false)}
            title="Dismiss Standby (Esc)"
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 hover:bg-white px-3.5 py-2 text-xs font-medium text-zinc-950 transition-colors"
          >
            <Unlock className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Dismiss</span>
          </button>
        </div>
      </header>

      {/* Center Hero: Giant Clock + Animated Bubob Avatar */}
      <main className="relative z-10 flex flex-col items-center justify-center gap-6 my-auto">
        <div className="flex flex-col items-center gap-4">
          {snap.useMascot ? (
            // Same face as the notch, scaled up: a black pill with Bubob's eyes
            <div
              onClick={() => {
                setPokeMood('wink');
                window.setTimeout(() => setPokeMood(null), 1600);
              }}
              className="w-[248px] h-[96px] rounded-[48px] bg-black ring-1 ring-inset ring-white/[0.07] flex items-center justify-center cursor-pointer shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)] active:scale-[0.97] transition-transform duration-200"
            >
              <NotchFace
                mood={liveMood}
                width={150}
                bobbing={isPlaying && liveMood === 'in_love'}
                speakingLevel={snap.voiceIntercom.active ? Math.max(0.25, snap.voiceIntercom.level) : 0}
              />
            </div>
          ) : (
            <BubobAvatar
              mood={liveMood}
              size={88}
              active={Boolean(workingAgent) || isPlaying || snap.coding.isCodingNow}
              playingMusic={isPlaying}
              useMascot={false}
              customLogoUrl={snap.brand.customLogoUrl}
            />
          )}

          <div className="text-center">
            <div className="font-display text-[112px] leading-none font-light tracking-[-0.045em] text-zinc-50 [font-variant-numeric:tabular-nums]">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
            </div>
            <div className="mt-2 text-sm text-zinc-400">
              {now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
            </div>
          </div>
        </div>

        {/* 3 Optical Smoked-Glass Standby Cards */}
        <div className="w-full max-w-4xl grid grid-cols-3 gap-4 mt-4">
          {/* Card 1: Media + Synced Lyrics */}
          <div className="glass-shell glass-liquid-glass rounded-2xl p-4 flex flex-col justify-between min-h-[152px]">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-zinc-950 border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                {snap.media.thumbnailDataUrl ? (
                  <img
                    src={snap.media.thumbnailDataUrl}
                    alt={snap.media.title}
                    className={`w-full h-full object-cover ${isPlaying ? 'vinyl-spin' : ''}`}
                  />
                ) : (
                  <Disc3 className="w-5 h-5 text-zinc-500" strokeWidth={1.5} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-100 truncate">
                  {snap.media.active ? snap.media.title : 'Quiet deck'}
                </div>
                <div className="text-xs text-zinc-400 truncate">
                  {snap.media.active ? snap.media.artist || snap.media.sourceApp : 'Spotify & media sync'}
                </div>
              </div>
            </div>

            {snap.media.active && snap.lyrics.activeLineText ? (
              <div className="text-xs text-orange-300/90 truncate my-2">{snap.lyrics.activeLineText}</div>
            ) : (
              <div className="h-3" />
            )}

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void window.bubob?.mediaControl('prev')}
                className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/12 text-zinc-300"
              >
                <SkipBack className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => void window.bubob?.mediaControl('play_pause')}
                className="p-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => void window.bubob?.mediaControl('next')}
                className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/12 text-zinc-300"
              >
                <SkipForward className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Card 2: Antigravity Quota + Coding & Hardware Monitoring */}
          <div className="glass-shell glass-liquid-glass rounded-2xl p-4 flex flex-col justify-between min-h-[152px]">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Gauge className="w-3.5 h-3.5 text-orange-400" strokeWidth={1.5} />
                  Antigravity
                </span>
                <span className="font-mono-num text-zinc-100 font-medium">{remPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${remPct}%` }}
                  className={`h-full rounded-full ${remPct <= 20 ? 'bg-red-500' : 'bg-orange-500'}`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between py-2 border-y border-white/[0.07]">
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                <Code2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                Coding
              </span>
              <span className="font-mono-num text-sm font-medium text-zinc-100">
                {formatDuration(snap.coding.todaySeconds)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono-num text-zinc-300">
              <span className="inline-flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                {Math.round(snap.telemetry.cpuPercent)}%
              </span>
              <span className="inline-flex items-center gap-1">
                <MemoryStick className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                {snap.telemetry.ramUsedGb.toFixed(1)}G
              </span>
              <span className="inline-flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                {snap.telemetry.batteryPercent}%
              </span>
            </div>
          </div>

          {/* Card 3: Live AI Agents & Latest Synced Brief */}
          <div className="glass-shell glass-liquid-glass rounded-2xl p-4 flex flex-col justify-between min-h-[152px]">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Agents
                </span>
                <span className="font-mono-num text-zinc-300">
                  {workingAgent ? workingAgent.label : `${snap.agents.length} idle`}
                </span>
              </div>
              {workingAgent && (
                <div className="text-[11px] text-orange-300 truncate">{workingAgent.latestSummary}</div>
              )}
            </div>

            <div className="pt-2 border-t border-white/[0.07] space-y-1">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Latest brief
                </span>
                {latestBrief && (
                  <span className="font-mono-num text-[11px] text-zinc-500">
                    {latestBrief.actionPlan.filter((a) => a.done).length}/{latestBrief.actionPlan.length}
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-100 truncate">
                {latestBrief ? latestBrief.title : 'No briefs recorded yet'}
              </div>
              {latestBrief?.actionPlan.find((a) => !a.done) && (
                <div className="text-[11px] text-zinc-400 truncate">
                  · {latestBrief.actionPlan.find((a) => !a.done)!.text}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Quiet Hint */}
      <footer className="relative z-10 flex items-center justify-center gap-2 text-[11px] font-mono-num text-zinc-500">
        <Activity className="w-3 h-3" strokeWidth={1.5} />
        <span>Press Esc or toggle Standby from Phone to return</span>
      </footer>
    </div>
  );
};
