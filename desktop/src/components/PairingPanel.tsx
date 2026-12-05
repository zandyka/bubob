import React, { useEffect, useState } from 'react';
import { Mic, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type { PairedDevice, PairingInfo, VoiceIntercomState } from '../../shared/types';
import { Group, Row, ghostBtn } from '../control/ui';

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
            <Row title="Other addresses" desc="Try these if the phone can't reach the first one.">
              <span className="text-[12px] font-mono-num text-zinc-400">{info.allHosts.slice(1).join(' · ')}</span>
            </Row>
          )}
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
