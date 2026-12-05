import React from 'react';
import {
  BatteryCharging,
  Battery,
  Bot,
  Code2,
  Cpu,
  FileText,
  Flame,
  Gauge,
  MemoryStick,
  Pause,
  Play,
  ShieldAlert,
} from 'lucide-react';
import type { AgentRunStatus, HubSnapshot } from '../../shared/types';
import { formatDuration, formatTokens } from '../utils/format';
import { mmss, relative } from './helpers';

interface FocusPageProps {
  snap: HubSnapshot;
  now: Date;
  active: boolean;
  onPomodoro: () => void;
}

const PHASE_LABEL = {
  idle: 'Ready to focus',
  focus: 'Focus',
  short_break: 'Short break',
  long_break: 'Long break',
} as const;

export const FocusPage: React.FC<FocusPageProps> = ({ snap, now, active, onPomodoro }) => {
  return (
    <div className="absolute inset-0 flex items-center gap-[4.5rem] px-[7rem] pt-[4rem] pb-[3rem]">
      <div className="sb-rise shrink-0 flex flex-col items-center" data-active={active}>
        <PomodoroRing snap={snap} onToggle={onPomodoro} />
      </div>
      <div
        className="sb-rise flex-1 min-w-0 h-[33rem] grid grid-cols-2 grid-rows-[1fr_1fr_auto] gap-5"
        data-active={active}
        style={{ transitionDelay: '80ms' }}
      >
        <CodingCard snap={snap} />
        <QuotaCard snap={snap} now={now} />
        <AgentsCard snap={snap} />
        <BriefCard snap={snap} />
        <SystemRow snap={snap} />
      </div>
    </div>
  );
};

const PomodoroRing: React.FC<{ snap: HubSnapshot; onToggle: () => void }> = ({ snap, onToggle }) => {
  const p = snap.pomodoro;
  const total = Math.max(1, p.totalSec);
  const progress = p.phase === 'idle' ? 0 : 1 - p.remainingSec / total;
  const R = 92;
  const C = 2 * Math.PI * R;
  const rest = p.phase === 'short_break' || p.phase === 'long_break';
  const cycleDots = 4;
  const doneInSet = p.completedFocusCycles % cycleDots;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={p.running ? 'Pause timer' : 'Start timer'}
      className="group relative w-[30rem] h-[30rem] rounded-full active:scale-[0.985] transition-transform duration-300"
    >
      <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full -rotate-90">
        <circle cx="100" cy="100" r={R} fill="rgba(18,18,20,0.7)" stroke="rgba(255,255,255,0.07)" strokeWidth="7" />
        <circle
          cx="100"
          cy="100"
          r={R}
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - progress)}
          className="sb-ring"
          style={{ stroke: rest ? '#34d399' : 'var(--color-orange-500)', opacity: progress > 0 ? 1 : 0 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-[1.25rem] text-zinc-400 font-semibold">{PHASE_LABEL[p.phase]}</div>
        <div className="font-display text-[6.75rem] leading-none text-zinc-50 font-[360] tracking-[-0.03em] mt-1.5 tabular-nums">
          {mmss(p.remainingSec)}
        </div>
        <div className="mt-5 flex items-center gap-2">
          {Array.from({ length: cycleDots }, (_, i) => (
            <span
              key={i}
              className={`w-[0.55rem] h-[0.55rem] rounded-full ${i < doneInSet ? 'bg-orange-400' : 'bg-white/[0.14]'}`}
            />
          ))}
        </div>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/[0.06] group-hover:bg-white/[0.1] ring-1 ring-inset ring-white/[0.08] px-4 py-2 text-[1rem] text-zinc-300 transition-colors">
          {p.running ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
          {p.running ? 'Pause' : 'Start'}
        </div>
      </div>
    </button>
  );
};

const Card: React.FC<{ icon: React.ElementType; title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  icon: Icon,
  title,
  aside,
  children,
}) => (
  <div className="sb-card p-6 min-w-0 flex flex-col">
    <div className="flex items-center justify-between gap-3 text-[1rem] text-zinc-400">
      <span className="inline-flex items-center gap-2">
        <Icon className="w-[1.15rem] h-[1.15rem]" strokeWidth={1.7} />
        {title}
      </span>
      {aside}
    </div>
    <div className="mt-3 flex-1 min-h-0 flex flex-col">{children}</div>
  </div>
);

