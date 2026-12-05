import {
  CalendarEventItem,
  CustomTileItem,
  NotificationItem,
  ReminderItem,
} from '../../shared/types';
import { LocalStorageService } from './storage';

function nextRepeatTimestamp(dueAt: number, repeat: ReminderItem['repeat']): number {
  const d = new Date(dueAt);
  switch (repeat) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      return d.getTime();
    case 'weekdays': {
      do {
        d.setDate(d.getDate() + 1);
      } while (d.getDay() === 0 || d.getDay() === 6);
      return d.getTime();
    }
    case 'weekly':
      d.setDate(d.getDate() + 7);
      return d.getTime();
    default:
      return dueAt;
  }
}

export function parseIcsEvents(icsText: string): CalendarEventItem[] {
  const events: CalendarEventItem[] = [];
  const blocks = icsText.split('BEGIN:VEVENT').slice(1);
  const now = Date.now();
  const maxHorizon = now + 14 * 24 * 60 * 60 * 1000;

  const parseIcsDate = (raw: string): number | null => {
    const cleaned = raw.trim().replace(/Z$/i, '');
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?/.exec(cleaned);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const hour = m[4] ? Number(m[4]) : 9;
    const min = m[5] ? Number(m[5]) : 0;
    const sec = m[6] ? Number(m[6]) : 0;
    if (raw.trim().endsWith('Z')) {
      return Date.UTC(year, month, day, hour, min, sec);
    }
    return new Date(year, month, day, hour, min, sec).getTime();
  };

  for (const block of blocks) {
    const endIdx = block.indexOf('END:VEVENT');
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const lines = body.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);

    let summary = '';
    let dtStart = '';
    let dtEnd = '';
    let location = '';
    let uid = '';

    for (const line of lines) {
      if (line.startsWith('SUMMARY:')) summary = line.slice(8).trim();
      else if (line.startsWith('DTSTART')) dtStart = line.slice(line.indexOf(':') + 1).trim();
      else if (line.startsWith('DTEND')) dtEnd = line.slice(line.indexOf(':') + 1).trim();
      else if (line.startsWith('LOCATION:')) location = line.slice(9).trim();
      else if (line.startsWith('UID:')) uid = line.slice(4).trim();
    }

    const startAt = parseIcsDate(dtStart);
    if (!startAt || !summary) continue;
    const endAt = parseIcsDate(dtEnd) ?? startAt + 30 * 60 * 1000;
    if (endAt < now - 5 * 60 * 1000 || startAt > maxHorizon) continue;

    events.push({
      id: uid || `ics-${startAt}-${summary.slice(0, 12)}`,
      title: summary,
      startAt,
      endAt,
      location: location || undefined,
      source: 'ics',
    });
  }

  return events.sort((a, b) => a.startAt - b.startAt).slice(0, 20);
}

export class NotificationCenterService {
  private reminders: ReminderItem[] = [];
  private notifications: NotificationItem[] = [];
  private localEvents: CalendarEventItem[] = [];
  private icsEvents: CalendarEventItem[] = [];
  private customTiles = new Map<string, CustomTileItem>();
  private firedReminderIds = new Set<string>();

  constructor(
    private readonly storage: LocalStorageService,
    private readonly onChanged?: () => void,
    private readonly onAlert?: (notif: NotificationItem) => void,
  ) {
    const persisted = storage.loadProductivityState();
    this.reminders = persisted.reminders;
    this.localEvents = persisted.calendarEvents;
  }

