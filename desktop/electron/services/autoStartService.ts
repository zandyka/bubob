import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const REG_VALUE_NAME = 'BubobDynamicIsland';
const LEGACY_REG_VALUE_NAME = 'NexoDynamicIsland';

export interface AutoStartStatus {
  enabled: boolean;
  launcherPath: string;
}

export class WindowsAutoStartService {
  private readonly desktopDir: string;
  private readonly launcherVbsPath: string;

  constructor(desktopDir: string) {
    this.desktopDir = desktopDir;
    this.launcherVbsPath = path.join(desktopDir, 'launch-bubob-silent.vbs');
  }

  private resolveElectronExe(): string {
    // If packaged as standalone Electron exe, use process.execPath directly
    if (!process.execPath.toLowerCase().endsWith('node.exe') && fs.existsSync(process.execPath)) {
      return process.execPath;
    }
    const localElectron = path.join(this.desktopDir, 'node_modules', 'electron', 'dist', 'electron.exe');
    if (fs.existsSync(localElectron)) {
      return localElectron;
    }
    return process.execPath;
  }

  private ensureSilentLauncher(): string {
    const electronExe = this.resolveElectronExe();
    const isElectronDevBinary = electronExe.toLowerCase().endsWith('electron.exe');
    const cmd = isElectronDevBinary
      ? `""${electronExe}"" ""${this.desktopDir}""`
      : `""${electronExe}""`;

    // VBS launches Electron silently (window style 0 = hidden) with zero flashing terminal
    const vbs = [
      'Set WshShell = CreateObject("WScript.Shell")',
      `WshShell.CurrentDirectory = "${this.desktopDir.replace(/"/g, '""')}"`,
      `WshShell.Run "${cmd}", 0, False`,
      '',
    ].join('\r\n');

    fs.writeFileSync(this.launcherVbsPath, vbs, 'utf8');
    return this.launcherVbsPath;
  }

  isEnabled(): boolean {
    if (process.platform !== 'win32') return false;
    try {
      const out = execFileSync('reg', ['query', REG_KEY, '/v', REG_VALUE_NAME], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      });
      return out.includes(REG_VALUE_NAME);
    } catch {
      return false;
    }
  }

  setEnabled(enabled: boolean): AutoStartStatus {
    if (process.platform !== 'win32') {
      return { enabled: false, launcherPath: this.launcherVbsPath };
    }

    if (enabled) {
      const vbsPath = this.ensureSilentLauncher();
      const command = `wscript.exe "${vbsPath}"`;
      execFileSync(
        'reg',
        ['add', REG_KEY, '/v', REG_VALUE_NAME, '/t', 'REG_SZ', '/d', command, '/f'],
        { stdio: 'ignore', windowsHide: true },
      );
      try {
        execFileSync('reg', ['delete', REG_KEY, '/v', LEGACY_REG_VALUE_NAME, '/f'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch {
        // Legacy entry absent
      }
      return { enabled: true, launcherPath: vbsPath };
    }

    for (const keyName of [REG_VALUE_NAME, LEGACY_REG_VALUE_NAME]) {
      try {
        execFileSync('reg', ['delete', REG_KEY, '/v', keyName, '/f'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch {
        // Entry already absent
      }
    }
    return { enabled: false, launcherPath: this.launcherVbsPath };
  }
}
