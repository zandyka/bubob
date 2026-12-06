import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { CodingTracker, extractProjectName } from '../electron/services/codingTracker';
import { DEFAULT_SETTINGS, LocalStorageService } from '../electron/services/storage';
import { parseWakaTimeCfg, WakaTimeService } from '../electron/services/wakatimeService';

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-coding-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CodingTracker', () => {
  it('extracts project name from VS Code and JetBrains titles', () => {
    expect(extractProjectName('App.tsx - widget-desktop - Visual Studio Code', 'code')).toBe('widget-desktop');
    expect(extractProjectName('MainActivity.kt – mobile-remote', 'studio64')).toBe('MainActivity.kt');
  });

  it('tracks active IDE seconds and pauses when idle or in non-IDE app', () => {
    const storage = new LocalStorageService(makeTmpDir());
    const tracker = new CodingTracker(storage, DEFAULT_SETTINGS.trackedProcesses, 60);
    const now = new Date('2026-12-03T10:00:00');

    // Active coding in VS Code
    let stats = tracker.recordSample(
      {
        pid: 100,
        processName: 'Code',
        exePath: 'C:\\VSCode\\Code.exe',
        windowTitle: 'main.ts - nexo - Visual Studio Code',
        idleMs: 1000,
        timestamp: now.getTime(),
      },
      30,
      now,
    );
    expect(stats.isCodingNow).toBe(true);
    expect(stats.todaySeconds).toBe(30);
    expect(stats.activeApp).toBe('VS Code');
    expect(stats.activeProject).toBe('nexo');

    // Idle in VS Code -> should NOT increment
    stats = tracker.recordSample(
      {
        pid: 100,
        processName: 'Code',
        exePath: '',
        windowTitle: 'main.ts - nexo - Visual Studio Code',
        idleMs: 75_000,
        timestamp: now.getTime(),
      },
      30,
      now,
    );
    expect(stats.isCodingNow).toBe(false);
    expect(stats.isIdle).toBe(true);
    expect(stats.todaySeconds).toBe(30);

    // Non-IDE browser -> should NOT increment
    stats = tracker.recordSample(
      {
        pid: 200,
        processName: 'chrome',
        exePath: '',
        windowTitle: 'YouTube',
        idleMs: 500,
        timestamp: now.getTime(),
      },
      30,
      now,
    );
    expect(stats.isCodingNow).toBe(false);
    expect(stats.todaySeconds).toBe(30);

    // Add 40s more to hit >= 60s threshold for streak
    stats = tracker.recordSample(
      {
        pid: 100,
        processName: 'Antigravity',
        exePath: '',
        windowTitle: 'index.ts — nexo — Antigravity',
        idleMs: 500,
        timestamp: now.getTime(),
      },
      40,
      now,
    );
    expect(stats.todaySeconds).toBe(70);
    expect(stats.streakDays).toBe(1);
    expect(stats.byAppToday['VS Code']).toBe(30);
    expect(stats.byAppToday['Antigravity']).toBe(40);
  });

  it('parses ~/.wakatime.cfg and non-destructively merges WakaTime totals into CodingTracker', async () => {
    const dir = makeTmpDir();
    const cfgPath = path.join(dir, '.wakatime.cfg');
    fs.writeFileSync(cfgPath, '[settings]\napi_key = waka_test_key_123\napi_url = https://api.wakatime.com/api/v1\n');

    expect(parseWakaTimeCfg(fs.readFileSync(cfgPath, 'utf8'))).toEqual({
      apiKey: 'waka_test_key_123',
      apiUrl: 'https://api.wakatime.com/api/v1',
    });

    const fakeFetch = (async (url: string) => {
      if (url.includes('/status_bar/today')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              grand_total: { total_seconds: 5400 },
              range: { date: '2026-12-06' },
              editors: [{ name: 'Antigravity', total_seconds: 3600 }, { name: 'VS Code', total_seconds: 1800 }],
              projects: [{ name: 'widget desktop', total_seconds: 5400 }],
            },
          }),
        } as unknown as Response;
      }
      // Simulate WakaTime 403 on summaries for plugin API keys — must gracefully keep today's sync!
      return { ok: false, status: 403, json: async () => ({ error: 'plugin key only' }) } as unknown as Response;
    }) as typeof fetch;

    const wt = new WakaTimeService(cfgPath, fakeFetch);
    const now = new Date('2026-12-06T18:00:00');
    const syncRes = await wt.sync(
      { enableWakaTimeSync: true, wakatimeApiKey: '', wakatimeApiUrl: '' },
      now,
    );

    expect(syncRes.status.configured).toBe(true);
    expect(syncRes.status.source).toBe('cfg');
    expect(syncRes.status.error).toBeNull();
    expect(syncRes.status.todaySeconds).toBe(5400);

    const storage = new LocalStorageService(dir);
    const tracker = new CodingTracker(storage, DEFAULT_SETTINGS.trackedProcesses, 60);
    // Record 300s locally first -> WakaTime has 5400s, so merged should jump to 5400s
    tracker.recordSample(
      { pid: 1, processName: 'Code', exePath: '', windowTitle: 'App.tsx - bubob - VS Code', idleMs: 100, timestamp: now.getTime() },
      300,
      now,
    );
    const merged = tracker.mergeWakaTimeSync(syncRes, now);
    expect(merged.todaySeconds).toBe(5400);
    expect(merged.byProjectToday['widget desktop']).toBe(5400);
    expect(merged.byAppToday['Antigravity']).toBe(3600);
    expect(merged.streakDays).toBe(1);
    expect(merged.wakatime?.configured).toBe(true);
  });
});
