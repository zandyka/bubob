import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { WebSocket } from 'ws';
import { formatLocalYmd } from '../../shared/monevSchedule';
import { MonevBridgeState } from '../../shared/types';

interface PendingCommand {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

const INITIAL_MONEV_STATE: MonevBridgeState = {
  connected: false,
  todayDate: '',
  submittedToday: false,
  lastSubmittedDate: null,
  reminderEnabled: true,
  todayReminderTime: '17:00',
  autoFallbackEnabled: true,
  autoFallbackTime: '17:30',
  autoFallbackAutoSubmit: true,
  lastReport: null,
  lastUpdated: 0,
};

export class MonevBridgeService {
  private socket: WebSocket | null = null;
  private state: MonevBridgeState = { ...INITIAL_MONEV_STATE };
  private rawExtensionSubmittedToday = false;
  private manualSubmittedDate: string | null = null;
  private pending = new Map<string, PendingCommand>();

  constructor(
    private readonly onStateChanged?: (state: MonevBridgeState) => void,
    private readonly dataDir?: string,
    private readonly nowFn: () => Date = () => new Date(),
  ) {
    this.loadManualState();
  }

  private manualFile(): string | null {
    return this.dataDir ? path.join(this.dataDir, 'monev-manual.json') : null;
  }

  private loadManualState(): void {
    const file = this.manualFile();
    if (!file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { submittedDate?: unknown };
      if (typeof raw?.submittedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.submittedDate)) {
        this.manualSubmittedDate = raw.submittedDate;
      }
    } catch {
      // No manual override saved yet
    }
  }

  private saveManualState(): void {
    const file = this.manualFile();
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ submittedDate: this.manualSubmittedDate }, null, 2), 'utf8');
    } catch {
      // Ignore disk write failure
    }
  }

  private todayYmd(): string {
    return formatLocalYmd(this.nowFn());
  }

  getState(): MonevBridgeState {
    const today = this.todayYmd();
    const manualToday = this.manualSubmittedDate === today;
    const extSubmittedToday =
      this.rawExtensionSubmittedToday && (!this.state.todayDate || this.state.todayDate === today);
    const submittedToday = manualToday || extSubmittedToday;
    const lastSubmittedDate = manualToday ? today : this.state.lastSubmittedDate;
    return {
      ...this.state,
      todayDate: this.state.todayDate || today,
      submittedToday,
      lastSubmittedDate,
    };
  }

  /** Marks today's Monev as manually submitted so reminders & notch pills clear until tomorrow. */
  markSubmittedToday(): MonevBridgeState {
    const today = this.todayYmd();
    this.manualSubmittedDate = today;
    this.saveManualState();
    this.state = {
      ...this.state,
      todayDate: today,
      submittedToday: true,
      lastSubmittedDate: today,
      lastUpdated: this.nowFn().getTime(),
    };
    const next = this.getState();
    this.onStateChanged?.(next);
    return next;
  }

  /** Clears today's manual override (reverts to the Chrome extension's detected status). */
  unmarkSubmittedToday(): MonevBridgeState {
    this.manualSubmittedDate = null;
    this.saveManualState();
    this.state = {
      ...this.state,
      submittedToday: this.rawExtensionSubmittedToday,
      lastUpdated: this.nowFn().getTime(),
    };
    const next = this.getState();
    this.onStateChanged?.(next);
    return next;
  }

  attachSocket(ws: WebSocket): void {
    if (this.socket && this.socket !== ws) {
      try { this.socket.close(); } catch { /* ignore */ }
    }
    this.socket = ws;
    this.state = { ...this.state, connected: true, lastUpdated: Date.now() };
    this.onStateChanged?.(this.getState());

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          id?: string;
          ok?: boolean;
          result?: any;
          error?: string;
          state?: Partial<MonevBridgeState>;
        };

        if (msg.type === 'state' && msg.state) {
          if (typeof msg.state.submittedToday === 'boolean') {
            this.rawExtensionSubmittedToday = msg.state.submittedToday;
          }
          this.state = {
            ...this.state,
            ...msg.state,
            connected: true,
            lastUpdated: Date.now(),
          };
          this.onStateChanged?.(this.getState());
          return;
        }

        if (msg.type === 'response' && msg.id) {
          const waiter = this.pending.get(msg.id);
          if (!waiter) return;
          this.pending.delete(msg.id);
          clearTimeout(waiter.timer);
          if (msg.ok) {
            waiter.resolve(msg.result);
          } else {
            waiter.reject(new Error(msg.error || 'Monev extension error'));
          }
        }
      } catch {
        // Ignore malformed bridge frames
      }
    });

    ws.on('close', () => {
      if (this.socket === ws) {
        this.socket = null;
        this.state = { ...this.state, connected: false, lastUpdated: Date.now() };
        this.onStateChanged?.(this.getState());
      }
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('Monev extension disconnected'));
      }
      this.pending.clear();
    });

    // Request fresh status immediately upon connect
    ws.send(JSON.stringify({ type: 'command', id: 'init-status', action: 'get_status', payload: {} }));
  }

  sendCommand<T = any>(action: string, payload: Record<string, unknown> = {}, timeoutMs = 45_000): Promise<T> {
    if (action === 'mark_submitted_today') {
      const state = this.markSubmittedToday();
      // Opportunistically notify the extension if connected, without failing if it doesn't know this action.
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        try {
          this.socket.send(JSON.stringify({ type: 'command', id: `local-${Date.now()}`, action, payload }));
        } catch {
          // Ignore extension send failure
        }
      }
      return Promise.resolve({ ok: true, state } as T);
    }

    if (action === 'unmark_submitted_today') {
      const state = this.unmarkSubmittedToday();
      return Promise.resolve({ ok: true, state } as T);
    }

    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(
        new Error('Monev Helper extension belum terhubung. Pastikan Chrome terbuka & extension Monev Helper sudah di-reload.'),
      );
    }

    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout menunggu Monev Helper (${action})`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.socket!.send(JSON.stringify({ type: 'command', id, action, payload }));
    });
  }
}
