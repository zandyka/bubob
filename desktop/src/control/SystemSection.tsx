import React, { useEffect, useState } from 'react';
import { Coffee, Download, EyeOff, Moon, Pause, Play, Plug, RefreshCw, Timer, X } from 'lucide-react';
import type { AppSettings, HubSnapshot, PortItem, WingetState } from '../../shared/types';
import { Group, Row, Switch, ghostBtn, inputCls, primaryBtn } from './ui';

function fmt(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Common dev ports get a friendly name so the list reads at a glance. */
const PORT_HINT: Record<number, string> = {
  3000: 'Next / React dev', 3001: 'dev server', 4200: 'Angular', 5173: 'Vite', 5432: 'PostgreSQL', 3306: 'MySQL',
  6379: 'Redis', 8000: 'Django / Python', 8080: 'HTTP alt', 8081: 'Metro', 27017: 'MongoDB', 47821: 'Bubob',
  54321: 'Supabase', 54322: 'Supabase DB', 9229: 'Node debugger',
};

export function SystemSection({ snapshot }: { snapshot: HubSnapshot }) {
  const [ports, setPorts] = useState<PortItem[] | null>(null);
  const [loadingPorts, setLoadingPorts] = useState(false);
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [portError, setPortError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [timerMin, setTimerMin] = useState('10');
  const [timerLabel, setTimerLabel] = useState('');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    void window.bubob?.getSettings().then(setSettings);
    void refreshPorts();
  }, []);

  // Re-render once a second only while a timer is running.
  const running = snapshot.timers.some((t) => !t.paused);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const refreshPorts = async () => {
    setLoadingPorts(true);
    setPortError(null);
    try {
      setPorts((await window.bubob?.listPorts()) ?? []);
    } catch (err) {
      setPortError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingPorts(false);
    }
  };

  const kill = async (pid: number) => {
    try {
      setPorts((await window.bubob?.killProcess(pid)) ?? []);
    } catch (err) {
      setPortError((err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setConfirmPid(null);
    }
  };

  const patchToolkit = async (partial: Partial<AppSettings['toolkit']>) => {
    if (!settings) return;
    const saved = await window.bubob?.updateSettings({ toolkit: { ...settings.toolkit, ...partial } });
    if (saved) setSettings(saved);
  };

  const runAction = async (id: string) => {
    const out = await window.bubob?.commandRun(`action:${id}`, '');
    if (out?.confirm) {
      // Confirmed actions need a second press within a few seconds.
      setActionMsg(out.message ?? 'Press again to confirm');
      return;
    }
    setActionMsg(out?.message ?? null);
    if (out?.message) window.setTimeout(() => setActionMsg(null), 3000);
  };

  const now = Date.now();
  const timers = snapshot.timers.map((t) => ({
    ...t,
    left: t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.remainingSec,
  }));
  const shownPorts = (ports ?? []).filter(
    (p) => !filter || String(p.port).includes(filter) || p.process.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void window.bubob?.setKeepAwake(snapshot.keepAwakeUntil !== null ? null : 0)}
          className={`text-left rounded-2xl px-4 py-3.5 ring-1 ring-inset transition-colors ${
            snapshot.keepAwakeUntil !== null ? 'bg-orange-500/12 ring-orange-500/40' : 'bg-white/[0.03] ring-white/[0.06] hover:bg-white/[0.06]'
          }`}
        >
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-zinc-100">
            <Coffee className="w-4 h-4" strokeWidth={1.7} /> Keep awake
          </div>
          <div className="mt-1 text-[12px] text-zinc-500">{snapshot.keepAwakeUntil !== null ? 'On — the PC and screen stay awake' : 'Off'}</div>
        </button>
        <button
          type="button"
          onClick={() => void window.bubob?.setPrivacyBlur()}
          className={`text-left rounded-2xl px-4 py-3.5 ring-1 ring-inset transition-colors ${
            snapshot.privacyBlur ? 'bg-orange-500/12 ring-orange-500/40' : 'bg-white/[0.03] ring-white/[0.06] hover:bg-white/[0.06]'
          }`}
        >
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-zinc-100">
            <EyeOff className="w-4 h-4" strokeWidth={1.7} /> Privacy curtain
          </div>
          <div className="mt-1 text-[12px] text-zinc-500">Hides every screen · Ctrl+Alt+P</div>
        </button>
      </div>

      <Group title="Timers">
        <div className="px-4 py-3 flex flex-wrap items-center gap-2">
          {[5, 10, 25, 45].map((m) => (
            <button key={m} type="button" className={ghostBtn} onClick={() => void window.bubob?.startTimer(m)}>
              {m} min
            </button>
          ))}
          <span className="w-px h-6 bg-white/[0.08] mx-1" />
          <input value={timerMin} onChange={(e) => setTimerMin(e.target.value)} className={`${inputCls} w-20 font-mono-num`} />
          <input value={timerLabel} onChange={(e) => setTimerLabel(e.target.value)} placeholder="Label (optional)" className={`${inputCls} w-44`} />
          <button
            type="button"
            className={primaryBtn}
            onClick={() => {
              const m = Number(timerMin.replace(',', '.'));
              if (m > 0) void window.bubob?.startTimer(m, timerLabel);
              setTimerLabel('');
            }}
          >
            Start
          </button>
        </div>
        {timers.length === 0 ? (
          <div className="px-4 py-3 text-[13px] text-zinc-500">No timers running. Tip: type “timer 10 tea” in the command bar (Alt+Space).</div>
        ) : (
          timers.map((t) => (
            <div key={t.id} className="px-4 py-3 flex items-center gap-4">
              <Timer className={`w-4 h-4 ${t.paused ? 'text-zinc-600' : 'text-orange-400'}`} strokeWidth={1.7} />
              <span className="flex-1 text-[13.5px] text-zinc-100 truncate">{t.label}</span>
              <span className="font-display text-[22px] text-zinc-50 [font-variant-numeric:tabular-nums]">{fmt(t.left)}</span>
              <button
                type="button"
                title={t.paused ? 'Resume' : 'Pause'}
                onClick={() => void window.bubob?.pauseTimer(t.id, !t.paused)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
              >
                {t.paused ? <Play className="w-4 h-4" strokeWidth={1.7} /> : <Pause className="w-4 h-4" strokeWidth={1.7} />}
              </button>
              <button
                type="button"
                title="Cancel"
                onClick={() => void window.bubob?.cancelTimer(t.id)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </div>
          ))
        )}
      </Group>

      <Group
        title="Ports in use"
        aside={
          <button type="button" onClick={() => void refreshPorts()} className="inline-flex items-center gap-1.5 text-[12px] text-zinc-400 hover:text-zinc-100">
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPorts ? 'animate-spin' : ''}`} strokeWidth={1.7} /> Refresh
          </button>
        }
      >
        <div className="px-4 py-3">
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by port or app" className={inputCls} />
        </div>
        {portError && <div className="px-4 pb-3 text-[12.5px] text-red-300">{portError}</div>}
        {ports === null ? (
          <div className="px-4 py-4 text-[13px] text-zinc-500">Scanning…</div>
        ) : shownPorts.length === 0 ? (
          <div className="px-4 py-4 text-[13px] text-zinc-500">Nothing listening{filter ? ' matches that' : ''}.</div>
        ) : (
          <div className="max-h-[360px] overflow-y-auto island-scroll divide-y divide-white/[0.05]">
            {shownPorts.map((p) => (
              <div key={`${p.port}-${p.pid}`} className="px-4 py-2.5 flex items-center gap-4">
                <Plug className="w-4 h-4 text-zinc-600 shrink-0" strokeWidth={1.6} />
                <span className="w-16 font-mono-num text-[14px] text-zinc-50">{p.port}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] text-zinc-200 truncate">{p.process}</span>
                  <span className="block text-[11.5px] text-zinc-600 truncate">
                    {PORT_HINT[p.port] ? `${PORT_HINT[p.port]} · ` : ''}PID {p.pid} · {p.address}
                  </span>
                </span>
                {confirmPid === p.pid ? (
                  <>
                    <button type="button" className="h-8 px-3 rounded-full text-[12px] text-zinc-400 hover:text-zinc-100" onClick={() => setConfirmPid(null)}>
                      Keep
                    </button>
                    <button type="button" className="h-8 px-3 rounded-full bg-red-500/20 hover:bg-red-500/30 text-[12px] text-red-200" onClick={() => void kill(p.pid)}>
                      Stop {p.process}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={p.port === 47821 || p.pid === 4 || p.pid === 0}
                    onClick={() => setConfirmPid(p.pid)}
                    className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[12px] text-zinc-300 disabled:opacity-30"
                  >
                    Stop
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Group>

      <Group title="Quick actions" aside={actionMsg ? <span className="text-[12px] text-orange-300">{actionMsg}</span> : undefined}>
        <div className="px-4 py-3 flex flex-wrap gap-2">
          {[
            ['dark-mode', 'Toggle dark mode'],
            ['show-desktop', 'Show desktop'],
            ['snip', 'Snip screen'],
            ['paste-plain', 'Paste plain text'],
            ['downloads', 'Open Downloads'],
            ['task-manager', 'Task Manager'],
            ['lock', 'Lock PC'],
            ['empty-bin', 'Empty Recycle Bin'],
          ].map(([id, label]) => (
            <button key={id} type="button" className={ghostBtn} onClick={() => void runAction(id)}>
              {id === 'dark-mode' && <Moon className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" strokeWidth={1.7} />}
              {label}
            </button>
          ))}
        </div>
      </Group>

      <AppUpdates />

      {settings && (
        <Group title="Keyboard and clipboard">
          <Row title="Command bar" desc="Apps, actions, maths, timers, ports, translate and AI in one box.">
            <kbd className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[12px] text-zinc-300">{settings.toolkit.commandBarHotkey}</kbd>
          </Row>
          <Row title="Paste as plain text" desc="Ctrl+Alt+V pastes without fonts, colours or links.">
            <Switch label="Paste plain" on={settings.toolkit.pastePlainHotkey} onChange={(v) => void patchToolkit({ pastePlainHotkey: v })} />
          </Row>
          <Row title="Clean copied links" desc="Removes tracking bits (utm_, fbclid, si…) from links you copy.">
            <Switch label="Clean links" on={settings.toolkit.cleanUrls} onChange={(v) => void patchToolkit({ cleanUrls: v })} />
          </Row>
          <Row title="Privacy curtain">
            <kbd className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[12px] text-zinc-300">{settings.toolkit.privacyHotkey}</kbd>
          </Row>
          <Row title="Shortcut changes" desc="New keyboard shortcuts apply the next time Bubob starts." />
        </Group>
      )}
    </div>
  );
}

/** winget: see which installed apps have updates and install them, one by one or all at once. */
function AppUpdates() {
  const [state, setState] = useState<WingetState | null>(null);
  useEffect(() => {
    void window.bubob?.wingetState().then(setState);
    return window.bubob?.onWinget(setState);
  }, []);
  if (!state) return null;
  const busy = state.status === 'checking' || state.status === 'upgrading';
  const checked = state.checkedAt
    ? new Date(state.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <Group
      title="App updates"
      aside={
        <div className="flex items-center gap-2">
          {state.items.length > 1 && (
            <button type="button" disabled={busy} className={`${primaryBtn} !h-8 disabled:opacity-40`} onClick={() => void window.bubob?.wingetUpgrade('all')}>
              Update all
            </button>
          )}
          <button type="button" disabled={busy} className={`${ghostBtn} !h-8 disabled:opacity-40`} onClick={() => void window.bubob?.wingetCheck()}>
            <RefreshCw className={`w-3.5 h-3.5 inline mr-1.5 -mt-0.5 ${state.status === 'checking' ? 'animate-spin' : ''}`} strokeWidth={1.7} />
            {state.status === 'checking' ? 'Checking…' : 'Check'}
          </button>
        </div>
      }
    >
      {state.items.length === 0 ? (
        <div className="px-4 py-4 text-[12.5px] text-zinc-500">
          {state.message ||
            (checked ? `Checked at ${checked}.` : 'Uses winget, the Windows package manager. Nothing runs until you press Check.')}
        </div>
      ) : (
        <>
          {state.items.map((item) => {
            const running = state.running === item.id || state.running === 'all';
            return (
              <Row
                key={item.id}
                title={item.name}
                desc={
                  <span className="font-mono-num">
                    {item.version} <span className="text-zinc-600">→</span> <span className="text-orange-300">{item.available}</span>
                  </span>
                }
              >
                {item.truncated ? (
                  <span className="text-[11.5px] text-zinc-600">use Update all</span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    className={`${ghostBtn} !h-8 disabled:opacity-40`}
                    onClick={() => void window.bubob?.wingetUpgrade(item.id)}
                  >
                    <Download className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" strokeWidth={1.7} />
                    {running ? 'Updating…' : 'Update'}
                  </button>
                )}
              </Row>
            );
          })}
          {state.message && <div className="px-4 py-3 text-[12px] text-zinc-400">{state.message}</div>}
        </>
      )}
    </Group>
  );
}
