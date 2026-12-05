import React, { useMemo } from 'react';
import type { HubSnapshot, NotificationItem, StandbyClockStyle } from '../../shared/types';
import { FALLBACK_SNAPSHOT } from '../shared/fallbackSnapshot';
import { StandbyLockScreenApp, type StandbyPreviewOptions } from '../components/StandbyLockScreenApp';

/**
 * `#standby-gallery` — every standby page and state as stacked 1600x900 frames with mock data.
 * Render offscreen: `electron . --gallery=out.png --gallery-page=standby-gallery --gallery-size=1600x900`.
 */

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, type = 'image/jpeg'): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return '';
  paint(g);
  return c.toDataURL(type, 0.86);
}

function albumArt(): string {
  return canvas(480, 480, (g) => {
    const grad = g.createLinearGradient(0, 0, 480, 480);
    grad.addColorStop(0, '#431407');
    grad.addColorStop(0.5, '#c2410c');
    grad.addColorStop(1, '#fcd34d');
    g.fillStyle = grad;
    g.fillRect(0, 0, 480, 480);
    g.fillStyle = 'rgba(255,237,213,0.9)';
    g.beginPath();
    g.arc(320, 170, 92, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(28,10,4,0.82)';
    g.beginPath();
    g.moveTo(0, 360);
    g.bezierCurveTo(120, 300, 220, 400, 330, 330);
    g.bezierCurveTo(400, 290, 450, 320, 480, 300);
    g.lineTo(480, 480);
    g.lineTo(0, 480);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '600 30px Georgia';
    g.fillText('Afterglow', 36, 440);
  });
}

function landscape(sky: [string, string, string], sun: string, hills: string[]): string {
  return canvas(1600, 900, (g) => {
    const s = g.createLinearGradient(0, 0, 0, 900);
    s.addColorStop(0, sky[0]);
    s.addColorStop(0.55, sky[1]);
    s.addColorStop(1, sky[2]);
    g.fillStyle = s;
    g.fillRect(0, 0, 1600, 900);
    const glow = g.createRadialGradient(1050, 470, 10, 1050, 470, 420);
    glow.addColorStop(0, sun);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 1600, 900);
    hills.forEach((color, i) => {
      g.fillStyle = color;
      g.beginPath();
      const base = 560 + i * 95;
      g.moveTo(0, base);
      for (let x = 0; x <= 1600; x += 40) {
        g.lineTo(x, base - Math.sin((x + i * 300) / (260 - i * 40)) * (60 - i * 12) - Math.cos(x / 97) * 14);
      }
      g.lineTo(1600, 900);
      g.lineTo(0, 900);
      g.fill();
    });
  });
}

