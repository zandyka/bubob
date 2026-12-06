import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ClipboardState, CommandResult } from '../../shared/types';
import { calculate, fuzzyScore, parseCommand } from '../../shared/commandLogic';

export interface CommandAction {
  id: string;
  title: string;
  group: 'Actions' | 'Bubob';
  keywords: string;
  icon: string;
  /** Destructive actions ask for a second Enter. */
  confirm?: boolean;
  run: () => Promise<string | void> | string | void;
}

export interface CommandDeps {
  actions: () => CommandAction[];
  clipboard: () => ClipboardState;
  copyText: (text: string) => void;
  pasteText: (text: string) => Promise<void>;
  copyClipboardItem: (id: string) => boolean;
  openUrl: (url: string) => Promise<void>;
  openPath: (p: string) => Promise<string>;
  startTimer: (minutes: number, label: string) => string;
  killPort: (port: number) => Promise<string>;
  translate: (text: string) => Promise<string>;
  askAgent: (text: string) => Promise<string>;
  agentLabel: () => string;
}

export interface RunOutcome {
  ok: boolean;
  message?: string;
  /** Keep the bar open (show the message) instead of hiding. */
  stay?: boolean;
  /** Ask the user to press Enter again. */
  confirm?: boolean;
  value?: string;
}

interface AppEntry {
  name: string;
  path: string;
}

/** Start Menu shortcuts (machine + user), indexed lazily and cached for 10 minutes. */
export class AppIndex {
  private apps: AppEntry[] = [];
  private builtAt = 0;
  private building: Promise<void> | null = null;

  constructor(private readonly roots: string[] = defaultStartMenuRoots()) {}

  get(): AppEntry[] {
    if (Date.now() - this.builtAt > 10 * 60_000 && !this.building) {
      this.building = this.build().finally(() => (this.building = null));
    }
    return this.apps;
  }

  async ready(): Promise<void> {
    this.get();
    if (this.building) await this.building;
  }

  private async build(): Promise<void> {
    const found = new Map<string, AppEntry>();
    const walk = async (dir: string, depth: number) => {
      if (depth > 4) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full, depth + 1);
        else if (/\.(lnk|url)$/i.test(e.name)) {
          const name = e.name.replace(/\.(lnk|url)$/i, '');
          if (/uninstall|readme|help|documentation|license|website/i.test(name)) continue;
          if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, path: full });
        }
      }
    };
    for (const root of this.roots) await walk(root, 0);
    this.apps = [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
    this.builtAt = Date.now();
  }
}

