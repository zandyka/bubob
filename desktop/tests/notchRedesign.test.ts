import { describe, expect, it } from 'vitest';
import { diffAudioHud, diffBatteryHud, diffBrightnessHud, isHudAllowed } from '../shared/hud';
import { DEFAULT_NOTCH_MODULES, type AudioState, type HubSnapshot, type TelemetryData } from '../shared/types';
import { findUpcoming, formatUntil, moodForActivity, resolveActivity } from '../src/notch/activity';
import { FALLBACK_SNAPSHOT } from '../src/shared/fallbackSnapshot';

const audio = (masterVolume: number, masterMuted = false, available = true): AudioState => ({
  available,
  masterVolume,
  masterMuted,
  deviceName: 'Speakers',
  apps: [],
});

const tel = (batteryPercent: number, isCharging: boolean, hasBattery = true): TelemetryData => ({
  ...FALLBACK_SNAPSHOT.telemetry,
  hasBattery,
  batteryPercent,
  isCharging,
});

function snap(patch: Partial<HubSnapshot>): HubSnapshot {
  return { ...FALLBACK_SNAPSHOT, ...patch };
}

describe('notch HUD detectors', () => {
  it('treats the first audio sample as a baseline, then reports volume and mute changes', () => {
    expect(diffAudioHud(null, audio(40))).toBeNull();
    expect(diffAudioHud(audio(40, false, false), audio(40))).toBeNull();
    expect(diffAudioHud(audio(40), audio(40))).toBeNull();
    expect(diffAudioHud(audio(40), audio(55), 1)).toEqual({ kind: 'volume', value: 55, muted: false, at: 1 });
    expect(diffAudioHud(audio(40), audio(40, true), 2)).toMatchObject({ kind: 'volume', muted: true });
  });

  it('clamps and rounds brightness, ignoring unsupported displays', () => {
    const b = (brightness: number, supported = true) => ({ supported, method: 'wmi', brightness });
    expect(diffBrightnessHud(b(50), b(50.2))).toBeNull();
    expect(diffBrightnessHud(b(50), b(120))).toMatchObject({ kind: 'brightness', value: 100 });
    expect(diffBrightnessHud(b(50, false), b(70))).toBeNull();
  });

  it('fires on plug/unplug and when crossing low-battery steps only', () => {
    expect(diffBatteryHud(tel(80, false), tel(80, true))).toMatchObject({ kind: 'battery', charging: true });
    expect(diffBatteryHud(tel(22, false), tel(21, false))).toBeNull();
    expect(diffBatteryHud(tel(21, false), tel(20, false))).toMatchObject({ value: 20, charging: false });
    expect(diffBatteryHud(tel(11, true), tel(10, true))).toBeNull();
    expect(diffBatteryHud(tel(50, false, false), tel(10, false, false))).toBeNull();
  });

  it('respects per-HUD module switches', () => {
    const ev = { kind: 'volume' as const, value: 10, at: 0 };
    expect(isHudAllowed(ev, DEFAULT_NOTCH_MODULES)).toBe(true);
    expect(isHudAllowed(ev, { ...DEFAULT_NOTCH_MODULES, hudVolume: false })).toBe(false);
    expect(isHudAllowed({ kind: 'mic', value: 0, at: 0 }, { ...DEFAULT_NOTCH_MODULES, hudMic: false })).toBe(false);
  });
});

