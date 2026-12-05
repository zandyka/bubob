import type {
  CalendarEventItem,
  HubSnapshot,
  LiveAgentSession,
  ReminderItem,
} from '../../shared/types';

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

/** Monev Helper is connected, today's report isn't in, and the reminder time has passed. */
export function isMonevDue(m: HubSnapshot['monev'] | undefined, now = Date.now()): boolean {
  if (!m || !m.connected || m.submittedToday || !m.reminderEnabled) return false;
  const [h, mm] = (m.todayReminderTime || '17:00').split(':').map(Number);
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes() >= (h || 0) * 60 + (mm || 0);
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
  }
  const working = snap.agents.find((a) => a.status === 'working');
  if (working) return { kind: 'agent', agent: working };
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
