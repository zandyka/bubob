import React from 'react';
import { Bot, Check, ShieldAlert, X } from 'lucide-react';
import type { LiveAgentSession, PendingApprovalItem } from '../../shared/types';

interface AgentLiveCardProps {
  agents: LiveAgentSession[];
  pendingApprovals: PendingApprovalItem[];
  onResolveApproval: (id: string, decision: 'allow' | 'deny') => void;
}

export const AgentLiveCard: React.FC<AgentLiveCardProps> = ({
  agents,
  pendingApprovals,
  onResolveApproval,
}) => {
  if (agents.length === 0 && pendingApprovals.length === 0) return null;

  return (
    <section className="py-2.5 border-b border-white/[0.07] space-y-2">
      {/* Pending Approvals */}
      {pendingApprovals.map((item) => (
        <div
          key={item.id}
          className="rounded-xl bg-orange-500/10 border border-orange-500/35 p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-100 truncate">
              <ShieldAlert className="w-3.5 h-3.5 text-orange-400 shrink-0" strokeWidth={1.5} />
              {item.title}
            </span>
          </div>
          {item.detail && (
            <div className="rounded-lg bg-black/40 border border-white/[0.08] px-2 py-1 text-[11px] font-mono-num text-zinc-300 break-all max-h-14 overflow-y-auto island-scroll">
              {item.detail}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onResolveApproval(item.id, 'allow')}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs py-1 transition-colors"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2} />
              Allow
            </button>
            <button
              type="button"
              onClick={() => onResolveApproval(item.id, 'deny')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 hover:bg-red-500/25 text-red-200 font-medium text-xs py-1 transition-colors"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} />
              Deny
            </button>
          </div>
        </div>
      ))}

      {/* Live Local AI Agents — compact icon-first strip */}
      {agents.length > 0 && (
        <div className="space-y-1">
          {agents.slice(0, 3).map((s) => {
            const isWorking = s.status === 'working';
            return (
              <div
                key={s.id}
                title={s.latestSummary}
                className={`glass-card rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                  isWorking ? 'border-orange-500/35' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Bot className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.5} />
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isWorking
                        ? 'bg-orange-500 bubob-led-breathe'
                        : s.status === 'completed'
                          ? 'bg-emerald-400'
                          : 'bg-zinc-600'
                    }`}
                  />
                  <span className="text-xs font-medium text-zinc-100 truncate">{s.label}</span>
                  <span className="text-[10px] font-mono-num text-zinc-500 truncate">{s.project}</span>
                </div>
                <span className={`text-[10px] font-mono-num shrink-0 ${isWorking ? 'text-orange-400' : 'text-zinc-500'}`}>
                  {s.status}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
