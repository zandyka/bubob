import 'dart:ui';

import 'package:flutter/material.dart';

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

  /// Warm Tungsten: live state, active progress and selection only.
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

/// Optical smoked-glass container decoration with a subtle top specular sheen.
BoxDecoration bubobGlassBox({
  double radius = 14,
  Color? color,
  Color? borderColor,
}) {
  final base = color ?? NexoColors.surfaceGlass;
  return BoxDecoration(
    borderRadius: BorderRadius.circular(radius),
    border: Border.all(color: borderColor ?? NexoColors.border),
    gradient: LinearGradient(
      begin: Alignment.topCenter,
      end: Alignment.bottomCenter,
      colors: [
        Color.alphaBlend(NexoColors.specularHighlight, base),
        base,
      ],
      stops: const [0.0, 0.35],
    ),
  );
}

/// Real frosted smoked-glass surface (BackdropFilter blur + specular top lip).
/// Blur is expensive: use only where something actually moves behind it.
class BubobGlassSurface extends StatelessWidget {
  final Widget child;
  final double radius;
  final double blur;
  final EdgeInsetsGeometry? padding;
  final Color? color;
  final Color? borderColor;

  const BubobGlassSurface({
    super.key,
    required this.child,
    this.radius = 14,
    this.blur = 18,
    this.padding,
    this.color,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
        child: Container(
          padding: padding,
          decoration: bubobGlassBox(radius: radius, color: color, borderColor: borderColor),
          child: child,
        ),
      ),
    );
  }
}

/// The one ThemeData for the whole app. Components rely on these defaults,
/// so screens rarely need to style Material widgets by hand.
ThemeData buildBubobTheme() {
  const scheme = ColorScheme.dark(
    primary: NexoColors.textPrimary,
    onPrimary: NexoColors.bg,
    secondary: NexoColors.accent,
    onSecondary: NexoColors.bg,
    surface: NexoColors.bg,
    onSurface: NexoColors.textPrimary,
    error: NexoColors.danger,
    onError: Colors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    fontFamily: BubobFonts.ui,
    colorScheme: scheme,
    scaffoldBackgroundColor: NexoColors.bg,
    canvasColor: NexoColors.bg,
    dividerTheme: const DividerThemeData(color: NexoColors.borderSubtle, thickness: 1, space: 1),
    iconTheme: const IconThemeData(color: NexoColors.textPrimary, size: 20),
    textSelectionTheme: const TextSelectionThemeData(
      cursorColor: NexoColors.accent,
      selectionColor: NexoColors.accentMuted,
      selectionHandleColor: NexoColors.accent,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: NexoColors.accent,
      linearTrackColor: NexoColors.border,
      circularTrackColor: Colors.transparent,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: NexoColors.surfaceRaised,
      elevation: 0,
      actionTextColor: NexoColors.accent,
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
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: NexoColors.surface,
      modalBackgroundColor: NexoColors.surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: false,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(BubobRadii.xl)),
        side: BorderSide(color: NexoColors.border),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: NexoColors.surface,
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
      color: NexoColors.surfaceRaised,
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
        (states) => states.contains(WidgetState.selected) ? NexoColors.accent : NexoColors.surfaceRaised,
      ),
      trackOutlineColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? Colors.transparent : NexoColors.border,
      ),
    ),
    sliderTheme: const SliderThemeData(
      trackHeight: 4,
      activeTrackColor: NexoColors.textPrimary,
      inactiveTrackColor: NexoColors.border,
      thumbColor: NexoColors.textPrimary,
      overlayColor: NexoColors.accentMuted,
      thumbShape: RoundSliderThumbShape(enabledThumbRadius: 8),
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