  getReminders(): ReminderItem[] {
    return [...this.reminders].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return a.dueAt - b.dueAt;
    });
  }

  getNotifications(): NotificationItem[] {
    return [...this.notifications];
  }

  getCalendarEvents(): CalendarEventItem[] {
    const now = Date.now();
    return [...this.localEvents, ...this.icsEvents]
      .filter((e) => e.endAt >= now - 10 * 60 * 1000)
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, 20);
  }

  getCustomTiles(): CustomTileItem[] {
    const now = Date.now();
    for (const [id, tile] of this.customTiles.entries()) {
      if (tile.expiresAt && tile.expiresAt <= now) {
        this.customTiles.delete(id);
      }
    }
    return [...this.customTiles.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  pushNotification(input: {
    title: string;
    body?: string;
    source?: NotificationItem['source'];
    reminderId?: string;
  }): NotificationItem {
    const notif: NotificationItem = {
      id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim().slice(0, 120),
      body: (input.body ?? '').trim().slice(0, 400),
      source: input.source ?? 'system',
      createdAt: Date.now(),
      read: false,
      reminderId: input.reminderId,
    };
    this.notifications.unshift(notif);
    this.notifications = this.notifications.slice(0, 40);
    this.onAlert?.(notif);
    this.onChanged?.();
    return notif;
  }

  dismissNotification(id: string): void {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.onChanged?.();
  }

  clearNotifications(): void {
    this.notifications = [];
    this.onChanged?.();
  }

  addReminder(input: { title: string; dueAt: number; repeat?: ReminderItem['repeat'] }): ReminderItem {
    const item: ReminderItem = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim() || 'Reminder',
      dueAt: input.dueAt,
      repeat: input.repeat ?? 'none',
      done: false,
      snoozedUntil: null,
      createdAt: Date.now(),
    };
    this.reminders.push(item);
    this.persist();
    return item;
  }

  completeReminder(id: string): void {
    const r = this.reminders.find((item) => item.id === id);
    if (!r) return;
    this.firedReminderIds.delete(id);
    if (r.repeat !== 'none') {
      r.dueAt = nextRepeatTimestamp(Math.max(r.dueAt, Date.now()), r.repeat);
      r.snoozedUntil = null;
      r.done = false;
    } else {
      r.done = true;
    }
    this.notifications = this.notifications.filter((n) => n.reminderId !== id);
    this.persist();
  }

  snoozeReminder(id: string, minutes = 10): void {
    const r = this.reminders.find((item) => item.id === id);
    if (!r) return;
    r.snoozedUntil = Date.now() + Math.max(1, minutes) * 60 * 1000;
    r.dueAt = r.snoozedUntil;
    this.firedReminderIds.delete(id);
    this.notifications = this.notifications.filter((n) => n.reminderId !== id);
    this.persist();
  }

  deleteReminder(id: string): void {
    this.reminders = this.reminders.filter((item) => item.id !== id);
    this.firedReminderIds.delete(id);
    this.persist();
  }

  addCalendarEvent(input: { title: string; startAt: number; endAt?: number; location?: string }): CalendarEventItem {
    const ev: CalendarEventItem = {
      id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim() || 'Event',
      startAt: input.startAt,
      endAt: input.endAt ?? input.startAt + 45 * 60 * 1000,
      location: input.location?.trim() || undefined,
      source: 'local',
    };
    this.localEvents.push(ev);
    this.persist();
    return ev;
  }

  deleteCalendarEvent(id: string): void {
    this.localEvents = this.localEvents.filter((e) => e.id !== id);
    this.persist();
  }

  async syncIcsUrl(url: string): Promise<CalendarEventItem[]> {
    const clean = url.trim();
    if (!clean) {
      this.icsEvents = [];
      this.onChanged?.();
      return this.getCalendarEvents();
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(clean, { signal: controller.signal });
        if (res.ok) {
          const text = await res.text();
          this.icsEvents = parseIcsEvents(text);
          this.onChanged?.();
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Ignore network errors cleanly
    }
    return this.getCalendarEvents();
  }

  upsertTile(input: { id: string; label: string; value: string; color?: string; ttlSec?: number }): CustomTileItem {
    const now = Date.now();
    const tile: CustomTileItem = {
      id: input.id.trim().slice(0, 48),
      label: input.label.trim().slice(0, 40),
      value: input.value.trim().slice(0, 64),
      color: input.color?.trim() || undefined,
      expiresAt: input.ttlSec && input.ttlSec > 0 ? now + input.ttlSec * 1000 : null,
      updatedAt: now,
    };
    this.customTiles.set(tile.id, tile);
    this.onChanged?.();
    return tile;
  }

  removeTile(id: string): boolean {
    const removed = this.customTiles.delete(id);
    if (removed) this.onChanged?.();
    return removed;
  }

  tick(nowMs = Date.now()): void {
    let changed = false;
    for (const r of this.reminders) {
      if (r.done) continue;
      const triggerAt = r.snoozedUntil ?? r.dueAt;
      if (triggerAt <= nowMs && !this.firedReminderIds.has(r.id)) {
        this.firedReminderIds.add(r.id);
        this.pushNotification({
          title: r.title,
          body: r.repeat !== 'none' ? `Repeating reminder (${r.repeat})` : 'Scheduled reminder',
          source: 'reminder',
          reminderId: r.id,
        });
        changed = true;
      }
    }
    if (changed) this.onChanged?.();
  }

  private persist(): void {
    this.storage.saveProductivityState({
      reminders: this.reminders,
      calendarEvents: this.localEvents,
    });
    this.onChanged?.();
  }
}
