import 'dart:ui';

import 'package:flutter/material.dart';

import 'theme_presets.dart';

export 'theme_presets.dart';

/// Bubob's optical smoked-glass palette (same family as the desktop notch).
/// Neutral obsidian-graphite surfaces, hairline borders and one warm accent
/// that is only used for live state, progress and selection.
class NexoColors {
  static const bg = Color(0xFF09090B);
  static const surface = Color(0xFF121214);
  static const surfaceGlass = Color(0xD9141417);
  static const surfaceRaised = Color(0xFF1A1A1E);
  static const surfacePressed = Color(0xFF232328);
  static const border = Color(0x1AFFFFFF);
  static const borderSubtle = Color(0x10FFFFFF);
  static const specularHighlight = Color(0x14FFFFFF);

  static const textPrimary = Color(0xFFF4F4F5);
  static const textSecondary = Color(0xFFA1A1AA);
  static const textMuted = Color(0xFF71717A);

  /// Warm Tungsten (Obsidian's accent). Prefer `BubobTheme.of(context).accent`,
  /// which follows the active colour theme; this constant is the default.
  static const accent = Color(0xFFF97316);
  static const accentMuted = Color(0x1FF97316);
  static const accentBorder = Color(0x59F97316);

  static const danger = Color(0xFFEF4444);
  static const dangerMuted = Color(0x22EF4444);
  static const dangerBorder = Color(0x59EF4444);
  static const success = Color(0xFF22C55E);
  static const successMuted = Color(0x1F22C55E);

  /// Pure black "hardware" surface: Bubob's face lives on it (matches the desktop notch).
  static const notch = Color(0xFF000000);

  /// Floating dock and sheets: near-black with a touch of warmth.
  static const dock = Color(0xF2111113);

  /// Soft fill for secondary buttons and chips on dark surfaces.
  static const fill = Color(0x14FFFFFF);

  /// Frosted glass defaults (medium strength) for places without a BuildContext.
  static const glass = Color(0x0EFFFFFF);
  static const glassBorder = Color(0x19FFFFFF);
  static const glassHighlight = Color(0x27FFFFFF);
}

/// 4/8 spacing grid.
class BubobSpace {
  static const double xxs = 2;
  static const double xs = 4;
  static const double s = 8;
  static const double m = 12;
  static const double l = 16;
  static const double xl = 24;
  static const double xxl = 32;

  /// Horizontal page gutter.
  static const double gutter = 18;
}

class BubobRadii {
  static const double s = 10;
  static const double m = 14;
  static const double l = 20;
  static const double xl = 28;
}

/// Minimum touch target (Material + Apple guidance).
const double kBubobTouch = 44;

/// Time-of-day greeting used by the Pulse hero.
String bubobGreeting(DateTime now) {
  final h = now.hour;
  if (h < 11) return 'Good morning';
  if (h < 15) return 'Good afternoon';
  if (h < 19) return 'Good evening';
  return 'Good night';
}

/// Font families bundled in `assets/fonts/` (see pubspec.yaml).
class BubobFonts {
  /// Rounded, friendly UI face (static 400/500/600/700/800 instances).
  static const ui = 'Nunito';

  /// Soft display serif for big numbers and titles (variable: SOFT, WONK, opsz, wght).
  static const display = 'Fraunces';
}

class NexoText {
  /// Figures that line up (clock, %, sizes): Nunito with tabular numerals, no "terminal" look.
  static const mono = TextStyle(
    fontFamily: BubobFonts.ui,
    fontFeatures: [FontFeature.tabularFigures()],
    color: NexoColors.textPrimary,
  );

  static TextStyle metric(double size, {Color color = NexoColors.textPrimary}) => TextStyle(
        fontFamily: BubobFonts.ui,
        fontFeatures: const [FontFeature.tabularFigures()],
        fontVariations: const [FontVariation('wght', 650)],
        fontSize: size,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.4,
        color: color,
      );

  /// Big soft serif numbers/titles (Fraunces, fully soft, medium weight).
  static TextStyle display(double size, {Color color = NexoColors.textPrimary}) => TextStyle(
        fontFamily: BubobFonts.display,
        fontFeatures: const [FontFeature.tabularFigures()],
        fontVariations: [
          const FontVariation('SOFT', 100),
          const FontVariation('wght', 500),
          FontVariation('opsz', size.clamp(9.0, 144.0).toDouble()),
        ],
        fontSize: size,
        fontWeight: FontWeight.w500,
        letterSpacing: -0.6,
        height: 1.05,
        color: color,
      );

