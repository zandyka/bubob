import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AiSourceSummary,
  AiSourceType,
  AiTokenStats,
  AiUsageEntry,
  AntigravityQuotaState,
  AppSettings,
} from '../../shared/types';
import { formatLocalDateKey } from './codingTracker';
import { LocalStorageService, PersistedAiStore } from './storage';

interface AntigravityEventSample {
  ts: number;
  tokens: number;
  convId: string;
}

interface CachedFileResult {
  mtimeMs: number;
  size: number;
  entries: AiUsageEntry[];
  agEvents?: AntigravityEventSample[];
}

export interface AiTrackerPaths {
  antigravityBrainDir: string;
  geminiTmpDir: string;
  claudeProjectsDir: string;
}

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  pricing: Record<string, { input: number; output: number }>,
): number {
  const normalized = model.toLowerCase();
  let matched = pricing.default ?? { input: 1.0, output: 4.0 };
  for (const [key, rates] of Object.entries(pricing)) {
    if (key !== 'default' && normalized.includes(key.toLowerCase())) {
      matched = rates;
      break;
    }
  }
  const cost = (inputTokens / 1_000_000) * matched.input + (outputTokens / 1_000_000) * matched.output;
  return Math.round(cost * 10000) / 10000;
}

export class AiTokenTracker {
  private store: PersistedAiStore;
  private fileCache = new Map<string, CachedFileResult>();
  private openRouterSnapshot: { todayCostUsd: number; monthCostUsd: number; fetchedAt: number } | null = null;
  private lastStats: AiTokenStats;
  private readonly paths: AiTrackerPaths;

  constructor(
    private readonly storage: LocalStorageService,
    private settings: AppSettings,
    customPaths?: Partial<AiTrackerPaths>,
  ) {
    this.store = storage.loadAiStore();
    const home = os.homedir();
    this.paths = {
      antigravityBrainDir: customPaths?.antigravityBrainDir ?? path.join(home, '.gemini', 'antigravity', 'brain'),
      geminiTmpDir: customPaths?.geminiTmpDir ?? path.join(home, '.gemini', 'tmp'),
      claudeProjectsDir: customPaths?.claudeProjectsDir ?? path.join(home, '.claude', 'projects'),
    };
    this.lastStats = this.refreshSync();
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
    this.refreshSync();
  }

  addManualEntry(input: {
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    cachedTokens?: number;
    costUsd?: number;
    note?: string;
    source?: AiSourceType;
  }): AiUsageEntry {
    const now = new Date();
    const inputTokens = Math.max(0, Math.round(input.inputTokens || 0));
    const outputTokens = Math.max(0, Math.round(input.outputTokens || 0));
    const cachedTokens = Math.max(0, Math.round(input.cachedTokens || 0));
    const costUsd =
      typeof input.costUsd === 'number' && !Number.isNaN(input.costUsd)
        ? Math.max(0, Math.round(input.costUsd * 10000) / 10000)
        : estimateCostUsd(input.model || 'default', inputTokens, outputTokens, this.settings.modelPricingPer1M);

    const entry: AiUsageEntry = {
      id: crypto.randomUUID(),
      timestamp: now.getTime(),
      date: formatLocalDateKey(now),
      source: input.source ?? 'manual',
      provider: input.provider || 'API',
      model: input.model || 'custom',
      inputTokens,
      outputTokens,
      cachedTokens,
      costUsd,
      estimated: false,
      note: input.note,
    };

    this.store.manualEntries.unshift(entry);
    if (this.store.manualEntries.length > 500) {
      this.store.manualEntries = this.store.manualEntries.slice(0, 500);
    }
    this.storage.saveAiStore(this.store);
    this.refreshSync();
    return entry;
  }

  async refreshAsync(): Promise<AiTokenStats> {
    if (this.settings.openRouterApiKey.trim()) {
      await this.pollOpenRouter();
    } else {
      this.openRouterSnapshot = null;
    }
    return this.refreshSync();
  }

  getStats(): AiTokenStats {
    return this.lastStats;
  }

