import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { PhoenixChannel } from '../electron/services/relay/phoenixChannel';
import {
  ReplayGuard,
  anonKeyProblem,
  boxId,
  channelName,
  envelope,
  fromB64url,
  makeSecrets,
  normalizeRelayUrl,
  open,
  seal,
} from '../electron/services/relay/relayCrypto';
import { RELAY_SETUP_SQL, RelayService, clampOverRelay, stripLargeStrings } from '../electron/services/relay/relayService';
import { computePrayerTimes, prayerState } from '../shared/prayerTimes';

const jwt = (payload: object) =>
  `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;

describe('relay crypto', () => {
  it('round-trips, binds the purpose, and rejects tampering or the wrong key', () => {
    const s = makeSecrets();
    const env = envelope('phone', { k: 'hello', token: 't' });
    const sealed = seal(s.key, env, 'live');
    expect(open(s.key, sealed, 'live')).toEqual(env);
    expect(open(s.key, sealed, 'box/abc')).toBeNull(); // can't move a live message into a box
    expect(open(makeSecrets().key, sealed, 'live')).toBeNull();
    const raw = Buffer.from(sealed, 'base64');
    raw[20] ^= 0xff;
    expect(open(s.key, raw.toString('base64'), 'live')).toBeNull();
  });

  it('derives stable, secret-looking names and refuses replays', () => {
    const s = makeSecrets();
    expect(channelName(s.pairId)).toMatch(/^bubob-[0-9a-f]{40}$/);
    expect(boxId(s.pairId, 'pc')).toHaveLength(64);
    expect(boxId(s.pairId, 'pc')).not.toBe(boxId(s.pairId, 'phone'));
    const g = new ReplayGuard(120_000);
    expect(g.accept('a', 1000, 1000)).toBe(true);
    expect(g.accept('a', 1000, 1001)).toBe(false);
    expect(g.accept('b', 0, 200_000)).toBe(false); // too old
  });

  it('accepts only anon keys and cleans pasted URLs', () => {
    expect(anonKeyProblem(jwt({ role: 'anon' }))).toBeNull();
    expect(anonKeyProblem(jwt({ role: 'service_role' }))).toBe('secret');
    expect(anonKeyProblem('sb_secret_abc')).toBe('secret');
    expect(anonKeyProblem('sb_publishable_TestOnlyKey_0123456789abcdef')).toBeNull();
    expect(anonKeyProblem('sb_publishable_a b')).toBe('shape');
    expect(anonKeyProblem('nope')).toBe('shape');
    expect(normalizeRelayUrl(' xyz.supabase.co/rest/v1/ ')).toBe('https://xyz.supabase.co');
    expect(normalizeRelayUrl('http://xyz.supabase.co')).toBeNull();
    expect(normalizeRelayUrl('https://xyz.supabase.co/other')).toBeNull();
  });

  it('keeps relay screen streaming light and strips huge inline strings', () => {
    expect(clampOverRelay({ type: 'screen_start', data: { fps: 12, maxWidth: 1280, quality: 80 } }).data).toEqual({
      fps: 3,
      maxWidth: 720,
      quality: 50,
    });
    expect(stripLargeStrings({ a: 'x'.repeat(50), b: ['y'.repeat(5)] }, 10)).toEqual({ a: null, b: ['yyyyy'] });
  });
});

/* ── A tiny Supabase Realtime stand-in: Phoenix join, heartbeat, broadcast fan-out (self:false) ── */
function fakeRealtime(): Promise<{ url: string; close: () => void; sockets: () => number }> {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ port: 0, path: '/realtime/v1/websocket' });
    const topics = new Map<WebSocket, string>();
    wss.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const f = JSON.parse(raw.toString());
        if (f.event === 'phx_join') {
          topics.set(ws, f.topic);
          ws.send(JSON.stringify({ topic: f.topic, event: 'phx_reply', ref: f.ref, payload: { status: 'ok', response: {} } }));
        } else if (f.event === 'heartbeat') {
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', ref: f.ref, payload: { status: 'ok' } }));
        } else if (f.event === 'broadcast') {
          for (const [other, topic] of topics) {
            if (other !== ws && topic === f.topic && other.readyState === WebSocket.OPEN) {
              other.send(JSON.stringify({ topic: f.topic, event: 'broadcast', ref: null, payload: f.payload }));
            }
          }
        }
      });
      ws.on('close', () => topics.delete(ws));
    });
    wss.on('listening', () => {
      const port = (wss.address() as { port: number }).port;
      resolve({ url: `http://127.0.0.1:${port}`, close: () => wss.close(), sockets: () => topics.size });
    });
  });
}

