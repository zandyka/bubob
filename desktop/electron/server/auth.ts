import crypto from 'crypto';
import os from 'os';
import QRCode from 'qrcode';
import { PairedDevice, PairingInfo } from '../../shared/types';
import { LocalStorageService } from '../services/storage';

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isTailscaleIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

export function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const lanPreferred: string[] = [];
  const tailscaleAddrs: string[] = [];
  const fallback: string[] = [];

  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    const lower = name.toLowerCase();
    for (const addr of list) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (lower.includes('tailscale') || isTailscaleIp(addr.address)) {
        tailscaleAddrs.push(addr.address);
      } else if (
        lower.includes('wi-fi') ||
        lower.includes('wifi') ||
        lower.includes('wlan') ||
        lower.includes('ethernet')
      ) {
        lanPreferred.push(addr.address);
      } else if (!addr.address.startsWith('169.254.')) {
        fallback.push(addr.address);
      }
    }
  }

  // LAN first for instant local Wi-Fi, followed immediately by Tailscale 100.x for automatic cross-network failover
  const combined = [...new Set([...lanPreferred, ...tailscaleAddrs, ...fallback])];
  return combined.length > 0 ? combined : ['127.0.0.1'];
}

export class AuthService {
  private devices: PairedDevice[];
  private activePin: string | null = null;
  private pinExpiresAt = 0;

  constructor(private readonly storage: LocalStorageService) {
    this.devices = storage.loadPairedDevices();
  }

  getPairedDevices(): Array<Omit<PairedDevice, 'tokenHash'>> {
    return this.devices.map(({ tokenHash: _, ...rest }) => rest);
  }

  revokeDevice(id: string): boolean {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== id);
    if (this.devices.length !== before) {
      this.storage.savePairedDevices(this.devices);
      return true;
    }
    return false;
  }

  /**
   * `relay` (when the internet relay is configured) rides inside the QR so the
   * phone can reach this PC from anywhere — the key never touches a server.
   */
  async createPairingInfo(
    port: number,
    pcName = os.hostname(),
    relay: { u: string; a: string; p: string; k: string } | null = null,
  ): Promise<PairingInfo> {
    const now = Date.now();
    if (!this.activePin || now >= this.pinExpiresAt - 30_000) {
      this.activePin = String(crypto.randomInt(100000, 999999));
      this.pinExpiresAt = now + 5 * 60 * 1000;
    }

    const allHosts = getLanAddresses();
    const host = allHosts[0];
    const qrPayload = JSON.stringify({
      type: 'bubob_pair_v1',
      host,
      hosts: allHosts,
      port,
      pin: this.activePin,
      pcName,
      ...(relay ? { relay } : {}),
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: relay ? 320 : 240,
      errorCorrectionLevel: relay ? 'L' : 'M',
      margin: 2,
      color: { dark: '#090b10', light: '#ffffff' },
    });

    return {
      pin: this.activePin,
      expiresAt: this.pinExpiresAt,
      host,
      allHosts,
      port,
      pcName,
      qrPayload,
      qrDataUrl,
      relayIncluded: Boolean(relay),
    };
  }

  exchangePinForToken(pin: string, deviceName: string): { deviceId: string; token: string } | null {
    if (!this.activePin || Date.now() > this.pinExpiresAt) {
      return null;
    }
    if (pin.trim() !== this.activePin) {
      return null;
    }

    const token = crypto.randomBytes(32).toString('hex');
    const deviceId = crypto.randomUUID();
    const now = Date.now();

    this.devices.push({
      id: deviceId,
      name: (deviceName || 'Android Phone').slice(0, 60),
      tokenHash: hashToken(token),
      pairedAt: now,
      lastSeenAt: now,
    });
    this.storage.savePairedDevices(this.devices);

    // Rotate PIN after successful pairing
    this.activePin = null;
    this.pinExpiresAt = 0;

    return { deviceId, token };
  }

  verifyToken(token: string | undefined | null): PairedDevice | null {
    if (!token) return null;
    const hashed = hashToken(token.trim());
    const found = this.devices.find((d) => d.tokenHash === hashed);
    if (!found) return null;
    found.lastSeenAt = Date.now();
    return found;
  }
}
