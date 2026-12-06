import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'haptics.dart';

/// Sentence-case section title with an optional text action on the right.
class SectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Widget? trailing;
  final EdgeInsetsGeometry padding;

  const SectionHeader(
    this.title, {
    super.key,
    this.actionLabel,
    this.onAction,
    this.trailing,
    this.padding = const EdgeInsets.fromLTRB(4, BubobSpace.xl, 4, BubobSpace.s),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              header: true,
              child: Text(title, style: NexoText.sectionLabel),
            ),
          ),
          ?trailing,
          if (actionLabel != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                foregroundColor: NexoColors.textSecondary,
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(kBubobTouch, 32),
                tapTargetSize: MaterialTapTargetSize.padded,
                textStyle: const TextStyle(fontFamily: BubobFonts.ui, fontSize: 13, fontWeight: FontWeight.w700),
              ),
              child: Text(actionLabel!),
            ),
        ],
      ),
    );
  }
}

/// A rounded card that stacks rows separated by hairlines (settings-style group).
class BubobGroup extends StatelessWidget {
  final List<Widget> children;
  final EdgeInsetsGeometry? padding;
  final Color? borderColor;
  final Color? color;

  const BubobGroup({super.key, required this.children, this.padding, this.borderColor, this.color});

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i++) {
      if (i > 0) {
        rows.add(const Divider(height: 1, thickness: 1, indent: BubobSpace.l, color: NexoColors.borderSubtle));
      }
      rows.add(children[i]);
    }
    return Container(
      padding: padding,
      decoration: BubobTheme.of(context).glassBox(radius: BubobRadii.l, color: color, borderColor: borderColor),
      clipBehavior: Clip.antiAlias,
      child: Material(
        type: MaterialType.transparency,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: rows),
      ),
    );
  }
}

/// Plain padded card (same surface as [BubobGroup], free-form content).
class BubobCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? borderColor;
  final Color? color;
  final VoidCallback? onTap;

  const BubobCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(BubobSpace.l),
    this.borderColor,
    this.color,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final body = Padding(padding: padding, child: child);
    // Frosted glass faked with translucency over the blob backdrop (no per-card blur).
    return DecoratedBox(
      decoration: BubobTheme.of(context).glassBox(radius: BubobRadii.l, color: color, borderColor: borderColor),
      child: Material(
        type: MaterialType.transparency,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(BubobRadii.l)),
        clipBehavior: Clip.antiAlias,
        child: onTap == null
            ? body
            : InkWell(
                onTap: () {
                  Haptics.selection();
                  onTap!();
                },
                child: body,
              ),
      ),
    );
  }
}

/// Leading icon in a soft rounded square.
class RowIcon extends StatelessWidget {
  final IconData icon;
  final Color? color;
  final Color? background;

  const RowIcon(this.icon, {super.key, this.color, this.background});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(
        color: background ?? NexoColors.fill,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Icon(icon, size: 18, color: color ?? NexoColors.textPrimary),
    );
  }
}

/// One row inside a [BubobGroup]: icon, title, optional subtitle and trailing.
class BubobRow extends StatelessWidget {
  final IconData? icon;
  final Color? iconColor;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool destructive;
  final bool chevron;
  final int subtitleLines;

  const BubobRow({
    super.key,
    required this.title,
    this.icon,
    this.iconColor,
    this.subtitle,
    this.trailing,
    this.onTap,
    this.destructive = false,
    this.chevron = false,
    this.subtitleLines = 2,
  });

  @override
  Widget build(BuildContext context) {
    final titleColor = destructive ? NexoColors.danger : NexoColors.textPrimary;
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l, vertical: 10),
        child: Row(
          children: [
            if (icon != null) ...[
              RowIcon(
                icon!,
                color: destructive ? NexoColors.danger : iconColor,
                background: destructive ? NexoColors.dangerMuted : null,
              ),
              const SizedBox(width: BubobSpace.m),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: titleColor),
                  ),
                  if (subtitle != null && subtitle!.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle!,
                      maxLines: subtitleLines,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary, height: 1.35),
                    ),
                  ],
                ],
              ),
            ),
            if (trailing != null) ...[const SizedBox(width: BubobSpace.s), trailing!],
            if (chevron) ...[
              const SizedBox(width: BubobSpace.xs),
              const Icon(Icons.chevron_right_rounded, size: 20, color: NexoColors.textMuted),
            ],
          ],
        ),
      ),
    );
    if (onTap == null) return row;
    return InkWell(
      onTap: () {
        Haptics.selection();
        onTap!();
      },
      child: row,
    );
  }
}