const waitFor = async (check: () => boolean, ms = 3000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('RelayService end to end (fake Supabase Realtime + simulated phone)', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
  });

  it('tunnels hello, WebSocket frames, REST calls and pairing; refuses replays, voice and bad tokens', async () => {
    const server = await fakeRealtime();
    cleanups.push(server.close);
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bubob-relay-'));
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }));

    const handled: string[] = [];
    const fetchCalls: Array<{ url: string; init: any }> = [];
    let virtualSend: ((p: string) => void) | null = null;
    let closedVirtual = 0;

    const relay = new RelayService({
      dataDir,
      pcName: () => 'TEST-PC',
      getConfig: () => ({ enabled: true, url: server.url, anonKey: jwt({ role: 'anon' }) }),
      verifyToken: (t) => t === 'good-token',
      pairWithPin: (pin) => (pin === '123456' ? { deviceId: 'd1', token: 'new-token' } : null),
      attachVirtualClient: (send) => {
        virtualSend = send;
        send(JSON.stringify({ type: 'snapshot', data: { pcName: 'TEST-PC' } }));
        return {
          handle: async (raw) => {
            handled.push(raw);
          },
          close: () => {
            closedVirtual++;
          },
        };
      },
      localBaseUrl: () => 'http://local',
      onStatus: () => undefined,
      fetchFn: (async (url: string, init: any) => {
        fetchCalls.push({ url, init });
        return new Response(JSON.stringify({ ok: true, echo: url }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    relay.start();
    cleanups.push(() => relay.stop());

    // The phone learns everything from the QR fields.
    const qr = relay.qrFields()!;
    const key = fromB64url(qr.k);
    const pairId = fromB64url(qr.p);
    const inbox: any[] = [];
    const phone = new PhoenixChannel({
      url: server.url,
      anonKey: qr.a,
      channel: channelName(pairId),
      onEvent: (e) => {
        if (e.kind === 'message') inbox.push(open(key, e.sealed, 'live'));
      },
    });
    phone.start();
    cleanups.push(() => phone.stop());
    await waitFor(() => phone.isJoined && relay.getStatus().state === 'live');

    const sendFromPhone = (body: object, env = envelope('phone', body)) => {
      phone.send(seal(key, env, 'live'));
      return env;
    };

    // Bad token: no event stream.
    sendFromPhone({ k: 'hello', token: 'stolen' });
    await waitFor(() => inbox.some((m) => m?.body?.k === 'hello_ack' && m.body.ok === false));
    expect(virtualSend).toBeNull();

    // Good token: attached, snapshot arrives as an events batch.
    sendFromPhone({ k: 'hello', token: 'good-token' });
    await waitFor(() => inbox.some((m) => m?.body?.k === 'events'));
    const events = inbox.find((m) => m?.body?.k === 'events');
    expect(events.from).toBe('pc');
    expect(events.body.items[0]).toMatchObject({ type: 'snapshot' });
    expect(relay.getStatus().phoneActive).toBe(true);

    // WebSocket frames are tunneled; voice is refused; screen_start is clamped.
    const ping = sendFromPhone({ k: 'ws', msg: { type: 'ping', data: {} } });
    sendFromPhone({ k: 'ws', msg: { type: 'voice_chunk', data: { pcmBase64: 'AAAA' } } });
    sendFromPhone({ k: 'ws', msg: { type: 'screen_start', data: { fps: 15 } } });
    await waitFor(() => handled.length >= 2);
    expect(JSON.parse(handled[0]).type).toBe('ping');
    expect(JSON.parse(handled[1])).toMatchObject({ type: 'screen_start', data: { fps: 3 } });
    expect(handled.some((h) => h.includes('voice_chunk'))).toBe(false);

    // A replayed envelope is ignored.
    sendFromPhone({}, ping);
    await new Promise((r) => setTimeout(r, 150));
    expect(handled.filter((h) => JSON.parse(h).type === 'ping')).toHaveLength(1);

    // REST through the tunnel keeps the phone's own token; uploads are refused.
    sendFromPhone({ k: 'http', rid: 'r1', method: 'POST', path: '/api/media', body: { action: 'next' }, token: 'good-token' });
    sendFromPhone({ k: 'http', rid: 'r2', method: 'POST', path: '/api/files/upload', token: 'good-token' });
    sendFromPhone({ k: 'http', rid: 'r3', method: 'PATCH', path: '/api/meetings/m1', body: { title: 'x' }, token: 'good-token' });
    await waitFor(() => inbox.filter((m) => m?.body?.k === 'http_res').length >= 3);
    expect(fetchCalls.find((c) => c.url === 'http://local/api/meetings/m1')?.init.method).toBe('PATCH');
    const r1 = inbox.find((m) => m?.body?.rid === 'r1').body;
    const r2 = inbox.find((m) => m?.body?.rid === 'r2').body;
    expect(r1).toMatchObject({ status: 200, body: { ok: true, echo: 'http://local/api/media' } });
    const forwarded = fetchCalls.find((c) => c.url === 'http://local/api/media')!;
    expect(forwarded.init.headers.Authorization).toBe('Bearer good-token');
    expect(r2.status).toBe(403);

    // Pairing over the relay when the phone can't reach the PC directly.
    sendFromPhone({ k: 'pair', pin: '123456', deviceName: 'Pixel' });
    await waitFor(() => inbox.some((m) => m?.body?.k === 'paired'));
    expect(inbox.find((m) => m?.body?.k === 'paired').body).toMatchObject({ ok: true, token: 'new-token' });

    // "PC last seen" box went to Supabase through the RPC, sealed for its slot.
    const put = fetchCalls.find((c) => c.url.endsWith('/rest/v1/rpc/bubob_put'));
    expect(put).toBeTruthy();
    const putBody = JSON.parse(put!.init.body);
    expect(putBody.p_id).toBe(boxId(pairId, 'pc'));
    expect(open(key, putBody.p_box, `box/${putBody.p_id}`)?.body).toMatchObject({ online: true, pcName: 'TEST-PC' });

    // Bye detaches the phone so nothing more is sent.
    sendFromPhone({ k: 'bye' });
    await waitFor(() => closedVirtual === 1);
    expect(relay.getStatus().phoneActive).toBe(false);
  });

  it('keeps its keys across restarts and changes them on reset', () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bubob-relay-'));
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }));
    const mk = () =>
      new RelayService({
        dataDir,
        pcName: () => 'PC',
        getConfig: () => ({ enabled: true, url: 'https://x.supabase.co', anonKey: jwt({ role: 'anon' }) }),
        verifyToken: () => true,
        pairWithPin: () => null,
        attachVirtualClient: () => ({ handle: async () => undefined, close: () => undefined }),
        localBaseUrl: () => '',
        onStatus: () => undefined,
      });
    const a = mk().qrFields()!;
    expect(mk().qrFields()).toEqual(a);
    const svc = mk();
    svc.resetSecrets();
    expect(svc.qrFields()!.k).not.toBe(a.k);
  });
});

