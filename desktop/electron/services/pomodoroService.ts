import { PomodoroPhase, PomodoroState } from '../../shared/types';

export class PomodoroService {
  private state: PomodoroState = {
    phase: 'focus',
    running: false,
    remainingSec: 25 * 60,
    totalSec: 25 * 60,
    completedFocusCycles: 0,
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
  };

  private interval: NodeJS.Timeout | null = null;
  private onChange?: (state: PomodoroState) => void;

  constructor(onChange?: (state: PomodoroState) => void) {
    this.onChange = onChange;
  }

  getState(): PomodoroState {
    return { ...this.state };
  }

  start(): PomodoroState {
    if (this.state.phase === 'idle') {
      this.setPhase('focus');
    }
    if (this.state.running) return this.getState();

    this.state.running = true;
    this.interval = setInterval(() => this.tick(), 1000);
    this.emit();
    return this.getState();
  }

  pause(): PomodoroState {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.state.running = false;
    this.emit();
    return this.getState();
  }

  toggle(): PomodoroState {
    return this.state.running ? this.pause() : this.start();
  }

  reset(): PomodoroState {
    this.pause();
    const secs = this.durationForPhase(this.state.phase === 'idle' ? 'focus' : this.state.phase);
    this.state.remainingSec = secs;
    this.state.totalSec = secs;
    this.emit();
    return this.getState();
  }

  skip(): PomodoroState {
    const wasRunning = this.state.running;
    this.pause();
    if (this.state.phase === 'focus') {
      this.state.completedFocusCycles += 1;
      const next: PomodoroPhase = this.state.completedFocusCycles % 4 === 0 ? 'long_break' : 'short_break';
      this.setPhase(next);
    } else {
      this.setPhase('focus');
    }
    if (wasRunning) {
      return this.start();
    }
    this.emit();
    return this.getState();
  }

  setMode(phase: PomodoroPhase): PomodoroState {
    this.pause();
    this.setPhase(phase === 'idle' ? 'focus' : phase);
    this.emit();
    return this.getState();
  }

  configure(focusMinutes: number, shortBreakMinutes: number, longBreakMinutes: number): PomodoroState {
    this.state.focusMinutes = Math.max(1, Math.min(120, Math.round(focusMinutes)));
    this.state.shortBreakMinutes = Math.max(1, Math.min(60, Math.round(shortBreakMinutes)));
    this.state.longBreakMinutes = Math.max(1, Math.min(90, Math.round(longBreakMinutes)));
    if (!this.state.running) {
      this.reset();
    }
    return this.getState();
  }

  tick(): void {
    if (!this.state.running) return;
    if (this.state.remainingSec > 1) {
      this.state.remainingSec -= 1;
      this.emit();
      return;
    }

    // Phase completed
    this.pause();
    if (this.state.phase === 'focus') {
      this.state.completedFocusCycles += 1;
      const next: PomodoroPhase = this.state.completedFocusCycles % 4 === 0 ? 'long_break' : 'short_break';
      this.setPhase(next);
    } else {
      this.setPhase('focus');
    }
    this.emit();
  }

  dispose(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  private setPhase(phase: PomodoroPhase): void {
    const secs = this.durationForPhase(phase);
    this.state.phase = phase;
    this.state.remainingSec = secs;
    this.state.totalSec = secs;
  }

  private durationForPhase(phase: PomodoroPhase): number {
    switch (phase) {
      case 'short_break':
        return this.state.shortBreakMinutes * 60;
      case 'long_break':
        return this.state.longBreakMinutes * 60;
      case 'focus':
      case 'idle':
      default:
        return this.state.focusMinutes * 60;
    }
  }

  private emit(): void {
    this.onChange?.(this.getState());
  }
}
