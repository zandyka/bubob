import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ActiveWindowInfo,
  AudioDevicesState,
  AudioState,
  BrightnessState,
  ColorPickResult,
  MediaNowPlaying,
  MicState,
  PowerAction,
  ProcessInfo,
  SystemQuickState,
  TelemetryData,
  WaveOutDevice,
} from '../../shared/types';

interface PendingCall {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class WinHelperBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<string, PendingCall>();
  private disposed = false;
  private readonly exePath: string;

  constructor(exePath?: string) {
    this.exePath = exePath ?? WinHelperBridge.resolveDefaultPath();
  }

  static resolveDefaultPath(): string {
    const candidates = [
      path.resolve(__dirname, '../../../../win-helper/bin/Release/net9.0-windows10.0.19041.0/win-helper.exe'),
      path.resolve(__dirname, '../../../win-helper/bin/Release/net9.0-windows10.0.19041.0/win-helper.exe'),
      path.resolve(process.cwd(), '../win-helper/bin/Release/net9.0-windows10.0.19041.0/win-helper.exe'),
      path.resolve(process.cwd(), 'win-helper/bin/Release/net9.0-windows10.0.19041.0/win-helper.exe'),
      path.resolve(__dirname, '../../../../win-helper/bin/Release/net9.0-windows/win-helper.exe'),
      path.resolve(__dirname, '../../../win-helper/bin/Release/net9.0-windows/win-helper.exe'),
      path.resolve(process.cwd(), '../win-helper/bin/Release/net9.0-windows/win-helper.exe'),
      path.resolve(process.cwd(), 'win-helper/bin/Release/net9.0-windows/win-helper.exe'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return candidates[0];
  }

  start(): void {
    if (this.proc || this.disposed) return;
    if (!fs.existsSync(this.exePath)) {
      console.warn(`[WinHelper] Binary not found at ${this.exePath}`);
      return;
    }

    const child = spawn(this.exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;

    child.stdout.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8');
      let idx: number;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        this.handleLine(line);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      console.error('[WinHelper stderr]', chunk.toString('utf8').trim());
    });

    child.on('exit', () => {
      this.proc = null;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('win-helper exited unexpectedly'));
      }
      this.pending.clear();

      if (!this.disposed) {
        setTimeout(() => this.start(), 1500);
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('win-helper disposed'));
    }
    this.pending.clear();
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }

