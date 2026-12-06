import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { describe, expect, it } from 'vitest';
import {
  claudeEventToLines,
  describeTool,
  extractAntigravityVibecode,
  parseAntigravityJsonl,
  parseClaudeJsonl,
  textToLines,
} from '../shared/agentLog';
import { getIndonesianHolidayName } from '../shared/monevSchedule';
import { AgentRunnerService, CLI_SPECS } from '../electron/services/agentRunnerService';
import { jpegSize } from '../electron/server/apiServer';
import { isMonevDue, resolveActivity } from '../src/notch/activity';
import { FALLBACK_SNAPSHOT } from '../src/shared/fallbackSnapshot';

describe('agent log parsing', () => {
  it('turns Claude session rows into prompt / text / tool lines and skips system noise', () => {
    const rows = [
      JSON.stringify({ type: 'user', message: { role: 'user', content: 'Fix the failing test' } }),
      JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>' } }),
      JSON.stringify({
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'Looking at the test now.' },
            { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } },
          ],
        },
      }),
      '{"partial": ',
    ];
    const lines = parseClaudeJsonl(rows);
    expect(lines.map((l) => [l.kind, l.text])).toEqual([
      ['prompt', 'Fix the failing test'],
      ['text', 'Looking at the test now.'],
      ['tool', 'Bash · npm test'],
    ]);
  });

  it('reports stream-json results with cost and errors', () => {
    expect(claudeEventToLines({ type: 'result', result: 'All green', total_cost_usd: 0.0123 })[0]).toMatchObject({
      kind: 'result',
      text: 'All green · $0.012',
    });
    expect(claudeEventToLines({ type: 'result', is_error: true, result: 'Auth failed' })[0].kind).toBe('error');
    expect(claudeEventToLines({ type: 'system', subtype: 'init', model: 'claude-x' })[0].text).toContain('claude-x');
  });

  it('describes tools by their most useful argument and strips ANSI from plain text', () => {
    expect(describeTool('Edit', { file_path: 'src/App.tsx' })).toBe('Edit · src/App.tsx');
    expect(describeTool('Think', {})).toBe('Think');
    expect(textToLines('\u001b[32mok\u001b[0m\n\n  done  ').map((l) => l.text)).toEqual(['ok', 'done']);
  });
});

/** Minimal fake child process so the runner can be tested without real CLIs. */
function fakeSpawn() {
  const calls: Array<{ cmd: string; args: string[]; opts: any; child: any; stdinText: () => string }> = [];
  const spawnFn = ((cmd: string, args: string[], opts: any) => {
    const child = new EventEmitter() as any;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.pid = 4242;
    let written = '';
    child.stdin.on('data', (b: Buffer) => (written += b.toString()));
    calls.push({ cmd, args, opts, child, stdinText: () => written });
    return child;
  }) as any;
  return { spawnFn, calls };
}

const tick = () => new Promise((r) => setTimeout(r, 10));

