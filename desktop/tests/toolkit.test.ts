import { describe, expect, it, vi } from 'vitest';
import { calculate, cleanUrl, fuzzyScore, parseCommand } from '../shared/commandLogic';
import { AppIndex, CommandService, type CommandAction } from '../electron/services/commandService';
import { displayName, isPartial } from '../electron/services/downloadWatcher';
import { PortService, parseNetstat, parseTasklist } from '../electron/services/portService';
import { TimerService } from '../electron/services/timerService';
import { resolveActivity } from '../src/notch/activity';
import { FALLBACK_SNAPSHOT } from '../src/shared/fallbackSnapshot';

describe('command bar logic', () => {
  it('calculates safely, with precedence, unary minus, power, sqrt and "x"', () => {
    expect(calculate('12*7.5+3')).toBe(93);
    expect(calculate('2+3*4')).toBe(14);
    expect(calculate('(2+3)*4')).toBe(20);
    expect(calculate('-3+5')).toBe(2);
    expect(calculate('2^3^2')).toBe(512);
    expect(calculate('sqrt(16)+1')).toBe(5);
    expect(calculate('3x4')).toBe(12);
    expect(calculate('1,5*2')).toBe(3);
    expect(calculate('42')).toBeNull(); // a bare number is not a calculation
    expect(calculate('process.exit()')).toBeNull();
    expect(calculate('2+')).toBeNull();
    expect(calculate('(1+2')).toBeNull();
  });

  it('cleans tracking parameters but leaves real ones alone', () => {
    expect(cleanUrl('https://shop.id/p?id=7&utm_source=ig&fbclid=abc')).toBe('https://shop.id/p?id=7');
    expect(cleanUrl('https://youtu.be/xyz?si=AbC')).toBe('https://youtu.be/xyz');
    expect(cleanUrl('https://example.com/docs?si=5')).toBeNull(); // "si" only stripped on YouTube/Spotify
    expect(cleanUrl('https://example.com/?q=1')).toBeNull();
    expect(cleanUrl('not a link utm_source=x')).toBeNull();
  });

  it('parses the small command grammar', () => {
    expect(parseCommand('timer 10 tea')).toEqual({ kind: 'timer', minutes: 10, label: 'tea' });
    expect(parseCommand('t 30s')).toEqual({ kind: 'timer', minutes: 0.5, label: '' });
    expect(parseCommand('timer 1 jam rapat')).toEqual({ kind: 'timer', minutes: 60, label: 'rapat' });
    expect(parseCommand('kill 3000')).toEqual({ kind: 'killport', port: 3000 });
    expect(parseCommand('tr selamat pagi')).toEqual({ kind: 'translate', text: 'selamat pagi' });
    expect(parseCommand('ask fix the test')).toEqual({ kind: 'ask', text: 'fix the test' });
    expect(parseCommand('github.com/zandyka')).toEqual({ kind: 'url', url: 'https://github.com/zandyka' });
    expect(parseCommand('1.5')).toBeNull();
    expect(parseCommand('visual studio code')).toBeNull();
  });

  it('ranks prefix matches above scattered ones', () => {
    expect(fuzzyScore('vs', 'VS Code')).toBeGreaterThan(fuzzyScore('vs', 'Adobe Visual Suite'));
    expect(fuzzyScore('xyz', 'Spotify')).toBe(0);
  });
});

describe('CommandService', () => {
  const ran: string[] = [];
  const action = (id: string, title: string, confirm = false): CommandAction => ({
    id, title, group: 'Actions', keywords: title, icon: 'x', confirm, run: () => { ran.push(id); return `${id} ok`; },
  });
  const svc = new CommandService(
    {
      actions: () => [action('dark-mode', 'Toggle dark mode'), action('empty-bin', 'Empty Recycle Bin', true)],
      clipboard: () => ({ items: [{ id: 'c1', kind: 'text', text: 'invoice 2026-12', pinned: false, createdAt: 0 }], snippets: [{ id: 's1', title: 'Signature', body: 'Salam, Paiz', tag: 'sig', createdAt: 0 }] }),
      copyText: vi.fn(),
      pasteText: vi.fn(async () => undefined),
      copyClipboardItem: () => true,
      openUrl: vi.fn(async () => undefined),
      openPath: vi.fn(async () => ''),
      startTimer: (m, l) => `${l || 'Timer'} ${m}`,
      killPort: async (p) => `stopped ${p}`,
      translate: async (t) => `EN(${t})`,
      askAgent: async () => 'sent',
      agentLabel: () => 'Claude Code',
    },
    new AppIndex([]),
  );

  it('puts calculator, timers and matching actions first, and always offers a web search', () => {
    const calc = svc.query('2+2');
    expect(calc[0]).toMatchObject({ id: 'calc', title: '= 4', group: 'Calculator' });
    expect(svc.query('timer 5 eggs')[0].id).toBe('timer:5:eggs');
    expect(svc.query('dark')[0].id).toBe('action:dark-mode');
    expect(svc.query(';sig').some((r) => r.id === 'snippet:s1')).toBe(true);
    expect(svc.query('invoice').some((r) => r.id === 'clip:c1')).toBe(true);
    expect(svc.query('dark').at(-1)?.group).toBe('Web');
  });

  it('asks for a second Enter before destructive actions and port kills', async () => {
    ran.length = 0;
    expect(await svc.run('action:empty-bin', '')).toMatchObject({ ok: false, confirm: true });
    expect(ran).toEqual([]);
    expect(await svc.run('action:empty-bin', '')).toMatchObject({ ok: true, message: 'empty-bin ok' });
    expect((await svc.run('killport:3000', ''))).toMatchObject({ confirm: true });
    expect((await svc.run('killport:3000', ''))).toMatchObject({ ok: true, message: 'stopped 3000' });
  });

  it('translates in place and keeps the bar open with the answer', async () => {
    expect(await svc.run('translate', 'tr selamat pagi')).toMatchObject({ ok: true, stay: true, value: 'EN(selamat pagi)' });
  });

  it('exposes actions to the phone and runs them without a second confirm', async () => {
    expect(svc.phoneActions().find((a) => a.id === 'empty-bin')?.hint).toBe('Asks to confirm');
    expect(await svc.runAction('dark-mode')).toMatchObject({ ok: true });
  });
});

