import 'dart:math' as math;

/// Bubob's logo-formation timeline, as pure maths (no Flutter imports) so it
/// can be unit-tested with plain `dart test`. `t` runs 0 → 1 over the intro.
///
///   0.00–0.14  a warm dot pops in
///   0.12–0.42  the dot stretches into the black notch pill (squash & stretch)
///   0.38–0.58  two eyelids draw in from the centre, then open (Bubob wakes up)
///   0.58–0.72  a glance left, right, back
///   0.74–0.80  a blink
///   0.80–1.00  a happy squint, an accent ring pulse, the wordmark rises in

double introInterval(double t, double begin, double end) =>
    ((t - begin) / (end - begin)).clamp(0.0, 1.0).toDouble();

double easeOutBack(double x, [double s = 1.70158]) {
  final p = x - 1;
  return p * p * ((s + 1) * p + s) + 1;
}

double easeOutCubic(double x) => 1 - math.pow(1 - x, 3).toDouble();

double easeInOutCubic(double x) =>
    x < 0.5 ? 4 * x * x * x : 1 - math.pow(-2 * x + 2, 3).toDouble() / 2;

double introLerp(double a, double b, double t) => a + (b - a) * t;

/// Everything the painter needs for one frame.
class IntroFrame {
  /// Scale of the opening dot (only drawn before the pill starts).
  final double dotScale;

  /// 0 → 1 (with overshoot) — how far the dot has stretched into the pill.
  final double stretchX;
  final double stretchY;

  /// 0 = warm accent dot, 1 = notch black.
  final double blackness;

  /// Soft accent glow under the shape.
  final double glow;

  /// Hairline rim of the pill.
  final double rim;

  /// Eyelid width 0 → 1.
  final double eyeWidth;

  /// Eye opening 0 (a thin lid) → 1 (open pill); dips during the blink.
  final double eyeOpen;

  /// Gaze offset −1 … 1.
  final double lookX;

  /// 0 = pill eyes, 1 = happy ^ ^ arcs (crossfade).
  final double happy;

  /// Ring pulse progress 0 → 1 (0 = not started).
  final double ring;

  const IntroFrame({
    required this.dotScale,
    required this.stretchX,
    required this.stretchY,
    required this.blackness,
    required this.glow,
    required this.rim,
    required this.eyeWidth,
    required this.eyeOpen,
    required this.lookX,
    required this.happy,
    required this.ring,
  });

  bool get pillStarted => stretchX > 0;
}

IntroFrame introFrame(double t) {
  final dot = easeOutBack(introInterval(t, 0.0, 0.14), 2.2);
  final sx = introInterval(t, 0.12, 0.40) == 0
      ? 0.0
      : easeOutBack(introInterval(t, 0.12, 0.40), 1.4);
  final sy = introInterval(t, 0.18, 0.42) == 0
      ? 0.0
      : easeOutBack(introInterval(t, 0.18, 0.42), 2.0);
  final blackness = easeInOutCubic(introInterval(t, 0.14, 0.34));
  final glow =
      math.min(introInterval(t, 0.0, 0.12), 1 - introInterval(t, 0.30, 0.55));
  final rim = introInterval(t, 0.30, 0.46);
  final eyeWidth = easeOutCubic(introInterval(t, 0.38, 0.48));
  final open = introInterval(t, 0.46, 0.58) == 0
      ? 0.0
      : easeOutBack(introInterval(t, 0.46, 0.58), 2.4);
  final blink = 1 - 0.9 * math.sin(math.pi * introInterval(t, 0.74, 0.80));
  final happyUp = easeOutCubic(introInterval(t, 0.82, 0.86));
  final happyDown = easeOutCubic(introInterval(t, 0.93, 0.97));
  return IntroFrame(
    dotScale: dot,
    stretchX: sx,
    stretchY: sy,
    blackness: blackness,
    glow: glow,
    rim: rim,
    eyeWidth: eyeWidth,
    eyeOpen: open * blink,
    lookX: lookAt(introInterval(t, 0.58, 0.72)),
    happy: happyUp * (1 - happyDown),
    ring: introInterval(t, 0.80, 1.0),
  );
}

/// Glance path: centre → left → right → centre, each leg eased.
double lookAt(double p) {
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.3) return -easeInOutCubic(p / 0.3);
  if (p < 0.7) return introLerp(-1, 1, easeInOutCubic((p - 0.3) / 0.4));
  return introLerp(1, 0, easeInOutCubic((p - 0.7) / 0.3));
}

/// Wordmark letters rise in one after another; [index] is the letter position.
double introLetter(double t, int index) =>
    easeOutCubic(introInterval(t, 0.70 + 0.04 * index, 0.84 + 0.04 * index));

double introTagline(double t) => easeOutCubic(introInterval(t, 0.88, 1.0));

/// Longest step the intro clock may take in one frame. On a slow phone a 200 ms
/// hitch then moves the animation 50 ms instead of jumping past the dot and pill.
const double introMaxStepMs = 50;

/// Wall-clock safety net: however slow the phone, the intro ends by then.
const double introHardCapMs = 6000;

/// Advances the intro's own clock by one frame's [dtMs], clamped to [introMaxStepMs].
double advanceIntroClock(double virtualMs, double dtMs) =>
    virtualMs + dtMs.clamp(0.0, introMaxStepMs).toDouble();
