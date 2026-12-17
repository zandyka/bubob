import fs from 'fs';
import path from 'path';
import { RelayStatus } from '../../../shared/types';
import { PhoenixChannel } from './phoenixChannel';
import {
  RelaySecrets,
  ReplayGuard,
  b64url,
  boxId,
  channelName,
  envelope,
  fromB64url,
  makeSecrets,
  open,
  seal,
} from './relayCrypto';

/**
 * Bubob Relay — reach the PC from the phone anywhere, without Tailscale.
 *
 * The phone tunnels Bubob's existing protocol through the owner's Supabase
 * project: WebSocket frames (`{k:'ws'}`) and JSON REST calls (`{k:'http'}`),
 * all end-to-end sealed. The local server still checks the phone's device
 * token on every request, so the relay adds a transport, not a new door.
 *
 * Quota care (Supabase free tier): the PC only sends while a phone has said
 * `hello` in the last minute, events are batched, frames are size-capped,
 * live voice is refused and screen streaming is throttled.
 */

/** Supabase Realtime rejects large broadcast payloads; stay well under it. */
export const MAX_SEALED = 220_000;
const PRESENCE_MS = 60_000;
const FLUSH_MS = 700;
const BOX_EVERY_MS = 5 * 60_000;
const BLOCKED_WS = new Set(['voice_start', 'voice_chunk', 'voice_gain']);
const BLOCKED_HTTP = [/^\/api\/files\/upload/, /^\/api\/fs\/upload/, /^\/api\/pair\b/];

type PhoneBody =
  | { k: 'hello'; token?: string; deviceName?: string }
  | { k: 'bye' }
  | { k: 'ws'; msg: { type?: string; data?: Record<string, unknown> } }
  | { k: 'http'; rid: string; method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body?: unknown; token?: string }
  | { k: 'pair'; pin: string; deviceName?: string };

export interface VirtualClient {
  handle(raw: string): Promise<void>;
  close(): void;
}

export interface RelayDeps {
  dataDir: string;
  pcName: () => string;
  getConfig: () => { enabled: boolean; url: string; anonKey: string };
  verifyToken: (token: string | undefined) => boolean;
  pairWithPin: (pin: string, deviceName: string) => { deviceId: string; token: string } | null;
  attachVirtualClient: (send: (payload: string) => void) => VirtualClient;
  localBaseUrl: () => string;
  onStatus: (status: RelayStatus) => void;
  /** Injectables for tests. */
  createChannel?: (opts: ConstructorParameters<typeof PhoenixChannel>[0]) => Pick<PhoenixChannel, 'start' | 'stop' | 'send' | 'isJoined'>;
  fetchFn?: typeof fetch;
  now?: () => number;
}

