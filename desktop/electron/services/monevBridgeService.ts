import crypto from 'crypto';
import { WebSocket } from 'ws';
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
  private pending = new Map<string, PendingCommand>();

  constructor(private readonly onStateChanged?: (state: MonevBridgeState) => void) {}

  getState(): MonevBridgeState {
    return { ...this.state };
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
