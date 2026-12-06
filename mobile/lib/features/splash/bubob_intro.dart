import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme.dart';
import 'intro_timeline.dart';

/// Animated launch: Bubob's logo forms itself — a warm dot stretches into the
/// black notch, the eyes draw in and open, glance around, blink and smile,
/// then the wordmark rises in. Tap to skip; honours "remove animations".
///
/// [onDone] fires once the formation finishes (or is skipped). The last frame
/// stays on screen until the parent swaps it out, so a slow start never flashes.
class BubobIntro extends StatefulWidget {
  final VoidCallback onDone;

  const BubobIntro({super.key, required this.onDone});

  static const duration = Duration(milliseconds: 2400);

  @override
  State<BubobIntro> createState() => _BubobIntroState();
}

class _BubobIntroState extends State<BubobIntro>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: BubobIntro.duration);
  bool _started = false;
  bool _reported = false;

  @override
  void initState() {
    super.initState();
    _c.addStatusListener((status) {
      if (status == AnimationStatus.completed) _finish();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (MediaQuery.of(context).disableAnimations) {
      _c.value = 1;
      Future<void>.delayed(const Duration(milliseconds: 250), _finish);
    } else {
      _c.forward();
    }
  }

  void _finish() {
    if (_reported || !mounted) return;
    _reported = true;
    widget.onDone();
  }

  void _skip() {
    if (_c.isAnimating) _c.stop();
    _c.value = 1;
    _finish();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Bubob',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: _skip,
        // Material gives the texts a proper DefaultTextStyle; without it Flutter
        // draws its yellow "missing Material" double underline under every Text.
        child: Material(
          color: NexoColors.bg,
          child: LayoutBuilder(
            builder: (context, box) {
              final u = math.min(box.maxWidth, 420.0) / 420.0;
              return AnimatedBuilder(
                animation: _c,
                builder: (context, _) {
                  final t = _c.value;
                  return Stack(
                    children: [
                      Positioned.fill(
                        child: RepaintBoundary(
                          child: CustomPaint(
                              painter:
                                  _IntroPainter(frame: introFrame(t), unit: u)),
                        ),
                      ),
                      Positioned(
                        left: 0,
                        right: 0,
                        top: box.maxHeight * 0.42 + 72 * u,
                        child: _Wordmark(t: t, unit: u),
                      ),
                    ],
                  );
                },
              );
            },
          ),
        ),
      ),
    );
  }
}

class _Wordmark extends StatelessWidget {
  final double t;
  final double unit;

  const _Wordmark({required this.t, required this.unit});

  static const _letters = ['B', 'u', 'b', 'o', 'b'];

  @override
  Widget build(BuildContext context) {
    final tagline = introTagline(t);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < _letters.length; i++)
              Opacity(
                opacity: introLetter(t, i),
                child: Transform.translate(
                  offset: Offset(0, 14 * unit * (1 - introLetter(t, i))),
                  child: Text(
                    _letters[i],
                    style: NexoText.display(40 * unit)
                        .copyWith(decoration: TextDecoration.none),
                  ),
                ),
              ),
          ],
        ),
        SizedBox(height: 10 * unit),
        Opacity(
          opacity: tagline,
          child: Text(
            'Your PC, in your pocket',
            style: TextStyle(
              fontFamily: BubobFonts.ui,
              fontSize: 13.5 * unit,
              color: NexoColors.textMuted,
              letterSpacing: 0.1,
              decoration: TextDecoration.none,
            ),
          ),
        ),
      ],
    );
  }
}

class _IntroPainter extends CustomPainter {
  final IntroFrame frame;
  final double unit;

  _IntroPainter({required this.frame, required this.unit});

  static const Color _eye = Color(0xFFF5F5F4);

  @override
  void paint(Canvas canvas, Size size) {
    final u = unit;
    final center = Offset(size.width / 2, size.height * 0.42);
    final f = frame;

    final pillW = 168 * u;
    final pillH = 72 * u;
    final dotD = 22 * u;

    final shapeColor =
        Color.lerp(NexoColors.accent, NexoColors.notch, f.blackness)!;

    // Warm glow under the shape while it is still a dot / turning black.
    if (f.glow > 0.01) {
      final glowW = f.pillStarted
          ? introLerp(dotD, pillW, f.stretchX)
          : dotD * f.dotScale;
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(
              center: center, width: glowW + 24 * u, height: dotD + 24 * u),
          Radius.circular(40 * u),
        ),
        Paint()
          ..color = NexoColors.accent.withValues(alpha: 0.35 * f.glow)
          ..maskFilter = MaskFilter.blur(BlurStyle.normal, 22 * u),
      );
    }

    // Ring pulse around the finished pill.
    if (f.ring > 0 && f.ring < 1) {
      final grow = easeOutCubic(f.ring) * 46 * u;
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(
              center: center,
              width: pillW + grow * 2,
              height: pillH + grow * 2),
          Radius.circular(pillH / 2 + grow),
        ),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.6 * u
          ..color = NexoColors.accent.withValues(alpha: 0.55 * (1 - f.ring)),
      );
    }

    // The dot, then the stretching pill.
    if (!f.pillStarted) {
      if (f.dotScale > 0) {
        canvas.drawCircle(
            center, dotD / 2 * f.dotScale, Paint()..color = shapeColor);
      }
      return;
    }
    final w = introLerp(dotD, pillW, f.stretchX);
    final h = introLerp(dotD, pillH, f.stretchY);
    final rect = Rect.fromCenter(
        center: center,
        width: math.max(dotD * 0.8, w),
        height: math.max(dotD * 0.8, h));
    final rrect =
        RRect.fromRectAndRadius(rect, Radius.circular(rect.height / 2));
    canvas.drawRRect(rrect, Paint()..color = shapeColor);
    if (f.rim > 0) {
      canvas.drawRRect(
        rrect,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1 * u
          ..color = Colors.white.withValues(alpha: 0.10 * f.rim),
      );
    }

    // Eyes: lids draw in from the centre, then open; glance; blink; smile.
    if (f.eyeWidth <= 0) return;
    final gaze = f.lookX * 10 * u;
    final eyeW = 15 * u * f.eyeWidth;
    final lid = 3.2 * u;
    final eyeH = math.max(lid, introLerp(lid, 30 * u, f.eyeOpen));
    final pillAlpha = 1 - f.happy;
    for (final dx in [-26 * u, 26 * u]) {
      final c = Offset(center.dx + dx + gaze, center.dy);
      if (pillAlpha > 0.01) {
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromCenter(center: c, width: eyeW, height: eyeH),
            Radius.circular(math.min(eyeW, eyeH) / 2),
          ),
          Paint()..color = _eye.withValues(alpha: pillAlpha),
        );
      }
      if (f.happy > 0.01) {
        final arc = Path()
          ..moveTo(c.dx - 9 * u, c.dy + 4 * u)
          ..quadraticBezierTo(c.dx, c.dy - 10 * u, c.dx + 9 * u, c.dy + 4 * u);
        canvas.drawPath(
          arc,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 5.6 * u
            ..strokeCap = StrokeCap.round
            ..color = _eye.withValues(alpha: f.happy),
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant _IntroPainter old) =>
      old.frame != frame || old.unit != unit;
}