function at(base: Date, h: number, m: number): number {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

function buildMock(clock: Date): HubSnapshot {
  const t = clock.getTime();
  const art = albumArt();
  const lyricLines = [
    'Streetlights waking one by one',
    'we left the radio on',
    'Windows down, the city hums along',
    'every light turns gold',
    'Hold the wheel and let it go',
    "we don't need to know the road",
    'Golden hour, take it slow',
    'all the way back home',
    'Humming low beneath the sky',
    'nothing left to prove tonight',
  ];
  return {
    ...FALLBACK_SNAPSHOT,
    pcName: 'BUBOB-PC',
    connectedPhones: 1,
    telemetry: {
      ...FALLBACK_SNAPSHOT.telemetry,
      cpuPercent: 14,
      ramUsedGb: 9.4,
      ramTotalGb: 16,
      batteryPercent: 82,
      isCharging: true,
    },
    coding: {
      ...FALLBACK_SNAPSHOT.coding,
      todaySeconds: 3 * 3600 + 42 * 60,
      weekSeconds: 19 * 3600 + 10 * 60,
      streakDays: 6,
      isCodingNow: true,
      activeProject: 'bubob',
      last7Days: [5.2, 3.1, 6.4, 4.0, 2.2, 5.8, 3.7].map((h, i) => ({
        date: `2026-11-${29 + i}`,
        label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i],
        seconds: h * 3600,
      })),
    },
    ai: {
      ...FALLBACK_SNAPSHOT.ai,
      antigravityQuota: {
        ...FALLBACK_SNAPSHOT.ai.antigravityQuota,
        remainingPercent: 72,
        remainingTokens: 1_440_000,
        resetAt: t + 2 * 3600_000 + 10 * 60_000,
        activeModel: 'Gemini 3 Pro',
      },
    },
    agents: [
      {
        id: 'a1',
        agent: 'claude_code',
        label: 'Claude Code',
        project: 'bubob',
        status: 'working',
        latestSummary: 'Polishing the standby pages',
        updatedAt: t,
      },
      {
        id: 'a2',
        agent: 'antigravity',
        label: 'Antigravity',
        project: 'monev',
        status: 'completed',
        latestSummary: 'Daily report drafted',
        updatedAt: t - 600_000,
      },
      { id: 'a3', agent: 'codex', label: 'Codex', project: 'api', status: 'idle', latestSummary: '', updatedAt: t - 3600_000 },
    ],
    pomodoro: {
      ...FALLBACK_SNAPSHOT.pomodoro,
      phase: 'focus',
      running: true,
      remainingSec: 14 * 60 + 32,
      totalSec: 25 * 60,
      completedFocusCycles: 2,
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
      timestamp: Date.now(),
    },
    lyrics: {
      trackKey: 'night-tapes-golden-hour',
      synced: true,
      lines: lyricLines.map((text, i) => ({ timeSec: 60 + i * 8, text })),
      plainLyrics: '',
      activeLineIndex: 3,
      activeLineText: lyricLines[3],
      nextLineText: lyricLines[4],
      source: 'lrclib',
    },
    widgets: {
      ...FALLBACK_SNAPSHOT.widgets,
      weather: {
        city: 'Jakarta',
        tempC: 29,
        feelsLikeC: 33,
        condition: 'Partly cloudy',
        weatherCode: 2,
        humidity: 74,
        windKph: 9,
        aqi: 58,
        aqiLabel: 'Moderate',
        sunrise: '05:31',
        sunset: '17:56',
        moonPhase: 'Waxing',
        updatedAt: t,
      },
      worldClocks: [
        { id: 'w1', label: 'London', timeZone: 'Europe/London' },
        { id: 'w2', label: 'Tokyo', timeZone: 'Asia/Tokyo' },
        { id: 'w3', label: 'San Francisco', timeZone: 'America/Los_Angeles' },
      ],
      photos: [
        landscape(['#1e1b4b', '#c2410c', '#fdba74'], 'rgba(254,215,170,0.85)', ['#3b1d12', '#26130c', '#140a06']),
        landscape(['#0c4a6e', '#5eead4', '#ecfccb'], 'rgba(255,255,255,0.7)', ['#14532d', '#0f3d22', '#082214']),
      ],
    },
    calendarEvents: [
      { id: 'c0', title: 'Standup', startAt: at(clock, 9, 0), endAt: at(clock, 9, 15), source: 'ics', location: 'Meet' },
      { id: 'c1', title: 'Design review', startAt: at(clock, 9, 30), endAt: at(clock, 10, 15), source: 'local', location: 'Ruang Garuda' },
      { id: 'c2', title: 'Lunch with Dimas', startAt: at(clock, 12, 0), endAt: at(clock, 13, 0), source: 'local' },
      { id: 'c3', title: 'Ship standby redesign', startAt: at(clock, 15, 0), endAt: at(clock, 16, 0), source: 'ics' },
    ],
    reminders: [
      { id: 'r1', title: 'Submit Monev report', dueAt: at(clock, 17, 0), repeat: 'weekdays', done: false, createdAt: t },
      { id: 'r2', title: 'Water the plants', dueAt: at(clock, 8, 30), repeat: 'daily', done: false, createdAt: t },
    ],
    notifications: [
      {
        id: 'n1',
        title: 'Claude Code finished',
        body: 'Refactor complete. 12 files changed, all tests pass.',
        source: 'agent',
        createdAt: t,
        read: false,
      },
      { id: 'n2', title: 'Screenshot synced', body: '', source: 'file', createdAt: t - 60_000, read: false },
    ],
    meetings: [
      {
        id: 'm1',
        title: 'Weekly sync with the design team',
        createdAt: t - 3 * 3600_000,
        updatedAt: t - 3 * 3600_000,
        durationSec: 1860,
        source: 'phone_audio',
        status: 'ready',
        transcript: '',
        summary:
          'Agreed to ship the new standby display this week, keep the notch minimal, and move advanced settings into Control Center.',
        keyPoints: [],
        actionPlan: [
          { id: 'x1', text: 'Share the standby screenshots with the team', done: true },
          { id: 'x2', text: 'Test night mode on the main laptop', done: false },
          { id: 'x3', text: 'Update context.md', done: false },
        ],
      },
    ],
  };
}

