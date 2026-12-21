import React, { useState } from 'react';
import { CheckCircle2, ClipboardCheck, ExternalLink, Sparkles } from 'lucide-react';
import type { MonevBridgeState } from '../../shared/types';
import { isMonevReminderWindow, isMonevWorkingDay, monevQuietReason } from '../../shared/monevSchedule';

export type MonevAction =
  | 'open_monev'
  | 'open_popup'
  | 'generate_ai_and_fill'
  | 'generate_local_and_fill'
  | 'auto_fallback_now'
  | 'toggle_fallback'
  | 'test_alert'
  | 'get_status'
  | 'mark_submitted_today'
  | 'unmark_submitted_today';

export function monevStatus(m: MonevBridgeState, now = Date.now()): { text: string; tone: 'ok' | 'due' | 'off' | 'idle' } {
  if (m.submittedToday) return { text: 'Sudah absen hari ini', tone: 'ok' };
  if (!m.connected) return { text: 'Helper offline — open Chrome', tone: 'off' };
  if (!isMonevWorkingDay(new Date(now))) {
    return { text: monevQuietReason(now) ?? 'Nonaktif (libur)', tone: 'idle' };
  }
  if (isMonevReminderWindow(m, now)) {
    return { text: 'Belum submit · aktif 17:00+', tone: 'due' };
  }
  return { text: 'Aktif mulai 17:00 (hari kerja)', tone: 'idle' };
}

/** Runs a Monev Helper command and returns a friendly message. */
export function useMonev() {
  const [busy, setBusy] = useState<MonevAction | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const run = async (action: MonevAction, okText: string) => {
    if (busy) return;
    setBusy(action);
    setMessage(null);
    try {
      await window.bubob?.monevCommand(action);
      setMessage({ text: okText, error: false });
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      setMessage({ text: raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), error: true });
    } finally {
      setBusy(null);
      window.setTimeout(() => setMessage(null), 5000);
    }
  };
  return { busy, message, run };
}

/** Compact Monev strip for the notch home card — ONLY shown on working weekdays >= 17:00 when unsubmitted. */
export function MonevStrip({ monev }: { monev: MonevBridgeState }) {
  const { busy, message, run } = useMonev();
  if (!isMonevReminderWindow(monev)) return null;
  const status = monevStatus(monev);
  const dot =
    status.tone === 'ok' ? 'bg-emerald-400' : status.tone === 'due' ? 'bg-orange-500 bubob-led-breathe' : status.tone === 'off' ? 'bg-zinc-600' : 'bg-zinc-400';

  return (
    <div className="rounded-2xl bg-white/[0.045] ring-1 ring-inset ring-white/[0.06] px-3 py-2">
      <div className="flex items-center gap-2.5">
        <ClipboardCheck className="w-4 h-4 text-zinc-400 shrink-0" strokeWidth={1.6} />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] text-zinc-100 font-semibold leading-tight">Monev</div>
          <div className="flex items-center gap-1.5 text-[11.5px] text-zinc-400 leading-tight">
            <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
            <span className="truncate">{message ? message.text : status.text}</span>
          </div>
        </div>
        {!monev.submittedToday && (
          <button
            type="button"
            title="Tandai sudah absen hari ini (hilangkan notif)"
            disabled={busy !== null}
            onClick={() => void run('mark_submitted_today', 'Ditandai sudah absen hari ini')}
            className="h-7 px-2.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 ring-1 ring-inset ring-emerald-400/30 text-[11.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-60 active:scale-95 transition-[transform,background-color] duration-150 shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.8} />
            {busy === 'mark_submitted_today' ? 'Menyimpan…' : 'Sudah absen'}
          </button>
        )}
        {monev.connected && !monev.submittedToday && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void run('generate_ai_and_fill', 'Report drafted — check the Monev tab')}
            className="h-7 px-3 rounded-full bg-zinc-100 hover:bg-white text-zinc-950 text-[11.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition-[transform,background-color] duration-150 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" strokeWidth={1.8} />
            {busy === 'generate_ai_and_fill' ? 'Writing…' : 'Fill with AI'}
          </button>
        )}
        <button
          type="button"
          title="Open Monev"
          disabled={busy !== null}
          onClick={() => void run('open_monev', 'Monev opened in Chrome')}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      </div>
    </div>
  );
}
