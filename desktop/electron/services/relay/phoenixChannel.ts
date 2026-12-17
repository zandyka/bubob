import { WebSocket } from 'ws';

/**
 * Minimal Supabase Realtime Broadcast client speaking the Phoenix protocol
 * directly (no SDK): join one public broadcast channel, heartbeat every 25s,
 * rejoin with a growing delay. Mirrors Zenith Pocket's `PocketRealtime`.
 */

export const BROADCAST_EVENT = 'bubob';

export type ChannelEvent =
  | { kind: 'joined' }
  | { kind: 'message'; sealed: string }
  | { kind: 'disconnected'; reason?: string };

export interface ChannelOptions {
  url: string; // https://xyz.supabase.co
  anonKey: string;
  channel: string; // without "realtime:" prefix
  onEvent: (e: ChannelEvent) => void;
  /** Injectable for tests. */
  createSocket?: (url: string) => WebSocket;
  reconnectDelaysMs?: number[];
  heartbeatMs?: number;
}

export function socketUrl(url: string, anonKey: string): string {
  const u = new URL('/realtime/v1/websocket', url);
  u.protocol = u.protocol === 'http:' ? 'ws:' : 'wss:';
  u.searchParams.set('apikey', anonKey);
  u.searchParams.set('vsn', '1.0.0');
  return u.toString();
}

export class PhoenixChannel {
  private ws: WebSocket | null = null;
  private ref = 0;
  private joinRef = '';
  private pendingHeartbeatRef: string | null = null;
  private joined = false;
  private running = false;
  private attempt = 0;
  private heartbeat: NodeJS.Timeout | null = null;
  private joinTimer: NodeJS.Timeout | null = null;
  private reconnect: NodeJS.Timeout | null = null;
  private readonly topic: string;

  constructor(private readonly opts: ChannelOptions) {
    this.topic = `realtime:${opts.channel}`;
  }

  get isJoined(): boolean {
    return this.joined;
  }

  start(): void {
    this.running = true;
    this.connect();
  }

  stop(): void {
    this.running = false;
    if (this.reconnect) clearTimeout(this.reconnect);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.reconnect = null;
    this.heartbeat = null;
    this.joinTimer = null;
    this.pendingHeartbeatRef = null;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close(1000);
    } catch {
      // ignore
    }
    if (this.joined) {
      this.joined = false;
      this.opts.onEvent({ kind: 'disconnected', reason: 'stopped' });
    }
  }

  /** Broadcast a sealed body to everyone else on the channel. Returns false when not joined. */
  send(sealed: string): boolean {
    if (!this.joined || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        topic: this.topic,
        event: 'broadcast',
        ref: this.nextRef(),
        join_ref: this.joinRef,
        payload: { type: 'broadcast', event: BROADCAST_EVENT, payload: { s: sealed } },
      }),
    );
    return true;
  }

  private connect(): void {
    if (!this.running) return;
    const url = socketUrl(this.opts.url, this.opts.anonKey);
    const ws = this.opts.createSocket ? this.opts.createSocket(url) : new WebSocket(url);
    this.ws = ws;
    this.joinRef = this.nextRef();

    ws.on('open', () => {
      if (ws !== this.ws) return;
      this.pendingHeartbeatRef = null;
      ws.send(
        JSON.stringify({
          topic: this.topic,
          event: 'phx_join',
          ref: this.joinRef,
          join_ref: this.joinRef,
          payload: {
            config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false },
            access_token: this.opts.anonKey,
          },
        }),
      );
      if (this.joinTimer) clearTimeout(this.joinTimer);
      this.joinTimer = setTimeout(() => {
        if (ws === this.ws && !this.joined) this.lost(ws, 'join timed out');
      }, 12_000);
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => {
        if (ws !== this.ws) return;
        if (this.pendingHeartbeatRef !== null) {
          // Previous heartbeat never received phx_reply — tear down zombie half-open TCP socket.
          this.lost(ws, 'heartbeat timeout');
          return;
        }
        if (ws.readyState === WebSocket.OPEN) {
          const hbRef = this.nextRef();
          this.pendingHeartbeatRef = hbRef;
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: hbRef }));
        }
      }, this.opts.heartbeatMs ?? 25_000);
    });
    ws.on('message', (raw) => {
      if (ws !== this.ws) return;
      this.handle(raw.toString());
    });
    ws.on('close', (_code, reason) => this.lost(ws, reason?.toString()));
    ws.on('error', (err) => this.lost(ws, err.message));
  }

  private handle(text: string): void {
    let frame: { topic?: string; event?: string; ref?: string; payload?: any };
    try {
      frame = JSON.parse(text);
    } catch {
      return;
    }
    if (frame.topic === 'phoenix' && frame.event === 'phx_reply') {
      if (this.pendingHeartbeatRef && frame.ref === this.pendingHeartbeatRef) {
        this.pendingHeartbeatRef = null;
      }
      return;
    }
    if (frame.topic !== this.topic) return;
    switch (frame.event) {
      case 'phx_reply':
        if (frame.ref !== this.joinRef) return;
        if (frame.payload?.status === 'ok') {
          this.joined = true;
          this.attempt = 0;
          if (this.joinTimer) {
            clearTimeout(this.joinTimer);
            this.joinTimer = null;
          }
          this.opts.onEvent({ kind: 'joined' });
        } else if (this.ws) {
          this.lost(this.ws, frame.payload?.response?.reason ?? 'join refused');
        }
        return;
      case 'broadcast': {
        const inner = frame.payload;
        if (inner?.event === BROADCAST_EVENT && typeof inner?.payload?.s === 'string') {
          this.opts.onEvent({ kind: 'message', sealed: inner.payload.s });
        }
        return;
      }
      case 'phx_close':
      case 'phx_error':
        if (this.ws) this.lost(this.ws, frame.event);
        return;
      default:
    }
  }

  private lost(ws: WebSocket, reason?: string): void {
    if (ws !== this.ws) return;
    this.ws = null;
    try {
      ws.removeAllListeners('close');
      ws.terminate();
    } catch {
      // ignore
    }
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.heartbeat = null;
    this.joinTimer = null;
    this.pendingHeartbeatRef = null;
    if (this.joined) {
      this.joined = false;
    }
    this.opts.onEvent({ kind: 'disconnected', reason });
    if (!this.running) return;
    const delays = this.opts.reconnectDelaysMs ?? [1000, 2000, 5000, 10_000, 30_000];
    const delay = delays[Math.min(this.attempt, delays.length - 1)];
    this.attempt++;
    this.reconnect = setTimeout(() => this.connect(), delay);
  }

  private nextRef(): string {
    this.ref++;
    return String(this.ref);
  }
}
