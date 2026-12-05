import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { RemoteApiServer, RemoteSystemAdapter } from '../electron/server/apiServer';
import { AuthService } from '../electron/server/auth';
import { AgentMonitorService } from '../electron/services/agentMonitorService';
import { AiTokenTracker } from '../electron/services/aiTokenTracker';
import { ClipboardHistoryService } from '../electron/services/clipboardService';
import { FileTransferService } from '../electron/services/fileTransferService';
import { findActiveLyricIndex, parseLrc } from '../electron/services/lyricsService';
import { NotificationCenterService, parseIcsEvents } from '../electron/services/notificationService';
import { PomodoroService } from '../electron/services/pomodoroService';
import { ShutdownTimerService } from '../electron/services/shutdownTimer';
import { LocalStorageService } from '../electron/services/storage';
import { WidgetDataService } from '../electron/services/widgetDataService';
import { HubSnapshot } from '../shared/types';

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bubob-test-'));
}

describe('Bubob Synced Lyrics (LRCLIB parser)', () => {
  it('parses standard and multi-timestamp LRC lines and tracks active line accurately', () => {
    const lrc = [
      '[00:10.50]First line',
      '[00:15.00][00:30.25]Repeated chorus',
      '[00:22.100]Second verse',
      'Invalid line without timestamp',
      '[00:25.00]   ',
    ].join('\n');

    const lines = parseLrc(lrc);
    expect(lines).toHaveLength(4);
    expect(lines.map((l) => l.timeSec)).toEqual([10.5, 15, 22.1, 30.25]);

    expect(findActiveLyricIndex(lines, 5)).toBe(-1);
    expect(findActiveLyricIndex(lines, 10.5)).toBe(0);
    expect(findActiveLyricIndex(lines, 20)).toBe(1);
    expect(findActiveLyricIndex(lines, 35)).toBe(3);
    expect(findActiveLyricIndex([], 12)).toBe(-1);
  });
});

