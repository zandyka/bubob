import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { RemoteApiServer, RemoteSystemAdapter } from '../electron/server/apiServer';
import { AuthService } from '../electron/server/auth';
import { AgentApprovalService } from '../electron/services/agentApprovalService';
import { AiTokenTracker } from '../electron/services/aiTokenTracker';
import { FileExplorerService } from '../electron/services/fileExplorerService';
import { FileTransferService } from '../electron/services/fileTransferService';
import { MonevBridgeService } from '../electron/services/monevBridgeService';
import { PomodoroService } from '../electron/services/pomodoroService';
import { ShutdownTimerService } from '../electron/services/shutdownTimer';
import { DEFAULT_SETTINGS, LocalStorageService } from '../electron/services/storage';
import { HubSnapshot } from '../shared/types';

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-srv-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('PomodoroService & RemoteApiServer', () => {
  it('advances Pomodoro cycles properly', () => {
    const pomo = new PomodoroService();
    expect(pomo.getState().phase).toBe('focus');
    pomo.skip();
    expect(pomo.getState().phase).toBe('short_break');
    expect(pomo.getState().completedFocusCycles).toBe(1);
    pomo.skip();
    expect(pomo.getState().phase).toBe('focus');
    pomo.dispose();
  });

  it('enforces PIN pairing, bearer auth, allowlist terminal guard, and WebSocket control', async () => {
    const dir = makeTmpDir();
    const storage = new LocalStorageService(dir);
    const settings = { ...DEFAULT_SETTINGS, allowArbitraryTerminal: false };
    const auth = new AuthService(storage);
    const aiTracker = new AiTokenTracker(storage, settings, {
      antigravityBrainDir: path.join(dir, 'none1'),
      geminiTmpDir: path.join(dir, 'none2'),
      claudeProjectsDir: path.join(dir, 'none3'),
    });
    const pomodoro = new PomodoroService();
    const agentApprovals = new AgentApprovalService();
    const fileTransfer = new FileTransferService(storage, path.join(dir, 'drop'));
    const fileExplorer = new FileExplorerService();
    const monevBridge = new MonevBridgeService();
    const executedPower: string[] = [];
    const shutdownTimer = new ShutdownTimerService((a) => {
      executedPower.push(a);
    });

    let clip = 'initial';
    const moveMouse = vi.fn(async () => ({ ok: true }));
    const system: RemoteSystemAdapter = {
      getAudioState: async () => ({ available: true, masterVolume: 42, masterMuted: false, deviceName: 'Test', apps: [] }),
      setMasterVolume: async (v, m) => ({ available: true, masterVolume: v ?? 42, masterMuted: m ?? false, deviceName: 'Test', apps: [] }),
      setAppVolume: async (_pid, v, m) => ({ updated: true, state: { available: true, masterVolume: v ?? 42, masterMuted: m ?? false, deviceName: 'Test', apps: [] } }),
      getBrightness: async () => ({ supported: true, method: 'wmi', brightness: 80 }),
      setBrightness: async (b) => ({ supported: true, method: 'wmi', brightness: b }),
      getTopProcesses: async () => [{ pid: 1, name: 'Code', memMb: 300 }],
      moveMouse,
      clickMouse: async () => ({ ok: true }),
      scrollMouse: async () => ({ ok: true }),
      mediaAction: async () => ({ ok: true }),
      typeText: async () => ({ ok: true }),
      sendKeyCombo: async () => ({ ok: true }),
      executePower: async (a) => {
        executedPower.push(a);
        return { ok: true };
      },
      captureScreenshotJpeg: async () => Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      readClipboard: () => clip,
      writeClipboard: (t) => {
        clip = t;
      },
      openExternalUrl: async () => {},
    };

    const snapshot = (): HubSnapshot => ({
      pcName: 'TEST-PC',
      connectedPhones: 0,
      telemetry: {
        cpuPercent: 12,
        ramPercent: 50,
        ramUsedGb: 8,
        ramTotalGb: 16,
        diskPercent: 40,
        diskUsedGb: 200,
        diskTotalGb: 500,
        hasBattery: true,
        batteryPercent: 80,
        isCharging: true,
        netDownKbps: 10,
        netUpKbps: 5,
        hostname: 'TEST-PC',
        uptimeSec: 100,
        timestamp: Date.now(),
      },
      topProcesses: [{ pid: 1, name: 'Code', memMb: 300 }],
      coding: {
        isCodingNow: true,
        isIdle: false,
        activeApp: 'VS Code',
        activeProject: 'nexo',
        activeWindowTitle: 'test',
        todaySeconds: 1200,
        weekSeconds: 3600,
        streakDays: 3,
        byAppToday: { 'VS Code': 1200 },
        byProjectToday: { nexo: 1200 },
        last7Days: [],
      },
      ai: aiTracker.getStats(),
      agents: [],
      pendingApprovals: agentApprovals.listPending(),
      pomodoro: pomodoro.getState(),
      audio: { available: true, masterVolume: 42, masterMuted: false, deviceName: 'Test', apps: [] },
      brightness: { supported: true, method: 'wmi', brightness: 80 },
      media: {
        active: true,
        isSpotify: true,
        sourceApp: 'Spotify',
        title: 'Test Track',
        artist: 'Test Artist',
        album: 'Test Album',
        status: 'playing',
        positionSec: 10,
        durationSec: 180,
        thumbnailDataUrl: null,
        timestamp: Date.now(),
      },
      files: fileTransfer.listFiles(),
      dropDir: fileTransfer.getDropDir(),
      monev: monevBridge.getState(),
      shutdownTimer: shutdownTimer.getState(),
      shortcuts: settings.shortcuts,
      allowArbitraryTerminal: settings.allowArbitraryTerminal,
      autoRetract: true,
      useMascot: true,
      completionSound: true,
      brand: settings.brand,
    });

    const server = new RemoteApiServer({
      auth,
      aiTracker,
      agentApprovals,
      fileTransfer,
      fileExplorer,
      monevBridge,
      pomodoro,
      shutdownTimer,
      system,
      getSettings: () => settings,
      getSnapshot: snapshot,
    });

    const port = await server.start(0);
    const base = `http://127.0.0.1:${port}`;

    try {
      // Unauthenticated snapshot rejected
      const unauth = await fetch(`${base}/api/snapshot`);
      expect(unauth.status).toBe(401);

      // Pair using generated PIN
      const pairInfo = await auth.createPairingInfo(port, 'TEST-PC');
      const pairRes = await fetch(`${base}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pairInfo.pin, deviceName: 'Pixel Test' }),
      });
      expect(pairRes.status).toBe(200);
      const { token } = (await pairRes.json()) as { token: string };
      expect(token.length).toBeGreaterThan(20);

      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };

      // Snapshot works
      const snapRes = await fetch(`${base}/api/snapshot`, { headers });
      expect(snapRes.status).toBe(200);
      const snapJson = (await snapRes.json()) as HubSnapshot;
      expect(snapJson.pcName).toBe('TEST-PC');

      // Lock Windows
      const lockRes = await fetch(`${base}/api/power`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'lock' }),
      });
      expect(lockRes.status).toBe(200);
      expect(executedPower).toContain('lock');

      // Clipboard sync
      await fetch(`${base}/api/clipboard`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: 'hello from phone' }),
      });
      const clipRes = await fetch(`${base}/api/clipboard`, { headers });
      expect((await clipRes.json()).text).toBe('hello from phone');

      // Arbitrary terminal blocked by default
      const termRes = await fetch(`${base}/api/terminal/run`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ command: 'echo hi' }),
      });
      expect(termRes.status).toBe(403);

      // Nexo Drop: upload binary file from phone -> list -> download -> verify content
      const uploadRes = await fetch(`${base}/api/files/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
          'X-File-Name': encodeURIComponent('hello-nexo.txt'),
        },
        body: 'nexo drop payload 123',
      });
      expect(uploadRes.status).toBe(200);
      const uploaded = (await uploadRes.json()) as { ok: boolean; file: { id: string; name: string } };
      expect(uploaded.file.name).toBe('hello-nexo.txt');

      const dlRes = await fetch(`${base}/api/files/${uploaded.file.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(dlRes.status).toBe(200);
      expect(await dlRes.text()).toBe('nexo drop payload 123');

      // Remote File Explorer: mkdir -> upload to folder -> list -> download
      const mkRes = await fetch(`${base}/api/fs/mkdir`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ parentDir: dir, name: 'explorer-sub' }),
      });
      expect(mkRes.status).toBe(200);
      const subDir = path.join(dir, 'explorer-sub');

      const fsUpRes = await fetch(`${base}/api/fs/upload?dir=${encodeURIComponent(subDir)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
          'X-File-Name': encodeURIComponent('note.txt'),
        },
        body: 'remote explorer file',
      });
      expect(fsUpRes.status).toBe(200);

      const listRes = await fetch(`${base}/api/fs/list?path=${encodeURIComponent(subDir)}`, { headers });
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as { entries: Array<{ name: string; path: string }> };
      expect(listJson.entries.some((e) => e.name === 'note.txt')).toBe(true);

      // Monev Bridge WS + Command Round-Trip
      const monevWs = new WebSocket(`ws://127.0.0.1:${port}/ws/monev-bridge`);
      await new Promise<void>((resolve) => {
        monevWs.on('open', () => {
          monevWs.send(
            JSON.stringify({
              type: 'state',
              state: { todayDate: '2026-12-04', submittedToday: false, reminderEnabled: true },
            }),
          );
          resolve();
        });
      });
      monevWs.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === 'command' && m.action === 'open_monev') {
          monevWs.send(JSON.stringify({ type: 'response', id: m.id, ok: true, result: { opened: true } }));
        }
      });

      const monevCmdRes = await fetch(`${base}/api/monev/command`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'open_monev' }),
      });
      expect(monevCmdRes.status).toBe(200);
      expect((await monevCmdRes.json()).result.opened).toBe(true);
      monevWs.close();

      // In-Island / Mobile Agent Approval flow
      const approvalPromise = fetch(`${base}/api/agent/approval/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent: 'claude_code', toolName: 'Bash', detail: 'git status' }),
      });
      await new Promise((r) => setTimeout(r, 40));
      const pending = agentApprovals.listPending();
      expect(pending.length).toBe(1);

      const resolveRes = await fetch(`${base}/api/agent/approval/${pending[0].id}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ decision: 'allow' }),
      });
      expect(resolveRes.status).toBe(200);
      const hookOutcome = (await (await approvalPromise).json()) as { decision: string };
      expect(hookOutcome.decision).toBe('allow');

      // WebSocket connection + mouse_move
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${token}`);
        ws.on('message', (msg) => {
          const parsed = JSON.parse(msg.toString());
          if (parsed.type === 'snapshot') {
            ws.send(JSON.stringify({ type: 'mouse_move', data: { dx: 12, dy: -5 } }));
            setTimeout(() => {
              ws.close();
              resolve();
            }, 50);
          }
        });
        ws.on('error', reject);
      });

      expect(moveMouse).toHaveBeenCalledWith(12, -5);
    } finally {
      await server.stop();
      pomodoro.dispose();
      shutdownTimer.dispose();
    }
  });
});