  private handleLine(line: string): void {
    try {
      const msg = JSON.parse(line) as {
        id?: string;
        ok?: boolean;
        result?: unknown;
        error?: string;
      };
      if (!msg.id) return;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error || 'win-helper error'));
      }
    } catch (err) {
      console.error('[WinHelper parse error]', err);
    }
  }

  call<T>(method: string, params?: Record<string, unknown>, timeoutMs = 4000): Promise<T> {
    if (!this.proc) {
      this.start();
    }
    if (!this.proc) {
      return Promise.reject(new Error(`win-helper not running (${this.exePath})`));
    }

    const id = String(this.nextId++);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`win-helper timeout on ${method}`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ id, method, params: params ?? {} }) + '\n';
      this.proc!.stdin.write(payload, 'utf8');
    });
  }

  getActiveWindow(): Promise<ActiveWindowInfo> {
    return this.call<ActiveWindowInfo>('window.active');
  }

  getTelemetry(): Promise<TelemetryData> {
    return this.call<TelemetryData>('telemetry.get');
  }

  getTopProcesses(limit = 8): Promise<ProcessInfo[]> {
    return this.call<ProcessInfo[]>('telemetry.processes', { limit });
  }

  getAudioState(includeApps = true): Promise<AudioState> {
    return this.call<AudioState>('audio.get', { includeApps });
  }

  /** Output peak meter (0..1) for the live notch equalizer. */
  getAudioPeak(): Promise<{ ok: boolean; peak: number; left: number; right: number }> {
    return this.call('audio.peak', {}, 800);
  }

  /** Caps Lock / Num Lock toggle state + OS clipboard change sequence counter. */
  getLockKeys(): Promise<{ capsLock: boolean; numLock: boolean; clipboardSeq?: number }> {
    return this.call('input.locks', {}, 800);
  }

  getAudioDevices(): Promise<AudioDevicesState> {
    return this.call<AudioDevicesState>('audio.devices');
  }

  setDefaultAudioDevice(deviceId: string): Promise<{ ok: boolean; devices: AudioDevicesState; audio: AudioState }> {
    return this.call('audio.device.set', { deviceId });
  }

  getMicState(): Promise<Omit<MicState, 'callStartedAt'>> {
    return this.call('audio.mic.get');
  }

  setMicState(opts: { muted?: boolean; volume?: number; toggle?: boolean }): Promise<Omit<MicState, 'callStartedAt'>> {
    return this.call('audio.mic.set', opts);
  }

  setMasterVolume(volume?: number, muted?: boolean): Promise<AudioState> {
    return this.call<AudioState>('audio.master', { volume, muted });
  }

  setAppVolume(pid: number, volume?: number, muted?: boolean): Promise<{ updated: boolean; state: AudioState }> {
    return this.call('audio.app', { pid, volume, muted });
  }

  getBrightness(): Promise<BrightnessState> {
    return this.call<BrightnessState>('brightness.get');
  }

  setBrightness(brightness: number): Promise<BrightnessState> {
    return this.call<BrightnessState>('brightness.set', { brightness });
  }

  moveMouse(dx: number, dy: number): Promise<{ ok: boolean }> {
    return this.call('input.mouse.move', { dx: Math.round(dx), dy: Math.round(dy) }, 1000);
  }

  /** Absolute placement in physical pixels. Needs a win-helper built after Dec 2026. */
  setCursorPos(x: number, y: number): Promise<{ ok: boolean }> {
    return this.call('input.mouse.setpos', { x: Math.round(x), y: Math.round(y) }, 1000);
  }

  clickMouse(button: 'left' | 'right' | 'middle', action: 'click' | 'down' | 'up' | 'double' = 'click'): Promise<{ ok: boolean }> {
    return this.call('input.mouse.click', { button, action }, 1500);
  }

  scrollMouse(deltaY: number, deltaX = 0): Promise<{ ok: boolean }> {
    return this.call('input.mouse.scroll', { deltaY: Math.round(deltaY), deltaX: Math.round(deltaX) }, 1000);
  }

  mediaAction(action: 'play_pause' | 'next' | 'prev' | 'stop'): Promise<{ ok: boolean }> {
    return this.call('input.media', { action });
  }

  getNowPlaying(): Promise<MediaNowPlaying> {
    return this.call<MediaNowPlaying>('media.nowplaying');
  }

  async controlMediaSmart(action: 'play_pause' | 'next' | 'prev' | 'stop'): Promise<{ ok: boolean }> {
    try {
      const res = await this.call<{ ok: boolean; handledBySmtc: boolean }>('media.control', { action });
      if (res.handledBySmtc) return { ok: true };
    } catch {
      // Fallback to OS media keys
    }
    return this.mediaAction(action);
  }

  typeText(text: string): Promise<{ ok: boolean }> {
    return this.call('input.text', { text });
  }

  sendKeyCombo(combo: string): Promise<{ ok: boolean }> {
    return this.call('input.combo', { combo });
  }

  executePower(action: PowerAction): Promise<{ ok: boolean }> {
    return this.call('power.execute', { action });
  }

  captureScreenshot(maxWidth = 1280, quality = 70): Promise<{
    width: number;
    height: number;
    mimeType: string;
    dataBase64: string;
    timestamp: number;
  }> {
    return this.call('screenshot.capture', { maxWidth, quality }, 6000);
  }

  pickColorAtCursor(): Promise<ColorPickResult> {
    return this.call<ColorPickResult>('capture.color', {}, 2500);
  }

  getSystemQuickState(): Promise<Omit<SystemQuickState, 'focusAssist'>> {
    return this.call('system.quick.get');
  }

  setPowerMode(mode: 'balanced' | 'high_performance' | 'power_saver'): Promise<{ ok: boolean; powerMode: string }> {
    return this.call('system.powermode', { mode });
  }

  openSettingsUri(uri: string): Promise<{ ok: boolean; uri: string }> {
    return this.call('system.uri', { uri });
  }

  listWaveOutDevices(): Promise<WaveOutDevice[]> {
    return this.call<WaveOutDevice[]>('voice.devices');
  }

  voiceStart(sampleRate = 16000, deviceIndex = -1, gain = 1.0): Promise<{ active: boolean; level: number }> {
    return this.call('voice.start', { sampleRate, deviceIndex, gain }, 3000);
  }

  voiceChunk(pcmBase64: string, gain?: number): Promise<{ ok: boolean; level: number; bufferedMs?: number }> {
    return this.call('voice.chunk', { pcmBase64, gain }, 1500);
  }

  voiceSetGain(gain: number): Promise<{ active: boolean; gain: number }> {
    return this.call('voice.gain', { gain }, 1500);
  }

  voiceStop(): Promise<{ active: boolean }> {
    return this.call('voice.stop', {}, 2000);
  }
}
