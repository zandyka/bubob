import { useEffect } from 'react';
import type { AccentPalette, Appearance, NotchScale } from '../../shared/types';
import { themeCssVars } from '../../shared/themes';

/** Applies theme (glass blobs), accent palette and eye color to <html> so every window recolors live. */
export function useAppearance(appearance: Appearance | undefined): void {
  const accent = appearance?.accent ?? 'tungsten';
  const eye = appearance?.eyeColor ?? 'snow';
  const theme = appearance?.theme ?? 'obsidian';
  const glass = appearance?.glassStrength ?? 'medium';
  useEffect(() => {
    const root = document.documentElement;
    if (accent === 'tungsten') root.removeAttribute('data-accent');
    else root.setAttribute('data-accent', accent);
    if (eye === 'snow') root.removeAttribute('data-eye');
    else root.setAttribute('data-eye', eye);
    root.setAttribute('data-theme', theme);
    for (const [k, v] of Object.entries(themeCssVars(theme, glass))) root.style.setProperty(k, v);
  }, [accent, eye, theme, glass]);
}

export const NOTCH_SCALE: Record<NotchScale, number> = {
  compact: 0.9,
  regular: 1,
  roomy: 1.12,
};

/** Swatch colors shown in the Control Center picker (500 / 300 shades). */
export const PALETTES: Array<{ id: AccentPalette; name: string; main: string; soft: string }> = [
  { id: 'tungsten', name: 'Tungsten', main: '#f97316', soft: '#fdba74' },
  { id: 'coral', name: 'Coral', main: '#f43f5e', soft: '#fda4af' },
  { id: 'sakura', name: 'Sakura', main: '#ec4899', soft: '#f9a8d4' },
  { id: 'honey', name: 'Honey', main: '#f59e0b', soft: '#fcd34d' },
  { id: 'matcha', name: 'Matcha', main: '#84cc16', soft: '#bef264' },
  { id: 'lagoon', name: 'Lagoon', main: '#14b8a6', soft: '#5eead4' },
  { id: 'lilac', name: 'Lilac', main: '#8b5cf6', soft: '#c4b5fd' },
  { id: 'ocean', name: 'Ocean', main: '#3b82f6', soft: '#93c5fd' },
  { id: 'mono', name: 'Mono', main: '#d4d4d8', soft: '#f4f4f5' },
];
