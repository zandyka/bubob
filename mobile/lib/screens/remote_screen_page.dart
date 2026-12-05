import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/bubob_face.dart';

/// How the current touch sequence is being interpreted.
enum _TouchMode { none, drag, pendingTwo, zoom, scroll }

/// Full-screen live view of the PC's primary display with touch control.
///
/// Gestures: tap = click, double tap = double click, long press = right click,
/// one-finger drag = mouse down → move → up, two fingers = scroll,
/// pinch = zoom (two-finger pan while zoomed).
class RemoteScreenPage extends StatefulWidget {
  const RemoteScreenPage({super.key});

  static Future<void> open(BuildContext context) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const RemoteScreenPage()),
    );
  }

  @override
  State<RemoteScreenPage> createState() => _RemoteScreenPageState();
}

class _RemoteScreenPageState extends State<RemoteScreenPage> {
  static const _maxZoom = 5.0;
  static const _scrollGain = 8.0;

  late final RemoteController _ctrl;
  final DateTime _openedAt = DateTime.now();
  ScreenQuality _quality = ScreenQuality.normal;

  // View transform (content point p is drawn at p * _zoom + _pan).
  double _zoom = 1.0;
  Offset _pan = Offset.zero;
  Size _viewport = Size.zero;

  // Gesture state.
  _TouchMode _mode = _TouchMode.none;
  int _pointersDown = 0;
  bool _hadMultiTouch = false;
  Offset? _dragNorm;
  Offset? _doubleTapPos;
  double _baseScale = 1.0;
  double _zoomAtLock = 1.0;
  Offset _panAtLock = Offset.zero;
  Offset _focalAtLock = Offset.zero;
  Offset _twoFingerTravel = Offset.zero;
  double _scrollAccX = 0;
  double _scrollAccY = 0;

  /// Where the finger is, in viewport coordinates (instant feedback before the PC cursor catches up).
  final ValueNotifier<Offset?> _touchPoint = ValueNotifier<Offset?>(null);
  Timer? _touchFadeTimer;

  // Chrome.
  bool _toolbarVisible = true;
  bool _keyboardOpen = false;
  Timer? _hideTimer;
  final TextEditingController _textCtrl = TextEditingController();
  final FocusNode _textFocus = FocusNode();

  // Stats.
  final List<DateTime> _frameTimes = [];
  ScreenFrame? _lastSeenFrame;

