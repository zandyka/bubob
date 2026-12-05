import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/nexo_theme.dart';

class MotionLogo extends StatefulWidget {
  final double size;
  final bool active;
  final String? customLogoDataUrl;

  const MotionLogo({
    super.key,
    this.size = 28,
    this.active = true,
    this.customLogoDataUrl,
  });

  @override
  State<MotionLogo> createState() => _MotionLogoState();
}

class _MotionLogoState extends State<MotionLogo> with TickerProviderStateMixin {
  late final AnimationController _orbitController;
  late final AnimationController _pulseController;

  @override
  void initState() {
    super.initState();
    _orbitController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 16),
    )..repeat();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2200),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _orbitController.dispose();
    _pulseController.dispose();
    super.dispose();
  }

  Widget _buildCustomImage(String dataUrl) {
    try {
      if (dataUrl.startsWith('data:image/') && !dataUrl.contains('svg') && dataUrl.contains(',')) {
        final bytes = base64Decode(dataUrl.split(',').last);
        return ClipOval(
          child: Image.memory(
            bytes,
            width: widget.size,
            height: widget.size,
            fit: BoxFit.cover,
          ),
        );
      }
    } catch (_) {}
    return _buildDefaultVector();
  }

  Widget _buildDefaultVector() {
    return AnimatedBuilder(
      animation: Listenable.merge([_orbitController, _pulseController]),
      builder: (context, _) {
        return CustomPaint(
          size: Size.square(widget.size),
          painter: _PrecisionLogoPainter(
            orbitAngle: widget.active ? _orbitController.value * math.pi * 2 : 0,
            pulse: widget.active ? _pulseController.value : 0,
            active: widget.active,
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final custom = widget.customLogoDataUrl;
    if (custom != null && custom.isNotEmpty) {
      return AnimatedBuilder(
        animation: _pulseController,
        builder: (context, child) {
          final scale = widget.active ? 0.98 + (_pulseController.value * 0.04) : 1.0;
          return Transform.scale(scale: scale, child: child);
        },
        child: _buildCustomImage(custom),
      );
    }
    return _buildDefaultVector();
  }
}

class _PrecisionLogoPainter extends CustomPainter {
  final double orbitAngle;
  final double pulse;
  final bool active;

  _PrecisionLogoPainter({
    required this.orbitAngle,
    required this.pulse,
    required this.active,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final r = size.width / 2;

    // Outer subtle track
    canvas.drawCircle(
      center,
      r * 0.86,
      Paint()
        ..color = const Color(0xFF3F3F46)
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.width * 0.05,
    );

    // Machined rotating white quadrant arc
    canvas.save();
    canvas.translate(center.dx, center.dy);
    canvas.rotate(orbitAngle);
    canvas.drawArc(
      Rect.fromCircle(center: Offset.zero, radius: r * 0.86),
      -math.pi / 2,
      math.pi / 2,
      false,
      Paint()
        ..color = NexoColors.textPrimary
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.width * 0.06
        ..strokeCap = StrokeCap.round,
    );
    canvas.restore();

    // Inner crisp square aperture
    final boxSize = r * 0.84;
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(center: center, width: boxSize, height: boxSize),
        Radius.circular(r * 0.2),
      ),
      Paint()
        ..color = const Color(0x8CD4D4D8)
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.width * 0.045,
    );

    // Single Signal Vermilion core dot
    canvas.drawCircle(
      center,
      r * (0.19 + (active ? pulse * 0.045 : 0)),
      Paint()..color = active ? NexoColors.accent : NexoColors.textMuted,
    );
  }

  @override
  bool shouldRepaint(covariant _PrecisionLogoPainter oldDelegate) =>
      oldDelegate.orbitAngle != orbitAngle || oldDelegate.pulse != pulse || oldDelegate.active != active;
}