const CodingCard: React.FC<{ snap: HubSnapshot }> = ({ snap }) => {
  const c = snap.coding;
  const days = c.last7Days.slice(-7);
  const max = Math.max(1, ...days.map((d) => d.seconds));
  return (
    <Card
      icon={Code2}
      title="Coding today"
      aside={
        c.streakDays > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-orange-300 font-semibold">
            <Flame className="w-4 h-4" strokeWidth={1.8} />
            <span className="font-mono-num">{c.streakDays}</span> day streak
          </span>
        ) : null
      }
    >
      <div className="mt-auto flex items-end justify-between gap-4">
        <div className="font-display text-[3.25rem] leading-none text-zinc-50 font-[380] tracking-[-0.02em]">
          {c.todaySeconds > 0 ? formatDuration(c.todaySeconds) : '0m'}
        </div>
        {days.length > 0 && (
          <div className="flex items-end gap-[0.35rem] h-[3.2rem]">
            {days.map((d, i) => (
              <span
                key={d.date}
                title={`${d.label}: ${formatDuration(d.seconds)}`}
                className={`w-[0.55rem] rounded-full ${i === days.length - 1 ? 'bg-orange-400' : 'bg-white/[0.18]'}`}
                style={{ height: `${Math.max(10, (d.seconds / max) * 100)}%` }}
              />
            ))}
          </div>
        )}
      </div>
      <div className="mt-2.5 text-[0.98rem] text-zinc-500 truncate">
        {c.isCodingNow && c.activeProject ? `Working on ${c.activeProject}` : `${formatDuration(c.weekSeconds)} this week`}
      </div>
    </Card>
  );
};

const QuotaCard: React.FC<{ snap: HubSnapshot; now: Date }> = ({ snap, now }) => {
  const q = snap.ai.antigravityQuota;
  const pct = Math.max(0, Math.min(100, Math.round(q.remainingPercent)));
  const low = pct <= 20;
  return (
    <Card icon={Gauge} title="Antigravity" aside={<span className="text-zinc-500 truncate">{q.activeModel}</span>}>
      <div className="mt-auto flex items-baseline gap-2">
        <span className="font-display text-[3.25rem] leading-none text-zinc-50 font-[380] tracking-[-0.02em]">
          {pct}%
        </span>
        <span className="text-[1rem] text-zinc-500">left</span>
      </div>
      <div className="mt-3 h-[0.4rem] rounded-full bg-white/[0.1] overflow-hidden">
        <div
          className={`h-full w-full rounded-full sb-bar ${low ? 'bg-red-500' : 'bg-orange-400'}`}
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
      <div className="mt-2.5 text-[0.98rem] text-zinc-500 truncate font-mono-num">
        {formatTokens(q.remainingTokens)} tokens
        {q.resetAt ? ` · resets ${relative(q.resetAt, now.getTime())}` : ` · ${q.windowHours} h window`}
      </div>
    </Card>
  );
};

const STATUS: Record<AgentRunStatus, { label: string; dot: string }> = {
  working: { label: 'Working', dot: 'bg-orange-400 sb-pulse' },
  waiting_approval: { label: 'Needs you', dot: 'bg-orange-300' },
  completed: { label: 'Done', dot: 'bg-emerald-400' },
  idle: { label: 'Idle', dot: 'bg-zinc-600' },
};

