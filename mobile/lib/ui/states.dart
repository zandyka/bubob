import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'bubob_face.dart';
import 'buttons.dart';

/// Friendly empty state: Bubob's face (or an icon), a title and one helpful line.
class EmptyState extends StatelessWidget {
  final String title;
  final String message;
  final IconData? icon;
  final BubobMood mood;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool compact;

  const EmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon,
    this.mood = BubobMood.curious,
    this.actionLabel,
    this.onAction,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: BubobSpace.xl, vertical: compact ? BubobSpace.l : BubobSpace.xxl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null)
            Container(
              width: 52,
              height: 52,
              decoration: const BoxDecoration(color: NexoColors.fill, shape: BoxShape.circle),
              child: Icon(icon, size: 24, color: NexoColors.textSecondary),
            )
          else
            Container(
              width: 76,
              height: 40,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: NexoColors.notch,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: NexoColors.borderSubtle),
              ),
              child: BubobFace(mood: mood, width: 48),
            ),
          const SizedBox(height: BubobSpace.m),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: NexoColors.textPrimary),
          ),
          const SizedBox(height: BubobSpace.xs),
          Text(message, textAlign: TextAlign.center, style: NexoText.secondary),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: BubobSpace.l),
            BubobButton.secondary(label: actionLabel!, onPressed: onAction, compact: true),
          ],
        ],
      ),
    );
  }
}

enum NoticeTone { info, warning, danger, success }

/// Inline notice (e.g. "This works on the same Wi-Fi as your PC").
class NoticeBanner extends StatelessWidget {
  final String message;
  final IconData icon;
  final NoticeTone tone;
  final String? actionLabel;
  final VoidCallback? onAction;
  final String? title;

  const NoticeBanner({
    super.key,
    required this.message,
    this.icon = Icons.info_outline_rounded,
    this.tone = NoticeTone.info,
    this.actionLabel,
    this.onAction,
    this.title,
  });

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.of(context);
    final (Color fg, Color bg, Color border) = switch (tone) {
      NoticeTone.info => (NexoColors.textSecondary, t.glassFill, t.glassBorder),
      NoticeTone.warning => (t.accent, t.accentMuted, t.accentBorder),
      NoticeTone.danger => (NexoColors.danger, NexoColors.dangerMuted, NexoColors.dangerBorder),
      NoticeTone.success => (NexoColors.success, NexoColors.successMuted, NexoColors.border),
    };
    return Container(
      padding: const EdgeInsets.fromLTRB(BubobSpace.m, BubobSpace.m, BubobSpace.s, BubobSpace.m),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(BubobRadii.m),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: BubobSpace.m),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (title != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 2),
                    child: Text(
                      title!,
                      style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: NexoColors.textPrimary),
                    ),
                  ),
                Text(message, style: const TextStyle(fontSize: 12.5, height: 1.4, color: NexoColors.textSecondary)),
              ],
            ),
          ),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(width: BubobSpace.s),
            BubobButton(label: actionLabel!, onPressed: onAction, compact: true),
          ],
        ],
      ),
    );
  }
}

/// Small coloured status dot (the theme's accent unless [color] is given).
class LiveDot extends StatelessWidget {
  final Color? color;
  final double size;

  const LiveDot({super.key, this.color, this.size = 7});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: color ?? BubobTheme.of(context).accent, shape: BoxShape.circle),
    );
  }
}

/// Softly pulsing placeholder block for first loads. One controller per [SkeletonGroup].
class SkeletonGroup extends StatefulWidget {
  final Widget child;

  const SkeletonGroup({super.key, required this.child});

  @override
  State<SkeletonGroup> createState() => _SkeletonGroupState();
}

class _SkeletonGroupState extends State<SkeletonGroup> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
    lowerBound: 0.45,
    upperBound: 1,
  )..repeat(reverse: true);

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading',
      child: RepaintBoundary(
        child: FadeTransition(opacity: _pulse, child: widget.child),
      ),
    );
  }
}

/// A grey rounded block, used inside a [SkeletonGroup].
class SkeletonBlock extends StatelessWidget {
  final double? width;
  final double height;
  final double radius;

  const SkeletonBlock({super.key, this.width, this.height = 14, this.radius = 8});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(color: BubobTheme.of(context).glassFillStrong, borderRadius: BorderRadius.circular(radius)),
    );
  }
}

/// Ready-made skeleton for a list of cards.
class SkeletonCards extends StatelessWidget {
  final int count;
  final double height;

  const SkeletonCards({super.key, this.count = 3, this.height = 92});

  @override
  Widget build(BuildContext context) {
    return SkeletonGroup(
      child: Column(
        children: [
          for (var i = 0; i < count; i++) ...[
            if (i > 0) const SizedBox(height: BubobSpace.m),
            SkeletonBlock(height: height, radius: BubobRadii.l),
          ],
        ],
      ),
    );
  }
}
