import React, { useEffect, useState } from 'react';
import { Activity, Disc3, GripHorizontal, X } from 'lucide-react';
import type { HubSnapshot } from '../../shared/types';
import { formatShortHours } from '../utils/format';

/**
 * Draggable Glass Desktop Widget Overlay (NotchPixel-style floating widgets).
 * Activated when the window URL has `#overlay`.
 */
export const DesktopOverlayApp: React.FC = () => {
  const [snap, setSnap] = useState<HubSnapshot | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    void window.bubob?.getSnapshot().then(setSnap);
    const unsub = window.bubob?.onSnapshot(setSnap);
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      unsub?.();
      window.clearInterval(clock);
    };
  }, []);

  if (!snap) return null;

  return (
    <div className="w-full h-full p-2 flex flex-col gap-2">
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="glass-shell glass-liquid-glass relative overflow-hidden rounded-2xl p-3.5 space-y-3"
      >
        {snap.albumTint && snap.media.active && snap.media.thumbnailDataUrl && (
          <img
            src={snap.media.thumbnailDataUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.12] blur-2xl scale-125"
          />
        )}
        <div className="relative z-10 space-y-3">
        {/* Drag Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <GripHorizontal className="w-3.5 h-3.5" />
            <span>{snap.brand.appName} widgets</span>
          </div>
          <button
            type="button"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            onClick={() => void window.bubob?.setWidgetOverlay(false)}
            className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clock */}
        <div>
          <div className="text-3xl font-mono-num font-medium text-zinc-100 leading-none">
            {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="text-xs text-zinc-400 mt-1">
            {now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
            {snap.widgets.weather ? ` · ${snap.widgets.weather.tempC}°C ${snap.widgets.weather.city}` : ''}
          </div>
        </div>

        {/* Compact PC Stats + Coding */}
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-center">
          <div className="rounded-lg bg-black/30 border border-white/8 py-1.5">
            <div className="text-[10px] text-zinc-500">CPU</div>
            <div className="text-xs text-zinc-100">{Math.round(snap.telemetry.cpuPercent)}%</div>
          </div>
          <div className="rounded-lg bg-black/30 border border-white/8 py-1.5">
            <div className="text-[10px] text-zinc-500">RAM</div>
            <div className="text-xs text-zinc-100">{snap.telemetry.ramUsedGb.toFixed(1)}G</div>
          </div>
          <div className="rounded-lg bg-black/30 border border-white/8 py-1.5">
            <div className="text-[10px] text-zinc-500">Code</div>
            <div className="text-xs text-orange-400">{formatShortHours(snap.coding.todaySeconds)}</div>
          </div>
        </div>

        {/* Mini Spinning Record when Music Plays */}
        {snap.media.active && (
          <div className="flex items-center gap-2.5 rounded-xl bg-black/30 border border-white/8 p-2">
            <div className="w-9 h-9 rounded-full overflow-hidden border border-white/15 shrink-0 flex items-center justify-center bg-zinc-950">
              {snap.media.thumbnailDataUrl ? (
                <img
                  src={snap.media.thumbnailDataUrl}
                  alt={snap.media.title}
                  className={`w-full h-full object-cover ${snap.media.status === 'playing' ? 'vinyl-spin' : ''}`}
                />
              ) : (
                <Disc3 className="w-4 h-4 text-zinc-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs text-zinc-100 truncate">{snap.media.title}</div>
              <div className="text-[10px] text-zinc-400 truncate">
                {snap.lyrics.activeLineText || snap.media.artist}
              </div>
            </div>
          </div>
        )}

        {/* Active Todos Preview */}
        {snap.widgets.todos.some((t) => !t.done) && (
          <div className="space-y-1 pt-1 border-t border-white/8">
            <div className="flex items-center gap-1 text-[10px] text-zinc-500">
              <Activity className="w-3 h-3" /> Tasks
            </div>
            {snap.widgets.todos
              .filter((t) => !t.done)
              .slice(0, 3)
              .map((item) => (
                <div key={item.id} className="text-xs text-zinc-200 truncate">
                  · {item.text}
                </div>
              ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
