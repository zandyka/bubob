import React, { useEffect, useState } from 'react';
import { Mic, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type { PairedDevice, PairingInfo, VoiceIntercomState } from '../../shared/types';

interface PairingPanelProps {
  connectedPhones: number;
  voiceIntercom: VoiceIntercomState;
}

export const PairingPanel: React.FC<PairingPanelProps> = ({ connectedPhones, voiceIntercom }) => {
  const [info, setInfo] = useState<PairingInfo | null>(null);
  const [devices, setDevices] = useState<Array<Omit<PairedDevice, 'tokenHash'>>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!window.bubob) return;
    setLoading(true);
    try {
      const [pairInfo, devList] = await Promise.all([
        window.bubob.getPairingInfo(),
        window.bubob.getPairedDevices(),
      ]);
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
    <div className="divide-y divide-white/8">
      <div className="py-3 text-center">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-zinc-200">Pair Bubob Deck (Android)</span>
          <button
            type="button"
            onClick={() => void load()}
            className="p-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300"
            title="Refresh QR & PIN"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.6} />
          </button>
        </div>

        {info ? (
          <>
            <div className="mx-auto w-40 h-40 rounded-xl bg-white border border-white/20 p-2 flex items-center justify-center shadow-sm">
              <img src={info.qrDataUrl} alt="Pairing QR" className="w-full h-full object-contain" />
            </div>

            <div className="mt-3 flex items-center justify-center gap-2.5">
              <span className="text-xs text-zinc-400">PIN</span>
              <span className="rounded-lg bg-white/5 border border-white/12 px-3 py-1 text-base font-medium tracking-[0.24em] text-zinc-100 font-mono-num">
                {info.pin}
              </span>
            </div>

            <div className="mt-2 text-xs text-zinc-400 font-mono-num">
              {info.host}:{info.port}
              {info.allHosts.length > 1 && (
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  alt {info.allHosts.slice(1).join(', ')}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="py-10 text-xs text-zinc-500">Generating QR code...</div>
        )}
      </div>

      {/* Live Phone Mic Status */}
      <div className="py-2.5 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <Mic className={`w-3.5 h-3.5 ${voiceIntercom.active ? 'text-red-400' : 'text-zinc-500'}`} strokeWidth={1.6} />
          <span className="text-zinc-300">Phone voice intercom</span>
        </div>
        <span className="font-mono-num text-[11px] text-zinc-400">
          {voiceIntercom.active ? `Live (${voiceIntercom.speakerName})` : 'Ready on LAN'}
        </span>
      </div>

      <div className="py-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-zinc-400">Paired devices ({devices.length})</span>
          <span className="text-[11px] font-mono-num text-orange-400">{connectedPhones} connected</span>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-zinc-500 py-1">
            Scan the QR code from the Bubob Android app on the same Wi-Fi.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-28 overflow-y-auto island-scroll">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="glass-card rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.6} />
                  <span className="text-zinc-200 truncate">{dev.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevoke(dev.id)}
                  className="p-1 rounded hover:bg-red-500/15 text-zinc-500 hover:text-red-400 transition-colors"
                  title="Revoke access"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
