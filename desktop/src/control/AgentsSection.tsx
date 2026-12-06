import React, { useEffect, useState } from 'react';
import { FolderPlus, Square, Trash2 } from 'lucide-react';
import type { AgentCli, AgentRun, AppSettings, HubSnapshot } from '../../shared/types';
import { CLI_OPTIONS, LogRow, useAgentComposer } from '../notch/NotchAI';
import { Group, Row, Segmented, Switch, ghostBtn, primaryBtn } from './ui';

function folderName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p;
}

function when(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

const STATUS: Record<AgentRun['status'], { text: string; cls: string }> = {
  running: { text: 'Running', cls: 'text-orange-300' },
  done: { text: 'Done', cls: 'text-emerald-400' },
  error: { text: 'Problem', cls: 'text-red-300' },
  stopped: { text: 'Stopped', cls: 'text-zinc-500' },
};

export function AgentsSection({ snapshot, runs }: { snapshot: HubSnapshot; runs: AgentRun[] }) {
  const c = useAgentComposer(snapshot);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [openRun, setOpenRun] = useState<string | null>(null);

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
  }, [snapshot.agentWorkspaces.length]);

  const patch = async (partial: Partial<AppSettings>) => {
    if (!settings) return;
    setSettings({ ...settings, ...partial });
    const saved = await window.bubob?.updateSettings(partial);
    if (saved) setSettings(saved);
  };

  const shown = runs.find((r) => r.id === openRun) ?? runs[0];

  return (
    <div className="space-y-8">
      {/* Composer */}
      <div className="rounded-3xl bg-black ring-1 ring-inset ring-white/[0.08] p-4">
        <textarea
          value={c.prompt}
          onChange={(e) => c.setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void c.send();
            }
          }}
          rows={3}
          placeholder="Describe what you want done. Ctrl+Enter to send."
          className="block w-full resize-none bg-transparent text-[14px] leading-relaxed text-zinc-100 placeholder:text-zinc-600 outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Segmented<AgentCli>
            value={c.cli}
            onChange={c.setCli}
            options={CLI_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
          />
          {snapshot.agentWorkspaces.length > 0 && (
            <select
              value={c.cwd}
              onChange={(e) => c.setCwd(e.target.value)}
              className="h-8 rounded-full bg-white/[0.06] px-3 text-[12px] text-zinc-200 outline-none"
            >
              {snapshot.agentWorkspaces.map((w) => (
                <option key={w} value={w} className="bg-zinc-950">
                  {folderName(w)}
                </option>
              ))}
            </select>
          )}
          <span className="flex-1" />
          <button type="button" className={primaryBtn} disabled={!c.prompt.trim() || c.sending} onClick={() => void c.send()}>
            {c.sending ? 'Starting…' : 'Run'}
          </button>
        </div>
        {c.error && <div className="mt-2 text-[12.5px] text-red-300">{c.error}</div>}
      </div>

      {/* Output of the selected run, or the live session */}
      <Group
        title={shown ? `${CLI_OPTIONS.find((o) => o.id === shown.cli)?.label} · ${folderName(shown.cwd)}` : 'Live session'}
        aside={
          shown?.status === 'running' ? (
            <button
              type="button"
              onClick={() => void window.bubob?.stopAgentRun(shown.id)}
              className="h-7 px-3 rounded-full bg-red-500/15 text-red-300 hover:bg-red-500/25 text-[12px] inline-flex items-center gap-1.5 transition-colors"
            >
              <Square className="w-3 h-3 fill-current" /> Stop
            </button>
          ) : undefined
        }
      >
        <div className="px-4 py-3 max-h-[340px] overflow-y-auto island-scroll space-y-2">
          {(shown ? shown.lines : snapshot.agentFeed.lines).length === 0 ? (
            <div className="py-6 text-center text-[13px] text-zinc-500">Nothing yet. Run a prompt above, or start an agent in your editor.</div>
          ) : (
            (shown ? shown.lines : snapshot.agentFeed.lines).map((l) => <LogRow key={l.id} line={l} />)
          )}
        </div>
      </Group>

      {runs.length > 0 && (
        <Group title="Recent runs">
          {runs.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setOpenRun(r.id)}
              className={`w-full px-4 py-3 flex items-center gap-4 text-left transition-colors ${
                shown?.id === r.id ? 'bg-white/[0.04]' : 'hover:bg-white/[0.025]'
              }`}
            >
              <span className="font-mono-num text-[12px] text-zinc-500 w-11 shrink-0">{when(r.startedAt)}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] text-zinc-100 truncate">{r.prompt}</span>
                <span className="block text-[12px] text-zinc-500 truncate">
                  {CLI_OPTIONS.find((o) => o.id === r.cli)?.label} · {folderName(r.cwd)}
                  {r.costUsd != null ? ` · $${r.costUsd.toFixed(3)}` : ''}
                </span>
              </span>
              <span className={`text-[12px] ${STATUS[r.status].cls}`}>{STATUS[r.status].text}</span>
            </button>
          ))}
        </Group>
      )}

      <Group title="Project folders" aside={<span className="text-[12px] text-zinc-600">Agents can only run inside these.</span>}>
        {snapshot.agentWorkspaces.length === 0 && (
          <div className="px-4 py-4 text-[13px] text-zinc-500">No folders yet — runs will start in your home folder.</div>
        )}
        {snapshot.agentWorkspaces.map((w) => (
          <div key={w} className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] text-zinc-100">{folderName(w)}</div>
              <div className="text-[12px] text-zinc-500 truncate">{w}</div>
            </div>
            <button
              type="button"
              title="Remove folder"
              onClick={() => void window.bubob?.removeAgentWorkspace(w)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-white/[0.06] transition-colors"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        ))}
        <div className="px-4 py-3">
          <button type="button" className={`${ghostBtn} inline-flex items-center gap-2`} onClick={() => void window.bubob?.addAgentWorkspace()}>
            <FolderPlus className="w-4 h-4" strokeWidth={1.6} /> Add folder
          </button>
        </div>
      </Group>

      {settings && (
        <Group title="Defaults and safety">
          <Row title="Default agent">
            <Segmented<AgentCli>
              value={settings.defaultAgentCli}
              onChange={(v) => void patch({ defaultAgentCli: v })}
              options={CLI_OPTIONS.map((o) => ({ value: o.id, label: o.short }))}
            />
          </Row>
          <Row
            title="Allow prompts from my phone"
            desc="Your paired phone can start runs in the folders above. Claude Code still asks before risky steps when the approval hook is installed."
          >
            <Switch
              label="Phone prompts"
              on={settings.allowPhoneAgentPrompts}
              onChange={(v) => void patch({ allowPhoneAgentPrompts: v })}
            />
          </Row>
          <Row title="Needs the CLI installed" desc="Bubob runs agy (Antigravity), claude, codex or gemini from your PATH inside the selected project folder." />
        </Group>
      )}
    </div>
  );
}