  static const sectionLabel = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w700,
    color: NexoColors.textSecondary,
  );

  /// Row / card titles.
  static const title = TextStyle(
    fontSize: 15,
    fontWeight: FontWeight.w700,
    color: NexoColors.textPrimary,
    letterSpacing: -0.1,
  );

  static const body = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w500,
    color: NexoColors.textPrimary,
    height: 1.4,
  );

  static const secondary = TextStyle(
    fontSize: 13,
    color: NexoColors.textSecondary,
    height: 1.45,
  );

  static const caption = TextStyle(
    fontSize: 12,
    color: NexoColors.textMuted,
    height: 1.4,
  );
}

/// Frosted glass decoration without a BuildContext (medium strength).
/// Prefer [BubobTheme.glassBox], which follows the active theme and glass strength.
BoxDecoration bubobGlassBox({
  double radius = 14,
  Color? color,
  Color? borderColor,
}) {
  return _glassDecoration(
    radius: radius,
    fill: color ?? NexoColors.glass,
    border: borderColor ?? NexoColors.glassBorder,
    highlight: NexoColors.glassHighlight,
  );
}

BoxDecoration _glassDecoration({
  required double radius,
  required Color fill,
  required Color border,
  required Color highlight,
}) {
  return BoxDecoration(
    borderRadius: BorderRadius.circular(radius),
    // Rounded borders must be one colour; the brighter top lip (specular
    // highlight) comes from the fill gradient instead.
    border: Border.all(color: border),
    gradient: LinearGradient(
      begin: Alignment.topCenter,
      end: Alignment.bottomCenter,
      colors: [Color.alphaBlend(highlight, fill), fill, fill],
      stops: const [0.0, 0.08, 1.0],
    ),
  );
}

/// The active colour theme: base, glowing blobs, accent and the glass tints.
/// Read it with `BubobTheme.of(context)`; it animates when the theme changes.
@immutable
class BubobTheme extends ThemeExtension<BubobTheme> {
  final String id;
  final String glassId;

  /// Opaque base background.
  final Color bg;

  /// Blob A (top left), B (right), C (bottom), with the glass strength's alpha applied.
  final List<Color> blobs;

  /// Live state, progress and selection.
  final Color accent;

  /// Softer accent (glows, text on dark glass).
  final Color accentSoft;

  /// Accent tints for selected backgrounds and borders.
  final Color accentMuted;
  final Color accentBorder;

  /// Text / icons on a solid accent fill.
  final Color onAccent;

  /// Frosted glass: translucent white fill, hairline border and a brighter top edge.
  final Color glassFill;
  final Color glassFillStrong;
  final Color glassBorder;
  final Color glassHighlight;

  /// Dense glass for overlays (dock, sheets, dialogs): the base colour, mostly opaque.
  final Color overlay;

  const BubobTheme({
    required this.id,
    required this.glassId,
    required this.bg,
    required this.blobs,
    required this.accent,
    required this.accentSoft,
    required this.accentMuted,
    required this.accentBorder,
    required this.onAccent,
    required this.glassFill,
    required this.glassFillStrong,
    required this.glassBorder,
    required this.glassHighlight,
    required this.overlay,
  });

  factory BubobTheme.fromIds(String? themeId, String? glassId) {
    final p = themePresetById(themeId);
    final strength = GlassStrength.byId(glassId);
    final g = GlassLevels.of(strength);
    final accent = Color(p.accent);
    return BubobTheme(
      id: p.id,
      glassId: strength.id,
      bg: Color(p.bg),
      blobs: [
        Color(argbWithAlpha(p.blobA, g.blobA)),
        Color(argbWithAlpha(p.blobB, g.blobB)),
        Color(argbWithAlpha(p.blobC, g.blobC)),
      ],
      accent: accent,
      accentSoft: Color(p.accentSoft),
      accentMuted: accent.withValues(alpha: 0.14),
      accentBorder: accent.withValues(alpha: 0.38),
      onAccent: accent.computeLuminance() > 0.45 ? NexoColors.bg : Colors.white,
      glassFill: Color(argbWithAlpha(0xFFFFFF, g.fill)),
      glassFillStrong: Color(argbWithAlpha(0xFFFFFF, g.fillStrong)),
      glassBorder: Color(argbWithAlpha(0xFFFFFF, g.border)),
      glassHighlight: Color(argbWithAlpha(0xFFFFFF, g.highlight)),
      overlay: Color(p.bg).withValues(alpha: 0.78),
    );
  }

