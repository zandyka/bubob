import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  PanelTop,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  Cpu,
} from 'lucide-react';
import type { AgentRun, ControlSection, HubSnapshot } from '../../shared/types';
import { useAppearance } from '../shared/appearance';
import { AgentsSection } from './AgentsSection';
import { MonevSection } from './MonevSection';
import { ClipboardPanel } from '../components/ClipboardPanel';
import { MeetingsPanel } from '../components/MeetingsPanel';
import { PairingPanel } from '../components/PairingPanel';
import { SettingsPanel } from '../components/SettingsPanel';
import { SystemSection } from './SystemSection';
import { ShelfPanel } from '../components/ShelfPanel';
import { ToolsPanel } from '../components/ToolsPanel';
import { WidgetsPanel } from '../components/WidgetsPanel';
import { NotchFace } from '../notch/NotchFace';
import type { FaceMood } from '../notch/activity';
import { FALLBACK_SNAPSHOT, subscribeSnapshot } from '../shared/fallbackSnapshot';
import { NotchSection } from './NotchSection';
import { OverviewSection } from './OverviewSection';

const NAV: Array<{
  id: ControlSection;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  group: 'main' | 'setup';
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'main' },
  { id: 'agents', label: 'AI agents', icon: Bot, group: 'main' },
  { id: 'monev', label: 'Monev', icon: ClipboardCheck, group: 'main' },
  { id: 'brief', label: 'Briefs', icon: FileText, group: 'main' },
  { id: 'widgets', label: 'Widgets', icon: LayoutGrid, group: 'main' },
  { id: 'clipboard', label: 'Clipboard', icon: ClipboardList, group: 'main' },
  { id: 'shelf', label: 'Shelf', icon: Inbox, group: 'main' },
  { id: 'tools', label: 'Tools', icon: SlidersHorizontal, group: 'main' },
  { id: 'system', label: 'PC tools', icon: Cpu, group: 'main' },
  { id: 'phone', label: 'Phone', icon: Smartphone, group: 'setup' },
  { id: 'notch', label: 'Notch', icon: PanelTop, group: 'setup' },
  { id: 'settings', label: 'Settings', icon: Settings2, group: 'setup' },
];

const TITLES: Record<ControlSection, string> = {
  overview: 'Overview',
  agents: 'AI agents',
  monev: 'Monev',
  brief: 'Briefs and notes',
  widgets: 'Widgets',
  clipboard: 'Clipboard',
  shelf: 'Shelf',
  tools: 'Tools',
  system: 'PC tools',
  phone: 'Phone',
  notch: 'Notch',
  settings: 'Settings',
};

function greeting(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Good morning';
  if (h < 15) return 'Good afternoon';
  if (h < 19) return 'Good evening';
  return 'Good night';
}

function initialSection(): ControlSection {
  const raw = window.location.hash.split('/')[1];
  return NAV.find((n) => n.id === raw)?.id ?? 'overview';
}

