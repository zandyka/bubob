import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { CalendarEventItem, HubSnapshot, ReminderItem } from '../../shared/types';
import type { FaceMood } from '../notch/activity';
import { classifyMusicMood } from '../../shared/musicGenre';

export type StandbyPageId = 'clock' | 'music' | 'day' | 'photos' | 'focus';

export const PAGE_LABEL: Record<StandbyPageId, string> = {
  clock: 'Clock',
  music: 'Music',
  day: 'Today',
  photos: 'Photos',
  focus: 'Focus',
};

/** 22:00 – 06:00 counts as night. */
export function isNightHour(d: Date): boolean {
  const h = d.getHours();
  return h >= 22 || h < 6;
}

export function hhmm(d: Date | number): string {
  const date = typeof d === 'number' ? new Date(d) : d;
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function longDate(d: Date): string {
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

export function mmss(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "in 35 min", "in 1 h 20 min", "now", "12 min ago". */
export function relative(target: number, now: number): string {
  const diffMin = Math.round((target - now) / 60_000);
  if (Math.abs(diffMin) < 1) return 'now';
  const abs = Math.abs(diffMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const span = h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  return diffMin > 0 ? `in ${span}` : `${span} ago`;
}

function startOfDay(d: Date): number {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

export type AgendaItem =
  | { kind: 'event'; id: string; at: number; end: number; title: string; location?: string }
  | { kind: 'reminder'; id: string; at: number; title: string; overdue: boolean };

/** Today's calendar events plus pending reminders (overdue ones included), sorted by time. */
export function buildAgenda(events: CalendarEventItem[], reminders: ReminderItem[], now: Date): AgendaItem[] {
  const dayStart = startOfDay(now);
  const dayEnd = dayStart + 86_400_000;
  const t = now.getTime();
  const items: AgendaItem[] = [];
  for (const e of events) {
    if (e.endAt > dayStart && e.startAt < dayEnd) {
      items.push({ kind: 'event', id: e.id, at: e.startAt, end: e.endAt, title: e.title, location: e.location });
    }
  }
  for (const r of reminders) {
    if (r.done) continue;
    const due = r.snoozedUntil && r.snoozedUntil > r.dueAt ? r.snoozedUntil : r.dueAt;
    if (due < dayEnd) items.push({ kind: 'reminder', id: r.id, at: due, title: r.title, overdue: due < t });
  }
  return items.sort((a, b) => a.at - b.at);
}

/** The event happening now, or the next one within ~36 hours. */
export function nextEvent(
  events: CalendarEventItem[],
  reminders: ReminderItem[],
  now: Date,
): { title: string; at: number; end?: number; ongoing: boolean; kind: 'event' | 'reminder' } | null {
  const t = now.getTime();
  const horizon = t + 36 * 3_600_000;
  const ev = events
    .filter((e) => e.endAt > t && e.startAt < horizon)
    .sort((a, b) => a.startAt - b.startAt)[0];
  const rem = reminders
    .filter((r) => !r.done && r.dueAt > t && r.dueAt < horizon)
    .sort((a, b) => a.dueAt - b.dueAt)[0];
  if (ev && (!rem || ev.startAt <= rem.dueAt)) {
    return { title: ev.title, at: ev.startAt, end: ev.endAt, ongoing: ev.startAt <= t, kind: 'event' };
  }
  if (rem) return { title: rem.title, at: rem.dueAt, ongoing: false, kind: 'reminder' };
  return null;
}

/** WMO weather code to a calm line icon (moon variants after dark). */
export function weatherIcon(code: number, night: boolean): LucideIcon {
  if (code === 0) return night ? Moon : Sun;
  if (code <= 2) return night ? CloudMoon : CloudSun;
  if (code === 3) return Cloud;
  if (code === 45 || code === 48) return CloudFog;
  if (code >= 51 && code <= 57) return CloudDrizzle;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return CloudRain;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return CloudSnow;
  if (code >= 95) return CloudLightning;
  return Cloud;
}

/** Bubob's mood on the standby screen, most important signal first. */
export function standbyMood(
  snap: HubSnapshot,
  night: boolean,
  poke: FaceMood | null,
  page: StandbyPageId,
): FaceMood {
  if (poke) return poke;
  if (snap.pendingApprovals.length > 0) return 'alert';
  if (night) return 'sleepy';
  const playing = snap.media.active && snap.media.status === 'playing';
  const musicMood = playing ? classifyMusicMood(snap.media).mood : null;
  // On the music page the song wins; elsewhere a working agent does.
  if (musicMood && page === 'music') return musicMood;
  if (snap.agents.some((a) => a.status === 'working')) return 'focused';
  if (musicMood) return musicMood;
  return 'neutral';
}

/** Local time in another zone plus its offset from here, e.g. "+6 h". */
export function zoneTime(timeZone: string, now: Date): { time: string; offset: string; dayShift: number; hour: number } {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hourCycle: 'h23',
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
    const there = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    const here = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    const diffH = Math.round(((there - here) / 3_600_000) * 2) / 2;
    const dayShift = Math.sign(
      Date.UTC(+parts.year, +parts.month - 1, +parts.day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
    );
    const offset = diffH === 0 ? 'same time' : `${diffH > 0 ? '+' : '−'}${Math.abs(diffH)} h`;
    return { time: `${parts.hour}:${parts.minute}`, offset, dayShift, hour: +parts.hour };
  } catch {
    return { time: '--:--', offset: '', dayShift: 0, hour: 12 };
  }
}