/// A row with a switch; the whole row toggles.
class ToggleRow extends StatelessWidget {
  final IconData? icon;
  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool>? onChanged;

  const ToggleRow({
    super.key,
    required this.title,
    required this.value,
    required this.onChanged,
    this.icon,
    this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    return MergeSemantics(
      child: BubobRow(
        icon: icon,
        iconColor: value ? BubobTheme.of(context).accent : null,
        title: title,
        subtitle: subtitle,
        onTap: onChanged == null ? null : () => onChanged!(!value),
        trailing: Switch(value: value, onChanged: onChanged),
      ),
    );
  }
}

/// Labelled slider that keeps the thumb under the finger while the PC catches up.
class SliderRow extends StatefulWidget {
  final IconData? icon;
  final String title;
  final double value;
  final double min;
  final double max;

  /// Label on the right (defaults to the rounded value with a % sign).
  final String Function(double v)? format;
  final ValueChanged<double>? onChanged;
  final ValueChanged<double>? onChangeEnd;
  final Widget? trailing;
  final Color? activeColor;

  const SliderRow({
    super.key,
    required this.title,
    required this.value,
    required this.onChanged,
    this.icon,
    this.min = 0,
    this.max = 100,
    this.format,
    this.onChangeEnd,
    this.trailing,
    this.activeColor,
  });

  @override
  State<SliderRow> createState() => _SliderRowState();
}

class _SliderRowState extends State<SliderRow> {
  double? _drag;

  @override
  Widget build(BuildContext context) {
    final v = (_drag ?? widget.value).clamp(widget.min, widget.max).toDouble();
    final label = widget.format?.call(v) ?? '${v.round()}%';
    final enabled = widget.onChanged != null;
    return Padding(
      padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.m, BubobSpace.s, BubobSpace.xs),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (widget.icon != null) ...[
                RowIcon(widget.icon!),
                const SizedBox(width: BubobSpace.m),
              ],
              Expanded(
                child: Text(
                  widget.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: NexoColors.textPrimary),
                ),
              ),
              Text(
                enabled ? label : 'Unavailable',
                style: NexoText.metric(14, color: enabled ? NexoColors.textPrimary : NexoColors.textMuted),
              ),
              if (widget.trailing != null) ...[const SizedBox(width: BubobSpace.xs), widget.trailing!]
              else
                const SizedBox(width: BubobSpace.s),
            ],
          ),
          SliderTheme(
            data: SliderTheme.of(context).copyWith(
              activeTrackColor: widget.activeColor ?? NexoColors.textPrimary,
            ),
            child: Slider(
              value: v,
              min: widget.min,
              max: widget.max,
              semanticFormatterCallback: (x) => '${widget.title} ${widget.format?.call(x) ?? '${x.round()}%'}',
              onChanged: enabled
                  ? (nv) {
                      setState(() => _drag = nv);
                      widget.onChanged!(nv);
                    }
                  : null,
              onChangeEnd: (nv) {
                setState(() => _drag = null);
                widget.onChangeEnd?.call(nv);
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Big number with a small label (and optional sub-line), e.g. "CPU 24%".
class StatFigure extends StatelessWidget {
  final String label;
  final String value;
  final String? sub;
  final Color? tone;
  final double size;

  const StatFigure({super.key, required this.label, required this.value, this.sub, this.tone, this.size = 22});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: '$label $value${sub != null ? ', $sub' : ''}',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: NexoColors.textSecondary)),
          const SizedBox(height: BubobSpace.xs),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: NexoText.metric(size, color: tone ?? NexoColors.textPrimary),
          ),
          if (sub != null) ...[
            const SizedBox(height: 2),
            Text(sub!, maxLines: 1, overflow: TextOverflow.ellipsis, style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textMuted)),
          ],
        ],
      ),
    );
  }
}

/// Thin rounded progress bar.
class BubobProgressBar extends StatelessWidget {
  final double? value;
  final Color? color;
  final double height;

  const BubobProgressBar({super.key, required this.value, this.color, this.height = 4});

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(height),
      child: LinearProgressIndicator(
        minHeight: height,
        value: value?.clamp(0.0, 1.0),
        backgroundColor: NexoColors.border,
        valueColor: AlwaysStoppedAnimation(color ?? BubobTheme.of(context).accent),
      ),
    );
  }
}
