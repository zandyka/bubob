import type { AccentPalette, GlassStrength, ThemeId } from './types';

/**
 * Glassmorphic colour themes. Each theme is a dark base plus three soft light
 * "blobs" that sit behind frosted glass panels, and a matching accent palette.
 * The phone app uses the exact same table (mobile/lib/app/…), so keep in sync.
 */
export interface ThemeDef {
  id: ThemeId;
  name: string;
  bg: string;
  blobs: [string, string, string];
  accent: AccentPalette;
  /** accent 500 / 300 for swatches */
  swatch: [string, string];
}

export const THEMES: ThemeDef[] = [
  { id: 'obsidian', name: 'Obsidian', bg: '#09090B', blobs: ['#F97316', '#FB923C', '#3F3F46'], accent: 'tungsten', swatch: ['#F97316', '#FDBA74'] },
  { id: 'aurora', name: 'Aurora', bg: '#050B14', blobs: ['#14B8A6', '#8B5CF6', '#2563EB'], accent: 'lagoon', swatch: ['#14B8A6', '#5EEAD4'] },
  { id: 'sunset', name: 'Sunset', bg: '#120707', blobs: ['#F97316', '#EC4899', '#F59E0B'], accent: 'coral', swatch: ['#F43F5E', '#FDA4AF'] },
  { id: 'ocean', name: 'Ocean', bg: '#03101C', blobs: ['#3B82F6', '#14B8A6', '#1E3A8A'], accent: 'ocean', swatch: ['#3B82F6', '#93C5FD'] },
  { id: 'forest', name: 'Forest', bg: '#04110B', blobs: ['#22C55E', '#84CC16', '#14B8A6'], accent: 'matcha', swatch: ['#84CC16', '#BEF264'] },
  { id: 'sakura', name: 'Sakura', bg: '#13070D', blobs: ['#EC4899', '#FDA4AF', '#F97316'], accent: 'sakura', swatch: ['#EC4899', '#F9A8D4'] },
  { id: 'lavender', name: 'Lavender', bg: '#0B0816', blobs: ['#8B5CF6', '#C084FC', '#3B82F6'], accent: 'lilac', swatch: ['#8B5CF6', '#C4B5FD'] },
  { id: 'graphite', name: 'Graphite', bg: '#0A0A0B', blobs: ['#71717A', '#3F3F46', '#A1A1AA'], accent: 'mono', swatch: ['#D4D4D8', '#F4F4F5'] },
];

export const GLASS_ALPHA: Record<GlassStrength, number> = { subtle: 0.2, medium: 0.36, vivid: 0.55 };

export function themeById(id: ThemeId | undefined): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** "#RRGGBB" + alpha → "rgba(r,g,b,a)" */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** CSS custom properties for a theme; applied on <html> so every window shares them. */
export function themeCssVars(id: ThemeId | undefined, strength: GlassStrength | undefined): Record<string, string> {
  const t = themeById(id);
  const a = GLASS_ALPHA[strength ?? 'medium'] ?? GLASS_ALPHA.medium;
  return {
    '--theme-bg': t.bg,
    '--blob-a': withAlpha(t.blobs[0], a),
    '--blob-b': withAlpha(t.blobs[1], a * 0.85),
    '--blob-c': withAlpha(t.blobs[2], a * 0.7),
    '--glass-fill': `rgba(255, 255, 255, ${0.035 + a * 0.06})`,
    '--glass-fill-strong': `rgba(255, 255, 255, ${0.06 + a * 0.08})`,
    '--glass-border': `rgba(255, 255, 255, ${0.07 + a * 0.08})`,
    '--glass-highlight': `rgba(255, 255, 255, ${0.1 + a * 0.15})`,
  };
}
