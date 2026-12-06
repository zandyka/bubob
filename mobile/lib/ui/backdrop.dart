import 'package:flutter/material.dart';

import '../app/theme.dart';

/// The glass world behind a page: the theme's base colour plus three large,
/// soft radial-gradient blobs (A top left, B right, C bottom).
///
/// Painted once per page / shell and cached in a [RepaintBoundary]: gradients
/// are cheap, nothing is blurred per frame. Cards on top fake frosted glass
/// with translucency; only overlays use a real BackdropFilter.
class BubobBackdrop extends StatelessWidget {
  final Widget child;

  /// Override the theme (theme previews).
  final BubobTheme? theme;

  const BubobBackdrop({super.key, required this.child, this.theme});

  @override
  Widget build(BuildContext context) {
    final t = theme ?? BubobTheme.of(context);
    return Stack(
      fit: StackFit.expand,
      children: [
        RepaintBoundary(
          child: CustomPaint(
            painter: BlobPainter(bg: t.bg, blobs: t.blobs),
          ),
        ),
        child,
      ],
    );
  }
}

/// Base fill + three radial blobs. Used by [BubobBackdrop] and the theme swatches.
class BlobPainter extends CustomPainter {
  final Color bg;
  final List<Color> blobs;

  const BlobPainter({required this.bg, required this.blobs});

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(rect, Paint()..color = bg);
    if (blobs.length < 3 || size.isEmpty) return;
    final r = size.shortestSide;
    // Positions as fractions of the canvas, radius in shortest sides.
    _blob(canvas, size, Offset(size.width * 0.08, size.height * 0.04), r * 0.95, blobs[0]);
    _blob(canvas, size, Offset(size.width * 1.02, size.height * 0.42), r * 0.85, blobs[1]);
    _blob(canvas, size, Offset(size.width * 0.3, size.height * 1.0), r * 1.0, blobs[2]);
  }

  void _blob(Canvas canvas, Size size, Offset center, double radius, Color color) {
    final shader = RadialGradient(
      colors: [
        color,
        color.withValues(alpha: color.a * 0.45),
        color.withValues(alpha: 0),
      ],
      stops: const [0.0, 0.45, 1.0],
    ).createShader(Rect.fromCircle(center: center, radius: radius));
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(covariant BlobPainter old) =>
      old.bg != bg || old.blobs[0] != blobs[0] || old.blobs[1] != blobs[1] || old.blobs[2] != blobs[2];
}
