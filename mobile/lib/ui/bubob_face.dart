import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../app/theme.dart';
import '../core/models/hub_models.dart';

enum BubobMood { neutral, happy, focused, curious, wink, inLove, dizzy, sleepy, alert }

/// Same priority as the desktop notch: approvals > agents/focus > music > idle.
BubobMood moodForHub(HubSnapshot snap, {required bool connected}) {
  if (!connected) return BubobMood.sleepy;
  if (snap.pendingApprovals.isNotEmpty) return BubobMood.alert;
  if (snap.agents.any((a) => a.status == 'working')) return BubobMood.focused;
  if (snap.pomodoro.running && snap.pomodoro.phase == 'focus') return BubobMood.focused;
  if (snap.media.active && snap.media.status == 'playing') return BubobMood.inLove;
  return BubobMood.happy;
}

/// Bubob's face — the same language as the desktop notch: two soft pill eyes
/// on pure black that blink on an organic rhythm, glance around and morph
/// their shape per mood with a small spring pop.
class BubobFace extends StatefulWidget {
  final BubobMood mood;

  /// Rendered width; the face keeps a 44:20 aspect ratio.
  final double width;

  /// Gaze offset, each axis -1..1.
  final Offset look;
  final bool bobbing;
  final VoidCallback? onPoke;

  const BubobFace({
    super.key,
    this.mood = BubobMood.neutral,
    this.width = 44,
    this.look = Offset.zero,
    this.bobbing = false,
    this.onPoke,
  });

  @override
  State<BubobFace> createState() => _BubobFaceState();
}

class _BubobFaceState extends State<BubobFace> with TickerProviderStateMixin {
  final math.Random _rand = math.Random();
  Timer? _blinkTimer;
  bool _blink = false;

  late final AnimationController _bob = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 920),
  );

  late final AnimationController _pop = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 380),
    value: 1,
  );

  @override
  void initState() {
    super.initState();
    _scheduleBlink();
    if (widget.bobbing) _bob.repeat(reverse: true);
  }

  @override
  void didUpdateWidget(covariant BubobFace oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.mood != widget.mood) _pop.forward(from: 0);
    if (widget.bobbing && !_bob.isAnimating) {
      _bob.repeat(reverse: true);
    } else if (!widget.bobbing && _bob.isAnimating) {
      _bob.stop();
      _bob.value = 0;
    }
  }

  void _scheduleBlink() {
    _blinkTimer = Timer(Duration(milliseconds: 2600 + _rand.nextInt(3600)), () async {
      if (!mounted) return;
      await _blinkOnce();
      // An occasional double blink feels alive rather than mechanical.
      if (mounted && _rand.nextDouble() < 0.22) {
        await Future<void>.delayed(const Duration(milliseconds: 150));
        if (mounted) await _blinkOnce();
      }
      if (mounted) _scheduleBlink();
    });
  }

  Future<void> _blinkOnce() async {
    setState(() => _blink = true);
    await Future<void>.delayed(const Duration(milliseconds: 120));
    if (mounted) setState(() => _blink = false);
  }

  @override
  void dispose() {
    _blinkTimer?.cancel();
    _bob.dispose();
    _pop.dispose();
    super.dispose();
  }

  bool get _canBlink =>
      widget.mood == BubobMood.neutral ||
      widget.mood == BubobMood.curious ||
      widget.mood == BubobMood.alert ||
      widget.mood == BubobMood.focused;

  @override
  Widget build(BuildContext context) {
    final height = widget.width * 20 / 44;
    final accent = BubobTheme.of(context).accent;

    Widget face = TweenAnimationBuilder<Offset>(
      tween: Tween<Offset>(end: widget.look),
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
      builder: (context, look, _) => AnimatedBuilder(
        animation: _pop,
        builder: (context, _) => CustomPaint(
          size: Size(widget.width, height),
          painter: _FacePainter(
            accent: accent,
            mood: widget.mood,
            look: look,
            blink: _blink && _canBlink,
            pop: Curves.easeOutBack.transform(_pop.value),
          ),
        ),
      ),
    );

    if (widget.bobbing) {
      face = AnimatedBuilder(
        animation: _bob,
        builder: (context, child) {
          final t = Curves.easeInOut.transform(_bob.value);
          return Transform.translate(
            offset: Offset(0, -1.2 * t),
            child: Transform.rotate(angle: (t - 0.5) * 0.1, child: child),
          );
        },
        child: face,
      );
    }

    if (widget.mood == BubobMood.sleepy) {
      face = Opacity(opacity: 0.7, child: face);
    }

    return Semantics(
      label: 'Bubob',
      button: widget.onPoke != null,
      child: GestureDetector(
        onTap: widget.onPoke,
        behavior: HitTestBehavior.opaque,
        child: RepaintBoundary(child: face),
      ),
    );
  }
}

class _FacePainter extends CustomPainter {
  final BubobMood mood;
  final Offset look;
  final bool blink;
  final double pop;

  /// Hearts and dizzy crosses use the active theme's accent.
  final Color accent;

  _FacePainter({
    required this.mood,
    required this.look,
    required this.blink,
    required this.pop,
    required this.accent,
  });

