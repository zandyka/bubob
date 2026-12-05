import React from 'react';
import { Pause, Play, RotateCcw, SkipForward, Timer } from 'lucide-react';
import type { PomodoroState } from '../../shared/types';
import { formatClock } from '../utils/format';

interface PomodoroBarProps {
  pomodoro: PomodoroState;
  onAction: (action: 'toggle' | 'reset' | 'skip') => void;
}

export const PomodoroBar: React.FC<PomodoroBarProps> = ({ pomodoro, onAction }) => {
  const progress =
    pomodoro.totalSec > 0
      ? Math.max(0, Math.min(100, ((pomodoro.totalSec - pomodoro.remainingSec) / pomodoro.totalSec) * 100))
      : 0;

  return (
    <section className="py-2.5 border-b border-white/[0.07]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono-num">
          <Timer className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
          <span className="text-lg font-medium leading-none text-zinc-100">
            {formatClock(pomodoro.remainingSec)}
          </span>
          <span className="text-[10px] text-zinc-500">×{pomodoro.completedFocusCycles}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onAction('toggle')}
            className={`p-1.5 rounded-lg transition-colors ${
              pomodoro.running
                ? 'bg-orange-500 text-zinc-950 hover:bg-orange-400'
                : 'bg-zinc-100 text-zinc-950 hover:bg-white'
            }`}
            title={pomodoro.running ? 'Pause' : 'Start Focus'}
          >
            {pomodoro.running ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onAction('reset')}
            className="p-1.5 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/10 text-zinc-300 transition-colors"
            title="Reset"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => onAction('skip')}
            className="p-1.5 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/10 text-zinc-300 transition-colors"
            title="Skip phase"
          >
            <SkipForward className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="mt-2 h-1 w-full bg-white/10 overflow-hidden rounded-full">
        <div
          style={{ width: `${progress}%` }}
          className={`h-full rounded-full transition-[width] duration-300 ease-out ${
            pomodoro.running ? 'bg-orange-500' : 'bg-zinc-500'
          }`}
        />
      </div>
    </section>
  );
};
