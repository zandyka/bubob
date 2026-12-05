import React, { useState } from 'react';
import { Gauge, Plus, RefreshCw, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AiTokenStats } from '../../shared/types';
import { formatTokens, formatUsd } from '../utils/format';

interface AiTokenCardProps {
  ai: AiTokenStats;
  onRefresh: () => Promise<void>;
  onQuickLog: (entry: {
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    costUsd?: number;
    note?: string;
  }) => Promise<void>;
  onCalibrateQuota: (opts: {
    remainingPercent?: number | null;
    limitTokens?: number;
    windowHours?: number;
  }) => Promise<void>;
}

function formatResetCountdown(resetAt: number | null): string {
  if (!resetAt) return '';
  const diffMs = Math.max(0, resetAt - Date.now());
  if (diffMs < 60_000) return '<1m';
  const mins = Math.floor(diffMs / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export const AiTokenCard: React.FC<AiTokenCardProps> = ({
  ai,
  onRefresh,
  onQuickLog,
  onCalibrateQuota,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [provider, setProvider] = useState('Gemini API');
  const [model, setModel] = useState('gemini-2.5-pro');
  const [inputTokens, setInputTokens] = useState('12000');
  const [outputTokens, setOutputTokens] = useState('3500');
  const [saving, setSaving] = useState(false);

  const q = ai.antigravityQuota;
  const [calPct, setCalPct] = useState(String(q?.remainingPercent ?? 100));
  const [calLimitM, setCalLimitM] = useState(String(((q?.limitTokens ?? 2_000_000) / 1_000_000).toFixed(1)));

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setRefreshing(false), 300);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onQuickLog({
        provider: provider.trim() || 'API',
        model: model.trim() || 'default',
        inputTokens: Math.max(0, Number(inputTokens) || 0),
        outputTokens: Math.max(0, Number(outputTokens) || 0),
      });
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  const remPct = q?.remainingPercent ?? 100;
  const barColor = remPct <= 20 ? 'bg-red-500' : remPct <= 45 ? 'bg-orange-500' : 'bg-zinc-100';
  const resetStr = formatResetCountdown(q?.resetAt ?? null);

  return (
    <section className="py-2.5 border-b border-white/[0.07] space-y-2.5">
      {/* Antigravity Remaining Model Quota Strip */}
      <div className="glass-card rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Gauge className="w-3.5 h-3.5 text-orange-400 shrink-0" strokeWidth={1.5} />
            <span className="text-xs font-medium text-zinc-100 truncate">Antigravity</span>
            <span className="text-[10px] font-mono-num text-zinc-500">{q?.windowHours ?? 5}h</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono-num shrink-0">
            <span className={`text-xs font-medium ${remPct <= 20 ? 'text-red-400' : 'text-zinc-100'}`}>
              {remPct}%
            </span>
            <span className="text-[10px] text-zinc-500">
              {formatTokens(q?.remainingTokens ?? 0)}
            </span>
            {resetStr && <span className="text-[10px] text-orange-400">↺{resetStr}</span>}
            <button
              type="button"
              title="Calibrate Antigravity quota"
              onClick={() => {
                setCalPct(String(remPct));
                setCalLimitM(String(((q?.limitTokens ?? 2_000_000) / 1_000_000).toFixed(1)));
                setShowCal((v) => !v);
              }}
              className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
            >
              <SlidersHorizontal className="w-3 h-3" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            style={{ width: `${remPct}%` }}
            className={`h-full rounded-full transition-[width] duration-300 ease-out ${barColor}`}
          />
        </div>

        {showCal && (
          <div className="pt-1 flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={100}
              value={calPct}
              onChange={(e) => setCalPct(e.target.value)}
              title="Current remaining %"
              placeholder="%"
              className="w-16 glass-input rounded-lg px-2 py-1 text-[11px] font-mono-num"
            />
            <span className="text-[10px] text-zinc-500">%</span>
            <input
              type="number"
              step={0.5}
              min={0.1}
              value={calLimitM}
              onChange={(e) => setCalLimitM(e.target.value)}
              title="Window budget (M tokens)"
              placeholder="M"
              className="w-16 glass-input rounded-lg px-2 py-1 text-[11px] font-mono-num"
            />
            <span className="text-[10px] text-zinc-500">M</span>
            <button
              type="button"
              onClick={async () => {
                const pct = Math.max(0, Math.min(100, Number(calPct) || 0));
                const lim = Math.max(100_000, Math.round((Number(calLimitM) || 2) * 1_000_000));
                await onCalibrateQuota({ remainingPercent: pct, limitTokens: lim });
                setShowCal(false);
              }}
              className="ml-auto px-2 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-[11px] font-medium"
            >
              Sync
            </button>
          </div>
        )}
      </div>

      {/* Compact Token Spend Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 font-mono-num">
          <Sparkles className="w-3.5 h-3.5 text-zinc-400 self-center" strokeWidth={1.5} />
          <span className="text-lg font-medium tracking-tight text-zinc-100">
            {formatTokens(ai.todayTokens)}
          </span>
          <span className="text-xs text-orange-400">{formatUsd(ai.todayCostUsd)}</span>
        </div>

        <div className="flex items-center gap-1">
          <span className="text-[10px] font-mono-num text-zinc-500 mr-1">
            {formatTokens(ai.monthTokens)}/mo
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            title="Rescan AI logs"
            className="p-1 rounded-md bg-white/[0.05] hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            title="Log manual API usage"
            className="p-1 rounded-md bg-white/[0.05] hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
          >
            {showForm ? <X className="w-3 h-3" strokeWidth={1.5} /> : <Plus className="w-3 h-3" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={(e) => void handleSubmit(e)} className="glass-card rounded-xl p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <input
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Provider"
              className="glass-input rounded-lg px-2 py-1 text-xs"
            />
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Model"
              className="glass-input rounded-lg px-2 py-1 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="number"
              value={inputTokens}
              onChange={(e) => setInputTokens(e.target.value)}
              placeholder="Input"
              className="glass-input rounded-lg px-2 py-1 text-xs font-mono-num"
            />
            <input
              type="number"
              value={outputTokens}
              onChange={(e) => setOutputTokens(e.target.value)}
              placeholder="Output"
              className="glass-input rounded-lg px-2 py-1 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs py-1.5 disabled:opacity-50"
          >
            {saving ? '...' : 'Save'}
          </button>
        </form>
      )}
    </section>
  );
};
