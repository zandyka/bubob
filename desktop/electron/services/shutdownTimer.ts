import { PowerAction, ShutdownTimerState } from '../../shared/types';

export class ShutdownTimerService {
  private action: PowerAction | null = null;
  private executeAt: number | null = null;
  private interval: NodeJS.Timeout | null = null;

  constructor(
    private readonly onExecute: (action: PowerAction) => Promise<void> | void,
    private readonly onChange?: (state: ShutdownTimerState) => void,
  ) {}

  getState(): ShutdownTimerState {
    if (!this.action || !this.executeAt) {
      return { active: false, action: null, executeAt: null, remainingSec: 0 };
    }
    const remainingSec = Math.max(0, Math.ceil((this.executeAt - Date.now()) / 1000));
    return {
      active: true,
      action: this.action,
      executeAt: this.executeAt,
      remainingSec,
    };
  }

  schedule(action: PowerAction, minutes: number): ShutdownTimerState {
    this.cancel();
    const delayMs = Math.max(10_000, Math.round(minutes * 60 * 1000));
    this.action = action;
    this.executeAt = Date.now() + delayMs;

    this.interval = setInterval(() => {
      if (!this.executeAt || !this.action) return;
      const remaining = this.executeAt - Date.now();
      if (remaining <= 0) {
        const target = this.action;
        this.cancel();
        void this.onExecute(target);
      } else {
        this.onChange?.(this.getState());
      }
    }, 1000);

    const state = this.getState();
    this.onChange?.(state);
    return state;
  }

  cancel(): ShutdownTimerState {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.action = null;
    this.executeAt = null;
    const state = this.getState();
    this.onChange?.(state);
    return state;
  }

  dispose(): void {
    this.cancel();
  }
}