  static final BubobTheme fallback = BubobTheme.fromIds(defaultThemeId, GlassStrength.medium.id);

  static BubobTheme of(BuildContext context) => Theme.of(context).extension<BubobTheme>() ?? fallback;

  /// Frosted glass card decoration in this theme.
  BoxDecoration glassBox({double radius = BubobRadii.l, Color? color, Color? borderColor, bool strong = false}) {
    return _glassDecoration(
      radius: radius,
      fill: color ?? (strong ? glassFillStrong : glassFill),
      border: borderColor ?? glassBorder,
      highlight: glassHighlight,
    );
  }

  @override
  BubobTheme copyWith({String? id, String? glassId}) => BubobTheme.fromIds(id ?? this.id, glassId ?? this.glassId);

  @override
  BubobTheme lerp(covariant ThemeExtension<BubobTheme>? other, double t) {
    if (other is! BubobTheme) return this;
    Color mix(Color a, Color b) => Color.lerp(a, b, t)!;
    return BubobTheme(
      id: t < 0.5 ? id : other.id,
      glassId: t < 0.5 ? glassId : other.glassId,
      bg: mix(bg, other.bg),
      blobs: [for (var i = 0; i < 3; i++) mix(blobs[i], other.blobs[i])],
      accent: mix(accent, other.accent),
      accentSoft: mix(accentSoft, other.accentSoft),
      accentMuted: mix(accentMuted, other.accentMuted),
      accentBorder: mix(accentBorder, other.accentBorder),
      onAccent: t < 0.5 ? onAccent : other.onAccent,
      glassFill: mix(glassFill, other.glassFill),
      glassFillStrong: mix(glassFillStrong, other.glassFillStrong),
      glassBorder: mix(glassBorder, other.glassBorder),
      glassHighlight: mix(glassHighlight, other.glassHighlight),
      overlay: mix(overlay, other.overlay),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is BubobTheme &&
      other.id == id &&
      other.glassId == glassId &&
      other.bg == bg &&
      other.accent == accent &&
      other.glassFill == glassFill &&
      other.blobs[0] == blobs[0] &&
      other.blobs[1] == blobs[1] &&
      other.blobs[2] == blobs[2];

  @override
  int get hashCode => Object.hash(id, glassId, bg, accent, glassFill, blobs[0], blobs[1], blobs[2]);
}

/// Real frosted glass (BackdropFilter blur + specular top lip).
/// Blur is expensive: use only for a few overlays (dock, sheets, sticky headers),
/// never per list card — cards fake it with translucency over the blob background.
class BubobGlassSurface extends StatelessWidget {
  final Widget child;
  final double radius;
  final double blur;
  final EdgeInsetsGeometry? padding;
  final Color? color;
  final Color? borderColor;
  final BorderRadius? borderRadius;

  const BubobGlassSurface({
    super.key,
    required this.child,
    this.radius = 14,
    this.blur = 18,
    this.padding,
    this.color,
    this.borderColor,
    this.borderRadius,
  });

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.of(context);
    final shape = borderRadius ?? BorderRadius.circular(radius);
    return ClipRRect(
      borderRadius: shape,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
        child: Container(
          padding: padding,
          decoration: _glassDecoration(
            radius: 0,
            fill: color ?? t.overlay,
            border: borderColor ?? t.glassBorder,
            highlight: t.glassHighlight,
          ).copyWith(borderRadius: shape),
          child: child,
        ),
      ),
    );
  }
}

OutlineInputBorder _inputBorder(Color color) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(BubobRadii.s + 2),
      borderSide: BorderSide(color: color),
    );