describe('timers', () => {
  it('runs several timers with one wake-up, pauses, resumes and fires', () => {
    vi.useFakeTimers();
    let now = 1_000_000;
    const done: string[] = [];
    const t = new TimerService(() => undefined, (x) => done.push(x.label), () => now);
    const a = t.start(1, 'tea');
    t.start(2, 'stretch');
    now += 30_000;
    expect(t.list().find((x) => x.id === a.id)?.remainingSec).toBe(30);
    t.pause(a.id, true);
    now += 60_000;
    expect(t.list().find((x) => x.id === a.id)?.remainingSec).toBe(30); // paused time doesn't count
    t.pause(a.id, false);
    now += 31_000;
    vi.advanceTimersByTime(31_000);
    expect(done).toContain('tea');
    now += 60_000;
    vi.advanceTimersByTime(60_000);
    expect([...done].sort()).toEqual(['stretch', 'tea']);
    expect(t.list()).toHaveLength(0);
    t.dispose();
    vi.useRealTimers();
  });
});

describe('ports and downloads', () => {
  const netstat = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1188
  TCP    0.0.0.0:5173           0.0.0.0:0              LISTENING       9001
  TCP    127.0.0.1:3000         0.0.0.0:0              LISTENING       4242
  TCP    [::]:5173              [::]:0                 LISTENING       9001
  TCP    192.168.1.5:50000      142.250.4.1:443        ESTABLISHED     7777
`;
  const tasks = `"svchost.exe","1188","Services","0","12,000 K"\r\n"node.exe","9001","Console","1","80,000 K"\r\n"node.exe","4242","Console","1","60,000 K"`;

  it('parses listening ports once per port/pid and names processes', async () => {
    expect(parseNetstat(netstat).map((p) => p.port)).toEqual([135, 3000, 5173]);
    expect(parseTasklist(tasks).get(4242)).toBe('node.exe');
    const svc = new PortService(async (cmd) => (cmd === 'netstat' ? netstat : tasks));
    const list = await svc.list();
    expect(list.find((p) => p.port === 3000)).toMatchObject({ pid: 4242, process: 'node.exe', address: '127.0.0.1' });
  });

  it('refuses to stop system processes or Bubob itself', async () => {
    const calls: string[][] = [];
    const svc = new PortService(async (cmd, args) => {
      calls.push([cmd, ...args]);
      return cmd === 'netstat' ? netstat : tasks;
    });
    await expect(svc.kill(4)).rejects.toThrow();
    await expect(svc.kill(process.pid)).rejects.toThrow();
    await svc.killPort(3000);
    expect(calls.some((c) => c[0] === 'taskkill' && c.includes('4242'))).toBe(true);
  });

  it('recognizes browser partial downloads and names them', () => {
    expect(isPartial('report.pdf.crdownload')).toBe(true);
    expect(isPartial('movie.mkv.part')).toBe(true);
    expect(isPartial('report.pdf')).toBe(false);
    expect(displayName('report.pdf.crdownload')).toBe('report.pdf');
    expect(displayName('Unconfirmed 812345.crdownload')).toBe('Downloading…');
  });

  it('shows timers and downloads as notch live activities', () => {
    const now = Date.now();
    const timer = { id: 't', label: 'tea', durationSec: 60, remainingSec: 60, endsAt: now + 60_000, paused: false };
    expect(resolveActivity({ ...FALLBACK_SNAPSHOT, timers: [timer] }, now)).toMatchObject({ kind: 'timer', label: 'tea' });
    expect(resolveActivity({ ...FALLBACK_SNAPSHOT, timers: [{ ...timer, paused: true, endsAt: null }] }, now).kind).toBe('none');
    expect(
      resolveActivity({ ...FALLBACK_SNAPSHOT, downloads: [{ name: 'a.zip', sizeBytes: 10, updatedAt: now }] }, now),
    ).toMatchObject({ kind: 'download', name: 'a.zip' });
  });
});