  static const Color _white = Color(0xFFF5F5F4);
  static const Color _sleepy = Color(0xFFA1A1AA);
  static const double _eyeL = 12;
  static const double _eyeR = 32;
  static const double _eyeY = 10;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 44.0;
    canvas.save();
    canvas.scale(s, s);
    canvas.translate(look.dx.clamp(-1.0, 1.0) * 3, look.dy.clamp(-1.0, 1.0) * 1.6);
    final p = 0.55 + 0.45 * pop;
    canvas.translate(22, _eyeY);
    canvas.scale(p, blink ? p * 0.12 : p);
    canvas.translate(-22, -_eyeY);
    _drawEyes(canvas);
    canvas.restore();
  }

  void _drawEyes(Canvas c) {
    switch (mood) {
      case BubobMood.happy:
        _arc(c, _eyeL, _eyeY, up: true);
        _arc(c, _eyeR, _eyeY, up: true);
      case BubobMood.focused:
        _pill(c, _eyeL, _eyeY + 1, 7.5, 3.6);
        _pill(c, _eyeR, _eyeY + 1, 7.5, 3.6);
      case BubobMood.curious:
        _pill(c, _eyeL, _eyeY, 6.4, 12.4);
        _pill(c, _eyeR, _eyeY - 0.8, 4.6, 8.2);
      case BubobMood.wink:
        _pill(c, _eyeL, _eyeY, 5.6, 11);
        _arc(c, _eyeR, _eyeY, up: false);
      case BubobMood.inLove:
        _heart(c, _eyeL, _eyeY - 0.6);
        _heart(c, _eyeR, _eyeY - 0.6);
      case BubobMood.dizzy:
        _cross(c, _eyeL, _eyeY);
        _cross(c, _eyeR, _eyeY);
      case BubobMood.sleepy:
        _arc(c, _eyeL, _eyeY + 1, up: false, color: _sleepy);
        _arc(c, _eyeR, _eyeY + 1, up: false, color: _sleepy);
      case BubobMood.alert:
        _pill(c, _eyeL, _eyeY, 6.2, 13);
        _pill(c, _eyeR, _eyeY, 6.2, 13);
      case BubobMood.neutral:
        _pill(c, _eyeL, _eyeY, 5.6, 11);
        _pill(c, _eyeR, _eyeY, 5.6, 11);
    }
  }

  void _pill(Canvas c, double cx, double cy, double w, double h) {
    final rect = Rect.fromCenter(center: Offset(cx, cy), width: w, height: h);
    c.drawRRect(
      RRect.fromRectAndRadius(rect, Radius.circular(w / 2)),
      Paint()..color = _white,
    );
  }

  void _arc(Canvas c, double cx, double cy, {required bool up, Color color = _white}) {
    final path = Path();
    if (up) {
      path.moveTo(cx - 3.6, cy + 1.8);
      path.quadraticBezierTo(cx, cy - 4.2, cx + 3.6, cy + 1.8);
    } else {
      path.moveTo(cx - 3.6, cy - 0.2);
      path.quadraticBezierTo(cx, cy + 3.4, cx + 3.6, cy - 0.2);
    }
    c.drawPath(
      path,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.4
        ..strokeCap = StrokeCap.round,
    );
  }

  void _heart(Canvas c, double cx, double cy) {
    final path = Path()
      ..moveTo(cx, cy + 4.2)
      ..lineTo(cx - 3.9, cy + 0.3)
      ..arcToPoint(Offset(cx, cy - 2.6), radius: const Radius.circular(2.6))
      ..arcToPoint(Offset(cx + 3.9, cy + 0.3), radius: const Radius.circular(2.6))
      ..close();
    c.drawPath(path, Paint()..color = accent);
  }

  void _cross(Canvas c, double cx, double cy) {
    final paint = Paint()
      ..color = accent
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;
    c.drawLine(Offset(cx - 3, cy - 3), Offset(cx + 3, cy + 3), paint);
    c.drawLine(Offset(cx + 3, cy - 3), Offset(cx - 3, cy + 3), paint);
  }

  @override
  bool shouldRepaint(covariant _FacePainter old) =>
      old.mood != mood || old.accent != accent || old.look != look || old.blink != blink || old.pop != pop;
}

/// A black notch pill with Bubob's face inside — used for headers and heroes.
class BubobNotchPill extends StatelessWidget {
  final BubobMood mood;
  final double width;
  final double height;
  final bool hangFromTop;
  final bool bobbing;
  final VoidCallback? onPoke;

  const BubobNotchPill({
    super.key,
    required this.mood,
    this.width = 64,
    this.height = 32,
    this.hangFromTop = false,
    this.bobbing = false,
    this.onPoke,
  });

  @override
  Widget build(BuildContext context) {
    final r = Radius.circular(height / 2);
    return GestureDetector(
      onTap: onPoke,
      child: Container(
        width: width,
        height: height,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: NexoColors.notch,
          borderRadius: hangFromTop
              ? BorderRadius.only(bottomLeft: r, bottomRight: r, topLeft: const Radius.circular(8), topRight: const Radius.circular(8))
              : BorderRadius.all(r),
          border: Border.all(color: NexoColors.borderSubtle),
        ),
        child: BubobFace(mood: mood, width: height * 1.25, bobbing: bobbing),
      ),
    );
  }
}