const AgentsCard: React.FC<{ snap: HubSnapshot }> = ({ snap }) => {
  const order: AgentRunStatus[] = ['waiting_approval', 'working', 'completed', 'idle'];
  const agents = [...snap.agents].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).slice(0, 3);
  const approvals = snap.pendingApprovals.length;
  return (
    <Card
      icon={Bot}
      title="AI agents"
      aside={
        approvals > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-orange-300 font-semibold">
            <ShieldAlert className="w-4 h-4" strokeWidth={1.8} />
            {approvals} waiting
          </span>
        ) : null
      }
    >
      {agents.length === 0 ? (
        <div className="text-[1.05rem] text-zinc-500 my-auto">All quiet. No agents running.</div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {agents.map((a) => {
            const v = a.vibecode;
            const stepsDone = v ? v.steps.filter((s) => s.status === 'done').length : 0;
            const badge =
              v && v.steps.length > 0
                ? `${stepsDone}/${v.steps.length} steps`
                : v && v.changedFilesCount > 0
                  ? `+${v.totalAdded} -${v.totalRemoved}`
                  : STATUS[a.status].label;
            return (
              <li key={a.id} className="flex items-center gap-3 min-w-0">
                <span className={`w-[0.55rem] h-[0.55rem] rounded-full shrink-0 ${STATUS[a.status].dot}`} />
                <span className="text-[1.08rem] text-zinc-100 font-semibold shrink-0">{a.label}</span>
                <span className="text-[1rem] text-zinc-500 truncate flex-1">
                  {v?.focus || a.latestSummary || a.project}
                </span>
                <span className="text-[0.92rem] font-mono-num text-zinc-400 shrink-0">{badge}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

const BriefCard: React.FC<{ snap: HubSnapshot }> = ({ snap }) => {
  const b = snap.meetings[0];
  const done = b ? b.actionPlan.filter((a) => a.done).length : 0;
  const nextAction = b?.actionPlan.find((a) => !a.done);
  return (
    <Card
      icon={FileText}
      title="Latest brief"
      aside={b && b.actionPlan.length > 0 ? <span className="font-mono-num text-zinc-500">{done}/{b.actionPlan.length} done</span> : null}
    >
      {b ? (
        <>
          <div className="text-[1.2rem] text-zinc-100 font-semibold truncate">{b.title}</div>
          {b.summary && <div className="mt-1 text-[1rem] text-zinc-400 line-clamp-2 leading-snug">{b.summary}</div>}
          {nextAction && (
            <div className="mt-auto pt-2 flex items-center gap-2 text-[0.98rem] text-zinc-300 min-w-0">
              <span className="w-[0.45rem] h-[0.45rem] rounded-full border border-orange-300 shrink-0" />
              <span className="truncate">{nextAction.text}</span>
            </div>
          )}
        </>
      ) : (
        <div className="text-[1.05rem] text-zinc-500 my-auto">Record a brief from your phone and the summary lands here.</div>
      )}
    </Card>
  );
};

const SystemRow: React.FC<{ snap: HubSnapshot }> = ({ snap }) => {
  const t = snap.telemetry;
  const Bat = t.isCharging ? BatteryCharging : Battery;
  const chips: Array<{ icon: React.ElementType; label: string; value: string }> = [
    { icon: Cpu, label: 'CPU', value: `${Math.round(t.cpuPercent)}%` },
    { icon: MemoryStick, label: 'Memory', value: `${t.ramUsedGb.toFixed(1)} / ${Math.round(t.ramTotalGb)} GB` },
  ];
  if (t.hasBattery) chips.push({ icon: Bat, label: 'Battery', value: `${Math.round(t.batteryPercent)}%` });
  return (
    <div className="col-span-2 flex items-center gap-8 px-2 text-[1rem] text-zinc-500">
      {chips.map(({ icon: I, label, value }) => (
        <span key={label} className="inline-flex items-center gap-2">
          <I className="w-[1.1rem] h-[1.1rem]" strokeWidth={1.7} />
          {label}
          <span className="font-mono-num text-zinc-200 font-semibold">{value}</span>
        </span>
      ))}
      <span className="ml-auto truncate">{snap.pcName}</span>
    </div>
  );
};
