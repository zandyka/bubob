import { describe, expect, it } from 'vitest';
import { THEMES, themeById, themeCssVars, withAlpha } from '../shared/themes';
import { diffCapsLockHud, isHudAllowed, isPointInNotchHitRect, levelBars } from '../shared/hud';
import { DEFAULT_NOTCH_MODULES } from '../shared/types';
import { WingetService, isSafeWingetId, parseWingetUpgrade } from '../electron/services/wingetService';

describe('glass themes', () => {
  it('has 8 unique themes, each with a valid accent and hex colors', () => {
    expect(THEMES).toHaveLength(8);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(8);
    for (const t of THEMES) {
      for (const c of [t.bg, ...t.blobs, ...t.swatch]) expect(c).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('falls back to obsidian and builds css vars that scale with glass strength', () => {
    expect(themeById(undefined).id).toBe('obsidian');
    expect(themeById('nope' as never).id).toBe('obsidian');
    const subtle = themeCssVars('aurora', 'subtle');
    const vivid = themeCssVars('aurora', 'vivid');
    expect(subtle['--theme-bg']).toBe('#050B14');
    const alpha = (v: string) => Number(/,\s*([\d.]+)\)$/.exec(v)![1]);
    expect(alpha(vivid['--blob-a'])).toBeGreaterThan(alpha(subtle['--blob-a']));
    expect(alpha(vivid['--glass-fill'])).toBeGreaterThan(alpha(subtle['--glass-fill']));
  });

  it('withAlpha converts hex and clamps alpha', () => {
    expect(withAlpha('#FF8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)');
    expect(withAlpha('#000000', 3)).toBe('rgba(0, 0, 0, 1)');
  });
});

describe('caps lock HUD and live equalizer', () => {
  it('only fires on a real flip after the baseline', () => {
    expect(diffCapsLockHud(null, true, 1)).toBeNull();
    expect(diffCapsLockHud(false, false, 1)).toBeNull();
    expect(diffCapsLockHud(false, true, 1)).toEqual({ kind: 'capslock', value: 100, at: 1 });
    expect(diffCapsLockHud(true, false, 1)).toEqual({ kind: 'capslock', value: 0, at: 1 });
  });

  it('respects the module switch', () => {
    const ev = { kind: 'capslock' as const, value: 100, at: 1 };
    expect(isHudAllowed(ev, DEFAULT_NOTCH_MODULES)).toBe(true);
    expect(isHudAllowed(ev, { ...DEFAULT_NOTCH_MODULES, hudCapsLock: false })).toBe(false);
  });

  it('maps peaks to 4 bars with a floor, fast attack and soft release', () => {
    const silent = levelBars({ left: 0, right: 0 });
    expect(silent.every((b) => b === 0.16)).toBe(true);
    const loud = levelBars({ left: 1, right: 0.25 });
    expect(loud[0]).toBe(1);
    expect(loud[3]).toBe(0.5); // sqrt(0.25)
    const after = levelBars({ left: 0, right: 0 }, loud);
    expect(after[0]).toBeLessThan(1);
    expect(after[0]).toBeGreaterThan(0.5); // release is gradual
    expect(levelBars({ left: NaN, right: -2 }).every((b) => b === 0.16)).toBe(true);
  });
});

const SAMPLE = [
  '   - \r   \\ \r   | \r',
  '  ██████████████████████████▒▒▒▒  1024 KB / 2.00 MB\r',
  'Name                               Id                          Version        Available      Source',
  '---------------------------------------------------------------------------------------------------',
  'Git                                Git.Git                     2.44.0         2.45.1         winget',
  'Microsoft Visual Studio Code       Microsoft.VisualStudioCode  1.88.0         1.89.1         winget',
  'Some Very Long Application Name    Vendor.SomeVeryLongApplic…  3.1            3.2            winget',
  '3 upgrades available.',
  '',
  'The following packages have an upgrade available, but require explicit targeting for upgrade:',
  'Name    Id          Version  Available Source',
  '---------------------------------------------',
  'Pinned  Pin.Pinned  1.0      2.0       winget',
].join('\n');

describe('winget', () => {
  it('parses the upgrade table and stops before the explicit-targeting section', () => {
    const items = parseWingetUpgrade(SAMPLE);
    expect(items.map((i) => i.id)).toEqual(['Git.Git', 'Microsoft.VisualStudioCode', 'Vendor.SomeVeryLongApplic…']);
    expect(items[1]).toMatchObject({ name: 'Microsoft Visual Studio Code', version: '1.88.0', available: '1.89.1', source: 'winget', truncated: false });
    expect(items[2].truncated).toBe(true);
  });

  it('returns nothing for "no updates" output', () => {
    expect(parseWingetUpgrade('No installed package found matching input criteria.')).toEqual([]);
    expect(parseWingetUpgrade('')).toEqual([]);
  });

  it('only accepts plain package ids', () => {
    expect(isSafeWingetId('Git.Git')).toBe(true);
    expect(isSafeWingetId('Microsoft.VisualStudioCode')).toBe(true);
    expect(isSafeWingetId('--all')).toBe(false);
    expect(isSafeWingetId('a b')).toBe(false);
    expect(isSafeWingetId('x;rm')).toBe(false);
  });

  it('checks, upgrades one id with exact args, and reports a missing winget', async () => {
    const calls: string[][] = [];
    const svc = new WingetService(() => {}, async (args) => {
      calls.push(args);
      return args[0] === 'upgrade' && args.length === 3 ? { code: 0, out: SAMPLE } : { code: 0, out: 'Successfully installed' };
    });
    const s1 = await svc.check();
    expect(s1.items).toHaveLength(3);
    const s2 = await svc.upgrade('Git.Git');
    expect(calls[1]).toEqual(expect.arrayContaining(['--id', 'Git.Git', '--exact', '--silent']));
    expect(s2.items.map((i) => i.id)).not.toContain('Git.Git');
    const s3 = await svc.upgrade('--all; evil');
    expect(calls).toHaveLength(2);
    expect(s3.message).toMatch(/odd/);

    const missing = new WingetService(() => {}, async () => ({ code: -1, out: 'winget not found' }));
    expect((await missing.check()).status).toBe('missing');
  });
});

describe('notch hit-box without WH_MOUSE_LL', () => {
  const winBounds = { x: 590, y: 0, width: 740, height: 460 }; // centered on 1920px display (center = 960)
  const pill = { width: 184, height: 32, topOffset: 0, scale: 1, interactive: true };

  it('matches only inside the tight top-center pill and ignores the rest of the 740x460 canvas', () => {
    expect(isPointInNotchHitRect({ x: 960, y: 14 }, winBounds, pill, 10)).toBe(true);
    expect(isPointInNotchHitRect({ x: 860, y: 14 }, winBounds, pill, 10)).toBe(true); // left ear
    expect(isPointInNotchHitRect({ x: 960, y: 120 }, winBounds, pill, 10)).toBe(false); // below collapsed pill
    expect(isPointInNotchHitRect({ x: 640, y: 14 }, winBounds, pill, 10)).toBe(false); // far left of canvas
  });

  it('respects scale, topOffset, and non-interactive game mode', () => {
    const island = { width: 636, height: 280, topOffset: 8, scale: 1.12, interactive: true };
    expect(isPointInNotchHitRect({ x: 960, y: 310 }, winBounds, island, 10)).toBe(true);
    expect(isPointInNotchHitRect({ x: 960, y: 14 }, winBounds, { ...pill, interactive: false }, 10)).toBe(false);
  });
});