describe('AgentRunnerService', () => {
  it('sends the prompt over stdin (not the command line) and streams Claude JSON into lines', async () => {
    const { spawnFn, calls } = fakeSpawn();
    const updates: number[] = [];
    let finished = '';
    const runner = new AgentRunnerService((runs) => updates.push(runs.length), (run) => (finished = run.status), spawnFn);

    const run = runner.run('claude_code', 'add a dark mode toggle; rm -rf /', 'C:/proj');
    await tick();
    expect(calls[0].cmd).toBe('claude');
    expect(calls[0].args).toEqual(CLI_SPECS.claude_code.args);
    expect(calls[0].args.join(' ')).not.toContain('dark mode');
    expect(calls[0].stdinText()).toContain('add a dark mode toggle');
    expect(calls[0].opts.cwd).toBe('C:/proj');

    const child = calls[0].child;
    child.stdout.write(`${JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'a.ts' } }] } })}\n`);
    child.stdout.write(`${JSON.stringify({ type: 'result', result: 'Done', total_cost_usd: 0.5 })}`);
    await tick();
    child.emit('close', 0);
    await tick();

    const [listed] = runner.list();
    expect(listed.id).toBe(run.id);
    expect(listed.status).toBe('done');
    expect(listed.costUsd).toBe(0.5);
    expect(listed.lines.map((l) => l.kind)).toEqual(['prompt', 'tool', 'result']);
    expect(finished).toBe('done');
    expect(updates.length).toBeGreaterThan(0);
  });

  it('refuses empty prompts, duplicate runs in one folder, and folders outside the allow-list', () => {
    const { spawnFn } = fakeSpawn();
    const runner = new AgentRunnerService(() => undefined, undefined, spawnFn);
    expect(() => runner.run('codex', '   ', 'C:/p')).toThrow(/empty/i);
    runner.run('codex', 'one', 'C:/p');
    expect(() => runner.run('codex', 'two', 'C:/p')).toThrow(/already running/i);
    expect(AgentRunnerService.resolveCwd('C:/p', ['C:/p'])).toBe('C:/p');
    expect(() => AgentRunnerService.resolveCwd('C:/Windows', ['C:/p'])).toThrow(/not in your/i);
    expect(AgentRunnerService.resolveCwd(undefined, ['C:/a', 'C:/b'])).toBe('C:/a');
  });

  it('runs Antigravity (agy) with shell:false and parses agy stream-json events', async () => {
    const { spawnFn, calls } = fakeSpawn();
    const runner = new AgentRunnerService(() => undefined, undefined, spawnFn);
    runner.run('antigravity', 'summarize repo; echo hi', 'D:/coding/widget desktop');
    await tick();

    expect(calls[0].opts.shell).toBe(false);
    expect(calls[0].opts.cwd).toBe('D:/coding/widget desktop');
    expect(calls[0].args).toContain('-p=summarize repo; echo hi');

    const child = calls[0].child;
    child.stdout.write(`${JSON.stringify({ event: 'init', init: { cwd: 'D:/coding/widget desktop' } })}\n`);
    child.stdout.write(
      `${JSON.stringify({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', text_delta: 'Done checking.' } })}\n`,
    );
    child.stdout.write(
      `${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'All clean', duration_seconds: 6.2 } })}\n`,
    );
    await tick();
    child.emit('close', 0);
    await tick();

    const [r] = runner.list();
    expect(r.cli).toBe('antigravity');
    expect(r.status).toBe('done');
    expect(r.lines.some((l) => l.kind === 'result' && l.text.includes('All clean'))).toBe(true);
  });

  it('marks a missing CLI clearly', async () => {
    const { spawnFn, calls } = fakeSpawn();
    const runner = new AgentRunnerService(() => undefined, undefined, spawnFn);
    runner.run('gemini', 'hello', 'C:/p');
    calls[0].child.emit('close', 9009);
    await tick();
    const [r] = runner.list();
    expect(r.status).toBe('error');
    expect(r.lines[r.lines.length - 1].text).toMatch(/isn't installed/i);
  });
});

describe('remote screen + Monev helpers', () => {
  it('reads JPEG dimensions from the SOF marker', () => {
    // SOI, APP0 (len 4), SOF0 (len 11: precision, h=540, w=960, ...)
    const buf = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x1c, 0x03, 0xc0, 0x01, 0x01, 0x11, 0x00,
    ]);
    expect(jpegSize(buf)).toEqual({ w: 960, h: 540 });
    expect(jpegSize(Buffer.from([1, 2, 3]))).toBeNull();
  });

  it('extracts structured Antigravity vibecode progress (steps, diffs, command tail, project)', () => {
    const rows = [
      JSON.stringify({
        type: 'USER_INPUT',
        created_at: '2026-12-04T10:00:00Z',
        content: 'Fix Flutter lint and build APK',
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-04T10:00:15Z',
        tool_calls: [
          {
            name: 'update_steps',
            args: {
              steps: JSON.stringify([
                { status: 'done', title: 'Pull latest commits' },
                { status: 'in_progress', title: 'Fix Flutter lint' },
                { status: 'pending', title: 'Build Android APK' },
              ]),
            },
          },
          {
            name: 'edit_file',
            args: {
              Path: JSON.stringify('d:\\coding\\widget desktop\\mobile\\lib\\screens\\dashboard_tab.dart'),
              Target: JSON.stringify('const active = false;'),
              Replacement: JSON.stringify('const active = true;\nfinal ready = true;'),
            },
          },
        ],
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-04T10:00:30Z',
        tool_calls: {
          name: 'run_command',
          args: {
            toolSummary: JSON.stringify('Run Flutter analyze & tests'),
            CommandLine: JSON.stringify('flutter analyze'),
          },
        },
      }),
      JSON.stringify({
        type: 'GENERIC',
        created_at: '2026-12-04T10:00:44Z',
        content: 'Created At: ...\nCommand exited with code 0.\n\nCommand output:\nAnalyzing mobile...\nNo issues found!',
      }),
    ];

    const v = extractAntigravityVibecode(rows, {
      status: 'working',
      updatedAt: Date.parse('2026-12-04T10:00:44Z'),
      fallbackProject: 'fallback',
      nowMs: Date.parse('2026-12-04T10:01:00Z'),
    });

    expect(v.project).toBe('widget desktop');
    expect(v.steps).toHaveLength(3);
    expect(v.steps[0].status).toBe('done');
    expect(v.latestDiff?.fileName).toBe('dashboard_tab.dart');
    expect(v.totalAdded).toBe(2);
    expect(v.totalRemoved).toBe(1);
    expect(v.latestCommand?.summary).toBe('Run Flutter analyze & tests');
    expect(v.latestCommand?.status).toBe('done');
    expect(v.latestCommand?.outputTail).toContain('No issues found!');
    expect(v.workedSec).toBe(60);

    const parsedLines = parseAntigravityJsonl(rows);
    expect(parsedLines.some((l) => l.kind === 'tool' && l.text.includes('Editing dashboard_tab.dart'))).toBe(true);
  });

  it('nudges about Monev ONLY on non-holiday weekdays at or after 17:00', () => {
    const base = { ...FALLBACK_SNAPSHOT.monev, connected: true, reminderEnabled: true, todayReminderTime: '17:00' };
    // 2026-12-04 is Friday (regular working weekday)
    const fri = (h: number, m: number) => new Date(2026, 11, 4, h, m).getTime();
    // 2026-12-05 is Saturday, 2026-12-06 is Sunday
    const sat18 = new Date(2026, 11, 5, 18, 0).getTime();
    const sun18 = new Date(2026, 11, 6, 18, 0).getTime();
    // 2026-08-17 is Monday (Hari Kemerdekaan RI), 2026-12-25 is Friday (Hari Raya Natal)
    const aug17 = new Date(2026, 7, 17, 18, 0).getTime();
    const dec25 = new Date(2026, 11, 25, 18, 0).getTime();

    expect(isMonevDue(base, fri(16, 59))).toBe(false);
    expect(isMonevDue({ ...base, todayReminderTime: '14:00' }, fri(15, 0))).toBe(false); // hard 17:00 floor
    expect(isMonevDue(base, fri(17, 0))).toBe(true);
    expect(isMonevDue({ ...base, submittedToday: true }, fri(18, 0))).toBe(false);
    expect(isMonevDue({ ...base, connected: false }, fri(18, 0))).toBe(false);
    expect(isMonevDue(base, sat18)).toBe(false);
    expect(isMonevDue(base, sun18)).toBe(false);
    expect(isMonevDue(base, aug17)).toBe(false);
    expect(isMonevDue(base, dec25)).toBe(false);
    expect(getIndonesianHolidayName(new Date(aug17))).toContain('Kemerdekaan');
    expect(resolveActivity({ ...FALLBACK_SNAPSHOT, monev: base }, fri(18, 0)).kind).toBe('monev');
    expect(resolveActivity({ ...FALLBACK_SNAPSHOT, monev: base }, sat18).kind).toBe('none');
  });
});