  @override
  void initState() {
    super.initState();
    _ctrl = context.read<RemoteController>();
    _ctrl.screenFrame.addListener(_onFrame);
    unawaited(SystemChrome.setPreferredOrientations(const [
      DeviceOrientation.portraitUp,
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]));
    unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky));
    _startStream();
    _scheduleHide();
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    _touchFadeTimer?.cancel();
    // Never leave a mouse button held down on the PC.
    final dragging = _dragNorm;
    if (_mode == _TouchMode.drag && dragging != null) {
      _ctrl.sendPointerAbs(dragging.dx, dragging.dy, 'up');
    }
    _ctrl.screenFrame.removeListener(_onFrame);
    _ctrl.stopScreenStream();
    _touchPoint.dispose();
    _textCtrl.dispose();
    _textFocus.dispose();
    // Restore the app's default (no orientation lock), same as before this page opened.
    unawaited(SystemChrome.setPreferredOrientations(const <DeviceOrientation>[]));
    unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values));
    super.dispose();
  }

  void _startStream() {
    _ctrl.startScreenStream(
      fps: _quality.fps,
      maxWidth: _quality.maxWidth,
      quality: _quality.quality,
    );
  }

  void _onFrame() {
    final frame = _ctrl.screenFrame.value;
    if (frame == null) return;
    final prev = _lastSeenFrame;
    if (prev != null && !identical(prev.bytes, frame.bytes)) {
      // Each frame is a new MemoryImage; drop the old one so the image cache doesn't fill up.
      PaintingBinding.instance.imageCache.evict(MemoryImage(prev.bytes));
    }
    _lastSeenFrame = frame;
    _frameTimes.add(frame.receivedAt);
    _frameTimes.removeWhere((t) => frame.receivedAt.difference(t) > const Duration(seconds: 2));
  }

  ({int fps, int gapMs}) get _stats {
    if (_frameTimes.length < 2) return (fps: 0, gapMs: 0);
    final last = _frameTimes.last;
    if (DateTime.now().difference(last) > const Duration(seconds: 2)) return (fps: 0, gapMs: 0);
    final spanMs = last.difference(_frameTimes.first).inMilliseconds;
    if (spanMs <= 0) return (fps: 0, gapMs: 0);
    final gap = spanMs / (_frameTimes.length - 1);
    return (fps: (1000 / gap).round(), gapMs: gap.round());
  }

  // ---------------------------------------------------------------------------
  // Chrome
  // ---------------------------------------------------------------------------

  void _scheduleHide() {
    _hideTimer?.cancel();
    _hideTimer = Timer(const Duration(milliseconds: 3500), () {
      if (mounted && _toolbarVisible) setState(() => _toolbarVisible = false);
    });
  }

  void _showToolbar() {
    HapticFeedback.selectionClick();
    setState(() => _toolbarVisible = true);
    _scheduleHide();
  }

  void _cycleQuality() {
    HapticFeedback.selectionClick();
    final all = ScreenQuality.all;
    final next = all[(all.indexOf(_quality) + 1) % all.length];
    setState(() => _quality = next);
    _frameTimes.clear();
    _startStream();
    _scheduleHide();
  }

  void _toggleKeyboard() {
    HapticFeedback.selectionClick();
    setState(() => _keyboardOpen = !_keyboardOpen);
    if (!_keyboardOpen) _textFocus.unfocus();
    _scheduleHide();
  }

  void _resetZoom() {
    HapticFeedback.selectionClick();
    setState(() {
      _zoom = 1.0;
      _pan = Offset.zero;
    });
    _scheduleHide();
  }

  void _sendTyped({bool thenEnter = false}) {
    final text = _textCtrl.text;
    if (text.isNotEmpty) _ctrl.typeText(text);
    if (thenEnter) _ctrl.sendKeyCombo('enter');
    _textCtrl.clear();
  }

  void _sendKey(String combo) {
    HapticFeedback.lightImpact();
    _ctrl.sendKeyCombo(combo);
  }

  // ---------------------------------------------------------------------------
  // Geometry: viewport position -> normalized position on the PC display
  // ---------------------------------------------------------------------------

  Rect _imageRect(Size v, ScreenFrame? f) {
    if (f == null || f.width <= 0 || f.height <= 0 || v.isEmpty) return Offset.zero & v;
    final s = math.min(v.width / f.width, v.height / f.height);
    final w = f.width * s;
    final h = f.height * s;
    return Rect.fromLTWH((v.width - w) / 2, (v.height - h) / 2, w, h);
  }

  Offset _clampPan(Offset p, double zoom) {
    final minX = _viewport.width * (1 - zoom);
    final minY = _viewport.height * (1 - zoom);
    return Offset(p.dx.clamp(minX, 0.0), p.dy.clamp(minY, 0.0));
  }

  /// Returns null when there is no frame yet, or (unless [clampToImage]) when
  /// the point lies in the black letterbox around the picture.
  Offset? _normalize(Offset local, {bool clampToImage = false}) {
    final frame = _ctrl.screenFrame.value;
    if (frame == null || _viewport.isEmpty) return null;
    final pan = _clampPan(_pan, _zoom);
    final content = (local - pan) / _zoom;
    final r = _imageRect(_viewport, frame);
    if (r.width <= 0 || r.height <= 0) return null;
    final nx = (content.dx - r.left) / r.width;
    final ny = (content.dy - r.top) / r.height;
    if (!clampToImage && (nx < -0.02 || nx > 1.02 || ny < -0.02 || ny > 1.02)) return null;
    return Offset(nx.clamp(0.0, 1.0), ny.clamp(0.0, 1.0));
  }

  void _showTouch(Offset local, {bool linger = true}) {
    _touchFadeTimer?.cancel();
    _touchPoint.value = local;
    if (linger) {
      _touchFadeTimer = Timer(const Duration(milliseconds: 380), () => _touchPoint.value = null);
    }
  }

  // ---------------------------------------------------------------------------
  // Gestures
  // ---------------------------------------------------------------------------

  void _onPointerDown(PointerDownEvent e) {
    _pointersDown++;
    if (_pointersDown >= 2) _hadMultiTouch = true;
  }

  void _onPointerUp(PointerEvent e) {
    _pointersDown = math.max(0, _pointersDown - 1);
    if (_pointersDown == 0) _hadMultiTouch = false;
  }

  void _onTapUp(TapUpDetails d) {
    final n = _normalize(d.localPosition);
    if (n == null) return;
    HapticFeedback.selectionClick();
    _showTouch(d.localPosition);
    _ctrl.sendPointerAbs(n.dx, n.dy, 'click');
  }

  void _onDoubleTapDown(TapDownDetails d) => _doubleTapPos = d.localPosition;

  void _onDoubleTap() {
    final pos = _doubleTapPos;
    if (pos == null) return;
    final n = _normalize(pos);
    if (n == null) return;
    HapticFeedback.lightImpact();
    _showTouch(pos);
    _ctrl.sendPointerAbs(n.dx, n.dy, 'double');
  }

  void _onLongPressStart(LongPressStartDetails d) {
    final n = _normalize(d.localPosition);
    if (n == null) return;
    HapticFeedback.mediumImpact();
    _showTouch(d.localPosition);
    _ctrl.sendPointerAbs(n.dx, n.dy, 'right');
  }

  void _onScaleStart(ScaleStartDetails d) {
    _twoFingerTravel = Offset.zero;
    _scrollAccX = 0;
    _scrollAccY = 0;
    _baseScale = 1.0;
    if (d.pointerCount >= 2) {
      _mode = _TouchMode.pendingTwo;
      return;
    }
    // A finger left over from a pinch/scroll must not turn into a mouse drag.
    if (_hadMultiTouch) {
      _mode = _TouchMode.none;
      return;
    }
    final n = _normalize(d.localFocalPoint, clampToImage: true);
    if (n == null) {
      _mode = _TouchMode.none;
      return;
    }
    _mode = _TouchMode.drag;
    _dragNorm = n;
    _showTouch(d.localFocalPoint, linger: false);
    _ctrl.sendPointerAbs(n.dx, n.dy, 'move');
    _ctrl.sendPointerAbs(n.dx, n.dy, 'down');
  }

  void _onScaleUpdate(ScaleUpdateDetails d) {
    if (d.pointerCount >= 2 && _mode == _TouchMode.drag) {
      _endDrag();
      _mode = _TouchMode.pendingTwo;
      _twoFingerTravel = Offset.zero;
      _baseScale = d.scale;
    }

    if (_mode == _TouchMode.drag) {
      final n = _normalize(d.localFocalPoint, clampToImage: true);
      if (n == null) return;
      _dragNorm = n;
      _touchPoint.value = d.localFocalPoint;
      _ctrl.sendPointerAbs(n.dx, n.dy, 'move');
    } else if (_mode == _TouchMode.pendingTwo) {
      if (d.pointerCount < 2) return;
      _twoFingerTravel += d.focalPointDelta;
      final drift = (d.scale / _baseScale - 1).abs();
      if (drift > 0.08) {
        _mode = _TouchMode.zoom;
        _zoomAtLock = _zoom;
        _panAtLock = _clampPan(_pan, _zoom);
        _focalAtLock = d.localFocalPoint;
        _baseScale = d.scale;
      } else if (_twoFingerTravel.distance > 14) {
        _mode = _TouchMode.scroll;
      }
    } else if (_mode == _TouchMode.zoom) {
      if (d.pointerCount < 2) return;
      final zoom = (_zoomAtLock * d.scale / _baseScale).clamp(1.0, _maxZoom);
      final anchor = (_focalAtLock - _panAtLock) / _zoomAtLock;
      setState(() {
        _zoom = zoom;
        _pan = _clampPan(d.localFocalPoint - anchor * zoom, zoom);
      });
    } else if (_mode == _TouchMode.scroll) {
      if (d.pointerCount < 2) return;
      // Natural scrolling: content follows the fingers (Windows wheel: +Y = up, +X = right).
      _scrollAccY += d.focalPointDelta.dy * _scrollGain;
      _scrollAccX -= d.focalPointDelta.dx * _scrollGain;
      final dy = _scrollAccY.truncate();
      final dx = _scrollAccX.truncate();
      if (dy != 0 || dx != 0) {
        _scrollAccY -= dy;
        _scrollAccX -= dx;
        _ctrl.scrollMouse(dy, deltaX: dx);
      }
    }
  }

  void _onScaleEnd(ScaleEndDetails d) {
    if (_mode == _TouchMode.drag) _endDrag();
    _mode = _TouchMode.none;
  }

  void _endDrag() {
    final n = _dragNorm;
    if (n != null) _ctrl.sendPointerAbs(n.dx, n.dy, 'up');
    _dragNorm = null;
    _touchFadeTimer?.cancel();
    _touchPoint.value = null;
  }

  // ---------------------------------------------------------------------------
  // Build
  // ---------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final connected = context.select<RemoteController, bool>((c) => c.isConnected);

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          Positioned.fill(
            child: LayoutBuilder(
              builder: (context, box) {
                _viewport = box.biggest;
                final pan = _clampPan(_pan, _zoom);
                return Listener(
                  onPointerDown: _onPointerDown,
                  onPointerUp: _onPointerUp,
                  onPointerCancel: _onPointerUp,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTapUp: _onTapUp,
                    onDoubleTapDown: _onDoubleTapDown,
                    onDoubleTap: _onDoubleTap,
                    onLongPressStart: _onLongPressStart,
                    onScaleStart: _onScaleStart,
                    onScaleUpdate: _onScaleUpdate,
                    onScaleEnd: _onScaleEnd,
                    child: ClipRect(
                      child: Stack(
                        children: [
                          Positioned.fill(
                            child: Transform.translate(
                              offset: pan,
                              child: Transform.scale(
                                scale: _zoom,
                                alignment: Alignment.topLeft,
                                child: _buildCanvas(box.biggest),
                              ),
                            ),
                          ),
                          _buildTouchIndicator(),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
          Positioned.fill(child: IgnorePointer(child: _buildConnectingOverlay(connected))),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 200),
                    child: _toolbarVisible
                        ? _buildToolbar(connected)
                        : _ToolbarHandle(key: const ValueKey('handle'), onTap: _showToolbar),
                  ),
                ),
              ),
            ),
          ),
          if (_keyboardOpen)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: SafeArea(top: false, child: _buildKeyboardPanel()),
            ),
        ],
      ),
    );
  }

  Widget _buildCanvas(Size viewport) {
    return ValueListenableBuilder<ScreenFrame?>(
      valueListenable: _ctrl.screenFrame,
      builder: (context, frame, _) {
        if (frame == null) return const SizedBox.expand();
        final rect = _imageRect(viewport, frame);
        final stale = frame.receivedAt.isBefore(_openedAt);
        final cx = frame.cursorX;
        final cy = frame.cursorY;
        final dot = 11 / _zoom;
        final image = Image.memory(
          frame.bytes,
          gaplessPlayback: true,
          fit: BoxFit.contain,
          filterQuality: FilterQuality.medium,
        );
        return Stack(
          children: [
            Positioned.fromRect(
              rect: rect,
              child: stale ? Opacity(opacity: 0.35, child: image) : image,
            ),
            if (!stale && cx != null && cy != null)
              Positioned(
                left: rect.left + cx.clamp(0.0, 1.0) * rect.width - dot / 2,
                top: rect.top + cy.clamp(0.0, 1.0) * rect.height - dot / 2,
                width: dot,
                height: dot,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: NexoColors.accent,
                    border: Border.all(color: Colors.white, width: 1.6 / _zoom),
                    boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 4)],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _buildTouchIndicator() {
    return ValueListenableBuilder<Offset?>(
      valueListenable: _touchPoint,
      builder: (context, p, _) {
        if (p == null) return const SizedBox.shrink();
        return Positioned(
          left: p.dx - 18,
          top: p.dy - 18,
          width: 36,
          height: 36,
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white.withValues(alpha: 0.10),
                border: Border.all(color: Colors.white.withValues(alpha: 0.55), width: 1.5),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildConnectingOverlay(bool connected) {
    return ValueListenableBuilder<ScreenFrame?>(
      valueListenable: _ctrl.screenFrame,
      builder: (context, frame, _) {
        final fresh = frame != null && !frame.receivedAt.isBefore(_openedAt);
        if (fresh && connected) return const SizedBox.shrink();
        return Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                BubobFace(mood: connected ? BubobMood.curious : BubobMood.sleepy, width: 64),
                const SizedBox(height: 18),
                Text(
                  connected ? 'Connecting to your screen…' : 'Your PC is out of reach',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: NexoColors.textPrimary, fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Text(
                  connected
                      ? 'Hang on, Bubob is asking your PC for a live picture.'
                      : 'Bubob will reconnect on its own as soon as your PC is back.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: NexoColors.textSecondary, fontSize: 13, height: 1.4),
                ),
                const SizedBox(height: 18),
                const Text(
                  'Tap to click · hold to right-click · drag to move things\nTwo fingers to scroll · pinch to zoom',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: NexoColors.textMuted, fontSize: 12, height: 1.5),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildToolbar(bool connected) {
    return Listener(
      key: const ValueKey('toolbar'),
      onPointerDown: (_) => _scheduleHide(),
      child: Container(
        height: 44,
        padding: const EdgeInsets.symmetric(horizontal: 4),
        decoration: BoxDecoration(
          color: NexoColors.dock,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: NexoColors.border),
          boxShadow: const [BoxShadow(color: Color(0x99000000), blurRadius: 18, offset: Offset(0, 6))],
        ),
        child: Material(
          type: MaterialType.transparency,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _BarIconButton(
                icon: Icons.arrow_back_rounded,
                tooltip: 'Back',
                onTap: () => Navigator.of(context).maybePop(),
              ),
              _BarTextButton(
                icon: Icons.tune_rounded,
                label: _quality.label,
                onTap: _cycleQuality,
              ),
              _BarIconButton(
                icon: Icons.keyboard_rounded,
                tooltip: 'Keyboard',
                active: _keyboardOpen,
                onTap: _toggleKeyboard,
              ),
              if (_zoom > 1.01)
                _BarIconButton(
                  icon: Icons.zoom_out_map_rounded,
                  tooltip: 'Fit screen',
                  onTap: _resetZoom,
                ),
              const SizedBox(width: 6),
              ValueListenableBuilder<ScreenFrame?>(
                valueListenable: _ctrl.screenFrame,
                builder: (context, frame, _) {
                  final s = _stats;
                  final live = connected && s.fps > 0;
                  return Padding(
                    padding: const EdgeInsets.only(right: 10),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 6,
                          height: 6,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: live ? NexoColors.success : NexoColors.textMuted,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          !connected
                              ? 'offline'
                              : live
                                  ? '${s.fps} fps · ${s.gapMs} ms'
                                  : 'waiting',
                          style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textSecondary),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildKeyboardPanel() {
    return Container(
      margin: const EdgeInsets.fromLTRB(10, 0, 10, 10),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: NexoColors.dock,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: NexoColors.border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _textCtrl,
                  focusNode: _textFocus,
                  autofocus: true,
                  textInputAction: TextInputAction.send,
                  style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14),
                  // Keep the keyboard open after sending.
                  onEditingComplete: () {},
                  onSubmitted: (_) => _sendTyped(thenEnter: true),
                  decoration: InputDecoration(
                    hintText: 'Type on your PC…',
                    hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 13),
                    filled: true,
                    fillColor: NexoColors.bg,
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: const BorderSide(color: NexoColors.border),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: const BorderSide(color: NexoColors.border),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: const BorderSide(color: NexoColors.accent),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                height: 42,
                child: FilledButton(
                  onPressed: () {
                    HapticFeedback.lightImpact();
                    _sendTyped();
                  },
                  style: FilledButton.styleFrom(
                    backgroundColor: NexoColors.textPrimary,
                    foregroundColor: NexoColors.bg,
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Send', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (final key in const [
                ('Enter', 'enter'),
                ('Backspace', 'backspace'),
                ('Esc', 'esc'),
                ('Tab', 'tab'),
              ]) ...[
                Expanded(child: _KeyChip(label: key.$1, onTap: () => _sendKey(key.$2))),
                if (key.$2 != 'tab') const SizedBox(width: 6),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ToolbarHandle extends StatelessWidget {
  final VoidCallback onTap;

  const _ToolbarHandle({super.key, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        width: 56,
        height: 22,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: NexoColors.dock.withValues(alpha: 0.7),
          borderRadius: BorderRadius.circular(11),
          border: Border.all(color: NexoColors.borderSubtle),
        ),
        child: const Icon(Icons.expand_more_rounded, size: 18, color: NexoColors.textSecondary),
      ),
    );
  }
}

class _BarIconButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final bool active;

  const _BarIconButton({
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.active = false,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkResponse(
        onTap: onTap,
        radius: 20,
        child: SizedBox(
          width: 40,
          height: 40,
          child: Icon(icon, size: 20, color: active ? NexoColors.accent : NexoColors.textPrimary),
        ),
      ),
    );
  }
}

class _BarTextButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _BarTextButton({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 16, color: NexoColors.textSecondary),
              const SizedBox(width: 6),
              Text(
                label,
                style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KeyChip extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _KeyChip({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          height: 38,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: NexoColors.border),
          ),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.fade,
            softWrap: false,
            style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600),
          ),
        ),
      ),
    );
  }
}
