// Glassmorphic colour themes, shared with the desktop (desktop/shared/themes.ts).
//
// Pure Dart on purpose (no Flutter imports): colours are 0xAARRGGBB ints so the
// table and the glass maths can be unit-tested with plain `dart test`.
// Keep ids, colours and blob alphas identical to the desktop table.

/// How strongly the coloured blobs glow behind the frosted glass.
enum GlassStrength {
  subtle('subtle', 'Subtle', 0.2),
  medium('medium', 'Medium', 0.36),
  vivid('vivid', 'Vivid', 0.55);

  const GlassStrength(this.id, this.label, this.blobAlpha);

  /// Wire id (`appearance.glassStrength`).
  final String id;
  final String label;

  /// Opacity of blob A; B and C are a little softer (same as the desktop).
  final double blobAlpha;

  /// Unknown or missing ids fall back to [GlassStrength.medium].
  static GlassStrength byId(String? id) {
    for (final s in GlassStrength.values) {
      if (s.id == id) return s;
    }
    return GlassStrength.medium;
  }
}

/// One colour theme: a dark base, three soft light blobs and an accent pair.
class ThemePreset {
  /// Wire id (`appearance.theme`).
  final String id;
  final String name;

  /// Opaque base background.
  final int bg;

  /// Blob A (top left), B (right) and C (bottom), opaque.
  final int blobA;
  final int blobB;
  final int blobC;

  /// Accent 500: live state, progress and selection.
  final int accent;

  /// Accent 300: softer text / glow on dark glass.
  final int accentSoft;

  const ThemePreset({
    required this.id,
    required this.name,
    required this.bg,
    required this.blobA,
    required this.blobB,
    required this.blobC,
    required this.accent,
    required this.accentSoft,
  });

  List<int> get blobs => [blobA, blobB, blobC];
}

const String defaultThemeId = 'obsidian';

const List<ThemePreset> themePresets = [
  ThemePreset(
    id: 'obsidian',
    name: 'Obsidian',
    bg: 0xFF09090B,
    blobA: 0xFFF97316,
    blobB: 0xFFFB923C,
    blobC: 0xFF3F3F46,
    accent: 0xFFF97316,
    accentSoft: 0xFFFDBA74,
  ),
  ThemePreset(
    id: 'aurora',
    name: 'Aurora',
    bg: 0xFF050B14,
    blobA: 0xFF14B8A6,
    blobB: 0xFF8B5CF6,
    blobC: 0xFF2563EB,
    accent: 0xFF14B8A6,
    accentSoft: 0xFF5EEAD4,
  ),
  ThemePreset(
    id: 'sunset',
    name: 'Sunset',
    bg: 0xFF120707,
    blobA: 0xFFF97316,
    blobB: 0xFFEC4899,
    blobC: 0xFFF59E0B,
    accent: 0xFFF43F5E,
    accentSoft: 0xFFFDA4AF,
  ),
  ThemePreset(
    id: 'ocean',
    name: 'Ocean',
    bg: 0xFF03101C,
    blobA: 0xFF3B82F6,
    blobB: 0xFF14B8A6,
    blobC: 0xFF1E3A8A,
    accent: 0xFF3B82F6,
    accentSoft: 0xFF93C5FD,
  ),
  ThemePreset(
    id: 'forest',
    name: 'Forest',
    bg: 0xFF04110B,
    blobA: 0xFF22C55E,
    blobB: 0xFF84CC16,
    blobC: 0xFF14B8A6,
    accent: 0xFF84CC16,
    accentSoft: 0xFFBEF264,
  ),
  ThemePreset(
    id: 'sakura',
    name: 'Sakura',
    bg: 0xFF13070D,
    blobA: 0xFFEC4899,
    blobB: 0xFFFDA4AF,
    blobC: 0xFFF97316,
    accent: 0xFFEC4899,
    accentSoft: 0xFFF9A8D4,
  ),
  ThemePreset(
    id: 'lavender',
    name: 'Lavender',
    bg: 0xFF0B0816,
    blobA: 0xFF8B5CF6,
    blobB: 0xFFC084FC,
    blobC: 0xFF3B82F6,
    accent: 0xFF8B5CF6,
    accentSoft: 0xFFC4B5FD,
  ),
  ThemePreset(
    id: 'graphite',
    name: 'Graphite',
    bg: 0xFF0A0A0B,
    blobA: 0xFF71717A,
    blobB: 0xFF3F3F46,
    blobC: 0xFFA1A1AA,
    accent: 0xFFD4D4D8,
    accentSoft: 0xFFF4F4F5,
  ),
];

/// Unknown or missing ids fall back to Obsidian.
ThemePreset themePresetById(String? id) {
  for (final t in themePresets) {
    if (t.id == id) return t;
  }
  return themePresets.first;
}

/// [rgb] (any alpha) with its alpha replaced by [alpha] (0..1).
int argbWithAlpha(int rgb, double alpha) {
  final a = (alpha.clamp(0.0, 1.0) * 255).round();
  return (a << 24) | (rgb & 0x00FFFFFF);
}

/// The alphas every glass surface is built from, for one [GlassStrength].
class GlassLevels {
  /// Blob opacities: A, B (x0.85) and C (x0.7), as on the desktop.
  final double blobA;
  final double blobB;
  final double blobC;

  /// White fill of a glass card (same formula as the desktop).
  final double fill;

  /// White fill of raised / pressed glass (chips, selected rows).
  final double fillStrong;

  /// Hairline border.
  final double border;

  /// Brighter top edge (specular highlight).
  final double highlight;

  const GlassLevels._({
    required this.blobA,
    required this.blobB,
    required this.blobC,
    required this.fill,
    required this.fillStrong,
    required this.border,
    required this.highlight,
  });

  factory GlassLevels.of(GlassStrength strength) {
    final a = strength.blobAlpha;
    return GlassLevels._(
      blobA: a,
      blobB: a * 0.85,
      blobC: a * 0.7,
      fill: 0.035 + a * 0.06,
      fillStrong: 0.06 + a * 0.08,
      border: 0.07 + a * 0.08,
      highlight: 0.1 + a * 0.15,
    );
  }
}

/// Which theme to show: the PC's when "Match my PC" is on and it has told us one,
/// otherwise the last PC theme we saw, otherwise the phone's own choice.
({String theme, String glass}) resolveActiveTheme({
  required bool matchPc,
  required String phoneTheme,
  required String phoneGlass,
  String? pcTheme,
  String? pcGlass,
  String? lastPcTheme,
  String? lastPcGlass,
}) {
  String clean(String? id) => themePresetById(id).id;
  String cleanGlass(String? id) => GlassStrength.byId(id).id;
  if (matchPc) {
    final theme = pcTheme ?? lastPcTheme;
    if (theme != null) {
      return (theme: clean(theme), glass: cleanGlass(pcTheme != null ? pcGlass : lastPcGlass));
    }
  }
  return (theme: clean(phoneTheme), glass: cleanGlass(phoneGlass));
}
