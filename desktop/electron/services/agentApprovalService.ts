import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AgentKind, PendingApprovalItem } from '../../shared/types';

export type ApprovalDecision = 'allow' | 'deny';

interface PendingWaiter {
  item: PendingApprovalItem;
  resolve: (decision: ApprovalDecision) => void;
  timer: NodeJS.Timeout;
}

export class AgentApprovalService {
  private waiters = new Map<string, PendingWaiter>();
  private readonly hookScriptPath: string;
  private readonly claudeSettingsPath: string;

  constructor(private readonly onChanged?: (items: PendingApprovalItem[]) => void) {
    const home = os.homedir();
    const bubobDir = path.join(home, '.bubob-widget');
    fs.mkdirSync(bubobDir, { recursive: true });
    this.hookScriptPath = path.join(bubobDir, 'claude-approval-hook.js');
    this.claudeSettingsPath = path.join(home, '.claude', 'settings.json');
  }

  listPending(): PendingApprovalItem[] {
    return Array.from(this.waiters.values())
      .map((w) => w.item)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  requestApproval(
    input: {
      agent?: AgentKind;
      toolName: string;
      title?: string;
      detail?: string;
    },
    timeoutMs = 120_000,
  ): Promise<{ id: string; decision: ApprovalDecision; timedOut: boolean }> {
    const id = crypto.randomUUID();
    const item: PendingApprovalItem = {
      id,
      agent: input.agent ?? 'claude_code',
      toolName: input.toolName || 'Tool',
      title: input.title || `${input.toolName || 'Tool'} permission`,
      detail: (input.detail || '').slice(0, 400),
      createdAt: Date.now(),
    };

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(id);
        this.onChanged?.(this.listPending());
        resolve({ id, decision: 'deny', timedOut: true });
      }, timeoutMs);

      this.waiters.set(id, {
        item,
        resolve: (decision) => resolve({ id, decision, timedOut: false }),
        timer,
      });

      this.onChanged?.(this.listPending());
    });
  }

  resolveApproval(id: string, decision: ApprovalDecision): boolean {
    const waiter = this.waiters.get(id);
    if (!waiter) return false;
    this.waiters.delete(id);
    clearTimeout(waiter.timer);
    waiter.resolve(decision);
    this.onChanged?.(this.listPending());
    return true;
  }

  simulateTestApproval(): PendingApprovalItem {
    void this.requestApproval(
      {
        agent: 'claude_code',
        toolName: 'Bash',
        title: 'Run terminal command',
        detail: 'npm test -- --run (simulated Bubob Notch approval)',
      },
      60_000,
    );
    return this.listPending()[0];
  }

  isClaudeHookInstalled(): boolean {
    if (!fs.existsSync(this.claudeSettingsPath)) return false;
    try {
      const content = fs.readFileSync(this.claudeSettingsPath, 'utf8');
      return content.includes('claude-approval-hook.js');
    } catch {
      return false;
    }
  }

  installClaudeCodeHook(port: number): { installed: boolean; hookScriptPath: string } {
    const script = `// Bubob Glass Notch — Claude Code PermissionRequest Hook
// Forwards permission prompts to local Bubob hub (127.0.0.1:${port}) so you can Allow/Deny from the Notch or Android phone.
// Fails open (exits silently) if Bubob is not running so Claude Code terminal prompts remain unaffected.
const http = require('http');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  let payload = {};
  try { payload = JSON.parse(input || '{}'); } catch {}
  const toolName = payload.tool_name || payload.toolName || 'Tool';
  const toolInput = payload.tool_input || payload.toolInput || {};
  const detail = toolInput.command || toolInput.file_path || toolInput.path || JSON.stringify(toolInput).slice(0, 280);

  const body = JSON.stringify({
    agent: 'claude_code',
    toolName,
    title: 'Claude Code · ' + toolName,
    detail,
  });

  const req = http.request(
    {
      hostname: '127.0.0.1',
      port: ${port},
      path: '/api/agent/approval/request',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 115000,
    },
    (res) => {
      let out = '';
      res.on('data', (d) => (out += d));
      res.on('end', () => {
        try {
          const data = JSON.parse(out);
          if (data.decision === 'allow' || data.decision === 'deny') {
            process.stdout.write(JSON.stringify({
              hookSpecificOutput: {
                hookEventName: 'PermissionRequest',
                decision: { behavior: data.decision === 'allow' ? 'allow' : 'deny' },
              },
            }));
          }
        } catch {}
        process.exit(0);
      });
    }
  );
  req.on('error', () => process.exit(0));
  req.on('timeout', () => { req.destroy(); process.exit(0); });
  req.write(body);
  req.end();
});
`;
    fs.writeFileSync(this.hookScriptPath, script, 'utf8');

    const claudeDir = path.dirname(this.claudeSettingsPath);
    fs.mkdirSync(claudeDir, { recursive: true });
    let settings: Record<string, any> = {};
    if (fs.existsSync(this.claudeSettingsPath)) {
      try {
        settings = JSON.parse(fs.readFileSync(this.claudeSettingsPath, 'utf8')) as Record<string, any>;
      } catch {
        settings = {};
      }
    }

    settings.hooks = settings.hooks ?? {};
    const list: any[] = Array.isArray(settings.hooks.PermissionRequest) ? settings.hooks.PermissionRequest : [];
    const cmd = `node "${this.hookScriptPath}"`;
    const already = list.some((entry) => JSON.stringify(entry).includes('claude-approval-hook.js'));
    if (!already) {
      list.push({
        matcher: '*',
        hooks: [{ type: 'command', command: cmd }],
      });
    }
    settings.hooks.PermissionRequest = list;
    fs.writeFileSync(this.claudeSettingsPath, JSON.stringify(settings, null, 2), 'utf8');

    return { installed: true, hookScriptPath: this.hookScriptPath };
  }

  uninstallClaudeCodeHook(): { installed: boolean } {
    if (fs.existsSync(this.claudeSettingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(this.claudeSettingsPath, 'utf8')) as Record<string, any>;
        if (settings.hooks && Array.isArray(settings.hooks.PermissionRequest)) {
          settings.hooks.PermissionRequest = settings.hooks.PermissionRequest.filter(
            (entry: unknown) => !JSON.stringify(entry).includes('claude-approval-hook.js'),
          );
          fs.writeFileSync(this.claudeSettingsPath, JSON.stringify(settings, null, 2), 'utf8');
        }
      } catch {
        // ignore
      }
    }
    return { installed: false };
  }
}