export class RelayService {
  private channel: Pick<PhoenixChannel, 'start' | 'stop' | 'send' | 'isJoined'> | null = null;
  private secrets: RelaySecrets | null = null;
  private guard = new ReplayGuard();
  private virtual: VirtualClient | null = null;
  private phoneUntil = 0;
  private lastPhoneAt: number | null = null;
  private queue: unknown[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  private boxTimer: NodeJS.Timeout | null = null;
  private status: RelayStatus = { configured: false, state: 'off', phoneActive: false, lastPhoneAt: null, error: null };

  constructor(private readonly deps: RelayDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /* ── secrets ── */

  private secretsFile(): string {
    return path.join(this.deps.dataDir, 'relay-secrets.json');
  }

  loadSecrets(): RelaySecrets {
    if (this.secrets) return this.secrets;
    try {
      const raw = JSON.parse(fs.readFileSync(this.secretsFile(), 'utf8')) as { p?: string; k?: string };
      const pairId = fromB64url(raw.p ?? '');
      const key = fromB64url(raw.k ?? '');
      if (pairId.length === 32 && key.length === 32) {
        this.secrets = { pairId, key };
        return this.secrets;
      }
    } catch {
      // first run
    }
    return this.resetSecrets();
  }

  /** New keys: every phone must scan the QR again to use the relay. */
  resetSecrets(): RelaySecrets {
    this.secrets = makeSecrets();
    fs.mkdirSync(this.deps.dataDir, { recursive: true });
    fs.writeFileSync(this.secretsFile(), JSON.stringify({ p: b64url(this.secrets.pairId), k: b64url(this.secrets.key) }), {
      mode: 0o600,
    });
    if (this.channel) this.restart();
    return this.secrets;
  }

  /** What goes into the pairing QR (only when the relay is configured). */
  qrFields(): { u: string; a: string; p: string; k: string } | null {
    const cfg = this.deps.getConfig();
    if (!cfg.enabled || !cfg.url || !cfg.anonKey) return null;
    const s = this.loadSecrets();
    return { u: cfg.url, a: cfg.anonKey, p: b64url(s.pairId), k: b64url(s.key) };
  }

  getStatus(): RelayStatus {
    return this.status;
  }

  /* ── lifecycle ── */

  start(): void {
    this.stop(false);
    const cfg = this.deps.getConfig();
    const configured = Boolean(cfg.url && cfg.anonKey);
    if (!cfg.enabled || !configured) {
      this.setStatus({ configured, state: 'off', error: null });
      return;
    }
    const s = this.loadSecrets();
    const opts = {
      url: cfg.url,
      anonKey: cfg.anonKey,
      channel: channelName(s.pairId),
      onEvent: (e: Parameters<ConstructorParameters<typeof PhoenixChannel>[0]['onEvent']>[0]) => {
        if (e.kind === 'joined') {
          this.setStatus({ state: 'live', error: null });
          void this.putPcBox(true);
        } else if (e.kind === 'disconnected') {
          this.setStatus({ state: this.channel ? 'connecting' : 'off', error: e.reason ?? null });
        } else {
          this.onSealed(e.sealed);
        }
      },
    };
    this.channel = this.deps.createChannel ? this.deps.createChannel(opts) : new PhoenixChannel(opts);
    this.setStatus({ configured: true, state: 'connecting', error: null });
    this.channel.start();
    this.presenceTimer = setInterval(() => this.checkPresence(), 10_000);
    this.boxTimer = setInterval(() => void this.putPcBox(true), BOX_EVERY_MS);
  }

  stop(announce = true): void {
    if (announce && this.channel?.isJoined) void this.putPcBox(false);
    this.detachPhone();
    if (this.presenceTimer) clearInterval(this.presenceTimer);
    if (this.boxTimer) clearInterval(this.boxTimer);
    this.presenceTimer = null;
    this.boxTimer = null;
    this.channel?.stop();
    this.channel = null;
    if (announce) this.setStatus({ state: 'off' });
  }

  restart(): void {
    this.start();
  }

  /* ── inbound ── */

  private onSealed(sealed: string): void {
    const s = this.secrets;
    if (!s) return;
    const env = open<PhoneBody>(s.key, sealed, 'live');
    if (!env || env.from !== 'phone') return;
    if (!this.guard.accept(env.id, env.at, this.now())) return;
    const body = env.body;
    switch (body?.k) {
      case 'hello':
        if (!this.deps.verifyToken(body.token)) {
          this.reply({ k: 'hello_ack', ok: false, pcName: this.deps.pcName(), error: 'This phone is not paired. Scan the QR again.' });
          return;
        }
        this.phoneUntil = this.now() + PRESENCE_MS;
        this.lastPhoneAt = this.now();
        if (!this.virtual) {
          this.virtual = this.deps.attachVirtualClient((payload) => this.enqueue(payload));
        }
        this.setStatus({ phoneActive: true, lastPhoneAt: this.lastPhoneAt });
        this.reply({ k: 'hello_ack', ok: true, pcName: this.deps.pcName() });
        return;
      case 'bye':
        this.detachPhone();
        return;
      case 'ws':
        if (!this.virtual || !body.msg || typeof body.msg.type !== 'string') return;
        if (BLOCKED_WS.has(body.msg.type)) return;
        void this.virtual.handle(JSON.stringify(clampOverRelay(body.msg)));
        return;
      case 'http':
        void this.forwardHttp(body);
        return;
      case 'pair': {
        const res = this.deps.pairWithPin(String(body.pin ?? ''), String(body.deviceName ?? 'Android Phone'));
        this.reply(
          res
            ? { k: 'paired', ok: true, token: res.token, deviceId: res.deviceId, pcName: this.deps.pcName() }
            : { k: 'paired', ok: false, error: 'PIN expired or wrong. Open Phone on the PC and scan the new code.' },
        );
        return;
      }
      default:
    }
  }

  private async forwardHttp(body: Extract<PhoneBody, { k: 'http' }>): Promise<void> {
    const rid = String(body.rid ?? '');
    const p = String(body.path ?? '');
    const method = (['POST', 'PUT', 'PATCH', 'DELETE'] as const).find((m) => m === body.method) ?? 'GET';
    if (!rid) return;
    if (!p.startsWith('/api/') || p.includes('..') || BLOCKED_HTTP.some((re) => re.test(p))) {
      this.reply({ k: 'http_res', rid, status: 403, body: { error: 'Not available over the internet relay.' } });
      return;
    }
    try {
      const fetchFn = this.deps.fetchFn ?? fetch;
      const res = await fetchFn(`${this.deps.localBaseUrl()}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${body.token ?? ''}` },
        body: method === 'GET' ? undefined : JSON.stringify(body.body ?? {}),
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (parsed === null && text.length > 0) {
        this.reply({ k: 'http_res', rid, status: 415, body: { error: 'Files and downloads only work on the same Wi-Fi.' } });
        return;
      }
      if (this.channel?.isJoined) {
        this.reply({ k: 'http_res', rid, status: res.status, body: parsed });
      }
    } catch (err) {
      this.reply({ k: 'http_res', rid, status: 502, body: { error: err instanceof Error ? err.message : String(err) } });
    }
  }

  /* ── outbound ── */

  private reply(body: Record<string, unknown>): void {
    this.sendBody(body);
  }

  /** Seal and broadcast; oversized bodies get their big inline images dropped first. */
  private sendBody(body: Record<string, unknown>): boolean {
    const s = this.secrets;
    if (!s || !this.channel?.isJoined) return false;
    try {
      let sealed = seal(s.key, envelope('pc', body), 'live');
      if (sealed.length > MAX_SEALED) {
        sealed = seal(s.key, envelope('pc', stripLargeStrings(body, 16_000)), 'live');
        if (sealed.length > MAX_SEALED) return false;
      }
      return this.channel.send(sealed);
    } catch (err) {
      this.setStatus({ error: `Relay encryption error: ${err instanceof Error ? err.message : String(err)}` });
      return false;
    }
  }

  private enqueue(payload: string): void {
    if (this.now() > this.phoneUntil) return;
    let event: { type?: string } | null = null;
    try {
      event = JSON.parse(payload);
    } catch {
      return;
    }
    if (!event) return;
    // Screen frames are latency-sensitive: send on their own, never batched.
    if (event.type === 'screen_frame') {
      this.sendBody({ k: 'events', items: [event] });
      return;
    }
    // Keep only the newest event of each type in a batch (telemetry, media … fire often).
    this.queue = this.queue.filter((q) => (q as { type?: string }).type !== event!.type || event!.type === 'notification');
    this.queue.push(event);
    if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush(): void {
    this.flushTimer = null;
    const items = this.queue;
    this.queue = [];
    if (items.length === 0) return;
    if (this.sendBody({ k: 'events', items })) return;
    // Too big together: send one by one (each still size-capped).
    for (const item of items) this.sendBody({ k: 'events', items: [item] });
  }

  private checkPresence(): void {
    if (this.virtual && this.now() > this.phoneUntil) this.detachPhone();
  }

  private detachPhone(): void {
    this.virtual?.close();
    this.virtual = null;
    this.queue = [];
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.phoneUntil = 0;
    if (this.status.phoneActive) this.setStatus({ phoneActive: false });
  }

  /** A tiny "PC last seen" box so the phone can say "your PC went offline at …". */
  private async putPcBox(online: boolean): Promise<void> {
    const cfg = this.deps.getConfig();
    const s = this.secrets;
    if (!s || !cfg.url || !cfg.anonKey) return;
    const id = boxId(s.pairId, 'pc');
    try {
      const sealed = seal(s.key, envelope('pc', { online, pcName: this.deps.pcName(), at: this.now() }), `box/${id}`);
      const fetchFn = this.deps.fetchFn ?? fetch;
      const res = await fetchFn(`${cfg.url}/rest/v1/rpc/bubob_put`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
        },
        body: JSON.stringify({ p_id: id, p_box: sealed }),
      });
      if (res.status === 404) {
        this.setStatus({ error: 'Relay table missing — run the setup SQL in Supabase (Control Center → Phone).' });
      }
    } catch {
      // offline — the live channel reports its own state
    }
  }

  private setStatus(patch: Partial<RelayStatus>): void {
    this.status = { ...this.status, ...patch };
    this.deps.onStatus(this.status);
  }
}

/** Over the relay, live screen is kept light so it fits Supabase's free quota. */
export function clampOverRelay(msg: { type?: string; data?: Record<string, unknown> }) {
  if (msg.type !== 'screen_start') return msg;
  const d = msg.data ?? {};
  return {
    ...msg,
    data: {
      ...d,
      fps: Math.min(3, Number(d.fps) || 3),
      maxWidth: Math.min(720, Number(d.maxWidth) || 720),
      quality: Math.min(50, Number(d.quality) || 45),
    },
  };
}

/** Replace long inline strings (data URLs, base64) so a body fits the relay. */
export function stripLargeStrings<T>(value: T, max: number): T {
  if (typeof value === 'string') return (value.length > max ? null : value) as T;
  if (Array.isArray(value)) return value.map((v) => stripLargeStrings(v, max)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = stripLargeStrings(v, max);
    return out as T;
  }
  return value;
}

export const RELAY_SETUP_SQL = `-- Bubob Relay v1 — run once in your Supabase project (SQL Editor).
-- Everything stored here is end-to-end encrypted by Bubob; the anon key can
-- only call these two functions and join broadcast channels.

create table if not exists public.bubob_relay_boxes (
  id text primary key check (char_length(id) = 64),
  box text not null check (char_length(box) <= 262144),
  updated_at timestamptz not null default now()
);

alter table public.bubob_relay_boxes enable row level security;
-- No policies on purpose: nobody can read or list the table directly.

create or replace function public.bubob_put(p_id text, p_box text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bubob_relay_boxes (id, box, updated_at)
  values (p_id, p_box, now())
  on conflict (id) do update set box = excluded.box, updated_at = now();
$$;

create or replace function public.bubob_get(p_id text)
returns table (box text, updated_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select b.box, b.updated_at from public.bubob_relay_boxes b where b.id = p_id;
$$;

revoke all on function public.bubob_put(text, text) from public;
revoke all on function public.bubob_get(text) from public;
grant execute on function public.bubob_put(text, text) to anon, authenticated;
grant execute on function public.bubob_get(text) to anon, authenticated;

-- Optional: forget boxes nobody updated for 30 days (needs the pg_cron extension).
-- select cron.schedule('bubob-relay-sweep', '0 3 * * *',
--   $$delete from public.bubob_relay_boxes where updated_at < now() - interval '30 days'$$);
`;
