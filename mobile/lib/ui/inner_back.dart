import 'dart:async';

import 'package:flutter/widgets.dart';

/// Android back for views that live inside one route (the tabs of the home shell):
/// the shell asks the visible tab's inner view first (e.g. "up one folder"),
/// then falls back to its own behaviour.
class InnerBackRegistry extends ChangeNotifier {
  final List<_InnerBackHandlerState> _handlers = [];
  bool _notifyQueued = false;
  bool _disposed = false;

  /// Some visible inner view wants the next back press.
  bool get wantsBack => _handlers.any((h) => h._active);

  /// Gives the back press to the most recently registered active view. True when handled.
  bool handleBack() {
    for (final h in _handlers.reversed) {
      if (h._active) {
        h.widget.onBack();
        return true;
      }
    }
    return false;
  }

  void _add(_InnerBackHandlerState h) {
    _handlers.add(h);
    _changed();
  }

  void _remove(_InnerBackHandlerState h) {
    if (_handlers.remove(h)) _changed();
  }

  // Handlers update while building; tell listeners (the shell) afterwards.
  void _changed() {
    if (_notifyQueued) return;
    _notifyQueued = true;
    scheduleMicrotask(() {
      _notifyQueued = false;
      // Handlers unregister while the shell tears down, after it disposed us.
      if (!_disposed) notifyListeners();
    });
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  static InnerBackRegistry? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<InnerBackScope>()?.registry;
}

/// Provides an [InnerBackRegistry] to the views below (the home shell's tabs).
class InnerBackScope extends InheritedWidget {
  final InnerBackRegistry registry;

  const InnerBackScope({super.key, required this.registry, required super.child});

  @override
  bool updateShouldNotify(InnerBackScope oldWidget) => oldWidget.registry != registry;
}

/// Wraps a view that can go "back" by itself (up a folder, close a detail).
///
/// Inside the home shell it registers with the [InnerBackScope] and only counts
/// while its tab is visible (tickers enabled). In a pushed page (no scope) it
/// uses a plain [PopScope].
class InnerBackHandler extends StatefulWidget {
  /// True while this view has somewhere to go back to.
  final bool enabled;
  final VoidCallback onBack;
  final Widget child;

  const InnerBackHandler({super.key, required this.enabled, required this.onBack, required this.child});

  @override
  State<InnerBackHandler> createState() => _InnerBackHandlerState();
}

class _InnerBackHandlerState extends State<InnerBackHandler> {
  InnerBackRegistry? _registry;
  bool _visible = true;
  bool _wasActive = false;

  bool get _active => widget.enabled && _visible && mounted;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final registry = InnerBackRegistry.maybeOf(context);
    _visible = TickerMode.valuesOf(context).enabled;
    if (!identical(registry, _registry)) {
      _registry?._remove(this);
      _registry = registry;
      registry?._add(this);
    }
    _sync();
  }

  @override
  void didUpdateWidget(covariant InnerBackHandler oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  void _sync() {
    final active = _active;
    if (active != _wasActive) {
      _wasActive = active;
      _registry?._changed();
    }
  }

  @override
  void dispose() {
    _registry?._remove(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_registry != null) return widget.child;
    return PopScope<Object?>(
      canPop: !widget.enabled,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && widget.enabled) widget.onBack();
      },
      child: widget.child,
    );
  }
}
