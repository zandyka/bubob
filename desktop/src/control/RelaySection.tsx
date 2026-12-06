import React, { useEffect, useState } from 'react';
import { Check, Copy, Globe, KeyRound, RotateCcw } from 'lucide-react';
import type { AppSettings, RelayStatus } from '../../shared/types';
import { Group, Row, ghostBtn, inputCls, primaryBtn } from './ui';

const KEY_HELP: Record<string, string> = {
  shape: "That doesn't look like a public key — copy the Publishable key (sb_publishable_…) or the legacy anon key.",
  secret: 'That is a secret key. Never paste it anywhere — use the Publishable key.',
};

/**
 * Connect from anywhere without Tailscale: the phone and PC meet on the
 * owner's own Supabase project (free tier), sealed end to end — the same
 * approach as Zenith Pocket.
 */
export function RelaySection({ status, onChanged }: { status: RelayStatus; onChanged: () => void }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    void window.bubob?.getSettings().then((s) => {
      setSettings(s);
      setUrl(s.relay.url);
      setKey(s.relay.anonKey);
    });
  }, []);

  const save = async (enabled: boolean) => {
    if (!window.bubob) return;
    setSaving(true);
    try {
      const check = await window.bubob.checkRelay(url, key);
      if (enabled && !check.url) {
        setProblem('Paste the Project URL, like https://abcd1234.supabase.co');
        return;
      }
      if (enabled && check.keyProblem) {
        setProblem(KEY_HELP[check.keyProblem] ?? 'Paste the anon public key.');
        return;
      }
      setProblem(null);
      const saved = await window.bubob.updateSettings({ relay: { enabled, url: check.url ?? url, anonKey: key } });
      setSettings(saved);
      setUrl(saved.relay.url);
      setKey(saved.relay.anonKey);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const copySql = async () => {
    const sql = await window.bubob?.getRelaySetupSql();
    if (!sql) return;
    await window.bubob?.copyTextToClipboard(sql);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const enabled = settings?.relay.enabled ?? false;
  const pill =
    status.state === 'live'
      ? { text: status.phoneActive ? 'Live · phone connected' : 'Live', cls: 'text-emerald-400', dot: 'bg-emerald-400' }
      : status.state === 'connecting'
        ? { text: 'Connecting…', cls: 'text-orange-300', dot: 'bg-orange-400 bubob-led-breathe' }
        : { text: enabled ? 'Off' : 'Not set up', cls: 'text-zinc-500', dot: 'bg-zinc-600' };

  return (
    <Group
      title="Connect from anywhere"
      aside={
        <span className={`inline-flex items-center gap-1.5 text-[12px] ${pill.cls}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
          {pill.text}
        </span>
      }
    >
      <Row
        title="No Tailscale needed"
        desc="Your phone and PC meet on your own free Supabase project. Everything is encrypted on the device with a key that only travels inside the pairing QR, so Supabase sees nothing readable."
      >
        <Globe className="w-5 h-5 text-zinc-500" strokeWidth={1.5} />
      </Row>

      <div className="px-4 py-3 space-y-2.5">
        {[
          <>Create a free project at <span className="text-zinc-100">supabase.com</span>.</>,
          <>
            Open <span className="text-zinc-100">SQL Editor</span>, paste the setup and run it.{' '}
            <button type="button" onClick={() => void copySql()} className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200">
              {copied ? <Check className="w-3.5 h-3.5" strokeWidth={2} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.7} />}
              {copied ? 'Copied' : 'Copy setup SQL'}
            </button>
          </>,
          <>
            From <span className="text-zinc-100">Project Settings → API Keys</span>, paste the Project URL and the{' '}
            <span className="text-zinc-100">Publishable key</span> below.
          </>,
          <>Turn it on, then scan the new QR with your phone once.</>,
        ].map((step, i) => (
          <div key={i} className="flex gap-3 text-[13px] text-zinc-400 leading-snug">
            <span className="w-5 h-5 rounded-full bg-white/[0.07] text-[11px] font-mono-num text-zinc-300 flex items-center justify-center shrink-0 mt-px">
              {i + 1}
            </span>
            <span>{step}</span>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 space-y-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://your-project.supabase.co"
          className={`${inputCls} font-mono-num`}
          spellCheck={false}
        />
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          type="password"
          placeholder="Publishable key (sb_publishable_…)"
          className={`${inputCls} font-mono-num`}
          spellCheck={false}
        />
        {(problem || status.error) && <div className="text-[12.5px] text-red-300">{problem ?? status.error}</div>}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" className={`${primaryBtn} inline-flex items-center gap-2`} disabled={saving} onClick={() => void save(true)}>
            <KeyRound className="w-4 h-4" strokeWidth={1.7} />
            {enabled ? 'Save' : 'Turn on'}
          </button>
          {enabled && (
            <button type="button" className={ghostBtn} disabled={saving} onClick={() => void save(false)}>
              Turn off
            </button>
          )}
        </div>
      </div>

      {enabled && (
        <Row
          title="New relay keys"
          desc="Use this if you think the pairing QR was seen by someone else. Every phone must scan again."
        >
          {confirmReset ? (
            <>
              <button type="button" className={ghostBtn} onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="h-9 px-4 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[13px]"
                onClick={async () => {
                  await window.bubob?.resetRelayKeys();
                  setConfirmReset(false);
                  onChanged();
                }}
              >
                Reset keys
              </button>
            </>
          ) : (
            <button type="button" className={`${ghostBtn} inline-flex items-center gap-2`} onClick={() => setConfirmReset(true)}>
              <RotateCcw className="w-4 h-4" strokeWidth={1.6} /> Reset
            </button>
          )}
        </Row>
      )}
      {settings && <Row title="Already using Tailscale or a tunnel?" desc="Those addresses still work and are tried first; the relay is the fallback that always works." />}
    </Group>
  );
}