export function defaultStartMenuRoots(): string[] {
  const programData = process.env.ProgramData ?? 'C:\\ProgramData';
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
  return [
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
}

export class CommandService {
  private pendingConfirm: { id: string; at: number } | null = null;

  constructor(
    private readonly deps: CommandDeps,
    private readonly apps: AppIndex = new AppIndex(),
  ) {}

  warm(): void {
    void this.apps.ready();
  }

  /** Fast, synchronous ranking — runs on every keystroke. */
  query(raw: string, limit = 9): CommandResult[] {
    const text = raw.trim();
    const results: Array<CommandResult & { score: number }> = [];
    const actions = this.deps.actions();

    if (!text) {
      return actions
        .filter((a) => a.group === 'Actions')
        .slice(0, limit)
        .map((a) => ({ id: `action:${a.id}`, title: a.title, group: a.group, icon: a.icon }));
    }

    const value = calculate(text);
    if (value !== null) {
      results.push({ id: 'calc', title: `= ${formatNumber(value)}`, subtitle: 'Enter copies the answer', group: 'Calculator', icon: 'calculator', value: String(value), score: 5000 });
    }

    const parsed = parseCommand(text);
    if (parsed?.kind === 'timer') {
      results.push({ id: `timer:${parsed.minutes}:${parsed.label}`, title: `Start a ${formatMinutesLabel(parsed.minutes)} timer`, subtitle: parsed.label || undefined, group: 'Timers', icon: 'timer', score: 4800 });
    } else if (parsed?.kind === 'killport') {
      results.push({ id: `killport:${parsed.port}`, title: `Stop whatever is using port ${parsed.port}`, subtitle: 'Enter twice to confirm', group: 'Ports', icon: 'plug', score: 4800 });
    } else if (parsed?.kind === 'translate') {
      results.push({ id: 'translate', title: 'Translate', subtitle: parsed.text, group: 'AI', icon: 'languages', score: 4800 });
    } else if (parsed?.kind === 'ask') {
      results.push({ id: 'ask', title: `Ask ${this.deps.agentLabel()}`, subtitle: parsed.text, group: 'AI', icon: 'bot', score: 4800 });
    } else if (parsed?.kind === 'url') {
      results.push({ id: `url:${parsed.url}`, title: `Open ${parsed.url.replace(/^https?:\/\//, '')}`, group: 'Web', icon: 'globe', score: 4500 });
    }

    for (const a of actions) {
      const s = Math.max(fuzzyScore(text, a.title), fuzzyScore(text, a.keywords) * 0.8);
      if (s > 0) results.push({ id: `action:${a.id}`, title: a.title, group: a.group, icon: a.icon, score: s + 50 });
    }
    for (const app of this.apps.get()) {
      const s = fuzzyScore(text, app.name);
      if (s > 0) results.push({ id: `app:${app.path}`, title: app.name, subtitle: 'App', group: 'Apps', icon: 'app', score: s });
    }
    const clip = this.deps.clipboard();
    for (const sn of clip.snippets) {
      const s = Math.max(fuzzyScore(text.replace(/^;/, ''), sn.title), fuzzyScore(text.replace(/^;/, ''), sn.tag || ''));
      if (s > 0) results.push({ id: `snippet:${sn.id}`, title: sn.title, subtitle: sn.body.slice(0, 80), group: 'Snippets', icon: 'text', score: s + 30 });
    }
    if (text.length >= 3) {
      for (const item of clip.items.filter((i) => i.kind !== 'image').slice(0, 60)) {
        if (item.text.toLowerCase().includes(text.toLowerCase())) {
          results.push({ id: `clip:${item.id}`, title: item.text.replace(/\s+/g, ' ').slice(0, 90), subtitle: 'From your clipboard', group: 'Clipboard', icon: 'clipboard', score: 200 });
          if (results.filter((r) => r.group === 'Clipboard').length >= 3) break;
        }
      }
    }

    results.sort((a, b) => b.score - a.score);
    const top = results.slice(0, limit - 1).map(({ score: _s, ...r }) => r);
    if (!top.some((r) => r.group === 'Web')) {
      top.push({ id: `search:${text}`, title: `Search the web for “${text}”`, group: 'Web', icon: 'search' });
    }
    return top;
  }

  async run(id: string, rawText: string): Promise<RunOutcome> {
    const text = rawText.trim();
    if (id === 'calc') {
      const v = calculate(text);
      if (v === null) return { ok: false, message: 'Not a calculation', stay: true };
      this.deps.copyText(String(v));
      return { ok: true, message: `${formatNumber(v)} copied` };
    }
    if (id.startsWith('timer:')) {
      const [, minutes, ...label] = id.split(':');
      return { ok: true, message: this.deps.startTimer(Number(minutes), label.join(':')) };
    }
    if (id.startsWith('killport:')) {
      if (!this.confirmed(id)) return { ok: false, confirm: true, stay: true, message: 'Press Enter again to stop it' };
      return { ok: true, message: await this.deps.killPort(Number(id.slice('killport:'.length))), stay: true };
    }
    if (id === 'translate') {
      const parsed = parseCommand(text);
      const src = parsed?.kind === 'translate' ? parsed.text : text;
      const out = await this.deps.translate(src);
      this.deps.copyText(out);
      return { ok: true, message: 'Translation copied', value: out, stay: true };
    }
    if (id === 'ask') {
      const parsed = parseCommand(text);
      return { ok: true, message: await this.deps.askAgent(parsed?.kind === 'ask' ? parsed.text : text) };
    }
    if (id.startsWith('url:')) {
      await this.deps.openUrl(id.slice(4));
      return { ok: true };
    }
    if (id.startsWith('search:')) {
      await this.deps.openUrl(`https://www.google.com/search?q=${encodeURIComponent(id.slice(7))}`);
      return { ok: true };
    }
    if (id.startsWith('app:')) {
      const err = await this.deps.openPath(id.slice(4));
      return err ? { ok: false, message: err, stay: true } : { ok: true };
    }
    if (id.startsWith('snippet:')) {
      const sn = this.deps.clipboard().snippets.find((s) => s.id === id.slice(8));
      if (!sn) return { ok: false, message: 'Snippet not found', stay: true };
      await this.deps.pasteText(sn.body);
      return { ok: true };
    }
    if (id.startsWith('clip:')) {
      return this.deps.copyClipboardItem(id.slice(5)) ? { ok: true, message: 'Copied' } : { ok: false, stay: true };
    }
    if (id.startsWith('action:')) {
      const action = this.deps.actions().find((a) => a.id === id.slice(7));
      if (!action) return { ok: false, message: 'Unknown action', stay: true };
      if (action.confirm && !this.confirmed(id)) return { ok: false, confirm: true, stay: true, message: 'Press Enter again to confirm' };
      const msg = await action.run();
      return { ok: true, message: msg || undefined };
    }
    return { ok: false, message: 'Unknown command', stay: true };
  }

  /** Static list for the phone's Quick actions screen. */
  phoneActions(): Array<{ id: string; title: string; group: string; hint?: string }> {
    return this.deps.actions().map((a) => ({ id: a.id, title: a.title, group: a.group, hint: a.confirm ? 'Asks to confirm' : undefined }));
  }

  /** Phone runs actions by id; confirmation already happened on the phone. */
  async runAction(id: string): Promise<RunOutcome> {
    const action = this.deps.actions().find((a) => a.id === id);
    if (!action) return { ok: false, message: 'Unknown action' };
    const msg = await action.run();
    return { ok: true, message: msg || undefined };
  }

  private confirmed(id: string): boolean {
    const now = Date.now();
    if (this.pendingConfirm && this.pendingConfirm.id === id && now - this.pendingConfirm.at < 6000) {
      this.pendingConfirm = null;
      return true;
    }
    this.pendingConfirm = { id, at: now };
    return false;
  }
}

function formatNumber(v: number): string {
  return Math.abs(v) >= 1e15 ? v.toExponential(6) : v.toLocaleString('en-US', { maximumFractionDigits: 10 });
}

function formatMinutesLabel(m: number): string {
  if (m < 1) return `${Math.round(m * 60)}-second`;
  if (m >= 60 && m % 60 === 0) return `${m / 60}-hour`;
  return `${Number(m.toFixed(1))}-minute`;
}

/* ── Windows quick toggles ── */

function exec(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, timeout: 15_000 }, (err, out) => (err ? reject(err) : resolve(out.toString()))),
  );
}

const THEME_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';

/** Flips Windows between light and dark (apps + system). Returns the new mode. */
export async function toggleDarkMode(): Promise<'dark' | 'light'> {
  const out = await exec('reg', ['query', THEME_KEY, '/v', 'AppsUseLightTheme']).catch(() => '');
  const isLight = /AppsUseLightTheme\s+REG_DWORD\s+0x1/i.test(out);
  const next = isLight ? '0' : '1';
  await exec('reg', ['add', THEME_KEY, '/v', 'AppsUseLightTheme', '/t', 'REG_DWORD', '/d', next, '/f']);
  await exec('reg', ['add', THEME_KEY, '/v', 'SystemUsesLightTheme', '/t', 'REG_DWORD', '/d', next, '/f']);
  return isLight ? 'dark' : 'light';
}

export async function emptyRecycleBin(): Promise<void> {
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue']);
}
