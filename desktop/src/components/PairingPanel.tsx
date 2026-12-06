import React, { useEffect, useState } from 'react';
import { Mic, MonitorSmartphone, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type { AppSettings, PairedDevice, PairingInfo, VoiceIntercomState } from '../../shared/types';
import { Group, Row, ghostBtn, inputCls, primaryBtn } from '../control/ui';

interface PairingPanelProps {
  connectedPhones: number;
  voiceIntercom: VoiceIntercomState;
}

/** Both directions of screen sharing between this PC and the paired phone. */
function PhoneMirror() {
  const [busy, setBusy] = useState<'wifi' | 'usb' | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
  }, []);

  const mirror = async (mode: 'wifi' | 'usb') => {
    setBusy(mode);
    setResult(null);
    try {
      const res = await window.bubob?.mirrorPhone(mode);
      if (res) setResult(res);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Group title="See your PC on the phone">
        <Row
          title="Live screen with touch control"
          desc="On the phone open Deck → Screen. Tap to click, drag to move, two fingers to scroll."
        >
          <MonitorSmartphone className="w-5 h-5 text-zinc-500" strokeWidth={1.5} />
        </Row>
      </Group>

      <Group title="See your phone on the PC">
        <Row
          title="Mirror and control your phone"
          desc="Uses scrcpy. Turn on Wireless debugging (or plug in USB with USB debugging) on the phone first."
          stack
        >
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primaryBtn} disabled={busy !== null} onClick={() => void mirror('wifi')}>
              {busy === 'wifi' ? 'Connecting…' : 'Mirror over Wi-Fi'}
            </button>
            <button type="button" className={ghostBtn} disabled={busy !== null} onClick={() => void mirror('usb')}>
              {busy === 'usb' ? 'Connecting…' : 'Mirror over USB'}
            </button>
            <button
              type="button"
              className="h-9 px-3 text-[13px] text-zinc-500 hover:text-zinc-200"
              onClick={() => void window.bubob?.openWebDrawerWindow('https://github.com/Genymobile/scrcpy#get-the-app', 'Get scrcpy')}
            >
              Get scrcpy
            </button>
          </div>
          {result && (
            <div className={`text-[12.5px] ${result.ok ? 'text-emerald-300' : 'text-red-300'}`}>{result.message}</div>
          )}
        </Row>
        {settings && (
          <Row title="scrcpy location" desc="Leave empty if scrcpy is on your PATH." stack>
            <input
              value={settings.scrcpyPath}
              onChange={(e) => setSettings({ ...settings, scrcpyPath: e.target.value })}
              onBlur={() => void window.bubob?.updateSettings({ scrcpyPath: settings.scrcpyPath.trim() })}
              placeholder="C:\Tools\scrcpy\scrcpy.exe"
              className={inputCls}
            />
          </Row>
        )}
      </Group>
    </>
  );
}

