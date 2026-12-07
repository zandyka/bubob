import React, { useMemo } from 'react';
import App, { type NotchPreview } from '../App';
import type { HubSnapshot } from '../../shared/types';
import { FALLBACK_SNAPSHOT } from '../shared/fallbackSnapshot';
import { THEMES, themeCssVars } from '../../shared/themes';
import { NotchFace } from '../notch/NotchFace';

/**
 * Design gallery — every notch state side by side with mock data.
 * Run: `electron . --gallery=out.png` (renders offscreen, saves PNG, quits).
 * Lets UI work happen on machines without win-helper or a paired phone.
 */

function mockArt(): string {
  const c = document.createElement('canvas');
  c.width = 120;
  c.height = 120;
  const g = c.getContext('2d');
  if (!g) return '';
  const grad = g.createLinearGradient(0, 0, 120, 120);
  grad.addColorStop(0, '#7c2d12');
  grad.addColorStop(0.55, '#ea580c');
  grad.addColorStop(1, '#fde68a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 120, 120);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.arc(84, 40, 26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(14, 92, 60, 6);
  return c.toDataURL('image/png');
}

function buildMock(): HubSnapshot {
  const now = Date.now();
  const art = mockArt();
  return {
    ...FALLBACK_SNAPSHOT,
    pcName: 'BUBOB-PC',
    connectedPhones: 1,
    coding: { ...FALLBACK_SNAPSHOT.coding, todaySeconds: 3 * 3600 + 42 * 60, streakDays: 6, isCodingNow: true },
    ai: {
      ...FALLBACK_SNAPSHOT.ai,
      antigravityQuota: { ...FALLBACK_SNAPSHOT.ai.antigravityQuota, remainingPercent: 72 },
    },
    media: {
      active: true,
      isSpotify: true,
      sourceApp: 'Spotify',
      title: 'Golden Hour Drive',
      artist: 'Night Tapes',
      album: 'Afterglow',
      status: 'playing',
      positionSec: 84,
      durationSec: 223,
      thumbnailDataUrl: art,
      timestamp: now,
    },
    lyrics: {
      ...FALLBACK_SNAPSHOT.lyrics,
      synced: true,
      activeLineText: 'Windows down, the city hums along',
      nextLineText: 'every light turns gold',
    },
    widgets: {
      ...FALLBACK_SNAPSHOT.widgets,
      weather: {
        city: 'Jakarta',
        tempC: 31,
        feelsLikeC: 35,
        condition: 'Partly cloudy',
        weatherCode: 2,
        humidity: 70,
        windKph: 9,
        aqi: 60,
        aqiLabel: 'Moderate',
        sunrise: '05:30',
        sunset: '17:55',
        moonPhase: 'Waxing',
        updatedAt: now,
      },
    },
    calendarEvents: [
      { id: 'c1', title: 'Design review', startAt: now + 95 * 60_000, endAt: now + 125 * 60_000, source: 'local' },
    ],
    files: [
      { id: 'f1', name: 'invoice-november.pdf', sizeBytes: 182_000, mimeType: 'application/pdf', direction: 'pc_to_phone', localPath: 'C:/x/a.pdf', createdAt: now },
      { id: 'f2', name: 'IMG_2041.jpg', sizeBytes: 2_400_000, mimeType: 'image/jpeg', direction: 'phone_to_pc', localPath: 'C:/x/b.jpg', createdAt: now },
      { id: 'f3', name: 'brief-notes.md', sizeBytes: 4_200, mimeType: 'text/markdown', direction: 'pc_to_phone', localPath: 'C:/x/c.md', createdAt: now },
      { id: 'f4', name: 'release-build.zip', sizeBytes: 48_000_000, mimeType: 'application/zip', direction: 'pc_to_phone', localPath: 'C:/x/d.zip', createdAt: now },
      { id: 'f5', name: 'voice-memo.m4a', sizeBytes: 900_000, mimeType: 'audio/mp4', direction: 'phone_to_pc', localPath: 'C:/x/e.m4a', createdAt: now },
    ],
    monev: { ...FALLBACK_SNAPSHOT.monev, connected: true, submittedToday: false, todayReminderTime: '17:00' },
    agentWorkspaces: ['D:/suidgvius/bubob', 'D:/work/monev-helper'],
    agentFeed: {
      label: 'Claude Code · bubob',
      sessionId: 'x',
      lines: [
        { id: 'f1', kind: 'prompt', text: 'Make the notch AI tab stream run output', at: now },
        { id: 'f2', kind: 'text', text: "I'll add a runner service that spawns the CLI and parses stream-json.", at: now },
        { id: 'f3', kind: 'tool', text: 'Read · desktop/electron/main.ts', at: now },
        { id: 'f4', kind: 'tool', text: 'Edit · desktop/electron/services/agentRunnerService.ts', at: now },
        { id: 'f5', kind: 'tool', text: 'Bash · npm --prefix desktop test', at: now },
        { id: 'f6', kind: 'result', text: '30 tests passed · $0.084', at: now },
      ],
    },
    clipboard: {
      snippets: [],
      items: [
        { id: 'k1', kind: 'text', text: 'npm --prefix desktop run typecheck', pinned: true, createdAt: now - 60_000 },
        { id: 'k2', kind: 'link', text: 'https://github.com/zandyka/bubob', pinned: false, createdAt: now - 4 * 60_000 },
        { id: 'k3', kind: 'text', text: 'Rapat jam 3 dipindah ke ruang Garuda', pinned: false, createdAt: now - 38 * 60_000 },
        { id: 'k4', kind: 'image', text: '', imageDataUrl: art, pinned: false, createdAt: now - 2 * 3600_000 },
      ],
    },
  };
}

const AGENT = {
  id: 'a1',
  agent: 'claude_code' as const,
  label: 'Claude Code',
  project: 'bubob',
  status: 'working' as const,
  latestSummary: 'Refactoring notch shell',
  updatedAt: Date.now(),
};

export function DesignGallery() {
  const mock = useMemo(buildMock, []);
  const quiet: HubSnapshot = { ...mock, media: { ...mock.media, active: false, status: 'stopped' } };

  const frames: Array<{ title: string; h: number; preview: NotchPreview; accent?: string; eye?: string }> = [
    { title: 'Open — AI console', h: 400, preview: { snapshot: quiet, expanded: true, tab: 'ai', hovered: true } },
    { title: 'Open — Home with Monev', h: 360, preview: { snapshot: quiet, expanded: true, tab: 'home', hovered: true } },
    {
      title: 'Sakura palette, round eyes, music',
      h: 90,
      accent: 'sakura',
      preview: { snapshot: { ...mock, appearance: { ...mock.appearance, eyeStyle: 'round' } } },
    },
    {
      title: 'Lagoon palette, pixel eyes, accent eye color',
      h: 90,
      accent: 'lagoon',
      eye: 'accent',
      preview: { snapshot: { ...quiet, appearance: { ...quiet.appearance, eyeStyle: 'pixel' } } },
    },
    {
      title: 'Live activity — Sholat Maghrib telah tiba',
      h: 90,
      preview: {
        snapshot: {
          ...quiet,
          prayer: {
            label: 'Jakarta',
            date: '2026-12-06',
            times: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: Date.now() - 30_000, isha: 0 },
            next: { name: 'isha', at: Date.now() + 75 * 60_000 },
          },
        },
      },
    },
    {
      title: 'Live activity — Monev due',
      h: 90,
      preview: { snapshot: { ...quiet, monev: { ...quiet.monev, todayReminderTime: '00:00' } } },
    },
    { title: 'Idle — Bubob is awake', h: 90, preview: { snapshot: quiet } },
    { title: 'Asleep (auto-retract)', h: 90, preview: { snapshot: quiet, sleeping: true } },
    { title: 'Live activity — music', h: 90, preview: { snapshot: mock } },
    {
      title: 'Live activity — agent working',
      h: 90,
      preview: { snapshot: { ...quiet, agents: [AGENT] } },
    },
    { title: 'HUD — volume', h: 90, preview: { snapshot: mock, hud: { kind: 'volume', value: 64, at: 0 } } },
    {
      title: 'HUD — charging',
      h: 90,
      preview: { snapshot: mock, hud: { kind: 'battery', value: 38, charging: true, at: 0 } },
    },
    {
      title: 'Approval banner',
      h: 120,
      preview: {
        snapshot: {
          ...quiet,
          pendingApprovals: [
            { id: 'p1', agent: 'claude_code', toolName: 'Bash', title: 'Claude Code wants to run a command', detail: 'npm --prefix desktop test', createdAt: 0 },
          ],
        },
      },
    },
    {
      title: 'Banner — file from phone',
      h: 120,
      preview: { snapshot: quiet, banner: { kind: 'file', file: mock.files[1] } },
    },
    { title: 'Open — Home with music', h: 300, preview: { snapshot: mock, expanded: true, tab: 'home', hovered: true } },
    { title: 'Open — Home, quiet', h: 300, preview: { snapshot: quiet, expanded: true, tab: 'home', hovered: true } },
    { title: 'Open — Shelf', h: 320, preview: { snapshot: quiet, expanded: true, tab: 'shelf', hovered: true } },
    { title: 'Open — Clipboard', h: 320, preview: { snapshot: quiet, expanded: true, tab: 'clip', hovered: true } },
    {
      title: 'Island shape, glass material',
      h: 90,
      preview: { snapshot: { ...mock, islandShape: 'island', glassPreset: 'liquid-glass' } },
    },
    {
      title: 'Island open, glass material',
      h: 300,
      preview: { snapshot: { ...mock, islandShape: 'island', glassPreset: 'liquid-glass' }, expanded: true, hovered: true },
    },
  ];

  return (
    <div className="min-h-full p-8" style={{ background: '#0a0a0b' }}>
      <div className="mb-6 font-display text-[22px] font-semibold text-zinc-100">Bubob notch — design gallery</div>
      <ThemeStrip />
      <div className="grid grid-cols-2 gap-6">
        {frames.map((f) => (
          <div key={f.title}>
            <div className="mb-2 text-[12px] text-zinc-500">{f.title}</div>
            <div
              data-accent={f.accent}
              data-eye={f.eye}
              className="relative w-[560px] rounded-xl overflow-hidden ring-1 ring-white/[0.06]"
              style={{
                height: f.h,
                background: 'linear-gradient(160deg, #3f3f46 0%, #27272a 45%, #18181b 100%)',
              }}
            >
              <App preview={f.preview} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Every glass theme as a tiny Control Center: blobs behind frosted panels. */
function ThemeStrip() {
  return (
    <div className="mb-8 grid grid-cols-4 gap-4">
      {THEMES.map((t) => (
        <div
          key={t.id}
          data-accent={t.accent === 'tungsten' ? undefined : t.accent}
          className="theme-backdrop relative h-[200px] rounded-2xl overflow-hidden ring-1 ring-white/[0.08] p-3 flex flex-col gap-2"
          style={themeCssVars(t.id, 'medium') as React.CSSProperties}
        >
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-zinc-100">{t.name}</span>
            <span className="w-2.5 h-2.5 rounded-full bg-orange-400" />
          </div>
          <div className="glass-panel rounded-xl px-3 py-2 flex items-center gap-3">
            <div className="w-[64px] h-[22px] rounded-full bg-black grid place-items-center">
              <NotchFace mood="happy" width={30} lookX={0} lookY={0} eyeStyle="pill" />
            </div>
            <div className="text-[11px] text-zinc-300">Bubob is here</div>
          </div>
          <div className="glass-panel rounded-xl px-3 py-2 flex-1">
            <div className="text-[11px] text-zinc-400">Coding today</div>
            <div className="text-[20px] font-mono-num text-zinc-100">3h 12m</div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-orange-400" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