  refreshSync(now = new Date()): AiTokenStats {
    const allEntries: AiUsageEntry[] = [...this.store.manualEntries];
    const sessionCounts: Record<AiSourceType, Set<string>> = {
      antigravity: new Set(),
      gemini_cli: new Set(),
      claude_code: new Set(),
      openrouter: new Set(),
      manual: new Set(),
    };

    for (const m of this.store.manualEntries) {
      sessionCounts[m.source]?.add(m.id);
    }

    let agEvents: AntigravityEventSample[] = [];
    if (this.settings.enableAntigravityParser) {
      const { entries, sessions, events } = this.scanAntigravityTranscripts();
      allEntries.push(...entries);
      sessions.forEach((s) => sessionCounts.antigravity.add(s));
      agEvents = events;
    }

    if (this.settings.enableGeminiCliParser) {
      const { entries, sessions } = this.scanGeminiCliSessions();
      allEntries.push(...entries);
      sessions.forEach((s) => sessionCounts.gemini_cli.add(s));
    }

    if (this.settings.enableClaudeCodeParser) {
      const { entries, sessions } = this.scanClaudeCodeLogs();
      allEntries.push(...entries);
      sessions.forEach((s) => sessionCounts.claude_code.add(s));
    }

    const todayKey = formatLocalDateKey(now);
    const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

    const sourceDefs: Array<{ source: AiSourceType; label: string; estimated: boolean }> = [
      { source: 'antigravity', label: 'Antigravity', estimated: true },
      { source: 'gemini_cli', label: 'Gemini CLI', estimated: false },
      { source: 'claude_code', label: 'Claude Code', estimated: false },
      { source: 'manual', label: 'API / Manual', estimated: false },
    ];

    const summaryMap = new Map<AiSourceType, AiSourceSummary>();
    for (const def of sourceDefs) {
      summaryMap.set(def.source, {
        source: def.source,
        label: def.label,
        todayTokens: 0,
        monthTokens: 0,
        todayCostUsd: 0,
        monthCostUsd: 0,
        estimated: def.estimated,
        sessionsCount: sessionCounts[def.source].size,
      });
    }

    if (this.openRouterSnapshot) {
      summaryMap.set('openrouter', {
        source: 'openrouter',
        label: 'OpenRouter API',
        todayTokens: 0,
        monthTokens: 0,
        todayCostUsd: this.openRouterSnapshot.todayCostUsd,
        monthCostUsd: this.openRouterSnapshot.monthCostUsd,
        estimated: false,
        sessionsCount: 1,
      });
    }

    let todayTokens = 0;
    let todayInputTokens = 0;
    let todayOutputTokens = 0;
    let todayCostUsd = this.openRouterSnapshot?.todayCostUsd ?? 0;
    let monthTokens = 0;
    let monthCostUsd = this.openRouterSnapshot?.monthCostUsd ?? 0;

    for (const e of allEntries) {
      const total = e.inputTokens + e.outputTokens;
      const summary = summaryMap.get(e.source);

      if (e.date.startsWith(monthPrefix)) {
        monthTokens += total;
        monthCostUsd += e.costUsd;
        if (summary) {
          summary.monthTokens += total;
          summary.monthCostUsd += e.costUsd;
        }
      }

      if (e.date === todayKey) {
        todayTokens += total;
        todayInputTokens += e.inputTokens;
        todayOutputTokens += e.outputTokens;
        todayCostUsd += e.costUsd;
        if (summary) {
          summary.todayTokens += total;
          summary.todayCostUsd += e.costUsd;
        }
      }
    }

    const sources = Array.from(summaryMap.values())
      .map((s) => ({
        ...s,
        todayCostUsd: Math.round(s.todayCostUsd * 10000) / 10000,
        monthCostUsd: Math.round(s.monthCostUsd * 10000) / 10000,
      }))
      .filter((s) => s.monthTokens > 0 || s.monthCostUsd > 0 || s.source === 'antigravity' || s.source === 'manual');

    const recentEntries = allEntries
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 20);

    const antigravityQuota = this.computeAntigravityQuota(agEvents, now.getTime());

    this.lastStats = {
      todayTokens,
      todayInputTokens,
      todayOutputTokens,
      todayCostUsd: Math.round(todayCostUsd * 10000) / 10000,
      monthTokens,
      monthCostUsd: Math.round(monthCostUsd * 10000) / 10000,
      sources,
      recentEntries,
      antigravityQuota,
      lastUpdated: Date.now(),
    };

