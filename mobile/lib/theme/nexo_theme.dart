import 'dart:ui';

import 'package:flutter/material.dart';

/// Bubob Optical Smoked Glass Design System (unified with Desktop Glass Notch).
/// Pure neutral obsidian-graphite surfaces + crisp specular hairlines + single warm tungsten accent (#F97316).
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

  /// Single restrained accent — Warm Tungsten (live state, active progress, selection only)
  static const accent = Color(0xFFF97316);
  static const accentMuted = Color(0x1FF97316);
  static const accentBorder = Color(0x59F97316);

  /// Semantic status colors
  static const danger = Color(0xFFEF4444);
  static const dangerMuted = Color(0x22EF4444);
  static const dangerBorder = Color(0x59EF4444);
  static const success = Color(0xFF22C55E);

  /// Pure black "hardware" surface — Bubob's face lives on it (matches desktop notch).
  static const notch = Color(0xFF000000);

  /// Floating dock / sheets: near-black with a touch of warmth.
  static const dock = Color(0xF2111113);
}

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
  /// Figures that line up (clock, %, sizes) — Nunito with tabular numerals, no "terminal" look.
  /// Name kept for call-site compatibility.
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
    fontSize: 12,
    fontWeight: FontWeight.w600,
    color: NexoColors.textSecondary,
  );
}

/// Optical smoked-glass container decoration with subtle top specular sheen + neutral graphite base.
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

/// Real frosted smoked-glass surface using Flutter BackdropFilter blur + specular top lip.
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
          decoration: bubobGlassBox(
            radius: radius,
            color: color,
            borderColor: borderColor,
          ),
          child: child,
        ),
      ),
    );
  }
}
