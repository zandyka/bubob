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

/** Caps Lock flips: value 100 = on, 0 = off. First sample is a baseline. */
export function diffCapsLockHud(prev: boolean | null, next: boolean, now = Date.now()): HudEvent | null {
  if (prev === null || prev === next) return null;
  return { kind: 'capslock', value: next ? 100 : 0, at: now };
}

/**
 * Turns a stream of stereo peaks (0..1) into 4 bar heights for the notch.
 * Square-root curve so quiet music still moves; bars 1-4 = L, mix, mix(prev), R
 * so the row ripples instead of jumping in lockstep.
 */
export function levelBars(level: { left: number; right: number }, prev: number[] = [0, 0, 0, 0]): number[] {
  const c = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const l = Math.sqrt(c(level.left));
  const r = Math.sqrt(c(level.right));
  const mix = (l + r) / 2;
  const target = [l, mix, (mix + (prev[1] ?? 0)) / 2, r];
  // fast attack, gentle release
  return target.map((t, i) => {
    const p = prev[i] ?? 0;
    const v = t >= p ? t : p * 0.72 + t * 0.28;
    return Math.round(Math.max(0.16, Math.min(1, v)) * 100) / 100;
  });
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
    case 'capslock':
      return modules.hudCapsLock !== false;
    default:
      return false;
  }
}

export interface NotchHitRect {
  /** Visible notch pill/card width in CSS px (unscaled). */
  width: number;
  /** Visible notch pill/card height in CSS px (unscaled). */
  height: number;
  /** Top offset in CSS px (0 for notch mode, 8 for floating island). */
  topOffset: number;
  /** Visual zoom scale (appearance.notchScale). */
  scale: number;
  /** False in fullscreen game strip mode so clicks always pass through. */
  interactive: boolean;
  /** True when eye gaze tracking should run while collapsed & awake. */
  trackEyes: boolean;
}

/**
 * Pure hit-test for the top-center notch bounds so Electron can toggle
 * `setIgnoreMouseEvents(true/false)` WITHOUT `{ forward: true }` (`WH_MOUSE_LL`),
 * eliminating Windows system-wide cursor lag and flicker.
 */
export function isPointInNotchHitRect(
  cursor: { x: number; y: number },
  winBounds: { x: number; y: number; width: number; height: number },
  rect: Pick<NotchHitRect, 'width' | 'height' | 'topOffset' | 'scale' | 'interactive'>,
  padPx = 10,
): boolean {
  if (!rect.interactive) return false;
  const scale = Number.isFinite(rect.scale) && rect.scale > 0 ? rect.scale : 1;
  const w = Math.max(24, rect.width * scale);
  const h = Math.max(6, rect.height * scale);
  const top = winBounds.y + Math.max(0, rect.topOffset * scale);
  const centerX = winBounds.x + winBounds.width / 2;
  const left = centerX - w / 2 - padPx;
  const right = centerX + w / 2 + padPx;
  const bottom = top + h + padPx;
  return cursor.x >= left && cursor.x <= right && cursor.y >= top - 4 && cursor.y <= bottom;
}

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}
