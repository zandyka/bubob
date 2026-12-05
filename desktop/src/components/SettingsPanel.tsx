import React, { useEffect, useState } from 'react';
import { Check, ImagePlus, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import type {
  AppSettings,
  GlassPreset,
  IslandShape,
  MediaProgressStyle,
  QuickShortcut,
  VisionProvider,
  VisualizerStyle,
} from '../../shared/types';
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

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ onSaved }) => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [claudeHookInstalled, setClaudeHookInstalled] = useState(false);
  const [newShortcutName, setNewShortcutName] = useState('');
  const [newShortcutTarget, setNewShortcutTarget] = useState('');
  const [newShortcutKind, setNewShortcutKind] = useState<QuickShortcut['kind']>('command');

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
    void window.bubob?.getClaudeHookInstalled().then(setClaudeHookInstalled);
  }, []);

  const persist = async (next: AppSettings) => {
    setSettings(next);
    if (!window.bubob) return;
    const updated = await window.bubob.updateSettings(next);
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
      void persist({
        ...settings,
        useMascot: false,
        brand: { ...settings.brand, customLogoUrl: dataUrl },
      });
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
    void persist({ ...settings, shortcuts: [...settings.shortcuts, item] });
  };

  const handleToggleClaudeHook = async () => {
    if (!window.bubob) return;
    const res = await window.bubob.setClaudeHookInstalled(!claudeHookInstalled);
    setClaudeHookInstalled(res.installed);
  };

  if (!settings) {
    return <div className="py-8 text-center text-xs text-zinc-500">Loading settings...</div>;
  }

  return (
    <div className="divide-y divide-white/8 text-xs">
      {/* Notch Shape & Glassmorph Surface */}
      <div className="py-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-medium text-zinc-300">Notch & glass surface</span>
          {savedFlash && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-mono-num">
              <Check className="w-3 h-3" /> saved
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-[11px] text-zinc-400 mb-1">Shell shape</div>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 p-0.5">
              {(['notch', 'island'] as IslandShape[]).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() => void persist({ ...settings, islandShape: shape })}
                  className={`py-1 rounded-md capitalize transition-colors ${
                    settings.islandShape === shape
                      ? 'bg-zinc-100 text-zinc-950 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {shape}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-zinc-400 mb-1">Glass material</div>
            <select
              value={settings.glassPreset}
              onChange={(e) => void persist({ ...settings, glassPreset: e.target.value as GlassPreset })}
              className="w-full glass-input rounded-lg px-2 py-1 text-xs"
            >
              <option value="liquid-glass" className="bg-zinc-950">Liquid Glass</option>
              <option value="acrylic" className="bg-zinc-950">Frosted Acrylic</option>
              <option value="obsidian" className="bg-zinc-950">Smoked Obsidian</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-[11px] text-zinc-400 mb-1">Progress bar style</div>
            <select
              value={settings.mediaProgressStyle}
              onChange={(e) =>
                void persist({ ...settings, mediaProgressStyle: e.target.value as MediaProgressStyle })
              }
              className="w-full glass-input rounded-lg px-2 py-1 text-xs"
            >
              <option value="sleek" className="bg-zinc-950">Sleek</option>
              <option value="segmented" className="bg-zinc-950">Segmented</option>
              <option value="waveform" className="bg-zinc-950">Waveform</option>
              <option value="pixel" className="bg-zinc-950">Pixel</option>
              <option value="minimal" className="bg-zinc-950">Minimal</option>
            </select>
          </div>

          <div>
            <div className="text-[11px] text-zinc-400 mb-1">Visualizer style</div>
            <select
              value={settings.visualizerStyle}
              onChange={(e) =>
                void persist({ ...settings, visualizerStyle: e.target.value as VisualizerStyle })
              }
              className="w-full glass-input rounded-lg px-2 py-1 text-xs"
            >
              <option value="rounded" className="bg-zinc-950">Rounded</option>
              <option value="pixel" className="bg-zinc-950">Pixel</option>
              <option value="wave" className="bg-zinc-950">Wave</option>
            </select>
          </div>
        </div>

        {[
          { key: 'autoRetract' as const, title: 'Auto-retract to top edge', desc: 'Shrinks cleanly when idle' },
          { key: 'hiddenUntilHover' as const, title: 'Hidden until hover', desc: 'Invisible bezel strip until pointer dwells' },
          { key: 'albumTint' as const, title: 'Album-color glass tint', desc: 'Subtle color wash from active track cover' },
          { key: 'showLyrics' as const, title: 'Synced lyrics (LRCLIB)', desc: 'Live timestamped lyrics under now playing' },
          { key: 'gameStripEnabled' as const, title: 'Game Strip over fullscreen', desc: 'Compact CPU/RAM/Net HUD over borderless games' },
          { key: 'useMascot' as const, title: 'Interactive Bubob avatar', desc: 'TwoCode-style moods & poke reactions' },
          { key: 'completionSound' as const, title: 'AI completion chime', desc: 'Soft audio cue when an agent finishes' },
          { key: 'autoStart' as const, title: 'Start with Windows', desc: 'Auto-launch silently at boot' },
        ].map((row) => (
          <label key={row.key} className="flex items-center justify-between cursor-pointer gap-3">
            <div>
              <div className="text-zinc-200">{row.title}</div>
              <div className="text-[11px] text-zinc-500">{row.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={settings[row.key]}
              onChange={(e) => void persist({ ...settings, [row.key]: e.target.checked })}
              className="accent-orange-500 w-3.5 h-3.5"
            />
          </label>
        ))}

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-zinc-300">Hover dwell delay</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={500}
              step={40}
              value={settings.dwellHoverMs}
              onChange={(e) => void persist({ ...settings, dwellHoverMs: Number(e.target.value) })}
              className="w-24 accent-orange-500"
            />
            <span className="font-mono-num text-[11px] text-zinc-400 w-10 text-right">
              {settings.dwellHoverMs}ms
            </span>
          </div>
        </div>
      </div>

      {/* Identity & Avatar */}
      <div className="py-3 space-y-2.5">
        <div className="font-medium text-zinc-300">Identity & logo</div>
        <div className="flex items-center gap-3">
          <BubobAvatar
            mood="happy"
            size={34}
            active
            useMascot={settings.useMascot}
            customLogoUrl={settings.brand.customLogoUrl}
          />
          <div className="flex-1 space-y-1.5">
            <input
              value={settings.brand.appName}
              onChange={(e) =>
                setSettings({ ...settings, brand: { ...settings.brand, appName: e.target.value } })
              }
              onBlur={() => void persist(settings)}
              placeholder="Widget name"
              className="w-full glass-input rounded-lg px-2.5 py-1 text-xs"
            />
            <div className="flex items-center gap-1.5">
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[11px] text-zinc-200">
                <ImagePlus className="w-3 h-3" strokeWidth={1.6} />
                <span>Upload logo</span>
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
                  onClick={() =>
                    void persist({ ...settings, brand: { ...settings.brand, customLogoUrl: null } })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-400"
                >
                  <X className="w-3 h-3" /> Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Calendar ICS & Weather City */}
      <div className="py-3 space-y-2">
        <div className="font-medium text-zinc-300">Calendar ICS & Weather</div>
        <input
          value={settings.weatherCity}
          onChange={(e) => setSettings({ ...settings, weatherCity: e.target.value })}
          onBlur={() => void persist(settings)}
          placeholder="Weather city (e.g. Jakarta)"
          className="w-full glass-input rounded-lg px-2.5 py-1 text-xs"
        />
        <input
          value={settings.calendarIcsUrl}
          onChange={(e) => setSettings({ ...settings, calendarIcsUrl: e.target.value })}
          onBlur={() => void persist(settings)}
          placeholder="Optional public .ics calendar URL"
          className="w-full glass-input rounded-lg px-2.5 py-1 text-xs font-mono-num"
        />
      </div>

      {/* Ask Screen Vision AI */}
      <div className="py-3 space-y-2">
        <div className="font-medium text-zinc-300">Ask Bubob Vision AI (Alt+Shift+B)</div>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={settings.visionProvider}
            onChange={(e) => {
              const p = e.target.value as VisionProvider;
              void persist({ ...settings, visionProvider: p, visionModel: DEFAULT_MODEL_BY_PROVIDER[p] });
            }}
            className="glass-input rounded-lg px-2 py-1 text-xs"
          >
            <option value="gemini" className="bg-zinc-950">Google Gemini</option>
            <option value="openrouter" className="bg-zinc-950">OpenRouter</option>
            <option value="openai" className="bg-zinc-950">OpenAI</option>
            <option value="anthropic" className="bg-zinc-950">Anthropic</option>
          </select>
          <input
            value={settings.visionModel}
            onChange={(e) => setSettings({ ...settings, visionModel: e.target.value })}
            onBlur={() => void persist(settings)}
            placeholder="Model"
            className="glass-input rounded-lg px-2 py-1 text-xs font-mono-num"
          />
        </div>
        <input
          type="password"
          value={settings.visionApiKey}
          onChange={(e) => setSettings({ ...settings, visionApiKey: e.target.value })}
          onBlur={() => void persist(settings)}
          placeholder="Vision API key"
          className="w-full glass-input rounded-lg px-2.5 py-1 text-xs font-mono-num"
        />
      </div>

      {/* In-Island Claude Code Approvals + Loopback API info */}
      <div className="py-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-medium text-zinc-300">AI Approvals & Local API</span>
          <span className="text-[10px] font-mono-num text-zinc-500">
            {claudeHookInstalled ? 'hook active' : 'not installed'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleToggleClaudeHook()}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              claudeHookInstalled
                ? 'border border-red-400/35 bg-red-500/15 text-red-200'
                : 'bg-zinc-100 hover:bg-white text-zinc-950'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{claudeHookInstalled ? 'Remove Claude hook' : 'Install Claude hook'}</span>
          </button>
          <button
            type="button"
            onClick={() => void window.bubob?.simulateApproval()}
            className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] text-zinc-200"
          >
            Test
          </button>
        </div>
        <div className="rounded-lg bg-black/30 border border-white/8 px-2.5 py-1.5 text-[10px] font-mono-num text-zinc-400">
          Loopback API: http://127.0.0.1:{settings.serverPort}/notify · /tile
        </div>
      </div>

      {/* AI Log Parsers */}
      <div className="py-3 space-y-2">
        <div className="font-medium text-zinc-300">AI token sources</div>
        {[
          { key: 'enableAntigravityParser' as const, label: 'Antigravity transcripts (est.)' },
          { key: 'enableGeminiCliParser' as const, label: 'Gemini CLI sessions' },
          { key: 'enableClaudeCodeParser' as const, label: 'Claude Code logs' },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between cursor-pointer py-0.5">
            <span className="text-zinc-300">{item.label}</span>
            <input
              type="checkbox"
              checked={settings[item.key]}
              onChange={(e) => void persist({ ...settings, [item.key]: e.target.checked })}
              className="accent-orange-500 w-3.5 h-3.5"
            />
          </label>
        ))}
        <input
          type="password"
          value={settings.openRouterApiKey}
          onChange={(e) => setSettings({ ...settings, openRouterApiKey: e.target.value })}
          onBlur={() => void persist(settings)}
          placeholder="OpenRouter API key (sk-or-v1-...)"
          className="w-full glass-input rounded-lg px-2.5 py-1 text-xs font-mono-num"
        />
      </div>

      {/* Shortcuts & Remote Shell */}
      <div className="py-3 space-y-2">
        <div className="font-medium text-zinc-300">Shortcuts & remote shell</div>
        <label className="flex items-center justify-between cursor-pointer py-0.5 gap-3">
          <div>
            <div className="text-zinc-200">Allow arbitrary terminal commands</div>
            <div className="text-[11px] text-zinc-500">Keep off to restrict phone to shortcuts below</div>
          </div>
          <input
            type="checkbox"
            checked={settings.allowArbitraryTerminal}
            onChange={(e) => void persist({ ...settings, allowArbitraryTerminal: e.target.checked })}
            className="accent-orange-500 w-3.5 h-3.5"
          />
        </label>

        <div className="space-y-1 max-h-24 overflow-y-auto island-scroll pt-1">
          {settings.shortcuts.map((sc) => (
            <div
              key={sc.id}
              className="flex items-center justify-between rounded-lg bg-black/25 border border-white/8 px-2 py-1"
            >
              <span className="text-zinc-200 truncate">
                {sc.name} <span className="text-zinc-500 font-mono-num">· {sc.kind}</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  void persist({
                    ...settings,
                    shortcuts: settings.shortcuts.filter((s) => s.id !== sc.id),
                  })
                }
                className="p-0.5 text-zinc-500 hover:text-red-400"
              >
                <Trash2 className="w-3 h-3" strokeWidth={1.6} />
              </button>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-12 gap-1 pt-1">
          <input
            value={newShortcutName}
            onChange={(e) => setNewShortcutName(e.target.value)}
            placeholder="Name"
            className="col-span-4 glass-input rounded-lg px-2 py-1 text-[11px]"
          />
          <select
            value={newShortcutKind}
            onChange={(e) => setNewShortcutKind(e.target.value as QuickShortcut['kind'])}
            className="col-span-3 glass-input rounded-lg px-1 py-1 text-[11px]"
          >
            <option value="app" className="bg-zinc-950">App</option>
            <option value="command" className="bg-zinc-950">Cmd</option>
            <option value="url" className="bg-zinc-950">URL</option>
          </select>
          <input
            value={newShortcutTarget}
            onChange={(e) => setNewShortcutTarget(e.target.value)}
            placeholder="Path / cmd"
            className="col-span-4 glass-input rounded-lg px-2 py-1 text-[11px]"
          />
          <button
            type="button"
            onClick={handleAddShortcut}
            className="col-span-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center"
            title="Add shortcut"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
};
