import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'haptics.dart';

enum BubobButtonVariant { primary, secondary, destructive, ghost }

/// Pill button used everywhere. Primary = off-white with dark text (the one
/// main action on a screen), secondary = soft fill, destructive = red, ghost = text only.
class BubobButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final BubobButtonVariant variant;
  final bool busy;
  final bool expand;
  final bool compact;

  const BubobButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.variant = BubobButtonVariant.primary,
    this.busy = false,
    this.expand = false,
    this.compact = false,
  });

  const BubobButton.secondary({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = false,
    this.compact = false,
  }) : variant = BubobButtonVariant.secondary;

  const BubobButton.destructive({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = false,
    this.compact = false,
  }) : variant = BubobButtonVariant.destructive;

  const BubobButton.ghost({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.busy = false,
    this.expand = false,
    this.compact = false,
  }) : variant = BubobButtonVariant.ghost;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !busy;
    final (Color bg, Color fg, Color? border) = switch (variant) {
      BubobButtonVariant.primary => (NexoColors.textPrimary, NexoColors.bg, null),
      BubobButtonVariant.secondary => (
          BubobTheme.of(context).glassFillStrong,
          NexoColors.textPrimary,
          BubobTheme.of(context).glassBorder,
        ),
      BubobButtonVariant.destructive => (NexoColors.dangerMuted, NexoColors.danger, NexoColors.dangerBorder),
      BubobButtonVariant.ghost => (Colors.transparent, NexoColors.textPrimary, null),
    };
    final height = compact ? 40.0 : 48.0;
    final fgEff = enabled ? fg : fg.withValues(alpha: 0.45);
    final bgEff = enabled || variant == BubobButtonVariant.ghost ? bg : NexoColors.surfaceRaised;

    final text = Text(
      label,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(fontSize: compact ? 13.5 : 14.5, fontWeight: FontWeight.w800, color: fgEff),
    );
    // [expand] buttons fill a bounded width (Expanded / stretch) and ellipsize their label.
    // Other buttons size to their label, so they are safe inside a Row (unbounded width).
    final content = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy)
          SizedBox(
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg.withValues(alpha: 0.8)),
          )
        else if (icon != null)
          Icon(icon, size: compact ? 17 : 18, color: fgEff),
        if (busy || icon != null) const SizedBox(width: BubobSpace.s),
        if (expand) Flexible(child: text) else text,
      ],
    );

    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      excludeSemantics: true,
      child: Material(
        color: bgEff,
        shape: StadiumBorder(side: border == null ? BorderSide.none : BorderSide(color: border)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled
              ? () {
                  Haptics.light();
                  onPressed!();
                }
              : null,
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: height, minWidth: kBubobTouch),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: compact ? 14 : 20),
              child: content,
            ),
          ),
        ),
      ),
    );
  }
}

/// Round icon button with a required accessibility label (also its tooltip).
class BubobIconButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final bool active;
  final bool filled;
  final double size;
  final Color? color;

  const BubobIconButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.active = false,
    this.filled = true,
    this.size = kBubobTouch,
    this.color,
  });

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.of(context);
    final fg = color ?? (active ? t.accent : NexoColors.textPrimary);
    final bg = !filled
        ? Colors.transparent
        : active
            ? t.accentMuted
            : t.glassFillStrong;
    return Tooltip(
      message: label,
      child: Semantics(
        button: true,
        label: label,
        toggled: active ? true : null,
        excludeSemantics: true,
        child: Material(
          color: bg,
          shape: CircleBorder(
            side: BorderSide(color: active && filled ? t.accentBorder : Colors.transparent),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onPressed == null
                ? null
                : () {
                    Haptics.selection();
                    onPressed!();
                  },
            child: SizedBox(
              width: size,
              height: size,
              child: Icon(icon, size: size * 0.44, color: onPressed == null ? NexoColors.textMuted : fg),
            ),
          ),
        ),
      ),
    );
  }
}

/// Small selectable pill (filters, durations, agent picker).
class BubobChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;

  const BubobChip({super.key, required this.label, this.selected = false, this.onTap, this.icon});

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.of(context);
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      excludeSemantics: true,
      child: Material(
        color: selected ? NexoColors.textPrimary : t.glassFillStrong,
        shape: StadiumBorder(
          side: BorderSide(color: selected ? NexoColors.textPrimary : t.glassBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap == null
              ? null
              : () {
                  Haptics.selection();
                  onTap!();
                },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 36),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 15, color: selected ? NexoColors.bg : NexoColors.textSecondary),
                    const SizedBox(width: 6),
                  ],
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: selected ? NexoColors.bg : NexoColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
