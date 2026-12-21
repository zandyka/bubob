import React from 'react';
import { BellRing, CheckCircle2, ExternalLink, FileText, PanelTopOpen, RotateCcw, Sparkles, TimerReset, Wand2 } from 'lucide-react';
import type { MonevBridgeState } from '../../shared/types';
import { monevStatus, useMonev, type MonevAction } from '../notch/MonevCard';
import { monevQuietReason } from '../../shared/monevSchedule';
import { Group, Row } from './ui';

const ACTIONS: Array<{ id: MonevAction; title: string; desc: string; ok: string; icon: React.ReactNode; primary?: boolean }> = [
  {
    id: 'generate_ai_and_fill',
    title: 'Fill with AI',
    desc: "Writes today's report from your work and fills the form.",
    ok: 'Report drafted and filled — review it in Monev.',
    icon: <Sparkles className="w-4 h-4" strokeWidth={1.7} />,
    primary: true,
  },
  {
    id: 'generate_local_and_fill',
    title: 'Fill from template',
    desc: 'No AI: uses your saved template and today’s activity.',
    ok: 'Filled from your template.',
    icon: <Wand2 className="w-4 h-4" strokeWidth={1.7} />,
  },
  {
    id: 'open_monev',
    title: 'Open Monev',
    desc: 'Opens the Monev page in Chrome.',
    ok: 'Monev opened in Chrome.',
    icon: <ExternalLink className="w-4 h-4" strokeWidth={1.7} />,
  },
  {
    id: 'open_popup',
    title: 'Open helper',
    desc: 'Shows the Monev Helper extension popup.',
    ok: 'Helper popup opened.',
    icon: <PanelTopOpen className="w-4 h-4" strokeWidth={1.7} />,
  },
  {
    id: 'auto_fallback_now',
    title: 'Run fallback now',
    desc: 'Do the automatic end-of-day fill right away.',
    ok: 'Fallback started.',
    icon: <TimerReset className="w-4 h-4" strokeWidth={1.7} />,
  },
  {
    id: 'test_alert',
    title: 'Test reminder',
    desc: 'Sends a test alert to make sure reminders reach you.',
    ok: 'Test reminder sent.',
    icon: <BellRing className="w-4 h-4" strokeWidth={1.7} />,
  },
];

