import React, { useEffect, useState } from 'react';
import { Check, ImagePlus, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { AppSettings, QuickShortcut, VisionProvider } from '../../shared/types';
import { Group, Row, Switch, ghostBtn, inputCls, primaryBtn } from '../control/ui';
import { BubobAvatar } from './BubobAvatar';

interface SettingsPanelProps {
  onSaved?: () => void;
}

const DEFAULT_MODEL_BY_PROVIDER: Record<VisionProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openrouter: 'google/gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

/**
 * Integrations, identity, AI and phone-shell settings. Notch appearance and
 * modules live in the Control Center's "Notch" section.
 */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ onSaved }) => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [claudeHookInstalled, setClaudeHookInstalled] = useState(false);
  const [overlayOn, setOverlayOn] = useState(false);
  const [newShortcutName, setNewShortcutName] = useState('');
  const [newShortcutTarget, setNewShortcutTarget] = useState('');
  const [newShortcutKind, setNewShortcutKind] = useState<QuickShortcut['kind']>('command');

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
    void window.bubob?.getClaudeHookInstalled().then(setClaudeHookInstalled);
    void window.bubob?.getSnapshot().then((s) => setOverlayOn(s.widgets.overlayEnabled));
  }, []);

  const persist = async (partial: Partial<AppSettings>) => {
    if (!settings) return;
    setSettings({ ...settings, ...partial });
    if (!window.bubob) return;
    const updated = await window.bubob.updateSettings(partial);
    setSettings(updated);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1200);
    onSaved?.();
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      void persist({ useMascot: false, brand: { ...settings.brand, customLogoUrl: dataUrl } });
    };
    reader.readAsDataURL(file);
  };

  const handleAddShortcut = () => {
    if (!settings || !newShortcutName.trim() || !newShortcutTarget.trim()) return;
    const item: QuickShortcut = {
      id: `sc-${Date.now()}`,
      name: newShortcutName.trim(),
      icon: newShortcutKind === 'url' ? 'globe' : newShortcutKind === 'app' ? 'app' : 'terminal',
      kind: newShortcutKind,
      target: newShortcutTarget.trim(),
    };
    setNewShortcutName('');
    setNewShortcutTarget('');
    void persist({ shortcuts: [...settings.shortcuts, item] });
  };

  const handleToggleClaudeHook = async () => {
    if (!window.bubob) return;
    const res = await window.bubob.setClaudeHookInstalled(!claudeHookInstalled);
    setClaudeHookInstalled(res.installed);
  };

  if (!settings) {
    return <div className="py-16 text-center text-[13px] text-zinc-500">Loading…</div>;
  }

  const blurSave = () => void persist(settings);

  return (
    <div className="space-y-8">
      <div className="h-4 -mt-4 flex justify-end">
        {savedFlash && (
          <span className="inline-flex items-center gap-1 text-[12px] text-emerald-400">
            <Check className="w-3.5 h-3.5" strokeWidth={2} /> Saved
          </span>
        )}
      </div>

      <Group title="Identity">
        <div className="px-4 py-4 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-black ring-1 ring-inset ring-white/[0.08] flex items-center justify-center shrink-0">
            <BubobAvatar mood="happy" size={36} active useMascot={settings.useMascot} customLogoUrl={settings.brand.customLogoUrl} />
          </div>
          <div className="flex-1 space-y-2">
            <input
              value={settings.brand.appName}
              onChange={(e) => setSettings({ ...settings, brand: { ...settings.brand, appName: e.target.value } })}
              onBlur={blurSave}
              placeholder="Widget name"
              className={inputCls}
            />
            <div className="flex items-center gap-2">
              <label className={`${ghostBtn} cursor-pointer inline-flex items-center gap-2`}>
                <ImagePlus className="w-4 h-4" strokeWidth={1.6} />
                Upload logo
                <input
                  type="file"
                  accept="image/svg+xml,image/png,image/webp,image/gif,image/jpeg"
                  className="hidden"
                  onChange={handleLogoFile}
                />
              </label>
              {settings.brand.customLogoUrl && (
                <button
                  type="button"
                  className={ghostBtn}
                  onClick={() => void persist({ useMascot: true, brand: { ...settings.brand, customLogoUrl: null } })}
                >
                  Use Bubob again
                </button>
              )}
            </div>
          </div>
        </div>
      </Group>

      <Group title="WakaTime coding sync">
        <Row
          title="Sync coding time from WakaTime"
          desc="Otomatis membaca ~/.wakatime.cfg tiap 5 menit dan menggabungkan durasi coding + project + editor ke Bubob (tanpa menghapus catatan lokal)."
        >
          <button
            type="button"
            className={ghostBtn}
            onClick={() => void window.bubob?.syncWakaTime()}
          >
            Sync now
          </button>
          <Switch
            label="WakaTime sync"
            on={settings.enableWakaTimeSync}
            onChange={(v) => {
              void persist({ enableWakaTimeSync: v }).then(() => {
                if (v) void window.bubob?.syncWakaTime();
              });
            }}
          />
        </Row>
        <Row
          title="WakaTime API Key / OAuth (opsional)"
          desc="Kosongkan untuk otomatis memakai ~/.wakatime.cfg. Isi Personal OAuth Token (Bearer ...) atau URL Wakapi jika ingin sinkronisasi riwayat 7 hari penuh."
          stack
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="password"
              value={settings.wakatimeApiKey}
              onChange={(e) => setSettings({ ...settings, wakatimeApiKey: e.target.value })}
              onBlur={blurSave}
              placeholder="Kosong = otomatis baca ~/.wakatime.cfg"
              className={`${inputCls} font-mono-num`}
            />
            <input
              value={settings.wakatimeApiUrl}
              onChange={(e) => setSettings({ ...settings, wakatimeApiUrl: e.target.value })}
              onBlur={blurSave}
              placeholder="https://api.wakatime.com/api/v1"
              className={`${inputCls} font-mono-num`}
            />
          </div>
        </Row>
      </Group>

      <Group title="Weather and calendar">
        <Row title="Weather city" stack>
          <input
            value={settings.weatherCity}
            onChange={(e) => setSettings({ ...settings, weatherCity: e.target.value })}
            onBlur={blurSave}
            placeholder="Jakarta"
            className={inputCls}
          />
        </Row>
        <Row title="Calendar feed" desc="Any public .ics link. Events show as heads-ups in the notch." stack>
          <input
            value={settings.calendarIcsUrl}
            onChange={(e) => setSettings({ ...settings, calendarIcsUrl: e.target.value })}
            onBlur={blurSave}
            placeholder="https://calendar.example.com/basic.ics"
            className={`${inputCls} font-mono-num`}
          />
        </Row>
      </Group>

      <Group title="Ask Bubob">
        <Row title="Vision model" desc="Answers questions about your screen (Alt+Shift+B)." stack>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={settings.visionProvider}
              onChange={(e) => {
                const p = e.target.value as VisionProvider;
                void persist({ visionProvider: p, visionModel: DEFAULT_MODEL_BY_PROVIDER[p] });
              }}
              className={inputCls}
            >
              <option value="gemini" className="bg-zinc-950">Google Gemini</option>
              <option value="openrouter" className="bg-zinc-950">OpenRouter</option>
              <option value="openai" className="bg-zinc-950">OpenAI</option>
              <option value="anthropic" className="bg-zinc-950">Anthropic</option>
            </select>
            <input
              value={settings.visionModel}
              onChange={(e) => setSettings({ ...settings, visionModel: e.target.value })}
              onBlur={blurSave}
              placeholder="Model"
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <input
            type="password"
            value={settings.visionApiKey}
            onChange={(e) => setSettings({ ...settings, visionApiKey: e.target.value })}
            onBlur={blurSave}
            placeholder="API key"
            className={`${inputCls} font-mono-num mt-2`}
          />
        </Row>
      </Group>

      <Group title="AI agents">
        <Row
          title="Claude Code approvals"
          desc={claudeHookInstalled ? 'Hook installed — tool requests appear in the notch.' : 'Approve tool calls from the notch or your phone.'}
        >
          <button
            type="button"
            onClick={() => void window.bubob?.simulateApproval()}
            className={ghostBtn}
          >
            Test
          </button>
          <button
            type="button"
            onClick={() => void handleToggleClaudeHook()}
            className={`${claudeHookInstalled ? ghostBtn : primaryBtn} inline-flex items-center gap-2`}
          >
            <ShieldCheck className="w-4 h-4" strokeWidth={1.6} />
            {claudeHookInstalled ? 'Remove hook' : 'Install hook'}
          </button>
        </Row>
        {[
          { key: 'enableAntigravityParser' as const, label: 'Antigravity transcripts', desc: 'Estimated tokens and 5-hour quota.' },
          { key: 'enableGeminiCliParser' as const, label: 'Gemini CLI sessions' },
          { key: 'enableClaudeCodeParser' as const, label: 'Claude Code logs' },
        ].map((item) => (
          <Row key={item.key} title={item.label} desc={item.desc}>
            <Switch label={item.label} on={settings[item.key]} onChange={(v) => void persist({ [item.key]: v } as Partial<AppSettings>)} />
          </Row>
        ))}
        <Row title="OpenRouter key" desc="Pulls real spend for OpenRouter usage." stack>
          <input
            type="password"
            value={settings.openRouterApiKey}
            onChange={(e) => setSettings({ ...settings, openRouterApiKey: e.target.value })}
            onBlur={blurSave}
            placeholder="sk-or-v1-…"
            className={`${inputCls} font-mono-num`}
          />
        </Row>
        <Row title="Local API" desc="Other tools can post to the notch.">
          <code className="text-[12px] font-mono-num text-zinc-400">127.0.0.1:{settings.serverPort}/notify · /tile</code>
        </Row>
      </Group>

      <Group title="Phone shortcuts">
        <Row title="Allow any terminal command" desc="Keep off to limit the phone to the shortcuts below.">
          <Switch
            label="Arbitrary terminal"
            on={settings.allowArbitraryTerminal}
            onChange={(v) => void persist({ allowArbitraryTerminal: v })}
          />
        </Row>
        {settings.shortcuts.map((sc) => (
          <div key={sc.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] text-zinc-100 truncate">{sc.name}</div>
              <div className="text-[11.5px] font-mono-num text-zinc-500 truncate">
                {sc.kind} · {sc.target}
              </div>
            </div>
            <button
              type="button"
              title="Remove shortcut"
              onClick={() => void persist({ shortcuts: settings.shortcuts.filter((s) => s.id !== sc.id) })}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-white/[0.06] transition-colors"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        ))}
        <div className="px-4 py-3 grid grid-cols-[1fr_110px_1.4fr_auto] gap-2">
          <input
            value={newShortcutName}
            onChange={(e) => setNewShortcutName(e.target.value)}
            placeholder="Name"
            className={inputCls}
          />
          <select
            value={newShortcutKind}
            onChange={(e) => setNewShortcutKind(e.target.value as QuickShortcut['kind'])}
            className={inputCls}
          >
            <option value="app" className="bg-zinc-950">App</option>
            <option value="command" className="bg-zinc-950">Command</option>
            <option value="url" className="bg-zinc-950">URL</option>
          </select>
          <input
            value={newShortcutTarget}
            onChange={(e) => setNewShortcutTarget(e.target.value)}
            placeholder="Path, command or URL"
            className={`${inputCls} font-mono-num`}
          />
          <button type="button" onClick={handleAddShortcut} title="Add shortcut" className={`${primaryBtn} px-3`}>
            <Plus className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
      </Group>

      <Group title="System">
        <Row title="Desktop widget overlay" desc="Clock and stats floating on your wallpaper.">
          <Switch
            label="Overlay"
            on={overlayOn}
            onChange={(v) => {
              setOverlayOn(v);
              void window.bubob?.setWidgetOverlay(v);
            }}
          />
        </Row>
        <Row title="Start with Windows" desc="Launch Bubob quietly when you sign in.">
          <Switch label="Start with Windows" on={settings.autoStart} onChange={(v) => void persist({ autoStart: v })} />
        </Row>
        <Row title={`Quit ${settings.brand.appName}`}>
          <button type="button" onClick={() => window.bubob?.quitApp()} className={ghostBtn}>
            Quit
          </button>
        </Row>
      </Group>
    </div>
  );
};
