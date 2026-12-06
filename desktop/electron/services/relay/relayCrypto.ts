import crypto from 'crypto';
import zlib from 'zlib';

/**
 * Bubob Relay v1 — end-to-end sealing for the internet relay (no Tailscale needed).
 *
 * Design follows Zenith Pocket: both sides meet on the owner's own Supabase
 * project, but the server only ever sees opaque blobs. The pairing secret
 * (pairId + key, 32 random bytes each) travels once, inside the pairing QR.
 *
 * Wire format of a sealed string:
 *   base64( nonce[12] ‖ ciphertext ‖ tag[16] )   ChaCha20-Poly1305
 *   plaintext = zlib( JSON envelope )            (RFC 1950, Dart ZLibCodec-compatible)
 *   AAD       = "bubob-relay/v1/aad/" + purpose  ("live" or "box/<id>")
 */

export const RELAY_VERSION = 1;
const AAD_PREFIX = 'bubob-relay/v1/aad/';
const DERIVE_PREFIX = 'bubob-relay/v1/';

export type RelaySender = 'pc' | 'phone';

export interface RelayEnvelope<B = unknown> {
  id: string;
  at: number; // ms since epoch
  from: RelaySender;
  body: B;
}

export interface RelaySecrets {
  pairId: Buffer; // 32 bytes
  key: Buffer; // 32 bytes
}

export function makeSecrets(): RelaySecrets {
  return { pairId: crypto.randomBytes(32), key: crypto.randomBytes(32) };
}

export function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text: string): Buffer {
  const s = text.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(s + '='.repeat((4 - (s.length % 4)) % 4), 'base64');
}

/** sha256 hex of prefix ‖ purpose ‖ pairId — names that reveal nothing about the key. */
export function derive(pairId: Buffer, purpose: string): string {
  return crypto.createHash('sha256').update(DERIVE_PREFIX).update(purpose).update(pairId).digest('hex');
}

export function channelName(pairId: Buffer): string {
  return `bubob-${derive(pairId, 'channel').slice(0, 40)}`;
}

export function boxId(pairId: Buffer, who: RelaySender): string {
  return derive(pairId, `box/${who}`);
}

export function seal<B>(key: Buffer, envelope: RelayEnvelope<B>, purpose: string): string {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  const plain = zlib.deflateSync(Buffer.from(JSON.stringify(envelope), 'utf8'));
  cipher.setAAD(Buffer.from(AAD_PREFIX + purpose, 'utf8'), { plaintextLength: plain.length });
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([nonce, ct, cipher.getAuthTag()]).toString('base64');
}

/** Returns null for anything that fails authentication or doesn't parse. */
export function open<B = unknown>(key: Buffer, sealed: string, purpose: string): RelayEnvelope<B> | null {
  try {
    const raw = Buffer.from(sealed, 'base64');
    if (raw.length < 12 + 16 + 1) return null;
    const nonce = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const ct = raw.subarray(12, raw.length - 16);
    const decipher = crypto.createDecipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(AAD_PREFIX + purpose, 'utf8'), { plaintextLength: ct.length });
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    const env = JSON.parse(zlib.inflateSync(plain).toString('utf8')) as RelayEnvelope<B>;
    if (typeof env?.id !== 'string' || typeof env.at !== 'number' || (env.from !== 'pc' && env.from !== 'phone')) return null;
    return env;
  } catch {
    return null;
  }
}

export function envelope<B>(from: RelaySender, body: B): RelayEnvelope<B> {
  return { id: crypto.randomUUID(), at: Date.now(), from, body };
}

/** Refuses messages that are too old, from the future, or already seen (a recorded "lock" can't be replayed). */
export class ReplayGuard {
  private seen = new Map<string, number>();
  constructor(private readonly windowMs = 120_000) {}

  accept(id: string, at: number, now = Date.now()): boolean {
    for (const [k, t] of this.seen) if (now - t > this.windowMs * 2) this.seen.delete(k);
    if (Math.abs(now - at) > this.windowMs || this.seen.has(id)) return false;
    this.seen.set(id, now);
    return true;
  }
}

/**
 * Public keys only: a legacy anon JWT, or a new `sb_publishable_…` key (verified to work with
 * both the RPC endpoints and Realtime). Never accept service_role JWTs or `sb_secret_…` keys.
 */
export function anonKeyProblem(key: string): 'empty' | 'shape' | 'secret' | null {
  const k = key.replace(/\s+/g, '').replace(/["']/g, '');
  if (!k) return 'empty';
  if (k.startsWith('sb_secret_')) return 'secret';
  if (k.startsWith('sb_publishable_')) return /^sb_publishable_[A-Za-z0-9_-]{10,200}$/.test(k) ? null : 'shape';
  const parts = k.split('.');
  if (parts.length !== 3 || parts.some((p) => !p) || k.length > 2048) return 'shape';
  try {
    const payload = JSON.parse(fromB64url(parts[1]).toString('utf8')) as { role?: string };
    if (payload.role === 'service_role') return 'secret';
  } catch {
    return 'shape';
  }
  return null;
}

/** `https://xyz.supabase.co` from whatever the dashboard pastes (trailing slash, /rest/v1, no scheme). */
export function normalizeRelayUrl(text: string): string | null {
  let s = text.trim();
  if (!s) return null;
  if (!s.includes('://')) s = `https://${s}`;
  s = s.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '').replace(/\/+$/, '');
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password || u.search || u.hash) return null;
    if (u.pathname && u.pathname !== '/') return null;
    return `https://${u.host.toLowerCase()}`;
  } catch {
    return null;
  }
}