describe('notch live activity priority', () => {
  const playing = { ...FALLBACK_SNAPSHOT.media, active: true, status: 'playing' as const };
  const working = {
    id: 'a1',
    agent: 'claude_code' as const,
    label: 'Claude Code',
    project: 'bubob',
    status: 'working' as const,
    latestSummary: '',
    updatedAt: 0,
  };

  it('is quiet when nothing is happening', () => {
    expect(resolveActivity(FALLBACK_SNAPSHOT).kind).toBe('none');
  });

  it('puts approvals above everything, then voice, then recording', () => {
    const approval = {
      id: 'p1',
      agent: 'claude_code' as const,
      toolName: 'Bash',
      title: 'Run tests',
      detail: 'npm test',
      createdAt: 0,
    };
    const s = snap({
      pendingApprovals: [approval],
      voiceIntercom: { ...FALLBACK_SNAPSHOT.voiceIntercom, active: true },
      media: playing,
    });
    expect(resolveActivity(s).kind).toBe('approval');
    expect(resolveActivity({ ...s, pendingApprovals: [] }).kind).toBe('voice');
    expect(
      resolveActivity(snap({ recording: { active: true, startedAt: 5 }, media: playing })).kind,
    ).toBe('recording');
  });

  it('prefers a working agent over music, and music over nothing', () => {
    expect(resolveActivity(snap({ agents: [working], media: playing })).kind).toBe('agent');
    expect(resolveActivity(snap({ media: playing })).kind).toBe('media');
    expect(resolveActivity(snap({ media: { ...playing, status: 'paused' } })).kind).toBe('none');
  });

  it('hides passive activities when the module is switched off, but never approvals', () => {
    const modules = { ...DEFAULT_NOTCH_MODULES, liveActivities: false };
    expect(resolveActivity(snap({ media: playing, notchModules: modules })).kind).toBe('none');
    expect(
      resolveActivity(
        snap({
          notchModules: modules,
          pendingApprovals: [{ id: 'p', agent: 'codex', toolName: 't', title: 't', detail: '', createdAt: 0 }],
        }),
      ).kind,
    ).toBe('approval');
  });

  it('raises an upcoming event or reminder within ten minutes', () => {
    const now = 1_000_000_000;
    const events = [
      { id: 'e1', title: 'Standup', startAt: now + 8 * 60_000, endAt: now + 20 * 60_000, source: 'local' as const },
      { id: 'e2', title: 'Later', startAt: now + 40 * 60_000, endAt: now + 50 * 60_000, source: 'local' as const },
    ];
    const reminders = [
      { id: 'r1', title: 'Stretch', dueAt: now + 3 * 60_000, repeat: 'none' as const, done: false, createdAt: 0 },
    ];
    expect(findUpcoming(events, reminders, now)).toEqual({ title: 'Stretch', startsAt: now + 3 * 60_000 });
    expect(findUpcoming(events, [], now)?.title).toBe('Standup');
    expect(findUpcoming([events[1]], [], now)).toBeNull();
    expect(resolveActivity(snap({ calendarEvents: events }), now).kind).toBe('event');
    expect(
      resolveActivity(
        snap({ calendarEvents: events, notchModules: { ...DEFAULT_NOTCH_MODULES, upcomingEvents: false } }),
        now,
      ).kind,
    ).toBe('none');
    expect(formatUntil(now + 8 * 60_000, now)).toBe('8m');
    expect(formatUntil(now - 1, now)).toBe('now');
  });

  it('shows prayer activity only after the prayer time arrives (no 10-minute countdown)', () => {
    const asrAt = 1_700_000_000_000;
    const prayer = {
      label: 'Jakarta',
      date: '2026-12-07',
      times: { fajr: 0, sunrise: 0, dhuhr: 0, asr: asrAt, maghrib: asrAt + 3 * 3600_000, isha: 0 },
      next: { name: 'asr' as const, at: asrAt },
    };
    // 8 minutes before Ashar: stay quiet (no countdown)
    expect(resolveActivity(snap({ prayer }), asrAt - 8 * 60_000).kind).toBe('none');
    // Right at arrival and 45s after: show arrived prayer
    expect(resolveActivity(snap({ prayer }), asrAt)).toEqual({ kind: 'prayer', name: 'asr', startsAt: asrAt });
    expect(resolveActivity(snap({ prayer }), asrAt + 45_000)).toEqual({ kind: 'prayer', name: 'asr', startsAt: asrAt });
    // After 2-minute arrival window: clear back to none
    expect(resolveActivity(snap({ prayer }), asrAt + 3 * 60_000).kind).toBe('none');
  });

  it('maps activities to Bubob moods', () => {
    expect(moodForActivity({ kind: 'none' }, { hovered: false, sleeping: true })).toBe('sleepy');
    expect(moodForActivity({ kind: 'none' }, { hovered: true, sleeping: false })).toBe('happy');
    expect(moodForActivity({ kind: 'media' }, { hovered: false, sleeping: false })).toBe('in_love');
    expect(moodForActivity({ kind: 'approval' }, { hovered: false, sleeping: false })).toBe('alert');
  });
});
