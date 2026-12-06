import type {
  CalendarEventItem,
  HubSnapshot,
  LiveAgentSession,
  PrayerName,
  ReminderItem,
} from '../../shared/types';
import { isMonevReminderWindow } from '../../shared/monevSchedule';

/**
 * What Bubob's notch shows while collapsed. Ordered by urgency: anything that
 * needs the owner's hands (approval) beats anything that is merely live.
 */
export type LiveActivity =
  | { kind: 'approval' }
  | { kind: 'voice'; level: number; speaker: string }
  | { kind: 'recording'; startedAt: number }
  | { kind: 'call'; startedAt: number | null; muted: boolean }
  | { kind: 'shutdown'; remainingSec: number }
  | { kind: 'event'; title: string; startsAt: number }
  | { kind: 'agent'; agent: LiveAgentSession }
  | { kind: 'pomodoro'; remainingSec: number; phase: HubSnapshot['pomodoro']['phase'] }
  | { kind: 'monev' }
  | { kind: 'prayer'; name: PrayerName; startsAt: number }
  | { kind: 'timer'; label: string; endsAt: number; count: number }
  | { kind: 'download'; name: string; sizeBytes: number; count: number }
  | { kind: 'media' }
  | { kind: 'none' };

export type FaceMood =
  | 'neutral'
  | 'happy'
  | 'focused'
  | 'curious'
  | 'wink'
  | 'in_love'
  | 'dizzy'
  | 'sleepy'
  | 'alert';

export const UPCOMING_WINDOW_MS = 10 * 60 * 1000;

/** Next calendar event or reminder that starts within the heads-up window. */
export function findUpcoming(
  events: CalendarEventItem[],
  reminders: ReminderItem[],
  now = Date.now(),
): { title: string; startsAt: number } | null {
  const candidates: Array<{ title: string; startsAt: number }> = [];
  for (const ev of events) {
    if (ev.startAt > now && ev.startAt - now <= UPCOMING_WINDOW_MS) {
      candidates.push({ title: ev.title, startsAt: ev.startAt });
    }
  }
  for (const r of reminders) {
    const due = r.snoozedUntil ?? r.dueAt;
    if (!r.done && due > now && due - now <= UPCOMING_WINDOW_MS) {
      candidates.push({ title: r.title, startsAt: due });
    }
  }
  candidates.sort((a, b) => a.startsAt - b.startsAt);
  return candidates[0] ?? null;
}

/** Monev Helper is connected, today's report isn't in, it's a non-holiday weekday, and time >= 17:00. */
export function isMonevDue(m: HubSnapshot['monev'] | undefined, now = Date.now()): boolean {
  if (!m) return false;
  return isMonevReminderWindow(m, now);
}

export function resolveActivity(snap: HubSnapshot, now = Date.now()): LiveActivity {
  if (snap.pendingApprovals.length > 0) return { kind: 'approval' };
  if (snap.voiceIntercom.active) {
    return { kind: 'voice', level: snap.voiceIntercom.level, speaker: snap.voiceIntercom.speakerName };
  }
  if (snap.recording?.active) {
    return { kind: 'recording', startedAt: snap.recording.startedAt ?? now };
  }

  const modules = snap.notchModules;
  if (modules && !modules.liveActivities) return { kind: 'none' };

  if (snap.mic.inUse) {
    return { kind: 'call', startedAt: snap.mic.callStartedAt, muted: snap.mic.muted };
  }
  if (snap.shutdownTimer.active) {
    return { kind: 'shutdown', remainingSec: snap.shutdownTimer.remainingSec };
  }
  if (!modules || modules.upcomingEvents) {
    const upcoming = findUpcoming(snap.calendarEvents, snap.reminders, now);
    if (upcoming) return { kind: 'event', ...upcoming };
    // Zenith-style: the next prayer rides beside the eyes in the last minutes before it.
    const next = snap.prayer?.next;
    if (next && next.at > now && next.at - now <= UPCOMING_WINDOW_MS) {
      return { kind: 'prayer', name: next.name, startsAt: next.at };
    }
  }
  // Timers you set yourself beat passive activity; the soonest one is shown.
  const runningTimers = (snap.timers ?? []).filter((t) => !t.paused && t.endsAt !== null);
  if (runningTimers.length) {
    const soonest = runningTimers.reduce((a, b) => (a.endsAt! <= b.endsAt! ? a : b));
    return { kind: 'timer', label: soonest.label, endsAt: soonest.endsAt!, count: runningTimers.length };
  }
  const working = snap.agents.find((a) => a.status === 'working');
  if (working) return { kind: 'agent', agent: working };
  const dl = snap.downloads ?? [];
  if (dl.length) return { kind: 'download', name: dl[0].name, sizeBytes: dl[0].sizeBytes, count: dl.length };
  if ((!modules || modules.monev) && isMonevDue(snap.monev, now)) return { kind: 'monev' };
  if (snap.pomodoro.running) {
    return { kind: 'pomodoro', remainingSec: snap.pomodoro.remainingSec, phase: snap.pomodoro.phase };
  }
  if (snap.media.active && snap.media.status === 'playing') return { kind: 'media' };
  return { kind: 'none' };
}

export function moodForActivity(activity: LiveActivity, opts: { hovered: boolean; sleeping: boolean }): FaceMood {
  if (opts.sleeping) return 'sleepy';
  switch (activity.kind) {
    case 'approval':
      return 'alert';
    case 'voice':
      return 'happy';
    case 'recording':
    case 'call':
      return 'focused';
    case 'shutdown':
      return 'curious';
    case 'event':
      return 'alert';
    case 'agent':
      return 'focused';
    case 'pomodoro':
      return activity.phase === 'focus' ? 'focused' : 'happy';
    case 'monev':
      return 'curious';
    case 'prayer':
      return 'happy';
    case 'timer':
      return 'focused';
    case 'download':
      return 'curious';
    case 'media':
      return 'in_love';
    default:
      return opts.hovered ? 'happy' : 'neutral';
  }
}

/** "in 8m" / "now" — short countdown for event heads-up. */
export function formatUntil(startsAt: number, now = Date.now()): string {
  const mins = Math.ceil((startsAt - now) / 60000);
  if (mins <= 0) return 'now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
}
