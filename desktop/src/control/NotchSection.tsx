import React, { useEffect, useRef, useState } from 'react';
import type {
  Appearance,
  AppSettings,
  EyeColor,
  EyeStyle,
  GlassPreset,
  GlassStrength,
  NotchScale,
  StandbyClockStyle,
  IslandShape,
  MediaProgressStyle,
  NotchModules,
  VisualizerStyle,
} from '../../shared/types';
import type { FaceMood } from '../notch/activity';
import { isMusicMood } from '../../shared/musicGenre';
import { NotchFace } from '../notch/NotchFace';
import { PALETTES } from '../shared/appearance';
import { THEMES, withAlpha } from '../../shared/themes';
import { Group, Row, Segmented, Switch, ghostBtn } from './ui';

const MOODS: Array<{ mood: FaceMood; label: string }> = [
  { mood: 'neutral', label: 'Calm' },
  { mood: 'happy', label: 'Happy' },
  { mood: 'focused', label: 'Focused' },
  { mood: 'curious', label: 'Curious' },
  { mood: 'music_pop', label: 'Pop' },
  { mood: 'music_rock', label: 'Rock' },
  { mood: 'music_edm', label: 'EDM' },
  { mood: 'music_hiphop', label: 'Hip-Hop' },
  { mood: 'music_chill', label: 'Chill' },
  { mood: 'music_sad', label: 'Sad' },
  { mood: 'music_party', label: 'Party' },
  { mood: 'in_love', label: 'Love' },
  { mood: 'sleepy', label: 'Asleep' },
  { mood: 'dizzy', label: 'Dizzy' },
];

const MODULE_ROWS: Array<{ key: keyof NotchModules; title: string; desc: string }> = [
  { key: 'hoverToExpand', title: 'Open on hover', desc: 'Rest the pointer on Bubob to open the card.' },
  { key: 'liveActivities', title: 'Live activities', desc: 'Music, agents, timers and calls ride beside the eyes.' },
  { key: 'eyesFollowCursor', title: 'Eyes follow the pointer', desc: 'Bubob glances wherever your cursor goes.' },
  { key: 'upcomingEvents', title: 'Upcoming heads-up', desc: 'Calendar events and reminders 10 minutes ahead.' },
  { key: 'shelf', title: 'File shelf', desc: 'Drop files on the notch, drag them back out anywhere.' },
  { key: 'clipboard', title: 'Clipboard strip', desc: 'Last few copies, one click to paste again.' },
  { key: 'aiConsole', title: 'AI console', desc: 'Watch agents work and send them prompts from the notch.' },
  { key: 'monev', title: 'Monev', desc: 'Report status, one-tap AI fill and an evening nudge.' },
  { key: 'liveEqualizer', title: 'Live music bars', desc: 'The little equalizer dances to the real sound (only while music plays).' },
  { key: 'glances', title: 'Glances', desc: 'Coding time, Antigravity quota and focus timer on the card.' },
];

const HUD_ROWS: Array<{ key: keyof NotchModules; title: string }> = [
  { key: 'hudVolume', title: 'Volume' },
  { key: 'hudBrightness', title: 'Brightness' },
  { key: 'hudBattery', title: 'Battery & charging' },
  { key: 'hudMic', title: 'Microphone mute' },
  { key: 'hudCapsLock', title: 'Caps Lock' },
];