/// The one ThemeData for the whole app. Components rely on these defaults,
/// so screens rarely need to style Material widgets by hand.
ThemeData buildBubobTheme([BubobTheme? palette]) {
  final t = palette ?? BubobTheme.fallback;
  final scheme = ColorScheme.dark(
    primary: NexoColors.textPrimary,
    onPrimary: NexoColors.bg,
    secondary: t.accent,
    onSecondary: t.onAccent,
    surface: t.bg,
    onSurface: NexoColors.textPrimary,
    error: NexoColors.danger,
    onError: Colors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    fontFamily: BubobFonts.ui,
    colorScheme: scheme,
    extensions: [t],
    scaffoldBackgroundColor: t.bg,
    canvasColor: t.bg,
    dividerTheme: const DividerThemeData(color: NexoColors.borderSubtle, thickness: 1, space: 1),
    iconTheme: const IconThemeData(color: NexoColors.textPrimary, size: 20),
    // Text fields: frosted glass fill and hairline border that follow the theme
    // and glass strength (bubobInput() and plain InputDecorations inherit these).
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: t.glassFill,
      border: _inputBorder(t.glassBorder),
      enabledBorder: _inputBorder(t.glassBorder),
      focusedBorder: _inputBorder(NexoColors.textSecondary),
      errorBorder: _inputBorder(NexoColors.dangerBorder),
      focusedErrorBorder: _inputBorder(NexoColors.danger),
      disabledBorder: _inputBorder(NexoColors.borderSubtle),
    ),
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: t.accent,
      selectionColor: t.accent.withValues(alpha: 0.3),
      selectionHandleColor: t.accent,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: t.accent,
      linearTrackColor: NexoColors.border,
      circularTrackColor: Colors.transparent,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: NexoColors.surfaceRaised,
      elevation: 0,
      actionTextColor: t.accent,
      contentTextStyle: const TextStyle(
        fontFamily: BubobFonts.ui,
        color: NexoColors.textPrimary,
        fontSize: 13.5,
        fontWeight: FontWeight.w600,
        height: 1.35,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(BubobRadii.m),
        side: const BorderSide(color: NexoColors.border),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: t.overlay,
      modalBackgroundColor: t.overlay,
      surfaceTintColor: Colors.transparent,
      showDragHandle: false,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(BubobRadii.xl)),
        side: BorderSide(color: NexoColors.border),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Color.alphaBlend(t.glassFill, t.bg.withValues(alpha: 0.94)),
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(BubobRadii.l),
        side: const BorderSide(color: NexoColors.border),
      ),
      titleTextStyle: const TextStyle(
        fontFamily: BubobFonts.ui,
        fontSize: 18,
        fontWeight: FontWeight.w800,
        color: NexoColors.textPrimary,
      ),
      contentTextStyle: const TextStyle(
        fontFamily: BubobFonts.ui,
        fontSize: 14,
        height: 1.45,
        color: NexoColors.textSecondary,
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: Color.alphaBlend(t.glassFillStrong, t.bg),
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(BubobRadii.m),
        side: const BorderSide(color: NexoColors.border),
      ),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? Colors.white : NexoColors.textSecondary,
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? t.accent : NexoColors.surfaceRaised,
      ),
      trackOutlineColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? Colors.transparent : NexoColors.border,
      ),
    ),
    sliderTheme: SliderThemeData(
      trackHeight: 4,
      activeTrackColor: NexoColors.textPrimary,
      inactiveTrackColor: NexoColors.border,
      thumbColor: NexoColors.textPrimary,
      overlayColor: t.accentMuted,
      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: NexoColors.textPrimary,
        textStyle: const TextStyle(fontFamily: BubobFonts.ui, fontWeight: FontWeight.w700, fontSize: 14),
        minimumSize: const Size(kBubobTouch, kBubobTouch),
        shape: const StadiumBorder(),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: NexoColors.textPrimary,
        foregroundColor: NexoColors.bg,
        disabledBackgroundColor: NexoColors.surfaceRaised,
        disabledForegroundColor: NexoColors.textMuted,
        textStyle: const TextStyle(fontFamily: BubobFonts.ui, fontWeight: FontWeight.w700, fontSize: 14),
        minimumSize: const Size(kBubobTouch, kBubobTouch),
        shape: const StadiumBorder(),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: NexoColors.textPrimary,
        side: const BorderSide(color: NexoColors.border),
        textStyle: const TextStyle(fontFamily: BubobFonts.ui, fontWeight: FontWeight.w700, fontSize: 14),
        minimumSize: const Size(kBubobTouch, kBubobTouch),
        shape: const StadiumBorder(),
      ),
    ),
  );
}
