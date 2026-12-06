import 'dart:async';

import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'haptics.dart';

class SegmentOption<T> {
  final T value;
  final String label;
  final IconData? icon;

  /// Shows a small red dot (recording, live talk).
  final bool live;

  const SegmentOption(this.value, this.label, {this.icon, this.live = false});
}

/// Pill-shaped segmented control.
class BubobSegmented<T> extends StatelessWidget {
  final List<SegmentOption<T>> options;
  final T selected;
  final ValueChanged<T> onChanged;

  const BubobSegmented({super.key, required this.options, required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 46,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: NexoColors.surface,
        borderRadius: BorderRadius.circular(23),
        border: Border.all(color: NexoColors.border),
      ),
      child: Row(
        children: [
          for (final o in options)
            Expanded(
              child: _Segment(
                option: o,
                selected: o.value == selected,
                onTap: () {
                  if (o.value == selected) return;
                  Haptics.selection();
                  onChanged(o.value);
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _Segment<T> extends StatelessWidget {
  final SegmentOption<T> option;
  final bool selected;
  final VoidCallback onTap;

  const _Segment({required this.option, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final fg = option.live
        ? NexoColors.danger
        : selected
            ? NexoColors.bg
            : NexoColors.textSecondary;
    return Semantics(
      button: true,
      selected: selected,
      label: option.label,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          decoration: BoxDecoration(
            color: selected ? NexoColors.textPrimary : Colors.transparent,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (option.icon != null) ...[
                Icon(option.icon, size: 16, color: fg),
                const SizedBox(width: 5),
              ],
              Flexible(
                child: Text(
                  option.label,
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.fade,
                  style: TextStyle(fontSize: 13, fontWeight: selected ? FontWeight.w800 : FontWeight.w600, color: fg),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Rebuilds [builder] once per second (countdowns). Only this subtree repaints.
class SecondTicker extends StatefulWidget {
  final Widget Function(BuildContext context, DateTime now) builder;
  final bool enabled;

  const SecondTicker({super.key, required this.builder, this.enabled = true});

  @override
  State<SecondTicker> createState() => _SecondTickerState();
}

class _SecondTickerState extends State<SecondTicker> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _sync();
  }

  @override
  void didUpdateWidget(covariant SecondTicker oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.enabled != widget.enabled) _sync();
  }

  void _sync() {
    _timer?.cancel();
    _timer = widget.enabled
        ? Timer.periodic(const Duration(seconds: 1), (_) {
            if (mounted) setState(() {});
          })
        : null;
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(child: widget.builder(context, DateTime.now()));
}