export function NotchSection() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [previewMood, setPreviewMood] = useState<FaceMood>('neutral');
  const [look, setLook] = useState({ x: 0, y: 0 });
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
  }, []);

  const patch = async (partial: Partial<AppSettings>) => {
    if (!settings) return;
    setSettings({ ...settings, ...partial });
    const saved = await window.bubob?.updateSettings(partial);
    if (saved) setSettings(saved);
  };

  const setAppearance = (partial: Partial<Appearance>) => {
    if (!settings) return;
    void patch({ appearance: { ...settings.appearance, ...partial } });
  };

  const setModule = (key: keyof NotchModules, on: boolean) => {
    if (!settings) return;
    void patch({ notchModules: { ...settings.notchModules, [key]: on } });
  };

  if (!settings) return <div className="py-16 text-center text-[13px] text-zinc-500">Loading…</div>;

  const isNotch = settings.islandShape === 'notch';
  const shellBg =
    settings.glassPreset === 'obsidian' ? '#000' : settings.glassPreset === 'acrylic' ? '#131316' : '#0c0c0e';

  return (
    <div className="space-y-8">
      {/* Live preview */}
      <div
        ref={previewRef}
        onMouseMove={(e) => {
          const r = previewRef.current?.getBoundingClientRect();
          if (!r) return;
          setLook({
            x: Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2))),
            y: Math.max(-1, Math.min(1, (e.clientY - r.top - 30) / 140)),
          });
        }}
        onMouseLeave={() => setLook({ x: 0, y: 0 })}
        className="theme-backdrop relative h-[188px] rounded-3xl overflow-hidden ring-1 ring-inset ring-white/[0.08]"
      >
        <div className={`absolute left-1/2 -translate-x-1/2 flex items-start ${isNotch ? 'top-0' : 'top-3'}`}>
          {isNotch && (
            <svg width="12" height="12" viewBox="0 0 12 12" className="-mr-px">
              <path d="M0 0 H12 V12 A12 12 0 0 0 0 0 Z" fill={shellBg} />
            </svg>
          )}
          <div
            className={`notch-${settings.glassPreset} w-[184px] h-[32px] flex items-center justify-center`}
            style={{ borderRadius: isNotch ? '0 0 16px 16px' : '16px' }}
          >
            {settings.useMascot ? (
              <NotchFace
                mood={previewMood}
                width={40}
                lookX={look.x}
                lookY={look.y}
                eyeStyle={settings.appearance.eyeStyle}
                bobbing={isMusicMood(previewMood)}
              />
            ) : (
              <span className="text-[11px] text-zinc-500">Custom logo</span>
            )}
          </div>
          {isNotch && (
            <svg width="12" height="12" viewBox="0 0 12 12" className="-ml-px">
              <path d="M12 0 H0 V12 A12 12 0 0 1 12 0 Z" fill={shellBg} />
            </svg>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-4 flex justify-center">
          <div className="inline-flex flex-wrap justify-center gap-1 rounded-full bg-black/45 ring-1 ring-inset ring-white/[0.07] p-1">
            {MOODS.map((m) => (
              <button
                key={m.mood}
                type="button"
                onClick={() => setPreviewMood(m.mood)}
                className={`h-7 px-3 rounded-full text-[12px] transition-colors duration-150 ${
                  previewMood === m.mood ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Group title="Theme" aside={<span className="text-[12px] text-zinc-600">Your phone can match it too.</span>}>
        <div className="px-4 py-4">
          <div className="grid grid-cols-4 gap-2.5">
            {THEMES.map((t) => {
              const active = (settings.appearance.theme ?? 'obsidian') === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAppearance({ theme: t.id, accent: t.accent })}
                  className={`group relative h-[86px] rounded-2xl overflow-hidden text-left transition-transform duration-200 active:scale-[0.97] ${
                    active ? 'ring-2 ring-orange-400' : 'ring-1 ring-inset ring-white/[0.08] hover:ring-white/20'
                  }`}
                  style={{
                    background: `radial-gradient(70% 80% at 10% 0%, ${withAlpha(t.blobs[0], 0.55)}, transparent 70%), radial-gradient(60% 70% at 100% 40%, ${withAlpha(t.blobs[1], 0.45)}, transparent 70%), radial-gradient(70% 60% at 40% 120%, ${withAlpha(t.blobs[2], 0.4)}, transparent 72%), ${t.bg}`,
                  }}
                >
                  <span
                    className="absolute left-2 right-2 bottom-2 h-[30px] rounded-xl flex items-center gap-1.5 px-2"
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
                      backdropFilter: 'blur(10px)',
                    }}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ background: t.swatch[0] }} />
                    <span className="text-[11.5px] font-medium text-zinc-100">{t.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <Row title="Glass" desc="How strongly the theme glows through the frosted panels.">
          <Segmented<GlassStrength>
            value={settings.appearance.glassStrength ?? 'medium'}
            onChange={(v) => setAppearance({ glassStrength: v })}
            options={[
              { value: 'subtle', label: 'Subtle' },
              { value: 'medium', label: 'Medium' },
              { value: 'vivid', label: 'Vivid' },
            ]}
          />
        </Row>
      </Group>

      <Group title="Make it yours">
        <div className="px-4 py-4">
          <div className="text-[13px] text-zinc-100">Accent color</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">Picking a theme sets this for you; mix and match if you like.</div>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {PALETTES.map((p) => {
              const active = settings.appearance.accent === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.name}
                  onClick={() => setAppearance({ accent: p.id })}
                  className={`group flex flex-col items-center gap-1.5 w-[60px] py-2 rounded-2xl transition-colors duration-150 ${
                    active ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full transition-transform duration-200 ${active ? 'scale-110' : 'group-hover:scale-105'}`}
                    style={{
                      background: `radial-gradient(circle at 32% 30%, ${p.soft} 0%, ${p.main} 62%)`,
                      boxShadow: active ? `0 0 0 2px #0b0b0d, 0 0 0 4px ${p.main}` : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                    }}
                  />
                  <span className={`text-[11.5px] ${active ? 'text-zinc-100' : 'text-zinc-500'}`}>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
        <Row title="Eye color">
          <Segmented<EyeColor>
            value={settings.appearance.eyeColor}
            onChange={(v) => setAppearance({ eyeColor: v })}
            options={[
              { value: 'snow', label: 'Snow' },
              { value: 'cream', label: 'Cream' },
              { value: 'accent', label: 'Match color' },
            ]}
          />
        </Row>
        <Row title="Eye shape">
          <Segmented<EyeStyle>
            value={settings.appearance.eyeStyle}
            onChange={(v) => setAppearance({ eyeStyle: v })}
            options={[
              { value: 'pill', label: 'Pill' },
              { value: 'round', label: 'Round' },
              { value: 'pixel', label: 'Pixel' },
            ]}
          />
        </Row>
        <Row title="Notch size">
          <Segmented<NotchScale>
            value={settings.appearance.notchScale}
            onChange={(v) => setAppearance({ notchScale: v })}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'regular', label: 'Regular' },
              { value: 'roomy', label: 'Roomy' },
            ]}
          />
        </Row>
        <Row title="Personality" desc="When idle, Bubob looks around, yawns and winks now and then.">
          <Switch
            label="Personality"
            on={settings.appearance.personality}
            onChange={(v) => setAppearance({ personality: v })}
          />
        </Row>
      </Group>

      <Group title="Standby screen" aside={
        <button type="button" className="text-[12px] text-zinc-400 hover:text-zinc-100" onClick={() => void window.bubob?.setStandbyMode(true)}>
          Preview (Esc to close)
        </button>
      }>
        <Row title="Clock">
          <Segmented<StandbyClockStyle>
            value={settings.appearance.standbyClock}
            onChange={(v) => setAppearance({ standbyClock: v })}
            options={[
              { value: 'serif', label: 'Serif' },
              { value: 'stack', label: 'Stacked' },
              { value: 'analog', label: 'Analog' },
            ]}
          />
        </Row>
        <Row title="Night mode" desc="Dims and warms the screen from 22:00 to 06:00; Bubob falls asleep.">
          <Switch
            label="Night dim"
            on={settings.appearance.standbyNightDim}
            onChange={(v) => setAppearance({ standbyNightDim: v })}
          />
        </Row>
        <Row
          title="Auto-Standby lock display"
          desc="Automatically opens Bubob's full-screen lock display when idle (Windows blocks overlays on Win+L LogonUI)."
        >
          <Segmented<string>
            value={String(settings.autoStandbyIdleMinutes ?? 0)}
            onChange={(v) => void patch({ autoStandbyIdleMinutes: Number(v) })}
            options={[
              { value: '0', label: 'Off' },
              { value: '2', label: '2m' },
              { value: '5', label: '5m' },
              { value: '10', label: '10m' },
            ]}
          />
        </Row>
        <Row title="Burn-in protection" desc="Shifts everything a few pixels every minute.">
          <Switch
            label="Pixel shift"
            on={settings.appearance.standbyPixelShift}
            onChange={(v) => setAppearance({ standbyPixelShift: v })}
          />
        </Row>
      </Group>

      <Group title="Shape and material">
        <Row title="Shape" desc="Hang from the top edge like a notch, or float as an island.">
          <Segmented<IslandShape>
            value={settings.islandShape}
            onChange={(v) => void patch({ islandShape: v })}
            options={[
              { value: 'notch', label: 'Notch' },
              { value: 'island', label: 'Island' },
            ]}
          />
        </Row>
        <Row title="Material" desc="Obsidian blends into the bezel. Glass adds a soft rim.">
          <Segmented<GlassPreset>
            value={settings.glassPreset}
            onChange={(v) => void patch({ glassPreset: v })}
            options={[
              { value: 'obsidian', label: 'Obsidian' },
              { value: 'liquid-glass', label: 'Glass' },
              { value: 'acrylic', label: 'Acrylic' },
            ]}
          />
        </Row>
        <Row title="Bubob's face" desc="Off shows your uploaded logo instead of the eyes.">
          <Switch label="Bubob face" on={settings.useMascot} onChange={(v) => void patch({ useMascot: v })} />
        </Row>
      </Group>

      <Group title="Behavior">
        <Row title="Fall asleep when idle" desc="Shrinks to a sleepy sliver after a few quiet seconds.">
          <Switch label="Auto retract" on={settings.autoRetract} onChange={(v) => void patch({ autoRetract: v })} />
        </Row>
        <Row title="Hide completely while asleep" desc="Only a faint line stays until you hover.">
          <Switch
            label="Hidden until hover"
            on={settings.hiddenUntilHover}
            onChange={(v) => void patch({ hiddenUntilHover: v })}
          />
        </Row>
        <Row title="Hover delay" desc="How long the pointer rests before the card opens.">
          <input
            type="range"
            min={0}
            max={600}
            step={20}
            value={settings.dwellHoverMs}
            onChange={(e) => void patch({ dwellHoverMs: Number(e.target.value) })}
            className="w-36 accent-orange-500"
          />
          <span className="w-14 text-right font-mono-num text-[12px] text-zinc-400">{settings.dwellHoverMs + 140}ms</span>
        </Row>
        <Row title="Stay above other windows">
          <Switch
            label="Always on top"
            on={settings.alwaysOnTop}
            onChange={(v) => {
              setSettings({ ...settings, alwaysOnTop: v });
              void window.bubob?.setAlwaysOnTop(v);
            }}
          />
        </Row>
        <Row title="Game strip" desc="Tiny CPU / RAM / network strip over fullscreen games.">
          <Switch
            label="Game strip"
            on={settings.gameStripEnabled}
            onChange={(v) => void patch({ gameStripEnabled: v })}
          />
        </Row>
        <Row title="Position">
          <button type="button" className={ghostBtn} onClick={() => void window.bubob?.snapToTopCenter()}>
            Snap to top center
          </button>
        </Row>
      </Group>

      <Group title="Modules" aside={<span className="text-[12px] text-zinc-600">Turn off anything you don't need.</span>}>
        {MODULE_ROWS.map((row) => (
          <Row key={row.key} title={row.title} desc={row.desc}>
            <Switch label={row.title} on={settings.notchModules[row.key]} onChange={(v) => setModule(row.key, v)} />
          </Row>
        ))}
      </Group>

      <Group title="Heads-up displays">
        <div className="px-4 py-3 grid grid-cols-2 gap-x-8 gap-y-3">
          {HUD_ROWS.map((row) => (
            <label key={row.key} className="flex items-center justify-between gap-4 text-[13px] text-zinc-100">
              {row.title}
              <Switch label={`${row.title} HUD`} on={settings.notchModules[row.key]} onChange={(v) => setModule(row.key, v)} />
            </label>
          ))}
        </div>
      </Group>

      <Group title="Music">
        <Row title="Synced lyrics" desc="Live line under the track, from LRCLIB.">
          <Switch label="Lyrics" on={settings.showLyrics} onChange={(v) => void patch({ showLyrics: v })} />
        </Row>
        <Row title="Album-color ambience" desc="A soft blur of the cover inside the open card.">
          <Switch label="Album tint" on={settings.albumTint} onChange={(v) => void patch({ albumTint: v })} />
        </Row>
        <Row title="Progress style" desc="Used by the media card in Overview.">
          <select
            value={settings.mediaProgressStyle}
            onChange={(e) => void patch({ mediaProgressStyle: e.target.value as MediaProgressStyle })}
            className="h-8 rounded-full bg-black/40 ring-1 ring-inset ring-white/[0.08] px-3 text-[12px] text-zinc-200 outline-none"
          >
            {(['sleek', 'segmented', 'waveform', 'pixel', 'minimal'] as const).map((s) => (
              <option key={s} value={s} className="bg-zinc-950 capitalize">
                {s}
              </option>
            ))}
          </select>
        </Row>
        <Row title="Visualizer">
          <select
            value={settings.visualizerStyle}
            onChange={(e) => void patch({ visualizerStyle: e.target.value as VisualizerStyle })}
            className="h-8 rounded-full bg-black/40 ring-1 ring-inset ring-white/[0.08] px-3 text-[12px] text-zinc-200 outline-none"
          >
            {(['rounded', 'pixel', 'wave'] as const).map((s) => (
              <option key={s} value={s} className="bg-zinc-950 capitalize">
                {s}
              </option>
            ))}
          </select>
        </Row>
        <Row title="Completion chime" desc="A soft sound when an AI agent finishes.">
          <Switch label="Chime" on={settings.completionSound} onChange={(v) => void patch({ completionSound: v })} />
        </Row>
      </Group>
    </div>
  );
}
