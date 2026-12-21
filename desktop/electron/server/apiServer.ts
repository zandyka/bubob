import { exec, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import express, { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import {
  AppSettings,
  AudioDevicesState,
  AudioState,
  BrightnessState,
  ColorPickResult,
  HubSnapshot,
  MicState,
  PomodoroPhase,
  PortItem,
  PowerAction,
  ProcessInfo,
  QuickShortcut,
  VoiceIntercomState,
  WaveOutDevice,
} from '../../shared/types';
import { AgentApprovalService } from '../services/agentApprovalService';
import { AgentMonitorService } from '../services/agentMonitorService';
import { AgentRunnerService } from '../services/agentRunnerService';
import { AiTokenTracker } from '../services/aiTokenTracker';
import { ClipboardHistoryService } from '../services/clipboardService';
import { FileExplorerService } from '../services/fileExplorerService';
import { FileTransferService } from '../services/fileTransferService';
import { MeetingNotesService } from '../services/meetingService';
import { MonevBridgeService } from '../services/monevBridgeService';
import { NotificationCenterService } from '../services/notificationService';
import { PomodoroService } from '../services/pomodoroService';
import { askVisionModel } from '../services/screenChatService';
import { ScreenshotSyncService } from '../services/screenshotSyncService';
import { ShutdownTimerService } from '../services/shutdownTimer';
import { WidgetDataService } from '../services/widgetDataService';
import { AuthService } from './auth';

export interface RemoteSystemAdapter {
  getAudioState(): Promise<AudioState>;
  setMasterVolume(volume?: number, muted?: boolean): Promise<AudioState>;
  setAppVolume(pid: number, volume?: number, muted?: boolean): Promise<{ updated: boolean; state: AudioState }>;
  getAudioDevices?(): Promise<AudioDevicesState>;
  setDefaultAudioDevice?(deviceId: string): Promise<{ ok: boolean; devices: AudioDevicesState; audio: AudioState }>;
  getMicState?(): Promise<MicState>;
  setMicState?(opts: { muted?: boolean; volume?: number; toggle?: boolean }): Promise<MicState>;
  getBrightness(): Promise<BrightnessState>;
  setBrightness(brightness: number): Promise<BrightnessState>;
  getTopProcesses(limit?: number): Promise<ProcessInfo[]>;
  moveMouse(dx: number, dy: number): Promise<unknown>;
  clickMouse(button: 'left' | 'right' | 'middle', action: 'click' | 'down' | 'up' | 'double'): Promise<unknown>;
  scrollMouse(deltaY: number, deltaX?: number): Promise<unknown>;
  mediaAction(action: 'play_pause' | 'next' | 'prev' | 'stop'): Promise<unknown>;
  typeText(text: string): Promise<unknown>;
  sendKeyCombo(combo: string): Promise<unknown>;
  executePower(action: PowerAction): Promise<unknown>;
  captureScreenshotJpeg(maxWidth?: number, quality?: number): Promise<Buffer>;
  pickColorAtCursor?(): Promise<ColorPickResult>;
  setPowerMode?(mode: 'balanced' | 'high_performance' | 'power_saver'): Promise<unknown>;
  openSettingsUri?(uri: string): Promise<unknown>;
  listWaveOutDevices?(): Promise<WaveOutDevice[]>;
  voiceStart?(sampleRate?: number, deviceIndex?: number, gain?: number): Promise<{ active: boolean; level: number }>;
  voiceChunk?(pcmBase64: string, gain?: number): Promise<{ ok: boolean; level: number }>;
  voiceSetGain?(gain: number): Promise<unknown>;
  voiceStop?(): Promise<unknown>;
  readClipboard(): string;
  writeClipboard(text: string): void;
  openExternalUrl(url: string): Promise<void>;
  openLocalPath?(targetPath: string): Promise<void>;
  /** Place the cursor at a normalized (0..1) point on the primary display. */
  setCursorAbs?(nx: number, ny: number): Promise<void>;
  /** Cursor position normalized to the primary display, for the phone's remote screen. */
  getCursorNormalized?(): { x: number; y: number } | null;
}

export interface ApiServerDeps {
  auth: AuthService;
  aiTracker: AiTokenTracker;
  agentMonitor?: AgentMonitorService;
  agentApprovals?: AgentApprovalService;
  fileTransfer?: FileTransferService;
  fileExplorer?: FileExplorerService;
  clipboardHistory?: ClipboardHistoryService;
  notifications?: NotificationCenterService;
  widgets?: WidgetDataService;
  meetings?: MeetingNotesService;
  screenshots?: ScreenshotSyncService;
  monevBridge?: MonevBridgeService;
  agentRunner?: AgentRunnerService;
  pomodoro: PomodoroService;
  shutdownTimer: ShutdownTimerService;
  system: RemoteSystemAdapter;
  getSettings: () => AppSettings;
  getAgentWorkspaces?: () => string[];
  onUpdateSettings?: (partial: Partial<AppSettings>) => AppSettings;
  onPhoneScreenshotBuffer?: (buf: Buffer, name?: string, mimeType?: string) => { item: unknown; copied: boolean };
  onStandbyToggle?: (active?: boolean) => boolean;
  getSnapshot: () => HubSnapshot;
  getRelayQrFields?: () => { u: string; a: string; p: string; k: string } | null;
  onAudioUpdated?: (audio: AudioState) => void;
  onMicUpdated?: (mic: MicState) => void;
  onVoiceStateChanged?: (voice: VoiceIntercomState) => void;
  onColorPicked?: (color: ColorPickResult) => void;
  onBrightnessUpdated?: (brightness: BrightnessState) => void;
  onMediaAction?: () => Promise<void> | void;
  onClientCountChanged?: (count: number) => void;
  /** Keep the PC awake: minutes > 0 = for a while, 0 = until turned off, null = stop. */
  onKeepAwake?: (minutes: number | null) => void;
  timers?: {
    start: (minutes: number, label?: string) => unknown;
    pause: (id: string, paused: boolean) => void;
    cancel: (id: string) => void;
  };
  onPrivacyBlur?: (on: boolean) => boolean;
  ports?: { list: () => Promise<PortItem[]>; kill: (pid: number) => Promise<void> };
  commands?: {
    list: () => Array<{ id: string; title: string; group: string; hint?: string }>;
    run: (id: string) => Promise<{ ok: boolean; message?: string }>;
  };
}

/** Width/height from a JPEG's SOF marker (no image decoding needed). */
export function jpegSize(buf: Buffer): { w: number; h: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

const PowerActionSchema = z.enum(['lock', 'screen_off', 'wake_screen', 'sleep', 'hibernate', 'shutdown', 'restart']);

export class RemoteApiServer {
  private app = express();
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();
  private clientAddrs = new Map<WebSocket, string>();
  private screenStreams = new Map<WebSocket, { timer: NodeJS.Timeout; busy: boolean; seq: number }>();
  private activeVoiceClient: WebSocket | null = null;
  private voiceState: VoiceIntercomState = {
    active: false,
    speakerName: 'Phone',
    level: 0,
    gain: 1.0,
    deviceIndex: -1,
    startedAt: null,
    lastTranscript: '',
  };
  private port = 0;

  constructor(private readonly deps: ApiServerDeps) {
    this.setupRoutes();
  }

  getConnectedCount(): number {
    return this.clients.size;
  }

  /**
   * A phone reaching us through the internet relay: it behaves exactly like a
   * WebSocket client (gets broadcasts, can stream the screen, send input),
   * but its frames travel sealed over Supabase instead of a socket.
   */
  attachVirtualClient(send: (payload: string) => void): { handle(raw: string): Promise<void>; close(): void } {
    const fake = {
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      send: (payload: string) => send(payload),
      close: () => undefined,
    } as unknown as WebSocket;
    this.clients.add(fake);
    this.deps.onClientCountChanged?.(this.clients.size);
    fake.send(JSON.stringify({ type: 'snapshot', data: this.deps.getSnapshot() }));
    return {
      handle: (raw: string) => this.handleWsMessage(fake, raw),
      close: () => {
        this.stopScreenStream(fake);
        if (this.activeVoiceClient === fake) {
          this.activeVoiceClient = null;
          void this.stopVoiceIntercom();
        }
        this.clients.delete(fake);
        this.deps.onClientCountChanged?.(this.clients.size);
      },
    };
  }

  /** LAN IPv4 addresses of paired phones currently connected (used for scrcpy over Wi-Fi). */
  getClientAddresses(): string[] {
    const out = new Set<string>();
    for (const addr of this.clientAddrs.values()) {
      const v4 = addr.replace(/^::ffff:/, '');
      if (v4 && v4 !== '127.0.0.1' && v4 !== '::1') out.add(v4);
    }
    return [...out];
  }

  /** Live PC screen → phone: JPEG frames over the existing authenticated WebSocket. */
  private startScreenStream(ws: WebSocket, fpsIn: unknown, maxWidthIn: unknown, qualityIn: unknown): void {
    this.stopScreenStream(ws);
    const fps = Math.max(1, Math.min(15, Number(fpsIn) || 8));
    const maxWidth = Math.max(320, Math.min(1920, Number(maxWidthIn) || 960));
    const quality = Math.max(25, Math.min(85, Number(qualityIn) || 55));
    const state = { timer: null as unknown as NodeJS.Timeout, busy: false, seq: 0 };
    state.timer = setInterval(async () => {
      // Skip a tick instead of queueing when capture is slower than the frame rate.
      if (state.busy || ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 1_500_000) return; // phone on slow Wi-Fi: let it drain
      state.busy = true;
      try {
        const jpeg = await this.deps.system.captureScreenshotJpeg(maxWidth, quality);
        const cursor = this.deps.system.getCursorNormalized?.() ?? null;
        const size = jpegSize(jpeg);
        state.seq++;
        ws.send(
          JSON.stringify({
            type: 'screen_frame',
            data: {
              jpeg: jpeg.toString('base64'),
              w: size?.w ?? maxWidth,
              h: size?.h ?? Math.round((maxWidth * 9) / 16),
              seq: state.seq,
              ...(cursor ? { cx: cursor.x, cy: cursor.y } : {}),
            },
          }),
        );
      } catch {
        // capture busy — try next tick
      } finally {
        state.busy = false;
      }
    }, Math.round(1000 / fps));
    this.screenStreams.set(ws, state);
    ws.send(JSON.stringify({ type: 'screen_state', data: { active: true, fps } }));
  }

  private stopScreenStream(ws: WebSocket): void {
    const s = this.screenStreams.get(ws);
    if (!s) return;
    clearInterval(s.timer);
    this.screenStreams.delete(ws);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'screen_state', data: { active: false, fps: 0 } }));
    }
  }

  getPort(): number {
    return this.port;
  }

  async forceStopVoiceIntercom(): Promise<void> {
    this.activeVoiceClient = null;
    await this.stopVoiceIntercom();
  }

  start(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer(this.app);
      const wss = new WebSocketServer({ noServer: true });
      this.server = server;
      this.wss = wss;

      server.on('upgrade', (req, socket, head) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname === '/ws/monev-bridge') {
          const remote = req.socket.remoteAddress ?? '';
          const isLocal = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
          if (!isLocal || !this.deps.monevBridge) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
            socket.destroy();
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            this.deps.monevBridge!.attachSocket(ws);
          });
          return;
        }

        if (url.pathname === '/ws') {
          wss.handleUpgrade(req, socket, head, (ws) => {
            const token = url.searchParams.get('token') ?? req.headers['x-nexo-token']?.toString();
            const device = this.deps.auth.verifyToken(token);
            if (!device) {
              ws.close(4001, 'Unauthorized');
              return;
            }

            this.clients.add(ws);
            this.clientAddrs.set(ws, req.socket.remoteAddress ?? '');
            this.deps.onClientCountChanged?.(this.clients.size);
            ws.send(JSON.stringify({ type: 'snapshot', data: this.deps.getSnapshot() }));

            ws.on('message', (raw) => {
              void this.handleWsMessage(ws, raw.toString('utf8'));
            });

            ws.on('close', () => {
              this.clients.delete(ws);
              this.clientAddrs.delete(ws);
              this.stopScreenStream(ws);
              if (this.activeVoiceClient === ws) {
                this.activeVoiceClient = null;
                void this.stopVoiceIntercom();
              }
              this.deps.onClientCountChanged?.(this.clients.size);
            });
          });
          return;
        }

        socket.destroy();
      });

      server.on('error', reject);
      server.listen(port, '0.0.0.0', () => {
        const addr = server.address();
        this.port = typeof addr === 'object' && addr ? addr.port : port;
        resolve(this.port);
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      for (const ws of this.clients) {
        try { ws.close(); } catch { /* ignore */ }
      }
      this.clients.clear();
      this.wss?.close();
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close(() => {
        this.server = null;
        this.wss = null;
        resolve();
      });
    });
  }

  broadcast(type: string, data: unknown): void {
    if (this.clients.size === 0) return;
    const payload = JSON.stringify({ type, data });
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  private setupRoutes(): void {
    this.app.use((_req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-File-Name');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      next();
    });
    this.app.options('*', (_req, res) => res.sendStatus(204));

    const requireAuth = (req: Request, res: Response, next: NextFunction) => {
      const header = req.headers.authorization ?? '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : (req.query.token as string | undefined);
      const device = this.deps.auth.verifyToken(token);
      if (!device) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      next();
    };

    // Streaming binary file upload (registered BEFORE express.json so large files stream straight to disk!)
    this.app.post('/api/files/upload', requireAuth, async (req, res) => {
      if (!this.deps.fileTransfer) {
        res.status(501).json({ error: 'File transfer not enabled' });
        return;
      }
      try {
        const rawHeader = (req.headers['x-file-name'] as string | undefined) ?? (req.query.name as string | undefined) ?? 'upload.bin';
        let decodedName = rawHeader;
        try { decodedName = decodeURIComponent(rawHeader); } catch { /* keep raw */ }
        const mime = req.headers['content-type']?.toString();
        const item = await this.deps.fileTransfer.receiveFromPhoneStream(decodedName, req, mime);
        res.json({ ok: true, file: item });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    // Streaming binary upload directly into an Explorer folder
    this.app.post('/api/fs/upload', requireAuth, async (req, res) => {
      if (!this.deps.fileExplorer) {
        res.status(501).json({ error: 'File explorer not enabled' });
        return;
      }
      try {
        const dir = (req.query.dir as string | undefined) ?? '';
        const rawHeader = (req.headers['x-file-name'] as string | undefined) ?? (req.query.name as string | undefined) ?? 'upload.bin';
        let decodedName = rawHeader;
        try { decodedName = decodeURIComponent(rawHeader); } catch { /* keep raw */ }
        const entry = await this.deps.fileExplorer.saveUploadToDir(dir, decodedName, req);
        res.json({ ok: true, entry });
      } catch (err) {
        res.status(400).json({ error: String(err) });
      }
    });

    this.app.use(express.json({ limit: '2mb' }));

    // Public endpoints
    this.app.get('/api/health', (_req, res) => {
      const settings = this.deps.getSettings();
      res.json({
        ok: true,
        appName: settings.brand.appName,
        pcName: os.hostname(),
        version: '1.0.0',
      });
    });

    // Public one-time LAN QR File Shelf download (no login required, expires automatically)
    this.app.get('/dl/:token', (req, res) => {
      const item = this.deps.fileTransfer?.resolveQuickShareToken(req.params.token);
      if (!item) {
        res.status(404).send('Link expired or file unavailable');
        return;
      }
      res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(item.name)}`);
      res.setHeader('Content-Length', String(item.sizeBytes));
      fs.createReadStream(item.localPath).pipe(res);
    });

    // Local loopback automation API (NotchPixel-style /notify, /tile, /api/agent/event)
    const isLoopbackReq = (req: Request): boolean => {
      const remote = req.socket.remoteAddress ?? '';
      return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    };

    const handleNotify = (req: Request, res: Response) => {
      if (!isLoopbackReq(req) || !this.deps.notifications) {
        res.status(403).json({ error: 'Localhost only' });
        return;
      }
      const parsed = z.object({
        title: z.string().min(1).max(120),
        body: z.string().max(400).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid notification payload' });
        return;
      }
      const item = this.deps.notifications.pushNotification({
        title: parsed.data.title,
        body: parsed.data.body ?? '',
        source: 'api',
      });
      res.json({ ok: true, notification: item });
    };
    this.app.post('/notify', handleNotify);
    this.app.post('/api/notify', handleNotify);

    const handleTile = (req: Request, res: Response) => {
      if (!isLoopbackReq(req) || !this.deps.notifications) {
        res.status(403).json({ error: 'Localhost only' });
        return;
      }
      const parsed = z.object({
        id: z.string().min(1).max(48),
        label: z.string().min(1).max(40),
        value: z.string().min(1).max(64),
        color: z.string().max(24).optional(),
        ttlSec: z.number().min(0).max(86400).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid tile payload' });
        return;
      }
      const tile = this.deps.notifications.upsertTile(parsed.data);
      res.json({ ok: true, tile });
    };
    this.app.post('/tile', handleTile);
    this.app.post('/api/tile', handleTile);

    const handleTileDelete = (req: Request, res: Response) => {
      if (!isLoopbackReq(req) || !this.deps.notifications) {
        res.status(403).json({ error: 'Localhost only' });
        return;
      }
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const ok = this.deps.notifications.removeTile(id);
      res.json({ ok });
    };
    this.app.delete('/tile/:id', handleTileDelete);
    this.app.delete('/api/tile/:id', handleTileDelete);

    this.app.post('/api/agent/event', (req, res) => {
      if (!isLoopbackReq(req) || !this.deps.agentMonitor) {
        res.status(403).json({ error: 'Localhost only' });
        return;
      }
      const parsed = z.object({
        id: z.string().max(80).optional(),
        agent: z.enum(['antigravity', 'claude_code', 'codex', 'hermes']).default('hermes'),
        label: z.string().max(40).optional(),
        project: z.string().max(60).optional(),
        status: z.enum(['working', 'waiting_approval', 'completed', 'idle']).default('working'),
        latestSummary: z.string().min(1).max(200),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid agent event' });
        return;
      }
      const d = parsed.data;
      const sessions = this.deps.agentMonitor.pushExternalSession({
        id: d.id ?? `${d.agent}:external`,
        agent: d.agent,
        label: d.label ?? (d.agent === 'hermes' ? 'Hermes' : d.agent),
        project: d.project ?? 'local',
        status: d.status,
        latestSummary: d.latestSummary,
      });
      this.broadcast('agents', sessions);
      res.json({ ok: true, sessions });
    });

    // Localhost-only Claude Code / Codex / Hermes hook approval endpoint (waits for user click on Island or Phone)
    this.app.post('/api/agent/approval/request', async (req, res) => {
      if (!isLoopbackReq(req) || !this.deps.agentApprovals) {
        res.status(403).json({ error: 'Localhost only' });
        return;
      }
      const parsed = z
        .object({
          agent: z.enum(['antigravity', 'claude_code', 'codex', 'hermes']).optional(),
          toolName: z.string().min(1).max(80),
          title: z.string().max(160).optional(),
          detail: z.string().max(500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid approval request' });
        return;
      }
      const outcome = await this.deps.agentApprovals.requestApproval(parsed.data);
      res.json(outcome);
    });

    this.app.post('/api/pair', (req, res) => {
      const schema = z.object({
        pin: z.string().min(4).max(12),
        deviceName: z.string().min(1).max(60).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid pairing payload' });
        return;
      }
      const exchanged = this.deps.auth.exchangePinForToken(
        parsed.data.pin,
        parsed.data.deviceName ?? 'Android Phone',
      );
      if (!exchanged) {
        res.status(401).json({ error: 'Invalid or expired PIN' });
        return;
      }
      res.json({
        ok: true,
        deviceId: exchanged.deviceId,
        token: exchanged.token,
        pcName: os.hostname(),
      });
    });

    this.app.use('/api', requireAuth);

    this.app.get('/api/files', (_req, res) => {
      res.json({
        files: this.deps.fileTransfer?.listFiles() ?? [],
        dropDir: this.deps.fileTransfer?.getDropDir() ?? '',
      });
    });

    this.app.get('/api/files/:id/download', (req, res) => {
      const item = this.deps.fileTransfer?.getFileById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'File not found' });
        return;
      }
      res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(item.name)}`);
      res.setHeader('Content-Length', String(item.sizeBytes));
      fs.createReadStream(item.localPath).pipe(res);
    });

    this.app.delete('/api/files/:id', (req, res) => {
      const removed = this.deps.fileTransfer?.removeItem(req.params.id) ?? false;
      res.json({ ok: removed });
    });

    // --- Remote Desktop File Explorer ---
    this.app.get('/api/fs/roots', (_req, res) => {
      if (!this.deps.fileExplorer) {
        res.status(501).json({ error: 'File explorer not enabled' });
        return;
      }
      const dropDir = this.deps.fileTransfer?.getDropDir() ?? '';
      res.json({ roots: this.deps.fileExplorer.getRoots(dropDir) });
    });

    this.app.get('/api/fs/list', (req, res) => {
      if (!this.deps.fileExplorer) {
        res.status(501).json({ error: 'File explorer not enabled' });
        return;
      }
      try {
        const target = req.query.path as string | undefined;
        const q = req.query.q as string | undefined;
        res.json(this.deps.fileExplorer.listDirectory(target, q));
      } catch (err) {
        res.status(400).json({ error: String(err) });
      }
    });

    this.app.get('/api/fs/download', (req, res) => {
      if (!this.deps.fileExplorer) {
        res.status(501).json({ error: 'File explorer not enabled' });
        return;
      }
      try {
        const target = (req.query.path as string | undefined) ?? '';
        const meta = this.deps.fileExplorer.getFileMeta(target);
        res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(meta.name)}`);
        res.setHeader('Content-Length', String(meta.sizeBytes));
        fs.createReadStream(meta.path).pipe(res);
      } catch (err) {
        res.status(404).json({ error: String(err) });
      }
    });

    this.app.post('/api/fs/open', async (req, res) => {
      const parsed = z.object({ path: z.string().min(1) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid path' });
        return;
      }
      try {
        if (this.deps.system.openLocalPath) {
          await this.deps.system.openLocalPath(parsed.data.path);
        } else {
          await this.deps.system.openExternalUrl(parsed.data.path);
        }
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/fs/mkdir', (req, res) => {
      if (!this.deps.fileExplorer) {
        res.status(501).json({ error: 'File explorer not enabled' });
        return;
      }
      const parsed = z.object({ parentDir: z.string().min(1), name: z.string().min(1).max(120) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid folder payload' });
        return;
      }
      try {
        const entry = this.deps.fileExplorer.createFolder(parsed.data.parentDir, parsed.data.name);
        res.json({ ok: true, entry });
      } catch (err) {
        res.status(400).json({ error: String(err) });
      }
    });

    this.app.post('/api/fs/share', (req, res) => {
      const parsed = z.object({ path: z.string().min(1) }).safeParse(req.body);
      if (!parsed.success || !this.deps.fileTransfer) {
        res.status(400).json({ error: 'Invalid share payload' });
        return;
      }
      const item = this.deps.fileTransfer.sharePcFile(parsed.data.path);
      if (!item) {
        res.status(404).json({ error: 'File not found' });
        return;
      }
      res.json({ ok: true, file: item });
    });

    // --- Remote Monev Helper Extension Control ---
    this.app.get('/api/monev/status', (_req, res) => {
      res.json(this.deps.monevBridge?.getState() ?? { connected: false });
    });

    this.app.post('/api/monev/command', async (req, res) => {
      if (!this.deps.monevBridge) {
        res.status(501).json({ error: 'Monev bridge not enabled' });
        return;
      }
      const parsed = z
        .object({
          action: z.enum([
            'get_status',
            'open_monev',
            'open_popup',
            'generate_ai_and_fill',
            'generate_local_and_fill',
            'auto_fallback_now',
            'toggle_fallback',
            'test_alert',
            'mark_submitted_today',
            'unmark_submitted_today',
          ]),
          payload: z.record(z.unknown()).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid Monev command' });
        return;
      }
      try {
        const result = await this.deps.monevBridge.sendCommand(parsed.data.action, parsed.data.payload ?? {});
        res.json({ ok: true, result, state: this.deps.monevBridge.getState() });
      } catch (err) {
        res.status(503).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    // --- Windows toolkit from the phone: ports manager + quick actions ---
    this.app.get('/api/ports', async (_req, res) => {
      if (!this.deps.ports) {
        res.status(501).json({ error: 'Port manager not enabled' });
        return;
      }
      try {
        res.json({ ports: await this.deps.ports.list() });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.post('/api/ports/kill', async (req, res) => {
      const pid = Number(req.body?.pid);
      if (!this.deps.ports || !Number.isInteger(pid)) {
        res.status(400).json({ error: 'Invalid process' });
        return;
      }
      try {
        await this.deps.ports.kill(pid);
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.get('/api/command/actions', (_req, res) => {
      res.json({ actions: this.deps.commands?.list() ?? [] });
    });

    this.app.post('/api/command/run', async (req, res) => {
      const id = typeof req.body?.id === 'string' ? req.body.id : '';
      if (!this.deps.commands || !id) {
        res.status(400).json({ error: 'Unknown action' });
        return;
      }
      try {
        res.json(await this.deps.commands.run(id));
      } catch (err) {
        res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    });

    // --- Headless AI agent runs (Claude Code / Codex / Gemini CLI) from the phone ---
    this.app.post('/api/agents/run', (req, res) => {
      const runner = this.deps.agentRunner;
      if (!runner) {
        res.status(501).json({ error: 'Agent runner not enabled' });
        return;
      }
      const settings = this.deps.getSettings();
      if (!settings.allowPhoneAgentPrompts) {
        res.status(403).json({ error: 'Prompting agents from the phone is off. Turn it on in Bubob Control Center → Agents.' });
        return;
      }
      const parsed = z
        .object({
          cli: z.enum(['antigravity', 'claude_code', 'codex', 'gemini']),
          prompt: z.string().min(1).max(8000),
          cwd: z.string().max(1024).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid agent run request' });
        return;
      }
      try {
        const workspaces = this.deps.getAgentWorkspaces ? this.deps.getAgentWorkspaces() : settings.agentWorkspaces;
        const cwd = AgentRunnerService.resolveCwd(parsed.data.cwd, workspaces);
        const run = runner.run(parsed.data.cli, parsed.data.prompt, cwd);
        res.json({ ok: true, run });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.post('/api/agents/stop', (req, res) => {
      const id = typeof req.body?.id === 'string' ? req.body.id : '';
      const ok = this.deps.agentRunner?.stop(id) ?? false;
      res.json({ ok });
    });

    // --- In-Island & Mobile Agent Approvals ---
    this.app.post('/api/agent/approval/:id', (req, res) => {
      if (!this.deps.agentApprovals) {
        res.status(501).json({ error: 'Approvals not enabled' });
        return;
      }
      const parsed = z.object({ decision: z.enum(['allow', 'deny']) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid decision' });
        return;
      }
      const ok = this.deps.agentApprovals.resolveApproval(req.params.id, parsed.data.decision);
      res.json({ ok, pending: this.deps.agentApprovals.listPending() });
    });

    // --- Ask Bubob About PC Screen (Vision AI) ---
    this.app.post('/api/screen-chat', async (req, res) => {
      const parsed = z
        .object({
          question: z.string().min(1).max(2000),
          includeScreen: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid screen-chat payload' });
        return;
      }
      try {
        let screenshotBase64: string | null = null;
        if (parsed.data.includeScreen !== false) {
          const buf = await this.deps.system.captureScreenshotJpeg(1280, 70);
          screenshotBase64 = buf.toString('base64');
        }
        const result = await askVisionModel({
          question: parsed.data.question,
          screenshotJpegBase64: screenshotBase64,
          settings: this.deps.getSettings(),
        });
        if (result.inputTokens > 0 || result.outputTokens > 0) {
          this.deps.aiTracker.addManualEntry({
            provider: result.provider,
            model: result.model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            note: 'Ask Screen',
          });
          this.broadcast('ai', this.deps.aiTracker.getStats());
        }
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.get('/api/snapshot', (_req, res) => {
      res.json(this.deps.getSnapshot());
    });

    // Lets an already-paired phone on LAN automatically learn or refresh the PC's Supabase Relay config.
    this.app.get('/api/relay-config', (_req, res) => {
      res.json({ relay: this.deps.getRelayQrFields?.() ?? null });
    });

    // --- Antigravity Quota Calibration & Budget ---
    this.app.post('/api/ai/quota/calibrate', (req, res) => {
      const parsed = z
        .object({
          remainingPercent: z.number().min(0).max(100).nullable().optional(),
          limitTokens: z.number().min(50_000).max(100_000_000).optional(),
          windowHours: z.number().min(1).max(24).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quota calibration payload' });
        return;
      }
      const patch: Partial<AppSettings> = {};
      if (parsed.data.limitTokens !== undefined) {
        patch.antigravityQuotaLimitTokens = Math.round(parsed.data.limitTokens);
      }
      if (parsed.data.windowHours !== undefined) {
        patch.antigravityQuotaWindowHours = Math.round(parsed.data.windowHours);
      }
      if (parsed.data.remainingPercent !== undefined) {
        patch.antigravityCalibratedRemainingPct = parsed.data.remainingPercent;
        patch.antigravityCalibratedAt = parsed.data.remainingPercent === null ? null : Date.now();
      }
      this.deps.onUpdateSettings?.(patch);
      const stats = this.deps.aiTracker.getStats();
      this.broadcast('ai', stats);
      res.json({ ok: true, ai: stats });
    });

    // --- Office Brief / Meeting Recorder, Transcript Notepad & Auto Action Plan ---
    this.app.get('/api/meetings', (_req, res) => {
      res.json({ meetings: this.deps.meetings?.list() ?? [] });
    });

    this.app.post(
      '/api/meetings/upload-audio',
      express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '45mb' }),
      async (req, res) => {
        if (!this.deps.meetings) {
          res.status(501).json({ error: 'Meetings service unavailable' });
          return;
        }
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) {
          res.status(400).json({ error: 'Empty audio upload' });
          return;
        }
        const rawTitle = req.headers['x-meeting-title'];
        const title = typeof rawTitle === 'string' ? decodeURIComponent(rawTitle) : undefined;
        const durationSec = Number(req.headers['x-meeting-duration'] ?? 0) || 0;
        const locale = typeof req.headers['x-meeting-locale'] === 'string' ? req.headers['x-meeting-locale'] : 'id-ID';
        const rawNotes = req.headers['x-meeting-notes'];
        const extraNotes = typeof rawNotes === 'string' ? decodeURIComponent(rawNotes) : undefined;
        const mimeType = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : 'audio/wav';

        try {
          const note = await this.deps.meetings.createFromAudioBuffer({
            title,
            audioBuffer: buf,
            mimeType,
            durationSec,
            locale,
            extraNotes,
          });
          this.deps.notifications?.pushNotification({
            title: `Brief ready: ${note.title}`,
            body: note.summary.slice(0, 120),
            source: 'voice',
          });
          this.broadcast('meetings', this.deps.meetings.list());
          res.json({ ok: true, meeting: note });
        } catch (err) {
          res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
        }
      },
    );

    this.app.post('/api/meetings/from-transcript', async (req, res) => {
      if (!this.deps.meetings) {
        res.status(501).json({ error: 'Meetings service unavailable' });
        return;
      }
      const parsed = z
        .object({
          title: z.string().max(180).optional(),
          transcript: z.string().min(1).max(200_000),
          durationSec: z.number().min(0).max(86400).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid transcript payload' });
        return;
      }
      try {
        const note = await this.deps.meetings.createFromTranscript({
          title: parsed.data.title,
          transcript: parsed.data.transcript,
          durationSec: parsed.data.durationSec,
          source: 'phone_live',
        });
        this.deps.notifications?.pushNotification({
          title: `Brief ready: ${note.title}`,
          body: note.summary.slice(0, 120),
          source: 'voice',
        });
        this.broadcast('meetings', this.deps.meetings.list());
        res.json({ ok: true, meeting: note });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.patch('/api/meetings/:id', async (req, res) => {
      if (!this.deps.meetings) {
        res.status(501).json({ error: 'Meetings service unavailable' });
        return;
      }
      const parsed = z
        .object({
          title: z.string().max(180).optional(),
          transcript: z.string().max(200_000).optional(),
          summary: z.string().max(20_000).optional(),
          toggleActionId: z.string().optional(),
          addActionText: z.string().max(500).optional(),
          resummarize: z.boolean().optional(),
          pushToTodos: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid meeting update' });
        return;
      }
      const updated = await this.deps.meetings.updateMeeting(req.params.id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Meeting not found' });
        return;
      }
      if (parsed.data.pushToTodos && this.deps.widgets) {
        for (const act of updated.actionPlan) {
          if (!act.done) this.deps.widgets.addTodo(act.text);
        }
      }
      this.broadcast('meetings', this.deps.meetings.list());
      res.json({ ok: true, meeting: updated });
    });

    this.app.delete('/api/meetings/:id', (req, res) => {
      if (!this.deps.meetings) {
        res.status(501).json({ error: 'Meetings service unavailable' });
        return;
      }
      const ok = this.deps.meetings.deleteMeeting(req.params.id);
      this.broadcast('meetings', this.deps.meetings.list());
      res.json({ ok });
    });

    // --- 2-Way Instant Screenshot Sync (Phone <-> Laptop) ---
    this.app.get('/api/screenshots', (_req, res) => {
      res.json({ screenshots: this.deps.screenshots?.list() ?? [] });
    });

    this.app.get('/api/screenshots/:id/image', (req, res) => {
      const item = this.deps.screenshots?.getById(req.params.id);
      if (!item || !fs.existsSync(item.filePath)) {
        res.status(404).json({ error: 'Screenshot not found' });
        return;
      }
      const ext = item.filePath.toLowerCase().endsWith('.jpg') || item.filePath.toLowerCase().endsWith('.jpeg')
        ? 'image/jpeg'
        : 'image/png';
      res.setHeader('Content-Type', ext);
      fs.createReadStream(item.filePath).pipe(res);
    });

    this.app.post(
      '/api/screenshots/upload',
      express.raw({ type: ['image/*', 'application/octet-stream'], limit: '25mb' }),
      (req, res) => {
        if (!this.deps.onPhoneScreenshotBuffer) {
          res.status(501).json({ error: 'Screenshot sync unavailable' });
          return;
        }
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) {
          res.status(400).json({ error: 'Empty image upload' });
          return;
        }
        const rawName = req.headers['x-screenshot-name'];
        const name = typeof rawName === 'string' ? decodeURIComponent(rawName) : undefined;
        const mimeType = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : 'image/png';
        const result = this.deps.onPhoneScreenshotBuffer(buf, name, mimeType);
        res.json({ ok: true, ...result });
      },
    );

    this.app.delete('/api/screenshots/:id', (req, res) => {
      const ok = this.deps.screenshots?.deleteItem(req.params.id) ?? false;
      res.json({ ok });
    });

    // --- Bubob Full-Screen Ambient / Standby Lock Display ---
    this.app.post('/api/standby', (req, res) => {
      const parsed = z.object({ active: z.boolean().optional() }).safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid standby payload' });
        return;
      }
      const active = this.deps.onStandbyToggle?.(parsed.data.active) ?? false;
      res.json({ ok: true, standbyActive: active });
    });

    this.app.get('/api/processes', async (req, res) => {
      try {
        const limit = Number(req.query.limit ?? 8);
        const list = await this.deps.system.getTopProcesses(limit);
        res.json({ processes: list });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/power', async (req, res) => {
      const parsed = z.object({ action: PowerActionSchema }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid power action' });
        return;
      }
      try {
        await this.deps.system.executePower(parsed.data.action);
        res.json({ ok: true, action: parsed.data.action });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/power/timer', (req, res) => {
      const parsed = z
        .object({
          action: PowerActionSchema,
          minutes: z.number().min(0.2).max(1440),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid timer payload' });
        return;
      }
      const state = this.deps.shutdownTimer.schedule(parsed.data.action, parsed.data.minutes);
      res.json(state);
    });

    this.app.delete('/api/power/timer', (_req, res) => {
      const state = this.deps.shutdownTimer.cancel();
      res.json(state);
    });

    this.app.get('/api/audio', async (_req, res) => {
      try {
        const state = await this.deps.system.getAudioState();
        this.deps.onAudioUpdated?.(state);
        res.json(state);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/audio/master', async (req, res) => {
      const parsed = z
        .object({
          volume: z.number().min(0).max(100).optional(),
          muted: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid master audio payload' });
        return;
      }
      try {
        const state = await this.deps.system.setMasterVolume(parsed.data.volume, parsed.data.muted);
        this.deps.onAudioUpdated?.(state);
        this.broadcast('audio', state);
        res.json(state);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/audio/app', async (req, res) => {
      const parsed = z
        .object({
          pid: z.number().int().positive(),
          volume: z.number().min(0).max(100).optional(),
          muted: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid app audio payload' });
        return;
      }
      try {
        const result = await this.deps.system.setAppVolume(
          parsed.data.pid,
          parsed.data.volume,
          parsed.data.muted,
        );
        this.deps.onAudioUpdated?.(result.state);
        this.broadcast('audio', result.state);
        res.json(result.state);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/media', async (req, res) => {
      const parsed = z.object({ action: z.enum(['play_pause', 'next', 'prev', 'stop']) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid media action' });
        return;
      }
      try {
        await this.deps.system.mediaAction(parsed.data.action);
        setTimeout(() => void this.deps.onMediaAction?.(), 260);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.get('/api/brightness', async (_req, res) => {
      try {
        const state = await this.deps.system.getBrightness();
        this.deps.onBrightnessUpdated?.(state);
        res.json(state);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/brightness', async (req, res) => {
      const parsed = z.object({ brightness: z.number().min(0).max(100) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid brightness value' });
        return;
      }
      try {
        const state = await this.deps.system.setBrightness(parsed.data.brightness);
        this.deps.onBrightnessUpdated?.(state);
        this.broadcast('brightness', state);
        res.json(state);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.get('/api/clipboard', (_req, res) => {
      res.json({ text: this.deps.system.readClipboard() });
    });

    this.app.post('/api/clipboard', (req, res) => {
      const parsed = z.object({ text: z.string().max(100_000) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid clipboard text' });
        return;
      }
      this.deps.system.writeClipboard(parsed.data.text);
      res.json({ ok: true });
    });

    this.app.get('/api/screenshot', async (req, res) => {
      try {
        const maxWidth = Number(req.query.maxWidth ?? 1280);
        const quality = Number(req.query.quality ?? 70);
        const jpeg = await this.deps.system.captureScreenshotJpeg(maxWidth, quality);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.send(jpeg);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/pomodoro', (req, res) => {
      const parsed = z
        .object({
          action: z.enum(['start', 'pause', 'toggle', 'reset', 'skip', 'mode']),
          phase: z.enum(['idle', 'focus', 'short_break', 'long_break']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid pomodoro action' });
        return;
      }
      let state;
      switch (parsed.data.action) {
        case 'start': state = this.deps.pomodoro.start(); break;
        case 'pause': state = this.deps.pomodoro.pause(); break;
        case 'toggle': state = this.deps.pomodoro.toggle(); break;
        case 'reset': state = this.deps.pomodoro.reset(); break;
        case 'skip': state = this.deps.pomodoro.skip(); break;
        case 'mode': state = this.deps.pomodoro.setMode((parsed.data.phase ?? 'focus') as PomodoroPhase); break;
      }
      res.json(state);
    });

    this.app.post('/api/ai/log', (req, res) => {
      const parsed = z
        .object({
          provider: z.string().min(1).max(60),
          model: z.string().min(1).max(80),
          inputTokens: z.number().min(0),
          outputTokens: z.number().min(0),
          cachedTokens: z.number().min(0).optional(),
          costUsd: z.number().min(0).optional(),
          note: z.string().max(200).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid AI log entry' });
        return;
      }
      const entry = this.deps.aiTracker.addManualEntry(parsed.data);
      this.broadcast('ai', this.deps.aiTracker.getStats());
      res.json({ ok: true, entry, stats: this.deps.aiTracker.getStats() });
    });

    this.app.post('/api/shortcuts/:id/run', async (req, res) => {
      const settings = this.deps.getSettings();
      const shortcut = settings.shortcuts.find((s) => s.id === req.params.id);
      if (!shortcut) {
        res.status(404).json({ error: 'Shortcut not found' });
        return;
      }
      try {
        const result = await this.executeShortcut(shortcut);
        res.json({ ok: true, shortcut: shortcut.name, ...result });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/terminal/run', async (req, res) => {
      const settings = this.deps.getSettings();
      if (!settings.allowArbitraryTerminal) {
        res.status(403).json({
          error: 'Arbitrary terminal execution is disabled. Enable it in Desktop Settings or use Shortcuts.',
        });
        return;
      }
      const parsed = z.object({ command: z.string().min(1).max(500) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid command' });
        return;
      }
      const output = await this.runShellCommand(parsed.data.command);
      res.json(output);
    });

    // --- Bubob NotchPixel & Phone Voice Deck Endpoints ---
    this.app.get('/api/audio/devices', async (_req, res) => {
      if (!this.deps.system.getAudioDevices) {
        res.json({ outputs: [], inputs: [] });
        return;
      }
      try {
        res.json(await this.deps.system.getAudioDevices());
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/audio/device', async (req, res) => {
      const parsed = z.object({ deviceId: z.string().min(1) }).safeParse(req.body);
      if (!parsed.success || !this.deps.system.setDefaultAudioDevice) {
        res.status(400).json({ error: 'Invalid audio device request' });
        return;
      }
      try {
        const result = await this.deps.system.setDefaultAudioDevice(parsed.data.deviceId);
        this.deps.onAudioUpdated?.(result.audio);
        this.broadcast('audio', result.audio);
        res.json(result);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.get('/api/mic', async (_req, res) => {
      if (!this.deps.system.getMicState) {
        res.json({ available: false, muted: false, volume: 0, deviceName: '', inUse: false, activeApps: [], callStartedAt: null });
        return;
      }
      try {
        const mic = await this.deps.system.getMicState();
        res.json(mic);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/mic', async (req, res) => {
      if (!this.deps.system.setMicState) {
        res.status(501).json({ error: 'Mic control unavailable' });
        return;
      }
      const parsed = z.object({
        muted: z.boolean().optional(),
        volume: z.number().min(0).max(100).optional(),
        toggle: z.boolean().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid mic payload' });
        return;
      }
      try {
        const mic = await this.deps.system.setMicState(parsed.data);
        this.deps.onMicUpdated?.(mic);
        this.broadcast('mic', mic);
        res.json(mic);
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.get('/api/voice/devices', async (_req, res) => {
      if (!this.deps.system.listWaveOutDevices) {
        res.json({ devices: [] });
        return;
      }
      try {
        res.json({ devices: await this.deps.system.listWaveOutDevices() });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    // Voice-to-Desktop text/command/chat from phone microphone speech recognition
    this.app.post('/api/voice/text', async (req, res) => {
      const parsed = z.object({
        text: z.string().min(1).max(2000),
        mode: z.enum(['type', 'notify', 'ask']).default('type'),
        includeScreen: z.boolean().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid voice text payload' });
        return;
      }
      try {
        this.voiceState = { ...this.voiceState, lastTranscript: parsed.data.text };
        this.deps.onVoiceStateChanged?.(this.voiceState);

        if (parsed.data.mode === 'type') {
          await this.deps.system.typeText(parsed.data.text);
          this.deps.notifications?.pushNotification({
            title: 'Voice typed from phone',
            body: parsed.data.text,
            source: 'voice',
          });
          res.json({ ok: true, mode: 'type', text: parsed.data.text });
          return;
        }
        if (parsed.data.mode === 'notify') {
          this.deps.notifications?.pushNotification({
            title: 'Phone Voice Message',
            body: parsed.data.text,
            source: 'voice',
          });
          res.json({ ok: true, mode: 'notify', text: parsed.data.text });
          return;
        }
        let screenshotBase64: string | null = null;
        if (parsed.data.includeScreen !== false) {
          const buf = await this.deps.system.captureScreenshotJpeg(1280, 70);
          screenshotBase64 = buf.toString('base64');
        }
        const answer = await askVisionModel({
          question: parsed.data.text,
          screenshotJpegBase64: screenshotBase64,
          settings: this.deps.getSettings(),
        });
        this.deps.notifications?.pushNotification({
          title: 'Bubob Voice Answer',
          body: answer.answer.slice(0, 220),
          source: 'voice',
        });
        res.json({ ok: true, mode: 'ask', ...answer });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    this.app.post('/api/capture/color', async (_req, res) => {
      if (!this.deps.system.pickColorAtCursor) {
        res.status(501).json({ error: 'Color picker unavailable' });
        return;
      }
      try {
        const picked = await this.deps.system.pickColorAtCursor();
        this.deps.system.writeClipboard(picked.hex);
        this.deps.onColorPicked?.(picked);
        res.json({ ok: true, color: picked });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.post('/api/system/quick', async (req, res) => {
      const parsed = z.object({
        action: z.enum(['power_mode', 'open_uri']),
        value: z.string().min(1).max(120),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quick system payload' });
        return;
      }
      try {
        if (parsed.data.action === 'power_mode' && this.deps.system.setPowerMode) {
          const mode = parsed.data.value as 'balanced' | 'high_performance' | 'power_saver';
          res.json(await this.deps.system.setPowerMode(mode));
          return;
        }
        if (parsed.data.action === 'open_uri' && this.deps.system.openSettingsUri) {
          res.json(await this.deps.system.openSettingsUri(parsed.data.value));
          return;
        }
        res.status(501).json({ error: 'Action unavailable' });
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
    });

    this.app.get('/api/clipboard/history', (_req, res) => {
      res.json(this.deps.clipboardHistory?.getState() ?? { items: [], snippets: [] });
    });

    this.app.get('/api/reminders', (_req, res) => {
      res.json({ reminders: this.deps.notifications?.getReminders() ?? [] });
    });

    this.app.post('/api/reminders', (req, res) => {
      if (!this.deps.notifications) {
        res.status(501).json({ error: 'Reminders unavailable' });
        return;
      }
      const parsed = z.object({
        title: z.string().min(1).max(140),
        dueAt: z.number(),
        repeat: z.enum(['none', 'daily', 'weekdays', 'weekly']).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid reminder' });
        return;
      }
      const item = this.deps.notifications.addReminder(parsed.data);
      res.json({ ok: true, reminder: item, reminders: this.deps.notifications.getReminders() });
    });

    this.app.post('/api/reminders/:id/done', (req, res) => {
      this.deps.notifications?.completeReminder(req.params.id);
      res.json({ ok: true, reminders: this.deps.notifications?.getReminders() ?? [] });
    });

    this.app.post('/api/reminders/:id/snooze', (req, res) => {
      const minutes = Number(req.body?.minutes ?? 10);
      this.deps.notifications?.snoozeReminder(req.params.id, minutes);
      res.json({ ok: true, reminders: this.deps.notifications?.getReminders() ?? [] });
    });

    this.app.get('/api/widgets', (_req, res) => {
      res.json(this.deps.widgets?.getState() ?? {});
    });

    this.app.post('/api/widgets/todo', (req, res) => {
      if (!this.deps.widgets) {
        res.status(501).json({ error: 'Widgets unavailable' });
        return;
      }
      const parsed = z.object({
        action: z.enum(['add', 'toggle', 'delete']),
        text: z.string().max(200).optional(),
        id: z.string().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid todo payload' });
        return;
      }
      if (parsed.data.action === 'add' && parsed.data.text) {
        this.deps.widgets.addTodo(parsed.data.text);
      } else if (parsed.data.action === 'toggle' && parsed.data.id) {
        this.deps.widgets.toggleTodo(parsed.data.id);
      } else if (parsed.data.action === 'delete' && parsed.data.id) {
        this.deps.widgets.deleteTodo(parsed.data.id);
      }
      res.json({ ok: true, widgets: this.deps.widgets.getState() });
    });

    this.app.post('/api/widgets/note', (req, res) => {
      if (!this.deps.widgets) {
        res.status(501).json({ error: 'Widgets unavailable' });
        return;
      }
      const parsed = z.object({ note: z.string().max(8000) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid note' });
        return;
      }
      res.json({ ok: true, widgets: this.deps.widgets.setQuickNote(parsed.data.note) });
    });
  }

  private async executeShortcut(shortcut: QuickShortcut): Promise<{ output?: string }> {
    if (shortcut.kind === 'url') {
      await this.deps.system.openExternalUrl(shortcut.target);
      return { output: `Opened ${shortcut.target}` };
    }
    if (shortcut.kind === 'app') {
      const args = shortcut.args ? shortcut.args.split(' ').filter(Boolean) : [];
      const isDirectExe = fs.existsSync(shortcut.target);
      const child = spawn(shortcut.target, args, {
        detached: true,
        stdio: 'ignore',
        shell: !isDirectExe,
        windowsHide: false,
      });
      child.unref();
      return { output: `Launched ${shortcut.name}` };
    }
    const res = await this.runShellCommand(shortcut.target);
    return { output: res.stdout || res.stderr || `Executed ${shortcut.name}` };
  }

  private runShellCommand(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    return new Promise((resolve) => {
      exec(command, { timeout: 15_000, maxBuffer: 512 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        resolve({
          stdout: (stdout ?? '').toString().slice(0, 8000),
          stderr: (stderr ?? '').toString().slice(0, 4000),
          exitCode: err ? Number((err as any).code ?? 1) : 0,
        });
      });
    });
  }

  private async handleWsMessage(ws: WebSocket, raw: string): Promise<void> {
    try {
      const msg = JSON.parse(raw) as { type?: string; data?: Record<string, any> };
      const d = msg.data ?? {};
      switch (msg.type) {
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', data: { t: Date.now() } }));
          break;
        case 'mouse_move':
          await this.deps.system.moveMouse(Number(d.dx ?? 0), Number(d.dy ?? 0));
          break;
        case 'mouse_click':
          await this.deps.system.clickMouse(
            d.button === 'right' || d.button === 'middle' ? d.button : 'left',
            d.action === 'down' || d.action === 'up' || d.action === 'double' ? d.action : 'click',
          );
          break;
        case 'timer_start':
          if (Number(d.minutes) > 0) this.deps.timers?.start(Number(d.minutes), typeof d.label === 'string' ? d.label : undefined);
          break;
        case 'timer_pause':
          if (typeof d.id === 'string') this.deps.timers?.pause(d.id, Boolean(d.paused));
          break;
        case 'timer_cancel':
          if (typeof d.id === 'string') this.deps.timers?.cancel(d.id);
          break;
        case 'privacy_blur':
          this.deps.onPrivacyBlur?.(Boolean(d.on));
          break;
        case 'keep_awake': {
          const m = d.minutes;
          this.deps.onKeepAwake?.(m === null || m === undefined || m === false ? null : Math.max(0, Math.min(24 * 60, Number(m) || 0)));
          break;
        }
        case 'screen_start':
          this.startScreenStream(ws, d.fps, d.maxWidth, d.quality);
          break;
        case 'screen_stop':
          this.stopScreenStream(ws);
          break;
        case 'pointer_abs': {
          const x = Number(d.x);
          const y = Number(d.y);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !this.deps.system.setCursorAbs) break;
          await this.deps.system.setCursorAbs(Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y)));
          const action = String(d.action ?? 'move');
          if (action === 'click') await this.deps.system.clickMouse('left', 'click');
          else if (action === 'double') await this.deps.system.clickMouse('left', 'double');
          else if (action === 'right') await this.deps.system.clickMouse('right', 'click');
          else if (action === 'down') await this.deps.system.clickMouse('left', 'down');
          else if (action === 'up') await this.deps.system.clickMouse('left', 'up');
          break;
        }
        case 'mouse_scroll':
          await this.deps.system.scrollMouse(Number(d.deltaY ?? 0), Number(d.deltaX ?? 0));
          break;
        case 'key_text':
          if (typeof d.text === 'string' && d.text.length <= 500) {
            await this.deps.system.typeText(d.text);
          }
          break;
        case 'key_combo':
          if (typeof d.combo === 'string' && d.combo.length <= 64) {
            await this.deps.system.sendKeyCombo(d.combo);
          }
          break;
        case 'volume_master': {
          const audio = await this.deps.system.setMasterVolume(
            typeof d.volume === 'number' ? d.volume : undefined,
            typeof d.muted === 'boolean' ? d.muted : undefined,
          );
          this.deps.onAudioUpdated?.(audio);
          this.broadcast('audio', audio);
          break;
        }
        case 'volume_app': {
          if (typeof d.pid === 'number') {
            const res = await this.deps.system.setAppVolume(
              d.pid,
              typeof d.volume === 'number' ? d.volume : undefined,
              typeof d.muted === 'boolean' ? d.muted : undefined,
            );
            this.deps.onAudioUpdated?.(res.state);
            this.broadcast('audio', res.state);
          }
          break;
        }
        case 'brightness_set': {
          if (typeof d.brightness === 'number') {
            const b = await this.deps.system.setBrightness(d.brightness);
            this.deps.onBrightnessUpdated?.(b);
            this.broadcast('brightness', b);
          }
          break;
        }
        case 'voice_start': {
          const sampleRate = typeof d.sampleRate === 'number' ? d.sampleRate : 16000;
          const deviceIndex = typeof d.deviceIndex === 'number' ? d.deviceIndex : -1;
          const gain = typeof d.gain === 'number' ? d.gain : 1.0;
          this.activeVoiceClient = ws;
          await this.deps.system.voiceStart?.(sampleRate, deviceIndex, gain);
          this.voiceState = {
            ...this.voiceState,
            active: true,
            speakerName: typeof d.speakerName === 'string' && d.speakerName.trim() ? d.speakerName.trim() : 'Phone Mic',
            deviceIndex,
            gain,
            level: 0,
            startedAt: Date.now(),
          };
          this.deps.onVoiceStateChanged?.(this.voiceState);
          this.broadcast('voice', this.voiceState);
          break;
        }
        case 'voice_chunk': {
          if (
            this.activeVoiceClient === ws &&
            typeof d.pcmBase64 === 'string' &&
            d.pcmBase64.length > 0 &&
            this.deps.system.voiceChunk
          ) {
            const gain = typeof d.gain === 'number' ? d.gain : undefined;
            const res = await this.deps.system.voiceChunk(d.pcmBase64, gain);
            if (this.activeVoiceClient !== ws) break;
            this.voiceState = {
              ...this.voiceState,
              active: true,
              level: typeof res?.level === 'number' ? res.level : 0,
              gain: gain ?? this.voiceState.gain,
            };
            this.deps.onVoiceStateChanged?.(this.voiceState);
          }
          break;
        }
        case 'voice_gain': {
          if (typeof d.gain === 'number') {
            await this.deps.system.voiceSetGain?.(d.gain);
            this.voiceState = { ...this.voiceState, gain: d.gain };
            this.deps.onVoiceStateChanged?.(this.voiceState);
            this.broadcast('voice', this.voiceState);
          }
          break;
        }
        case 'voice_stop': {
          if (this.activeVoiceClient === ws) {
            this.activeVoiceClient = null;
          }
          await this.stopVoiceIntercom();
          break;
        }
      }
    } catch {
      // Ignore malformed client WS messages.
    }
  }

  private async stopVoiceIntercom(): Promise<void> {
    try {
      await this.deps.system.voiceStop?.();
    } catch {
      // ignore
    }
    this.voiceState = {
      ...this.voiceState,
      active: false,
      level: 0,
      startedAt: null,
    };
    this.deps.onVoiceStateChanged?.(this.voiceState);
    this.broadcast('voice', this.voiceState);
  }
}
