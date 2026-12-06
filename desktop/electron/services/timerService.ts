import crypto from 'crypto';
import { TimerItem } from '../../shared/types';

/**
 * Several named timers at once (Zenith's island timers). One setTimeout for
 * the soonest timer — no ticking loop; remaining time is computed on read.
 */
export class TimerService {
  private timers: TimerItem[] = [];
  private wake: NodeJS.Timeout | null = null;

  constructor(
    private readonly onChange: (timers: TimerItem[]) => void,
    private readonly onDone: (timer: TimerItem) => void,
    private readonly now: () => number = Date.now,
  ) {}

  list(): TimerItem[] {
    const t = this.now();
    return this.timers.map((x) => ({
      ...x,
      remainingSec: x.endsAt === null ? x.remainingSec : Math.max(0, Math.ceil((x.endsAt - t) / 1000)),
    }));
  }

  start(minutes: number, label?: string): TimerItem {
    const secs = Math.round(Math.max(1 / 60, Math.min(24 * 60, Number(minutes) || 0)) * 60);
    const item: TimerItem = {
      id: crypto.randomUUID(),
      label: (label ?? '').trim().slice(0, 40) || `${formatMinutes(secs)} timer`,
      durationSec: secs,
      remainingSec: secs,
      endsAt: this.now() + secs * 1000,
      paused: false,
    };
    this.timers = [...this.timers, item].slice(-8);
    this.reschedule();
    return item;
  }

  pause(id: string, paused: boolean): void {
    const t = this.now();
    this.timers = this.timers.map((x) => {
      if (x.id !== id || x.paused === paused) return x;
      if (paused && x.endsAt !== null) {
        return { ...x, paused: true, remainingSec: Math.max(0, Math.ceil((x.endsAt - t) / 1000)), endsAt: null };
      }
      return { ...x, paused: false, endsAt: t + x.remainingSec * 1000 };
    });
    this.reschedule();
  }

  cancel(id: string): void {
    this.timers = this.timers.filter((x) => x.id !== id);
    this.reschedule();
  }

  dispose(): void {
    if (this.wake) clearTimeout(this.wake);
    this.wake = null;
  }

  /** Fire finished timers, then sleep until the next one. */
  private reschedule(): void {
    if (this.wake) clearTimeout(this.wake);
    this.wake = null;
    const t = this.now();
    const done = this.timers.filter((x) => x.endsAt !== null && x.endsAt <= t);
    if (done.length) {
      this.timers = this.timers.filter((x) => !done.includes(x));
      for (const d of done) this.onDone({ ...d, remainingSec: 0 });
    }
    const next = this.timers.filter((x) => x.endsAt !== null).sort((a, b) => a.endsAt! - b.endsAt!)[0];
    if (next) this.wake = setTimeout(() => this.reschedule(), Math.max(50, next.endsAt! - t));
    this.onChange(this.list());
  }
}

export function formatMinutes(secs: number): string {
  if (secs < 60) return `${secs}s`;
  const m = Math.round(secs / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`;
}