export const PairingPanel: React.FC<PairingPanelProps> = ({ connectedPhones, voiceIntercom }) => {
  const [info, setInfo] = useState<PairingInfo | null>(null);
  const [devices, setDevices] = useState<Array<Omit<PairedDevice, 'tokenHash'>>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!window.bubob) return;
    setLoading(true);
    try {
      const [pairInfo, devList] = await Promise.all([window.bubob.getPairingInfo(), window.bubob.getPairedDevices()]);
      setInfo(pairInfo);
      setDevices(devList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRevoke = async (id: string) => {
    if (!window.bubob) return;
    await window.bubob.revokeDevice(id);
    await load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-8 items-start">
      <div className="rounded-3xl bg-white/[0.028] ring-1 ring-inset ring-white/[0.06] p-6 flex flex-col items-center">
        {info ? (
          <>
            <div className="w-[220px] h-[220px] rounded-2xl bg-white p-3">
              <img src={info.qrDataUrl} alt="Pairing QR code" className="w-full h-full object-contain" />
            </div>
            <div className="mt-5 text-[12px] text-zinc-500">PIN</div>
            <div className="mt-1 font-mono-num text-[30px] leading-none tracking-[0.18em] text-zinc-50">{info.pin}</div>
            <div className="mt-3 text-[12px] font-mono-num text-zinc-500">
              {info.host}:{info.port}
            </div>
          </>
        ) : (
          <div className="h-[290px] flex items-center text-[13px] text-zinc-500">Generating code…</div>
        )}
        <button type="button" onClick={() => void load()} className={`${ghostBtn} mt-5 inline-flex items-center gap-2`}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.6} />
          New code
        </button>
      </div>

      <div className="space-y-8">
        <Group title="How to pair">
          {[
            'Open Bubob Deck on your Android phone.',
            'Make sure the phone is on the same Wi-Fi as this PC.',
            'Scan the code, or type the PIN and address shown here.',
          ].map((step, i) => (
            <div key={step} className="px-4 py-3 flex items-center gap-3">
              <span className="w-6 h-6 rounded-full bg-white/[0.07] text-[12px] font-mono-num text-zinc-300 flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <span className="text-[13px] text-zinc-200">{step}</span>
            </div>
          ))}
          {info && info.allHosts.length > 1 && (
            <Row title="All addresses (auto-included in QR)" desc="Android saves all of these and auto-switches between Wi-Fi & Tailscale.">
              <span className="text-[12px] font-mono-num text-zinc-400">{info.allHosts.join(' · ')}</span>
            </Row>
          )}
          <Row
            title="Remote access (beda jaringan / 4G / 5G)"
            desc={
              info?.allHosts.some((h) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h))
                ? 'Tailscale aktif! Scan ulang QR atau tambahkan IP 100.x di menu HP agar HP otomatis terhubung dari mana saja.'
                : 'Install Tailscale gratis di laptop & HP (akun sama), atau pakai Cloudflare Tunnel (https://...) lalu masukkan di menu HP → Remote access.'
            }
          >
            <span
              className={`inline-flex items-center gap-1.5 text-[11.5px] font-mono-num shrink-0 ${
                info?.allHosts.some((h) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h))
                  ? 'text-emerald-400'
                  : 'text-zinc-500'
              }`}
            >
              {info?.allHosts.some((h) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) ? 'Tailscale ready' : 'LAN only'}
            </span>
          </Row>
        </Group>

        <Group
          title="Paired phones"
          aside={
            <span className="inline-flex items-center gap-1.5 text-[12px] text-zinc-500">
              <span className={`w-1.5 h-1.5 rounded-full ${connectedPhones > 0 ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
              {connectedPhones} online
            </span>
          }
        >
          {devices.length === 0 ? (
            <div className="px-4 py-5 text-[13px] text-zinc-500">No phones yet.</div>
          ) : (
            devices.map((dev) => (
              <div key={dev.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4 text-zinc-300" strokeWidth={1.6} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] text-zinc-100 truncate">{dev.name}</div>
                    <div className="text-[11.5px] font-mono-num text-zinc-500">
                      last seen {new Date(dev.lastSeenAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevoke(dev.id)}
                  title="Revoke access"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-white/[0.06] transition-colors"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                </button>
              </div>
            ))
          )}
        </Group>

        <PhoneMirror />

        <Group title="Phone microphone">
          <Row
            title={voiceIntercom.active ? `Live from ${voiceIntercom.speakerName}` : 'Ready'}
            desc="Talk through your phone and hear it on this PC."
          >
            <Mic className={`w-4 h-4 ${voiceIntercom.active ? 'text-red-400' : 'text-zinc-600'}`} strokeWidth={1.6} />
            {voiceIntercom.active && (
              <button type="button" className={ghostBtn} onClick={() => void window.bubob?.stopVoiceIntercom()}>
                Stop
              </button>
            )}
          </Row>
        </Group>
      </div>
    </div>
  );
};