export function MonevSection({ monev }: { monev: MonevBridgeState }) {
  const { busy, message, run } = useMonev();
  const status = monevStatus(monev);
  const report = monev.lastReport;

  return (
    <div className="space-y-8">
      <div className="flex items-stretch divide-x divide-white/[0.07]">
        <div className="flex-1 pr-6">
          <div className="text-[12px] text-zinc-500">Today</div>
          <div
            className={`mt-1.5 font-display text-[28px] leading-none ${
              status.tone === 'ok' ? 'text-emerald-300' : status.tone === 'due' ? 'text-orange-300' : 'text-zinc-100'
            }`}
          >
            {{ ok: 'Submitted', due: 'Not yet', off: 'Offline', idle: 'Pending' }[status.tone]}
          </div>
          <div className="mt-2 text-[12px] text-zinc-500">
            {status.tone === 'off'
              ? 'Open Chrome to connect the helper'
              : monev.lastSubmittedDate
                ? `Last sent ${monev.lastSubmittedDate}`
                : 'No report sent yet'}
          </div>
        </div>
        <div className="flex-1 px-6">
          <div className="text-[12px] text-zinc-500">Reminder</div>
          <div className="mt-1.5 font-display text-[28px] leading-none text-zinc-100">
            {monev.reminderEnabled ? monev.todayReminderTime : 'Off'}
          </div>
          <div className="mt-2 text-[12px] text-zinc-500">
            {monevQuietReason() ?? 'Aktif hari kerja ≥ 17:00 (libur nasional & akhir pekan nonaktif)'}
          </div>
        </div>
        <div className="flex-1 pl-6">
          <div className="text-[12px] text-zinc-500">Auto fallback</div>
          <div className="mt-1.5 font-display text-[28px] leading-none text-zinc-100">
            {monev.autoFallbackEnabled ? monev.autoFallbackTime : 'Off'}
          </div>
          <div className="mt-2 text-[12px] text-zinc-500">
            {monev.autoFallbackAutoSubmit ? 'Fills and submits' : 'Fills only'}
          </div>
        </div>
      </div>

      {!monev.connected && (
        <div className="rounded-2xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] px-4 py-3 text-[13px] text-zinc-300">
          The Monev Helper extension isn't connected. Open Chrome and make sure the extension is enabled — it links to
          Bubob automatically.
        </div>
      )}

      {message && (
        <div className={`text-[13px] ${message.error ? 'text-red-300' : 'text-emerald-300'}`}>{message.text}</div>
      )}

      <div className="rounded-2xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] px-4 py-3.5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-zinc-100">
            {monev.submittedToday ? 'Monev hari ini sudah ditandai selesai' : 'Sudah mengisi Monev hari ini?'}
          </div>
          <div className="mt-0.5 text-[12px] text-zinc-500">
            {monev.submittedToday
              ? 'Notifikasi pengingat di notch & HP dinonaktifkan sampai besok.'
              : 'Klik tombol ini untuk menghilangkan notifikasi Monev hari ini walau extension belum mendeteksi.'}
          </div>
        </div>
        {monev.submittedToday ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void run('unmark_submitted_today', 'Tanda absen hari ini dibatalkan.')}
            className="h-8 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-[12px] font-medium text-zinc-200 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.7} />
            {busy === 'unmark_submitted_today' ? 'Memproses…' : 'Batalkan'}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void run('mark_submitted_today', 'Monev ditandai sudah absen hari ini.')}
            className="h-8 px-4 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 ring-1 ring-inset ring-emerald-400/35 text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.8} />
            {busy === 'mark_submitted_today' ? 'Menyimpan…' : 'Sudah absen'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {ACTIONS.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={!monev.connected || busy !== null}
            onClick={() => void run(a.id, a.ok)}
            className={`text-left rounded-2xl px-4 py-3.5 ring-1 ring-inset transition-colors duration-150 disabled:opacity-45 ${
              a.primary
                ? 'bg-zinc-100 text-zinc-950 ring-transparent hover:bg-white'
                : 'bg-white/[0.03] ring-white/[0.06] hover:bg-white/[0.06] text-zinc-100'
            }`}
          >
            <div className="flex items-center gap-2 text-[13.5px] font-semibold">
              {a.icon}
              {busy === a.id ? 'Working…' : a.title}
            </div>
            <div className={`mt-1 text-[12px] leading-snug ${a.primary ? 'text-zinc-600' : 'text-zinc-500'}`}>{a.desc}</div>
          </button>
        ))}
      </div>

      <Group title="Last report">
        {report ? (
          <>
            <Row title="Uraian" desc={report.uraian || '—'} />
            <Row title="Pembelajaran" desc={report.pembelajaran || '—'} />
            <Row title="Kendala" desc={report.kendala || '—'} />
          </>
        ) : (
          <div className="px-4 py-5 text-[13px] text-zinc-500 inline-flex items-center gap-2">
            <FileText className="w-4 h-4" strokeWidth={1.6} /> No report preview yet.
          </div>
        )}
      </Group>

      <Group>
        <Row title="Automatic fallback" desc="Fill the report by itself at the fallback time if you forget.">
          <button
            type="button"
            disabled={!monev.connected || busy !== null}
            onClick={() => void run('toggle_fallback', monev.autoFallbackEnabled ? 'Fallback turned off.' : 'Fallback turned on.')}
            className="h-8 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-[12.5px] text-zinc-200 disabled:opacity-45 transition-colors"
          >
            {monev.autoFallbackEnabled ? 'Turn off' : 'Turn on'}
          </button>
        </Row>
      </Group>
    </div>
  );
}