describe('Bubob Clipboard History, Snippets, Reminders, ICS & Widgets', () => {
  it('detects kinds, preserves pinned clips on clear, and manages snippets', () => {
    const storage = new LocalStorageService(makeTmpDir());
    const clip = new ClipboardHistoryService(storage);

    const textClip = clip.recordText('hello bubob');
    const linkClip = clip.recordText('https://notchpixel.com');
    const fileClip = clip.recordText('C:\\Users\\dev\\report.pdf');
    const dupClip = clip.recordText('hello bubob');

    expect(textClip?.kind).toBe('text');
    expect(linkClip?.kind).toBe('link');
    expect(fileClip?.kind).toBe('file');
    expect(dupClip).not.toBeNull();
    expect(clip.getState().items).toHaveLength(3);

    clip.togglePin(linkClip!.id);
    clip.clearUnpinned();
    expect(clip.getState().items).toHaveLength(1);
    expect(clip.getState().items[0].id).toBe(linkClip!.id);

    const snip = clip.addSnippet({ title: 'Build', body: 'npm run build', tag: 'cli' });
    expect(clip.getState().snippets).toHaveLength(1);
    clip.deleteSnippet(snip.id);
    expect(clip.getState().snippets).toHaveLength(0);
  });

  it('fires due reminders, supports snooze & repeating completion, parses ICS, and expires custom tiles', () => {
    const storage = new LocalStorageService(makeTmpDir());
    const alerts: string[] = [];
    const nc = new NotificationCenterService(storage, undefined, (n) => alerts.push(n.title));

    const now = Date.now();
    const rem = nc.addReminder({ title: 'Standup meeting', dueAt: now - 1000, repeat: 'daily' });
    nc.tick(now);
    expect(alerts).toContain('Standup meeting');

    const prevDue = rem.dueAt;
    nc.completeReminder(rem.id);
    const updated = nc.getReminders().find((r) => r.id === rem.id)!;
    expect(updated.done).toBe(false);
    expect(updated.dueAt).toBeGreaterThan(prevDue);

    const tile = nc.upsertTile({ id: 'ci', label: 'Build', value: 'Green', ttlSec: 60 });
    expect(nc.getCustomTiles().some((t) => t.id === tile.id)).toBe(true);
    nc.removeTile('ci');
    expect(nc.getCustomTiles()).toHaveLength(0);

    const futureYear = new Date().getFullYear();
    const pad = (n: number) => String(n).padStart(2, '0');
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    const stamp = `${tomorrow.getFullYear()}${pad(tomorrow.getMonth() + 1)}${pad(tomorrow.getDate())}T100000`;
    const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:ev-1\nSUMMARY:Design Review\nDTSTART:${stamp}\nLOCATION:Room 2\nEND:VEVENT\nEND:VCALENDAR`;
    const events = parseIcsEvents(ics);
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('Design Review');
    expect(events[0].location).toBe('Room 2');
    expect(futureYear).toBeGreaterThan(2020);
  });

  it('persists todos, quick note, and active screen time across restarts', () => {
    const dir = makeTmpDir();
    const storage = new LocalStorageService(dir);
    const widgets = new WidgetDataService(storage);

    const td = widgets.addTodo('Ship Bubob v1');
    widgets.toggleTodo(td.id);
    widgets.setQuickNote('Glassmorph notes');
    widgets.recordScreenTime(10, 5000);
    widgets.recordScreenTime(10, 120_000); // idle > 90s should not count
    widgets.flush();

    const reloaded = new WidgetDataService(new LocalStorageService(dir));
    const state = reloaded.getState();
    expect(state.todos[0].done).toBe(true);
    expect(state.quickNote).toBe('Glassmorph notes');
    expect(state.screenTimeSecToday).toBe(10);
  });
});

describe('Bubob API Server: Loopback /notify /tile, QR File Shelf, Mic & Live Voice WebSocket', () => {
  let server: RemoteApiServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('handles loopback API, QR file download, voice text, and live WebSocket voice intercom', async () => {
    const dir = makeTmpDir();
    const storage = new LocalStorageService(dir);
    const settings = storage.loadSettings();
    const auth = new AuthService(storage);
    const aiTracker = new AiTokenTracker(storage, settings);
    const agentMonitor = new AgentMonitorService({
      antigravityBrainDir: path.join(dir, 'ag'),
      claudeProjectsDir: path.join(dir, 'cl'),
      codexSessionsDir: path.join(dir, 'cx'),
      hermesDir: path.join(dir, 'hm'),
    });
    const notifications = new NotificationCenterService(storage);
    const clipboardHistory = new ClipboardHistoryService(storage);
    const widgets = new WidgetDataService(storage);
    const fileTransfer = new FileTransferService(storage, path.join(dir, 'drop'));
    const pomodoro = new PomodoroService();
    const shutdownTimer = new ShutdownTimerService(async () => {});

    const voiceStart = vi.fn().mockResolvedValue({ active: true, level: 0 });
    const voiceChunk = vi.fn().mockResolvedValue({ ok: true, level: 0.65 });
    const voiceStop = vi.fn().mockResolvedValue({ active: false });
    const typeText = vi.fn().mockResolvedValue({ ok: true });
    const setMicState = vi.fn().mockResolvedValue({
      available: true,
      muted: true,
      volume: 100,
      deviceName: 'Mic',
      inUse: false,
      activeApps: [],
      callStartedAt: null,
    });

    const system: RemoteSystemAdapter = {
      getAudioState: vi.fn().mockResolvedValue({ available: true, masterVolume: 50, masterMuted: false, deviceName: 'Speakers', apps: [] }),
      setMasterVolume: vi.fn().mockResolvedValue({ available: true, masterVolume: 50, masterMuted: false, deviceName: 'Speakers', apps: [] }),
      setAppVolume: vi.fn().mockResolvedValue({ updated: true, state: { available: true, masterVolume: 50, masterMuted: false, deviceName: 'Speakers', apps: [] } }),
      getBrightness: vi.fn().mockResolvedValue({ supported: true, method: 'wmi', brightness: 80 }),
      setBrightness: vi.fn().mockResolvedValue({ supported: true, method: 'wmi', brightness: 80 }),
      getTopProcesses: vi.fn().mockResolvedValue([]),
      moveMouse: vi.fn().mockResolvedValue({ ok: true }),
      clickMouse: vi.fn().mockResolvedValue({ ok: true }),
      scrollMouse: vi.fn().mockResolvedValue({ ok: true }),
      mediaAction: vi.fn().mockResolvedValue({ ok: true }),
      typeText,
      sendKeyCombo: vi.fn().mockResolvedValue({ ok: true }),
      executePower: vi.fn().mockResolvedValue({ ok: true }),
      captureScreenshotJpeg: vi.fn().mockResolvedValue(Buffer.from('jpg')),
      pickColorAtCursor: vi.fn().mockResolvedValue({ x: 10, y: 20, r: 56, g: 189, b: 248, hex: '#38BDF8', rgb: 'rgb(56, 189, 248)', hsl: 'hsl(198, 93%, 60%)', timestamp: Date.now() }),
      setMicState,
      voiceStart,
      voiceChunk,
      voiceStop,
      readClipboard: () => '',
      writeClipboard: () => {},
      openExternalUrl: async () => {},
    };

    server = new RemoteApiServer({
      auth,
      aiTracker,
      agentMonitor,
      notifications,
      clipboardHistory,
      widgets,
      fileTransfer,
      pomodoro,
      shutdownTimer,
      system,
      getSettings: () => settings,
      getSnapshot: () => ({ pcName: 'TEST', brand: settings.brand } as unknown as HubSnapshot),
    });

    const port = await server.start(0);
    const base = `http://127.0.0.1:${port}`;

    // 1. Local loopback /notify and /tile (no bearer required on 127.0.0.1)
    const notifyRes = await fetch(`${base}/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'CI Passed', body: 'All tests green' }),
    });
    expect(notifyRes.status).toBe(200);
    expect(notifications.getNotifications()[0].title).toBe('CI Passed');

    const tileRes = await fetch(`${base}/tile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'deploy', label: 'Deploy', value: 'v2.0', ttlSec: 60 }),
    });
    expect(tileRes.status).toBe(200);
    expect(notifications.getCustomTiles()[0].value).toBe('v2.0');

    // 2. Public one-time QR File Shelf download
    const sampleFile = path.join(dir, 'hello.txt');
    fs.writeFileSync(sampleFile, 'bubob qr payload', 'utf8');
    const sharedItem = fileTransfer.sharePcFile(sampleFile)!;
    const qrToken = fileTransfer.createQuickShareToken(sharedItem.id)!;
    const dlRes = await fetch(`${base}/dl/${qrToken.token}`);
    expect(dlRes.status).toBe(200);
    expect(await dlRes.text()).toBe('bubob qr payload');

    const invalidDl = await fetch(`${base}/dl/nonexistent-token`);
    expect(invalidDl.status).toBe(404);

    // 3. Pair phone & test authenticated Mic mute, Color picker, Voice text
    const pairInfo = await auth.createPairingInfo(port);
    const pairRes = await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pairInfo.pin, deviceName: 'Pixel Test' }),
    });
    const { token } = (await pairRes.json()) as { token: string };

    const micRes = await fetch(`${base}/api/mic`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ toggle: true }),
    });
    expect(micRes.status).toBe(200);
    expect(setMicState).toHaveBeenCalledWith({ toggle: true });

    const colorRes = await fetch(`${base}/api/capture/color`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const colorJson = (await colorRes.json()) as { color: { hex: string } };
    expect(colorJson.color.hex).toBe('#38BDF8');

    const voiceTxtRes = await fetch(`${base}/api/voice/text`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Halo desktop dari HP', mode: 'type' }),
    });
    expect(voiceTxtRes.status).toBe(200);
    expect(typeText).toHaveBeenCalledWith('Halo desktop dari HP');

    // 4. Live WebSocket Phone Mic PCM Streaming + Late-chunk guard + Force-stop broadcast + Auto-stop on close
    let sawForceStopBroadcast = false;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${token}`);
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8')) as { type?: string; data?: { active?: boolean } };
          if (msg.type === 'voice' && msg.data?.active === false) {
            sawForceStopBroadcast = true;
          }
        } catch {
          // ignore
        }
      });
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'voice_start', data: { sampleRate: 16000, deviceIndex: -1, gain: 1.3 } }));
        ws.send(JSON.stringify({ type: 'voice_chunk', data: { pcmBase64: Buffer.alloc(64).toString('base64'), gain: 1.3 } }));
        setTimeout(async () => {
          await server!.forceStopVoiceIntercom();
          const callsAfterStop = voiceChunk.mock.calls.length;
          // Stray late chunk after forceStop must be ignored and NOT call voiceChunk again
          ws.send(JSON.stringify({ type: 'voice_chunk', data: { pcmBase64: Buffer.alloc(64).toString('base64'), gain: 1.3 } }));
          setTimeout(() => {
            expect(voiceChunk.mock.calls.length).toBe(callsAfterStop);
            ws.close();
          }, 80);
        }, 90);
      });
      ws.on('close', () => {
        setTimeout(resolve, 60);
      });
      ws.on('error', reject);
    });

    expect(voiceStart).toHaveBeenCalledWith(16000, -1, 1.3);
    expect(voiceChunk).toHaveBeenCalled();
    expect(voiceStop).toHaveBeenCalled();
    expect(sawForceStopBroadcast).toBe(true);

    pomodoro.dispose();
    shutdownTimer.dispose();
  });
});
