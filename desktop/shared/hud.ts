import type { AudioState, BrightnessState, HudEvent, NotchModules, TelemetryData } from './types';

/**
 * Pure change detectors for the notch HUD (Droppy-style volume / brightness /
 * battery heads-up). Main process polls system state and feeds prev/next pairs
 * through these; only real user-visible changes produce an event.
 */

export function diffAudioHud(prev: AudioState | null, next: AudioState, now = Date.now()): HudEvent | null {
  if (!next.available) return null;
  if (!prev || !prev.available) return null; // first sample is a baseline, never a HUD
  const volumeChanged = Math.round(prev.masterVolume) !== Math.round(next.masterVolume);
  const muteChanged = prev.masterMuted !== next.masterMuted;
  if (!volumeChanged && !muteChanged) return null;
  return {
    kind: 'volume',
    value: clampPct(next.masterVolume),
    muted: next.masterMuted,
    at: now,
  };
}

export function diffBrightnessHud(
  prev: BrightnessState | null,
  next: BrightnessState,
  now = Date.now(),
): HudEvent | null {
  if (!next.supported) return null;
  if (!prev || !prev.supported) return null;
  if (Math.round(prev.brightness) === Math.round(next.brightness)) return null;
  return { kind: 'brightness', value: clampPct(next.brightness), at: now };
}

const LOW_BATTERY_STEPS = [20, 10, 5];

export function diffBatteryHud(
  prev: TelemetryData | null,
  next: TelemetryData,
  now = Date.now(),
): HudEvent | null {
  if (!next.hasBattery) return null;
  if (!prev || !prev.hasBattery) return null;
  if (prev.isCharging !== next.isCharging) {
    return { kind: 'battery', value: clampPct(next.batteryPercent), charging: next.isCharging, at: now };
  }
  if (!next.isCharging) {
    const crossed = LOW_BATTERY_STEPS.some(
      (step) => prev.batteryPercent > step && next.batteryPercent <= step,
    );
    if (crossed) {
      return { kind: 'battery', value: clampPct(next.batteryPercent), charging: false, at: now };
    }
  }
  return null;
}

export function isHudAllowed(event: HudEvent, modules: NotchModules): boolean {
  switch (event.kind) {
    case 'volume':
      return modules.hudVolume;
    case 'brightness':
      return modules.hudBrightness;
    case 'battery':
      return modules.hudBattery;
    case 'mic':
      return modules.hudMic;
    default:
      return false;
  }
}

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}
