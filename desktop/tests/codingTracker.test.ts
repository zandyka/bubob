import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { CodingTracker, extractProjectName } from '../electron/services/codingTracker';
import { DEFAULT_SETTINGS, LocalStorageService } from '../electron/services/storage';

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
});