describe('relay setup SQL', () => {
  it('ships the same SQL in supabase/bubob_relay.sql as the Control Center copies', () => {
    const file = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'bubob_relay.sql'), 'utf8');
    expect(file.replace(/\r\n/g, '\n')).toBe(RELAY_SETUP_SQL);
  });
});

describe('prayer times (offline, Kemenag)', () => {
  it('matches published Jakarta times within a few minutes', () => {
    // Jakarta, 6 Dec 2026 — Kemenag RI (via liputan6.com/jadwal-sholat): Subuh 04:07, Dzuhur 11:47, Ashar 15:12, Maghrib 18:01, Isya 19:16 (WIB).
    // Times are computed in the machine's timezone, so compare as WIB (UTC+7) clock minutes.
    const t = computePrayerTimes(new Date(2026, 11, 6), -6.2088, 106.8456, 'kemenag');
    const wib = (ms: number) => {
      const d = new Date(ms + 7 * 3600_000);
      return d.getUTCHours() * 60 + d.getUTCMinutes();
    };
    const near = (ms: number, hh: number, mm: number) => Math.abs(wib(ms) - (hh * 60 + mm));
    // Only meaningful when the test machine runs on WIB; otherwise check ordering only.
    if (-new Date(2026, 11, 6).getTimezoneOffset() === 420) {
      expect(near(t.fajr, 4, 7)).toBeLessThanOrEqual(2);
      expect(near(t.dhuhr, 11, 47)).toBeLessThanOrEqual(2);
      expect(near(t.asr, 15, 12)).toBeLessThanOrEqual(2);
      expect(near(t.maghrib, 18, 1)).toBeLessThanOrEqual(2);
      expect(near(t.isha, 19, 16)).toBeLessThanOrEqual(2);
    }
    expect(t.fajr < t.sunrise && t.sunrise < t.dhuhr && t.dhuhr < t.asr && t.asr < t.maghrib && t.maghrib < t.isha).toBe(true);
  });

  it('points to the next prayer and rolls over to tomorrow after Isya', () => {
    const lateNight = new Date(2026, 11, 6, 23, 30);
    const s = prayerState(lateNight, -6.2088, 106.8456, 'Jakarta', 'kemenag');
    expect(s.next?.name).toBe('fajr');
    expect(s.next!.at).toBeGreaterThan(lateNight.getTime());
    const noon = new Date(2026, 11, 6, 12, 30);
    expect(prayerState(noon, -6.2088, 106.8456, 'Jakarta', 'kemenag').next?.name).toBe('asr');
  });
});