    return this.lastStats;
  }

  private computeAntigravityQuota(events: AntigravityEventSample[], nowMs: number): AntigravityQuotaState {
    const windowHours = Math.max(1, Math.min(24, this.settings.antigravityQuotaWindowHours || 5));
    const windowMs = windowHours * 3600_000;
    const limitTokens = Math.max(50_000, this.settings.antigravityQuotaLimitTokens || 2_000_000);
    const cutoff = nowMs - windowMs;

    let usedWindowTokens = 0;
    let oldestInWindow: number | null = null;
    const windowSessions = new Set<string>();

    for (const ev of events) {
      if (ev.ts >= cutoff && ev.ts <= nowMs + 60_000) {
        usedWindowTokens += ev.tokens;
        windowSessions.add(ev.convId);
        if (oldestInWindow === null || ev.ts < oldestInWindow) {
          oldestInWindow = ev.ts;
        }
      }
    }

    let remainingTokens = Math.max(0, limitTokens - usedWindowTokens);
    let remainingPercent = Math.max(0, Math.min(100, Math.round((remainingTokens / limitTokens) * 100)));
    let calibrated = false;

    const calPct = this.settings.antigravityCalibratedRemainingPct;
    const calAt = this.settings.antigravityCalibratedAt;
    if (typeof calPct === 'number' && typeof calAt === 'number' && nowMs - calAt < windowMs) {
      let deltaSinceCal = 0;
      for (const ev of events) {
        if (ev.ts > calAt) deltaSinceCal += ev.tokens;
      }
      const anchoredRemaining = Math.round((Math.max(0, Math.min(100, calPct)) / 100) * limitTokens);
      remainingTokens = Math.max(0, anchoredRemaining - deltaSinceCal);
      remainingPercent = Math.max(0, Math.min(100, Math.round((remainingTokens / limitTokens) * 100)));
      calibrated = true;
    }

    const resetAt = oldestInWindow !== null ? oldestInWindow + windowMs : null;

    return {
      windowHours,
      limitTokens,
      usedWindowTokens,
      remainingTokens,
      remainingPercent,
      resetAt,
      sessionsInWindow: windowSessions.size,
      calibrated,
      activeModel: 'Antigravity',
    };
  }

  private scanAntigravityTranscripts(): {
    entries: AiUsageEntry[];
    sessions: string[];
    events: AntigravityEventSample[];
  } {
    const entries: AiUsageEntry[] = [];
    const sessions: string[] = [];
    const events: AntigravityEventSample[] = [];
    const root = this.paths.antigravityBrainDir;
    if (!fs.existsSync(root)) return { entries, sessions, events };

    let convDirs: fs.Dirent[];
    try {
      convDirs = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return { entries, sessions, events };
    }

    for (const dirent of convDirs) {
      if (!dirent.isDirectory()) continue;
      const transcriptPath = path.join(root, dirent.name, '.system_generated', 'logs', 'transcript.jsonl');
      if (!fs.existsSync(transcriptPath)) continue;

      const parsed = this.parseAntigravityWithCache(transcriptPath, dirent.name);
      if (parsed.entries.length > 0) {
        sessions.push(dirent.name);
        entries.push(...parsed.entries);
      }
      if (parsed.events.length > 0) {
        events.push(...parsed.events);
      }
    }

    return { entries, sessions, events };
  }

  private parseAntigravityWithCache(
    filePath: string,
    convId: string,
  ): { entries: AiUsageEntry[]; events: AntigravityEventSample[] } {
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 35 * 1024 * 1024) return { entries: [], events: [] };
      const cached = this.fileCache.get(filePath);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size && cached.agEvents) {
        return { entries: cached.entries, events: cached.agEvents };
      }
      const content = fs.readFileSync(filePath, 'utf8');
      const { entries, events } = this.parseAntigravityFile(filePath, convId, content, stat.mtimeMs);
      this.fileCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, entries, agEvents: events });
      return { entries, events };
    } catch {
      return { entries: [], events: [] };
    }
  }

  private parseAntigravityFile(
    _filePath: string,
    convId: string,
    content: string,
    fallbackMtimeMs: number,
  ): { entries: AiUsageEntry[]; events: AntigravityEventSample[] } {
    const byDate = new Map<string, { input: number; output: number; ts: number }>();
    const events: AntigravityEventSample[] = [];
    const lines = content.split('\n');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const obj = JSON.parse(line) as {
          source?: string;
          type?: string;
          created_at?: string;
          content?: unknown;
        };
        const ts = obj.created_at ? Date.parse(obj.created_at) : NaN;
        const tsMs = Number.isNaN(ts) ? fallbackMtimeMs : ts;
        const dateObj = new Date(tsMs);
        const dateKey = formatLocalDateKey(dateObj);
        const textLen = typeof obj.content === 'string'
          ? obj.content.length
          : obj.content
            ? JSON.stringify(obj.content).length
            : 0;
        const estTokens = Math.max(1, Math.round(textLen / 4));

        events.push({ ts: tsMs, tokens: estTokens, convId });

        const agg = byDate.get(dateKey) ?? { input: 0, output: 0, ts: tsMs };
        agg.ts = Math.max(agg.ts, tsMs);
        if (obj.source === 'user' || obj.type === 'tool_result') {
          agg.input += estTokens;
        } else {
          agg.output += estTokens;
        }
        byDate.set(dateKey, agg);
      } catch {
        // Ignore malformed JSONL lines.
      }
    }

    const result: AiUsageEntry[] = [];
    for (const [date, agg] of byDate.entries()) {
      result.push({
        id: `ag-${convId}-${date}`,
        timestamp: agg.ts,
        date,
        source: 'antigravity',
        provider: 'Google Antigravity',
        model: 'gemini-3-pro',
        inputTokens: agg.input,
        outputTokens: agg.output,
        cachedTokens: 0,
        costUsd: estimateCostUsd('gemini-3-pro', agg.input, agg.output, this.settings.modelPricingPer1M),
        estimated: true,
      });
    }
    return { entries: result, events };
  }

  private scanGeminiCliSessions(): { entries: AiUsageEntry[]; sessions: string[] } {
    const entries: AiUsageEntry[] = [];
    const sessions: string[] = [];
    const root = this.paths.geminiTmpDir;
    if (!fs.existsSync(root)) return { entries, sessions };

    const files = this.findFilesRecursive(root, (name) => name.startsWith('session-') && name.endsWith('.json'), 4);
    for (const file of files) {
      const parsed = this.parseWithCache(file, (content) => this.parseGeminiCliFile(file, content));
      if (parsed.length > 0) {
        sessions.push(file);
        entries.push(...parsed);
      }
    }
    return { entries, sessions };
  }

  private parseGeminiCliFile(filePath: string, content: string): AiUsageEntry[] {
    const result: AiUsageEntry[] = [];
    try {
      const session = JSON.parse(content) as {
        sessionId?: string;
        messages?: Array<{
          id?: string;
          timestamp?: string;
          model?: string;
          tokens?: { input?: number; output?: number; cached?: number; thoughts?: number };
        }>;
      };
      const messages = Array.isArray(session.messages) ? session.messages : [];
      for (const msg of messages) {
        if (!msg.tokens) continue;
        const input = Math.max(0, Number(msg.tokens.input ?? 0));
        const output = Math.max(0, Number(msg.tokens.output ?? 0) + Number(msg.tokens.thoughts ?? 0));
        const cached = Math.max(0, Number(msg.tokens.cached ?? 0));
        if (input === 0 && output === 0) continue;

        const ts = msg.timestamp ? Date.parse(msg.timestamp) : fs.statSync(filePath).mtimeMs;
        const dateObj = new Date(Number.isNaN(ts) ? Date.now() : ts);
        const model = msg.model || 'gemini-2.5-pro';
        result.push({
          id: `gcli-${session.sessionId ?? path.basename(filePath)}-${msg.id ?? result.length}`,
          timestamp: dateObj.getTime(),
          date: formatLocalDateKey(dateObj),
          source: 'gemini_cli',
          provider: 'Gemini CLI',
          model,
          inputTokens: input,
          outputTokens: output,
          cachedTokens: cached,
          costUsd: estimateCostUsd(model, input, output, this.settings.modelPricingPer1M),
          estimated: false,
        });
      }
    } catch {
      // Ignore unreadable session file.
    }
    return result;
  }

  private scanClaudeCodeLogs(): { entries: AiUsageEntry[]; sessions: string[] } {
    const entries: AiUsageEntry[] = [];
    const sessions: string[] = [];
    const root = this.paths.claudeProjectsDir;
    if (!fs.existsSync(root)) return { entries, sessions };

    const files = this.findFilesRecursive(root, (name) => name.endsWith('.jsonl'), 3);
    for (const file of files) {
      const parsed = this.parseWithCache(file, (content) => this.parseClaudeCodeFile(file, content));
      if (parsed.length > 0) {
        sessions.push(file);
        entries.push(...parsed);
      }
    }
    return { entries, sessions };
  }

  private parseClaudeCodeFile(filePath: string, content: string): AiUsageEntry[] {
    const byDateModel = new Map<string, { model: string; input: number; output: number; cached: number; ts: number }>();
    const seenRequestIds = new Set<string>();
    const lines = content.split('\n');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.includes('"usage"')) continue;
      try {
        const obj = JSON.parse(line) as {
          requestId?: string;
          timestamp?: string;
          message?: {
            id?: string;
            model?: string;
            usage?: {
              input_tokens?: number;
              output_tokens?: number;
              cache_creation_input_tokens?: number;
              cache_read_input_tokens?: number;
            };
          };
        };

        const usage = obj.message?.usage;
        if (!usage) continue;
        const dedupKey = obj.requestId || obj.message?.id;
        if (dedupKey && seenRequestIds.has(dedupKey)) continue;
        if (dedupKey) seenRequestIds.add(dedupKey);

        const input = Number(usage.input_tokens ?? 0) + Number(usage.cache_creation_input_tokens ?? 0);
        const cached = Number(usage.cache_read_input_tokens ?? 0);
        const output = Number(usage.output_tokens ?? 0);
        if (input === 0 && output === 0 && cached === 0) continue;

        const ts = obj.timestamp ? Date.parse(obj.timestamp) : fs.statSync(filePath).mtimeMs;
        const dateObj = new Date(Number.isNaN(ts) ? Date.now() : ts);
        const dateKey = formatLocalDateKey(dateObj);
        const model = obj.message?.model || 'claude-sonnet-4';
        const key = `${dateKey}::${model}`;

        const agg = byDateModel.get(key) ?? { model, input: 0, output: 0, cached: 0, ts: dateObj.getTime() };
        agg.input += input;
        agg.output += output;
        agg.cached += cached;
        agg.ts = Math.max(agg.ts, dateObj.getTime());
        byDateModel.set(key, agg);
      } catch {
        // Skip invalid line.
      }
    }

    const baseId = path.basename(filePath, '.jsonl');
    const result: AiUsageEntry[] = [];
    for (const [key, agg] of byDateModel.entries()) {
      const date = key.split('::')[0];
      result.push({
        id: `cc-${baseId}-${key}`,
        timestamp: agg.ts,
        date,
        source: 'claude_code',
        provider: 'Claude Code',
        model: agg.model,
        inputTokens: agg.input,
        outputTokens: agg.output,
        cachedTokens: agg.cached,
        costUsd: estimateCostUsd(agg.model, agg.input, agg.output, this.settings.modelPricingPer1M),
        estimated: false,
      });
    }
    return result;
  }

  private async pollOpenRouter(): Promise<void> {
    if (this.openRouterSnapshot && Date.now() - this.openRouterSnapshot.fetchedAt < 120_000) {
      return;
    }
    try {
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${this.settings.openRouterApiKey.trim()}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: { usage_daily?: number; usage_monthly?: number; usage?: number };
      };
      this.openRouterSnapshot = {
        todayCostUsd: Number(json.data?.usage_daily ?? 0),
        monthCostUsd: Number(json.data?.usage_monthly ?? json.data?.usage ?? 0),
        fetchedAt: Date.now(),
      };
    } catch {
      // Offline or invalid key — keep previous snapshot.
    }
  }

  private parseWithCache(filePath: string, parser: (content: string) => AiUsageEntry[]): AiUsageEntry[] {
    try {
      const stat = fs.statSync(filePath);
      // Guard against huge multi-hundred-MB logs slowing down UI
      if (stat.size > 35 * 1024 * 1024) {
        return [];
      }
      const cached = this.fileCache.get(filePath);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return cached.entries;
      }
      const content = fs.readFileSync(filePath, 'utf8');
      const entries = parser(content);
      this.fileCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, entries });
      return entries;
    } catch {
      return [];
    }
  }

  private findFilesRecursive(dir: string, predicate: (name: string) => boolean, maxDepth: number): string[] {
    const out: string[] = [];
    const walk = (current: string, depth: number) => {
      if (depth > maxDepth) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile() && predicate(entry.name)) {
          out.push(full);
        }
      }
    };
    walk(dir, 0);
    return out;
  }
}
