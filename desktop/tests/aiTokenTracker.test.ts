import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { AiTokenTracker, estimateCostUsd } from '../electron/services/aiTokenTracker';
import { formatLocalDateKey } from '../electron/services/codingTracker';
import { DEFAULT_SETTINGS, LocalStorageService } from '../electron/services/storage';

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-ai-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('AiTokenTracker', () => {
  it('parses Antigravity transcripts, Gemini CLI sessions, Claude Code JSONL, and manual logs', () => {
    const root = makeTmpDir();
    const today = new Date();
    const todayIso = today.toISOString();
    const todayKey = formatLocalDateKey(today);

    // 1. Antigravity fixture
    const agDir = path.join(root, 'ag-brain', 'conv-1', '.system_generated', 'logs');
    fs.mkdirSync(agDir, { recursive: true });
    fs.writeFileSync(
      path.join(agDir, 'transcript.jsonl'),
      [
        JSON.stringify({ source: 'user', type: 'message', created_at: todayIso, content: 'a'.repeat(400) }),
        JSON.stringify({ source: 'assistant', type: 'message', created_at: todayIso, content: 'b'.repeat(800) }),
      ].join('\n'),
      'utf8',
    );

    // 2. Gemini CLI fixture
    const gDir = path.join(root, 'gemini-tmp', 'proj1', 'chats');
    fs.mkdirSync(gDir, { recursive: true });
    fs.writeFileSync(
      path.join(gDir, 'session-1.json'),
      JSON.stringify({
        sessionId: 's1',
        messages: [
          {
            id: 'm1',
            timestamp: todayIso,
            model: 'gemini-2.5-pro',
            tokens: { input: 1000, output: 500, cached: 200, thoughts: 100 },
          },
        ],
      }),
      'utf8',
    );

    // 3. Claude Code fixture (including duplicate requestId to test dedup)
    const ccDir = path.join(root, 'claude-proj', 'workspace');
    fs.mkdirSync(ccDir, { recursive: true });
    const ccLine = JSON.stringify({
      requestId: 'req-1',
      timestamp: todayIso,
      message: {
        model: 'claude-sonnet-4',
        usage: { input_tokens: 2000, output_tokens: 400, cache_read_input_tokens: 500 },
      },
    });
    fs.writeFileSync(path.join(ccDir, 'chat.jsonl'), `${ccLine}\n${ccLine}\n`, 'utf8');

    const storage = new LocalStorageService(path.join(root, 'data'));
    const tracker = new AiTokenTracker(storage, DEFAULT_SETTINGS, {
      antigravityBrainDir: path.join(root, 'ag-brain'),
      geminiTmpDir: path.join(root, 'gemini-tmp'),
      claudeProjectsDir: path.join(root, 'claude-proj'),
    });

    const stats = tracker.refreshSync(today);
    const ag = stats.sources.find((s) => s.source === 'antigravity')!;
    const gcli = stats.sources.find((s) => s.source === 'gemini_cli')!;
    const cc = stats.sources.find((s) => s.source === 'claude_code')!;

    expect(ag.estimated).toBe(true);
    expect(ag.todayTokens).toBe(300); // (400 + 800) / 4
    expect(gcli.todayTokens).toBe(1600); // 1000 + 500 + 100
    expect(cc.todayTokens).toBe(2400); // 2000 + 400 (deduplicated)

    // 4. Manual entry
    const entry = tracker.addManualEntry({
      provider: 'OpenAI',
      model: 'gpt-4o',
      inputTokens: 10_000,
      outputTokens: 2_000,
    });
    expect(entry.date).toBe(todayKey);
    expect(entry.costUsd).toBe(estimateCostUsd('gpt-4o', 10_000, 2_000, DEFAULT_SETTINGS.modelPricingPer1M));

    const after = tracker.getStats();
    expect(after.todayTokens).toBe(300 + 1600 + 2400 + 12_000);
  });
});