export function ControlCenterApp() {
  const [snapshot, setSnapshot] = useState<HubSnapshot>(FALLBACK_SNAPSHOT);
  const [section, setSection] = useState<ControlSection>(initialSection);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [mood, setMood] = useState<FaceMood>('happy');
  const [liveRuns, setLiveRuns] = useState<AgentRun[] | null>(null);
  const faceRef = useRef<HTMLDivElement | null>(null);
  useAppearance(snapshot.appearance);
  const runs = liveRuns ?? snapshot.agentRuns;

  useEffect(() => {
    document.title = `${snapshot.brand.appName} Control Center`;
  }, [snapshot.brand.appName]);

  useEffect(() => {
    const unsubs = [subscribeSnapshot(setSnapshot)];
    if (window.bubob) {
      unsubs.push(window.bubob.onControlNavigate((s) => setSection(s)));
      unsubs.push(window.bubob.onAgentRuns((r) => setLiveRuns(r)));
    }
    return () => unsubs.forEach((u) => u());
  }, []);

  // Bubob watches your pointer inside the Control Center too
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const r = faceRef.current?.getBoundingClientRect();
      if (!r) return;
      setLook({
        x: Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 420)),
        y: Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 320)),
      });
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const badges: Partial<Record<ControlSection, number>> = {
    agents: runs.filter((r) => r.status === 'running').length,
    brief: snapshot.meetings.length,
    shelf: snapshot.files.length,
    tools: snapshot.notifications.filter((n) => !n.read).length,
  };

  const working = snapshot.agents.some((a) => a.status === 'working');
  const liveMood: FaceMood =
    snapshot.pendingApprovals.length > 0 ? 'alert' : working ? 'focused' : mood;

  const poke = () => {
    setMood('wink');
    window.setTimeout(() => setMood('happy'), 1200);
  };

  const renderNav = (group: 'main' | 'setup') =>
    NAV.filter((n) => n.group === group).map((item) => {
      const Icon = item.icon;
      const active = section === item.id;
      const badge = badges[item.id];
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => setSection(item.id)}
          className={`cc-nav-item no-drag relative w-full h-9 pl-3 pr-2.5 rounded-xl flex items-center gap-3 text-[13px] ${
            active ? 'bg-white/[0.07] text-zinc-50' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.035]'
          }`}
        >
          {active && <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-orange-500" />}
          <Icon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
          <span className="flex-1 text-left">{item.label}</span>
          {item.id === 'phone' ? (
            <span className={`w-1.5 h-1.5 rounded-full ${snapshot.connectedPhones > 0 ? 'bg-emerald-400' : 'bg-zinc-700'}`} />
          ) : badge ? (
            <span className="font-mono-num text-[11px] text-zinc-500">{badge}</span>
          ) : null}
        </button>
      );
    });

  return (
    <div className="cc-root w-full h-full flex text-zinc-100 overflow-hidden">
      {/* Sidebar */}
      <aside className="app-drag glass-soft !border-y-0 !border-l-0 w-[232px] shrink-0 h-full flex flex-col px-3">
        <div className="pt-12 pb-6 px-1 flex items-center gap-3">
          <div
            ref={faceRef}
            className="no-drag w-[60px] h-[30px] rounded-b-[15px] rounded-t-[6px] bg-black ring-1 ring-inset ring-white/[0.07] flex items-center justify-center"
          >
            {snapshot.useMascot ? (
              <NotchFace
                mood={liveMood}
                width={36}
                lookX={look.x}
                lookY={look.y}
                eyeStyle={snapshot.appearance.eyeStyle}
                onPoke={poke}
              />
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="font-display text-[15px] font-semibold text-zinc-50 truncate">{snapshot.brand.appName}</div>
            <div className="text-[11.5px] text-zinc-500 truncate">{snapshot.pcName}</div>
          </div>
        </div>

        <nav className="space-y-0.5">{renderNav('main')}</nav>
        <div className="my-4 mx-3 h-px bg-white/[0.055]" />
        <nav className="space-y-0.5">{renderNav('setup')}</nav>

        <div className="mt-auto mb-4 px-3 text-[11.5px] leading-relaxed text-zinc-600">
          <div>Ctrl+Alt+L standby</div>
          <div>Ctrl+Alt+M mute mic</div>
          <div>Alt+Shift+B ask Bubob</div>
        </div>
      </aside>

      {/* Content */}
      <main className="flex-1 min-w-0 h-full flex flex-col">
        <header className="app-drag h-11 shrink-0" />
        <div className="flex-1 overflow-y-auto island-scroll">
          <div className="max-w-[920px] mx-auto px-10 pb-14">
            <div className="mb-7 flex items-end justify-between gap-6">
              <div>
                {section === 'overview' && <div className="text-[13px] text-zinc-500 mb-1">{greeting()}</div>}
                <h1 className="font-display text-[28px] leading-tight font-semibold text-zinc-50">{TITLES[section]}</h1>
              </div>
              {section === 'overview' && (
                <div className="text-right text-[12px] text-zinc-500">
                  {new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
                </div>
              )}
            </div>

            <div key={section} className="panel-enter">
              {section === 'overview' && <OverviewSection snapshot={snapshot} />}
              {section === 'agents' && <AgentsSection snapshot={snapshot} runs={runs} />}
              {section === 'monev' && <MonevSection monev={snapshot.monev} />}
              {section === 'brief' && <MeetingsPanel meetings={snapshot.meetings} memoryStats={snapshot.memoryStats} />}
              {section === 'widgets' && <WidgetsPanel snapshot={snapshot} />}
              {section === 'clipboard' && <ClipboardPanel clipboard={snapshot.clipboard} />}
              {section === 'shelf' && (
                <ShelfPanel files={snapshot.files} screenshots={snapshot.screenshots} dropDir={snapshot.dropDir} />
              )}
              {section === 'system' && <SystemSection snapshot={snapshot} />}
              {section === 'tools' && (
                <ToolsPanel
                  snapshot={snapshot}
                  isRecording={snapshot.recording.active}
                  recordingSec={
                    snapshot.recording.startedAt ? Math.floor((Date.now() - snapshot.recording.startedAt) / 1000) : 0
                  }
                  onStartRecording={() => void window.bubob?.toggleRecording()}
                  onStopRecording={() => void window.bubob?.toggleRecording()}
                />
              )}
              {section === 'phone' && (
                <PairingPanel
                  connectedPhones={snapshot.connectedPhones}
                  voiceIntercom={snapshot.voiceIntercom}
                  relayStatus={snapshot.relayStatus}
                />
              )}
              {section === 'notch' && <NotchSection />}
              {section === 'settings' && <SettingsPanel />}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