const PEEK: NotificationItem = {
  id: 'peek',
  title: 'Claude Code finished',
  body: 'Refactor complete. 12 files changed, all tests pass.',
  source: 'agent',
  createdAt: Date.now(),
  read: false,
};

export const StandbyGallery: React.FC = () => {
  const morning = useMemo(() => {
    const d = new Date();
    d.setHours(9, 41, 12, 0);
    return d;
  }, []);
  const late = useMemo(() => {
    const d = new Date();
    d.setHours(23, 18, 40, 0);
    return d;
  }, []);
  const mock = useMemo(() => buildMock(morning), [morning]);

  const noAgents = { agents: mock.agents.filter((a) => a.status !== 'working'), pendingApprovals: [] };
  const clockSnap = (s: StandbyClockStyle, extra: Partial<HubSnapshot> = {}): HubSnapshot => ({
    ...mock,
    ...extra,
    appearance: { ...mock.appearance, standbyClock: s },
  });
  const paused = { ...mock.media, status: 'paused' as const };
  const quiet: HubSnapshot = {
    ...mock,
    ...noAgents,
    media: { ...mock.media, active: false, status: 'stopped' },
  };
  const approvals: HubSnapshot = {
    ...mock,
    pendingApprovals: [
      {
        id: 'p1',
        agent: 'claude_code',
        toolName: 'Bash',
        title: 'Run npm test',
        detail: 'npm --prefix desktop test',
        createdAt: morning.getTime(),
      },
    ],
  };

  const frames: Array<{ snap: HubSnapshot; opts: StandbyPreviewOptions }> = [
    // serif clock, Bubob idle (neutral eyes), chrome visible
    { snap: clockSnap('serif', { ...noAgents, media: paused }), opts: { page: 'clock', now: morning, chromeAwake: true, night: false } },
    // analog clock, music playing (in love)
    { snap: clockSnap('analog', noAgents), opts: { page: 'clock', now: morning, chromeAwake: false, night: false } },
    // stacked clock, agent working (focused) + notification peek
    { snap: clockSnap('stack'), opts: { page: 'clock', now: morning, chromeAwake: false, night: false, peek: PEEK } },
    { snap: mock, opts: { page: 'music', now: morning, chromeAwake: true, night: false } },
    { snap: quiet, opts: { page: 'music', now: morning, chromeAwake: false, night: false } },
    { snap: mock, opts: { page: 'day', now: morning, chromeAwake: false, night: false } },
    { snap: mock, opts: { page: 'photos', now: morning, chromeAwake: false, night: false } },
    // focus with an approval waiting (alert eyes)
    { snap: approvals, opts: { page: 'focus', now: morning, chromeAwake: true, night: false } },
    { snap: clockSnap('serif', quiet), opts: { page: 'clock', now: late, chromeAwake: false, night: true } },
    { snap: clockSnap('analog', quiet), opts: { page: 'clock', now: late, chromeAwake: false, night: true } },
  ];

  return (
    <div className="bg-[#070709]">
      {frames.map((f, i) => (
        <div key={i} className="relative w-[1600px] h-[900px] overflow-hidden">
          <StandbyLockScreenApp preview={f.snap} previewOptions={{ ...f.opts, frame: true }} />
        </div>
      ))}
    </div>
  );
};
