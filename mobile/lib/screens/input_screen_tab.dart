import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/brief_recorder_view.dart';
import 'remote_screen_page.dart';

enum _DeckMode { trackpad, keyboard, mic, brief, screen }

/// Bubob Deck: unified Trackpad + Full Wireless Keyboard + Live Phone-to-PC Mic Talk.
/// Trackpad mode remains 100% non-scrollable so dragging never scrolls a parent view.
class InputScreenTab extends StatefulWidget {
  const InputScreenTab({super.key});

  @override
  State<InputScreenTab> createState() => _InputScreenTabState();
}

class _InputScreenTabState extends State<InputScreenTab> {
  _DeckMode _mode = _DeckMode.trackpad;
  static const _speeds = [1.0, 1.5, 2.0, 2.8];
  int _speedIdx = 1;
  bool _touchActive = false;

  // Keyboard state
  final TextEditingController _kbCtrl = TextEditingController();
  bool _liveType = true;
  String _prevLiveText = '';
  bool _modCtrl = false;
  bool _modAlt = false;
  bool _modShift = false;
  bool _modWin = false;
  bool _showFnPad = false;
  bool _symbolLayer = false;

  // Mic Talk state
  bool _handsFree = false;
  String _speechLocale = 'id-ID';
  String? _voiceResultText;

  double get _sensitivity => _speeds[_speedIdx];

  @override
  void dispose() {
    _kbCtrl.dispose();
    super.dispose();
  }

  void _cycleSpeed() {
    HapticFeedback.selectionClick();
    setState(() => _speedIdx = (_speedIdx + 1) % _speeds.length);
  }

  void _sendSoftKey(RemoteController ctrl, String keyToken, {String? plainChar}) {
    HapticFeedback.lightImpact();
    final mods = <String>[
      if (_modCtrl) 'ctrl',
      if (_modAlt) 'alt',
      if (_modShift) 'shift',
      if (_modWin) 'win',
    ];
    if (mods.isNotEmpty) {
      ctrl.sendKeyCombo('${mods.join('+')}+$keyToken');
      setState(() {
        _modCtrl = false;
        _modAlt = false;
        _modShift = false;
        _modWin = false;
      });
      return;
    }
    if (plainChar != null) {
      ctrl.typeText(plainChar);
    } else {
      ctrl.sendKeyCombo(keyToken);
    }
  }

  void _handleLiveTextChanged(RemoteController ctrl, String next) {
    if (!_liveType) return;
    // Longest-common-prefix diff handles normal typing, backspaces, AND Gboard autocorrect/swipe replacements
    int lcp = 0;
    final minLen = _prevLiveText.length < next.length ? _prevLiveText.length : next.length;
    while (lcp < minLen && _prevLiveText.codeUnitAt(lcp) == next.codeUnitAt(lcp)) {
      lcp++;
    }
    final toDelete = _prevLiveText.length - lcp;
    for (int i = 0; i < toDelete; i++) {
      ctrl.sendKeyCombo('backspace');
    }
    final toInsert = next.substring(lcp);
    if (toInsert.isNotEmpty) {
      ctrl.typeText(toInsert);
    }
    _prevLiveText = next;
  }

  void _openClipboardSheet(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Clipboard sync', style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
            const SizedBox(height: 4),
            const Text('Transfer text directly between your phone and Windows clipboard.',
                style: TextStyle(color: NexoColors.textSecondary, fontSize: 12)),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _HardwareButton(
                    icon: Icons.north_east_rounded,
                    label: 'Phone to PC',
                    onTap: () async {
                      final clip = await Clipboard.getData('text/plain');
                      final text = clip?.text ?? '';
                      if (text.isEmpty) return;
                      await ctrl.pushClipboardToPc(text);
                      if (ctx.mounted) Navigator.pop(ctx);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Sent phone clipboard to PC')),
                        );
                      }
                    },
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _HardwareButton(
                    icon: Icons.south_west_rounded,
                    label: 'PC to Phone',
                    onTap: () async {
                      final pcText = await ctrl.pullClipboardFromPc();
                      await Clipboard.setData(ClipboardData(text: pcText));
                      if (ctx.mounted) Navigator.pop(ctx);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(pcText.isEmpty
                                ? 'PC clipboard is empty'
                                : 'Copied: ${pcText.length > 36 ? '${pcText.substring(0, 36)}...' : pcText}'),
                          ),
                        );
                      }
                    },
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  void _openScreenshotModal(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    ctrl.fetchScreenshot();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: NexoColors.bg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (_) => Consumer<RemoteController>(
        builder: (ctx, c, _) => SizedBox(
          height: MediaQuery.of(ctx).size.height * 0.72,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 12, 10),
                child: Row(
                  children: [
                    const Text('Screen preview', style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
                    const Spacer(),
                    TextButton.icon(
                      onPressed: c.loadingScreenshot ? null : () => c.fetchScreenshot(),
                      icon: const Icon(Icons.refresh_rounded, size: 16, color: NexoColors.textPrimary),
                      label: Text(
                        c.loadingScreenshot ? 'Capturing...' : 'Refresh',
                        style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12),
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => Navigator.pop(ctx),
                      icon: const Icon(Icons.close, size: 18, color: NexoColors.textSecondary),
                    ),
                  ],
                ),
              ),
              const Divider(color: NexoColors.borderSubtle, height: 1),
              Expanded(
                child: c.lastScreenshot == null
                    ? Center(
                        child: Text(
                          c.loadingScreenshot ? 'Capturing desktop...' : 'No capture yet',
                          style: const TextStyle(color: NexoColors.textMuted, fontSize: 13),
                        ),
                      )
                    : InteractiveViewer(
                        maxScale: 5.0,
                        child: Center(child: Image.memory(c.lastScreenshot!, fit: BoxFit.contain)),
                      ),
              ),
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 10),
                child: Text('Pinch to zoom', style: TextStyle(color: NexoColors.textMuted, fontSize: 11)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      child: Column(
        children: [
          // Top 4-way Optical Smoked Glass Mode Selector: Pad | Keys | Mic | Brief
          BubobGlassSurface(
            radius: 12,
            padding: const EdgeInsets.all(3),
            child: Row(
              children: [
                _ModeSegBtn(
                  icon: Icons.touch_app_rounded,
                  label: 'Pad',
                  selected: _mode == _DeckMode.trackpad,
                  onTap: () => setState(() => _mode = _DeckMode.trackpad),
                ),
                _ModeSegBtn(
                  icon: Icons.keyboard_rounded,
                  label: 'Keys',
                  selected: _mode == _DeckMode.keyboard,
                  onTap: () => setState(() => _mode = _DeckMode.keyboard),
                ),
                _ModeSegBtn(
                  icon: ctrl.liveTalkActive ? Icons.mic_rounded : Icons.mic_none_rounded,
                  label: ctrl.liveTalkActive ? 'Live' : 'Mic',
                  selected: _mode == _DeckMode.mic,
                  liveDot: ctrl.liveTalkActive,
                  onTap: () => setState(() => _mode = _DeckMode.mic),
                ),
                _ModeSegBtn(
                  icon: Icons.assignment_outlined,
                  label: 'Brief',
                  selected: _mode == _DeckMode.brief,
                  liveDot: ctrl.meetingRecording,
                  onTap: () => setState(() => _mode = _DeckMode.brief),
                ),
                _ModeSegBtn(
                  icon: Icons.cast_rounded,
                  label: 'Screen',
                  selected: _mode == _DeckMode.screen,
                  onTap: () => setState(() => _mode = _DeckMode.screen),
                ),
              ],
            ),
          ),

          const SizedBox(height: 10),

          if (_mode == _DeckMode.trackpad) Expanded(child: _buildTrackpadView(context, ctrl)),
          if (_mode == _DeckMode.keyboard) Expanded(child: _buildKeyboardView(context, ctrl)),
          if (_mode == _DeckMode.mic) Expanded(child: _buildMicTalkView(context, ctrl)),
          if (_mode == _DeckMode.brief) const Expanded(child: BriefRecorderView()),
          if (_mode == _DeckMode.screen) Expanded(child: _buildScreenView(context, ctrl)),
        ],
      ),
    );
  }

  // =========================================================================
  // VIEW 1: PRECISION TRACKPAD (100% NON-SCROLLABLE)
  // =========================================================================
  Widget _buildTrackpadView(BuildContext context, RemoteController ctrl) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _RailChip(
                icon: Icons.content_paste_rounded,
                label: 'Clip',
                onTap: () => _openClipboardSheet(context),
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: _RailChip(
                icon: Icons.screenshot_monitor_rounded,
                label: 'Peek',
                onTap: () => _openScreenshotModal(context),
              ),
            ),
            const SizedBox(width: 6),
            _RailChip(
              icon: Icons.speed_rounded,
              label: '${_sensitivity.toStringAsFixed(1)}x',
              accentValue: true,
              onTap: _cycleSpeed,
            ),
          ],
        ),
        const SizedBox(height: 10),
        Expanded(
          child: Row(
            children: [
              Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    ctrl.clickMouse('left');
                  },
                  onDoubleTap: () {
                    HapticFeedback.lightImpact();
                    ctrl.clickMouse('left', action: 'double');
                  },
                  onLongPress: () {
                    HapticFeedback.mediumImpact();
                    ctrl.clickMouse('right');
                  },
                  onPanStart: (_) => setState(() => _touchActive = true),
                  onPanEnd: (_) => setState(() => _touchActive = false),
                  onPanCancel: () => setState(() => _touchActive = false),
                  onPanUpdate: (details) {
                    ctrl.moveMouse(
                      details.delta.dx * _sensitivity,
                      details.delta.dy * _sensitivity,
                    );
                  },
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 140),
                    decoration: BoxDecoration(
                      color: _touchActive ? NexoColors.surfaceRaised : NexoColors.surfaceGlass,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _touchActive ? NexoColors.accentBorder : NexoColors.border,
                      ),
                    ),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(13),
                      child: CustomPaint(
                        painter: _DotMatrixPainter(active: _touchActive),
                        child: const Align(
                          alignment: Alignment.bottomLeft,
                          child: Padding(
                            padding: EdgeInsets.all(14),
                            child: Text(
                              'tap click · 2× double · hold right',
                              style: TextStyle(
                                fontSize: 10.5,
                                color: NexoColors.textMuted,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 44,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onVerticalDragUpdate: (d) {
                    ctrl.scrollMouse((-d.delta.dy * 12).round());
                  },
                  child: Container(
                    decoration: bubobGlassBox(radius: 14),
                    child: CustomPaint(
                      painter: _ScrollTicksPainter(),
                      child: const Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Padding(
                            padding: EdgeInsets.only(top: 12),
                            child: Icon(Icons.keyboard_arrow_up_rounded, size: 16, color: NexoColors.textMuted),
                          ),
                          Padding(
                            padding: EdgeInsets.only(bottom: 12),
                            child: Icon(Icons.keyboard_arrow_down_rounded, size: 16, color: NexoColors.textMuted),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          height: 52,
          child: Row(
            children: [
              Expanded(
                child: _MousePlate(
                  label: 'Left',
                  onTap: () {
                    HapticFeedback.lightImpact();
                    ctrl.clickMouse('left');
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _MousePlate(
                  label: 'Right',
                  onTap: () {
                    HapticFeedback.lightImpact();
                    ctrl.clickMouse('right');
                  },
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  // =========================================================================
  // VIEW 2: FULL WIRELESS DESKTOP KEYBOARD + PRESENTATION / MOVIE DECK
  // =========================================================================
  Widget _buildKeyboardView(BuildContext context, RemoteController ctrl) {
    final row1 = _symbolLayer
        ? const ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
        : const ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
    final row2 = _symbolLayer
        ? const ['-', '/', ':', ';', '(', ')', '@', '&', '"']
        : const ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
    final row3 = _symbolLayer
        ? const ['.', ',', '?', '!', '_', '=', '+']
        : const ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

    return ListView(
      padding: EdgeInsets.zero,
      children: [
        // Direct Text Input + Live Keystroke Switch
        Container(
          padding: const EdgeInsets.all(10),
          decoration: bubobGlassBox(radius: 14),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _kbCtrl,
                      style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13.5),
                      onChanged: (val) => _handleLiveTextChanged(ctrl, val),
                      onSubmitted: (val) {
                        if (!_liveType && val.isNotEmpty) {
                          ctrl.typeText(val);
                        }
                        ctrl.sendKeyCombo('enter');
                        _kbCtrl.clear();
                        _prevLiveText = '';
                      },
                      decoration: InputDecoration(
                        hintText: _liveType ? 'Live typing to Windows...' : 'Compose text then Send...',
                        hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12.5),
                        filled: true,
                        fillColor: NexoColors.bg,
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(9),
                          borderSide: const BorderSide(color: NexoColors.border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(9),
                          borderSide: const BorderSide(color: NexoColors.border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(9),
                          borderSide: const BorderSide(color: NexoColors.accent),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  SizedBox(
                    height: 40,
                    child: FilledButton(
                      onPressed: () {
                        if (!_liveType && _kbCtrl.text.isNotEmpty) {
                          ctrl.typeText(_kbCtrl.text);
                        } else {
                          ctrl.sendKeyCombo('enter');
                        }
                        _kbCtrl.clear();
                        _prevLiveText = '';
                      },
                      style: FilledButton.styleFrom(
                        backgroundColor: NexoColors.textPrimary,
                        foregroundColor: NexoColors.bg,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      child: Text(_liveType ? '↵' : 'Send', style: const TextStyle(fontWeight: FontWeight.w600)),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  GestureDetector(
                    onTap: () => setState(() {
                      _liveType = !_liveType;
                      _prevLiveText = _kbCtrl.text;
                    }),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: _liveType ? NexoColors.accentMuted : NexoColors.surfaceRaised,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: _liveType ? NexoColors.accentBorder : NexoColors.border),
                      ),
                      child: Text(
                        _liveType ? 'Live keystrokes on' : 'Batch send mode',
                        style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textPrimary),
                      ),
                    ),
                  ),
                  const Spacer(),
                  GestureDetector(
                    onTap: () => setState(() => _showFnPad = !_showFnPad),
                    child: Text(
                      _showFnPad ? 'Hide F1-F12' : 'Show F1-F12',
                      style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.accent),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),

        const SizedBox(height: 10),

        // Latching Modifiers Row (Ctrl, Alt, Shift, Win)
        Row(
          children: [
            _ModToggleKey(label: 'Ctrl', active: _modCtrl, onTap: () => setState(() => _modCtrl = !_modCtrl)),
            const SizedBox(width: 6),
            _ModToggleKey(label: 'Alt', active: _modAlt, onTap: () => setState(() => _modAlt = !_modAlt)),
            const SizedBox(width: 6),
            _ModToggleKey(label: 'Shift', active: _modShift, onTap: () => setState(() => _modShift = !_modShift)),
            const SizedBox(width: 6),
            _ModToggleKey(label: 'Win', active: _modWin, onTap: () => setState(() => _modWin = !_modWin)),
            const SizedBox(width: 6),
            Expanded(
              child: _KeycapCompact(label: 'Esc', onTap: () => _sendSoftKey(ctrl, 'esc')),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: _KeycapCompact(label: 'Tab', onTap: () => _sendSoftKey(ctrl, 'tab')),
            ),
          ],
        ),

        if (_showFnPad) ...[
          const SizedBox(height: 8),
          Wrap(
            spacing: 5,
            runSpacing: 5,
            children: [
              for (int i = 1; i <= 12; i++)
                _KeycapButton(
                  label: 'F$i',
                  onTap: () => _sendSoftKey(ctrl, 'f$i'),
                ),
              for (final nav in const [
                ('Home', 'home'),
                ('End', 'end'),
                ('PgUp', 'pgup'),
                ('PgDn', 'pgdn'),
                ('Del', 'del'),
                ('PrtSc', 'prtsc'),
              ])
                _KeycapButton(
                  label: nav.$1,
                  onTap: () => _sendSoftKey(ctrl, nav.$2),
                ),
            ],
          ),
        ],

        const SizedBox(height: 8),

        // Compact Built-in Soft QWERTY Pad (works even when Android keyboard is closed!)
        Container(
          padding: const EdgeInsets.all(6),
          decoration: bubobGlassBox(radius: 14),
          child: Column(
            children: [
              Row(
                children: row1
                    .map((k) => Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 3),
                            child: _SoftLetterKey(
                              label: _modShift ? k.toUpperCase() : k,
                              onTap: () => _sendSoftKey(ctrl, k, plainChar: _modShift ? k.toUpperCase() : k),
                            ),
                          ),
                        ))
                    .toList(),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Row(
                  children: row2
                      .map((k) => Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 3),
                              child: _SoftLetterKey(
                                label: _modShift ? k.toUpperCase() : k,
                                onTap: () => _sendSoftKey(ctrl, k, plainChar: _modShift ? k.toUpperCase() : k),
                              ),
                            ),
                          ))
                      .toList(),
                ),
              ),
              Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: Padding(
                      padding: const EdgeInsets.all(2),
                      child: _SoftLetterKey(
                        label: '⌫',
                        onTap: () => _sendSoftKey(ctrl, 'backspace'),
                      ),
                    ),
                  ),
                  ...row3.map((k) => Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 3),
                          child: _SoftLetterKey(
                            label: _modShift ? k.toUpperCase() : k,
                            onTap: () => _sendSoftKey(ctrl, k, plainChar: _modShift ? k.toUpperCase() : k),
                          ),
                        ),
                      )),
                  Expanded(
                    flex: 2,
                    child: Padding(
                      padding: const EdgeInsets.all(2),
                      child: _SoftLetterKey(
                        label: '↵',
                        accent: true,
                        onTap: () => _sendSoftKey(ctrl, 'enter'),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  _SoftLetterKey(
                    label: _symbolLayer ? 'ABC' : '123',
                    width: 44,
                    onTap: () => setState(() => _symbolLayer = !_symbolLayer),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    flex: 4,
                    child: _SoftLetterKey(
                      label: 'Space',
                      onTap: () => _sendSoftKey(ctrl, 'space', plainChar: ' '),
                    ),
                  ),
                  const SizedBox(width: 6),
                  _SoftLetterKey(label: '←', width: 34, onTap: () => _sendSoftKey(ctrl, 'left')),
                  const SizedBox(width: 4),
                  _SoftLetterKey(label: '↑', width: 34, onTap: () => _sendSoftKey(ctrl, 'up')),
                  const SizedBox(width: 4),
                  _SoftLetterKey(label: '↓', width: 34, onTap: () => _sendSoftKey(ctrl, 'down')),
                  const SizedBox(width: 4),
                  _SoftLetterKey(label: '→', width: 34, onTap: () => _sendSoftKey(ctrl, 'right')),
                ],
              ),
            ],
          ),
        ),

        const SizedBox(height: 10),

        // Quick Combos + Presentation & Movie Deck
        const Text('Shortcuts · Presentation · Movie', style: NexoText.sectionLabel),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final item in const [
              ('Ctrl+C', 'ctrl+c'),
              ('Ctrl+V', 'ctrl+v'),
              ('Ctrl+Z', 'ctrl+z'),
              ('Ctrl+S', 'ctrl+s'),
              ('Alt+Tab', 'alt+tab'),
              ('Win+D', 'win+d'),
              ('Mic Mute', 'ctrl+alt+m'),
              ('Snip', 'win+shift+s'),
              ('Present F5', 'f5'),
              ('Full F11', 'f11'),
              ('Movie Full', 'f'),
              ('Mute M', 'm'),
            ])
              _KeycapButton(
                label: item.$1,
                onTap: () {
                  HapticFeedback.lightImpact();
                  ctrl.sendKeyCombo(item.$2);
                },
              ),
          ],
        ),
        const SizedBox(height: 16),
      ],
    );
  }

  // =========================================================================
  // VIEW 3: LIVE PHONE-TO-PC MICROPHONE TALK & VOICE COMMANDS
  // =========================================================================
  Widget _buildMicTalkView(BuildContext context, RemoteController ctrl) {
    final devices = ctrl.snapshot.waveOutDevices;
    final isLive = ctrl.liveTalkActive;
    final ringScale = 1.0 + (ctrl.liveTalkLevel * 0.28);

    return ListView(
      padding: EdgeInsets.zero,
      children: [
        // Live Voice Intercom Card (Stream Phone Mic -> Windows Speakers / Virtual Mic!)
        Container(
          padding: const EdgeInsets.all(16),
          decoration: bubobGlassBox(
            radius: 16,
            borderColor: isLive ? NexoColors.dangerBorder : NexoColors.border,
          ),
          child: Column(
            children: [
              Row(
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isLive ? NexoColors.danger : NexoColors.textMuted,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      isLive ? 'Streaming live audio to PC' : 'Live phone mic to desktop',
                      style: const TextStyle(
                        color: NexoColors.textPrimary,
                        fontWeight: FontWeight.w600,
                        fontSize: 13.5,
                      ),
                    ),
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('Hands-free', style: TextStyle(fontSize: 11, color: NexoColors.textSecondary)),
                      const SizedBox(width: 6),
                      SizedBox(
                        height: 26,
                        child: Switch(
                          value: _handsFree,
                          activeThumbColor: NexoColors.accent,
                          onChanged: (v) async {
                            setState(() => _handsFree = v);
                            if (!v && ctrl.liveTalkActive) {
                              await ctrl.stopLiveTalk();
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                ],
              ),

              const SizedBox(height: 22),

              // Big Tactile Talk Button (Hold-to-Talk or Tap Toggle when Hands-Free)
              GestureDetector(
                onTap: _handsFree
                    ? () async {
                        HapticFeedback.mediumImpact();
                        try {
                          if (ctrl.liveTalkActive) {
                            await ctrl.stopLiveTalk();
                          } else {
                            await ctrl.startLiveTalk(speakerName: 'Phone Mic');
                          }
                        } catch (e) {
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                            );
                          }
                        }
                      }
                    : null,
                onLongPressStart: !_handsFree
                    ? (_) async {
                        HapticFeedback.mediumImpact();
                        try {
                          await ctrl.startLiveTalk(speakerName: 'Phone Mic');
                        } catch (e) {
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                            );
                          }
                        }
                      }
                    : null,
                onLongPressEnd: !_handsFree ? (_) => ctrl.stopLiveTalk() : null,
                onLongPressCancel: !_handsFree ? () => ctrl.stopLiveTalk() : null,
                child: AnimatedScale(
                  duration: const Duration(milliseconds: 80),
                  scale: isLive ? ringScale : 1.0,
                  child: Container(
                    width: 118,
                    height: 118,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isLive ? NexoColors.dangerMuted : NexoColors.surfaceRaised,
                      border: Border.all(
                        width: isLive ? 2.0 : 1.2,
                        color: isLive ? NexoColors.danger : NexoColors.border,
                      ),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          isLive ? Icons.mic_rounded : Icons.mic_none_rounded,
                          size: 38,
                          color: isLive ? NexoColors.danger : NexoColors.textPrimary,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          isLive
                              ? (_handsFree ? 'Tap to stop' : 'Speaking...')
                              : (_handsFree ? 'Tap to talk' : 'Hold to talk'),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                            color: isLive ? NexoColors.danger : NexoColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

              const SizedBox(height: 18),

              // Live Audio Level Meter Bar
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  minHeight: 5,
                  value: isLive ? ctrl.liveTalkLevel.clamp(0.05, 1.0) : 0,
                  backgroundColor: NexoColors.surfaceRaised,
                  valueColor: AlwaysStoppedAnimation(isLive ? NexoColors.danger : NexoColors.accent),
                ),
              ),

              const SizedBox(height: 14),

              // Gain Slider
              Row(
                children: [
                  const Text('Mic gain', style: TextStyle(fontSize: 12, color: NexoColors.textSecondary)),
                  Expanded(
                    child: Slider(
                      value: ctrl.voiceGain,
                      min: 0.4,
                      max: 2.5,
                      activeColor: NexoColors.accent,
                      inactiveColor: NexoColors.border,
                      onChanged: (v) => ctrl.setVoiceGain(v),
                    ),
                  ),
                  Text('${ctrl.voiceGain.toStringAsFixed(1)}x', style: NexoText.mono.copyWith(fontSize: 11)),
                ],
              ),

              // PC Output Device Selector (route phone voice to Speakers, Headset, or Virtual Audio Cable!)
              if (devices.isNotEmpty) ...[
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Text('PC output', style: TextStyle(fontSize: 12, color: NexoColors.textSecondary)),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        initialValue: devices.any((d) => d.index == ctrl.voiceDeviceIndex)
                            ? ctrl.voiceDeviceIndex
                            : devices.first.index,
                        dropdownColor: NexoColors.surfaceRaised,
                        isExpanded: true,
                        style: const TextStyle(fontSize: 12, color: NexoColors.textPrimary),
                        decoration: InputDecoration(
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          filled: true,
                          fillColor: NexoColors.bg,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                            borderSide: const BorderSide(color: NexoColors.border),
                          ),
                        ),
                        items: devices
                            .map((d) => DropdownMenuItem<int>(
                                  value: d.index,
                                  child: Text(d.name, overflow: TextOverflow.ellipsis),
                                ))
                            .toList(),
                        onChanged: (idx) {
                          if (idx != null) ctrl.setVoiceOutputDevice(idx);
                        },
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),

        const SizedBox(height: 12),

        // Voice-to-Desktop Actions (Speech Recognition -> Type / Notch Message / Ask Vision AI)
        Container(
          padding: const EdgeInsets.all(14),
          decoration: bubobGlassBox(radius: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
                Row(
                  children: [
                    const Text('Voice commands to desktop',
                        style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 13)),
                    const Spacer(),
                    if (ctrl.speechListening) ...[
                      GestureDetector(
                        onTap: () => ctrl.cancelSpeechListening(),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          margin: const EdgeInsets.only(right: 6),
                          decoration: BoxDecoration(
                            color: NexoColors.dangerMuted,
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: NexoColors.dangerBorder),
                          ),
                          child: Text('Cancel', style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.danger)),
                        ),
                      ),
                    ],
                    GestureDetector(
                      onTap: () => setState(() => _speechLocale = _speechLocale == 'id-ID' ? 'en-US' : 'id-ID'),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: NexoColors.surfaceRaised,
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: NexoColors.border),
                        ),
                        child: Text(_speechLocale, style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.accent)),
                      ),
                    ),
                  ],
                ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _VoiceActionBtn(
                      icon: Icons.keyboard_voice_rounded,
                      label: 'Speak & Type',
                      busy: ctrl.speechListening,
                      onTap: () => _runVoiceAction(context, ctrl, 'type'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _VoiceActionBtn(
                      icon: Icons.notifications_active_outlined,
                      label: 'Send to Notch',
                      busy: ctrl.speechListening,
                      onTap: () => _runVoiceAction(context, ctrl, 'notify'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _VoiceActionBtn(
                      icon: Icons.visibility_outlined,
                      label: 'Ask Screen',
                      busy: ctrl.speechListening,
                      onTap: () => _runVoiceAction(context, ctrl, 'ask'),
                    ),
                  ),
                ],
              ),
              if (_voiceResultText != null && _voiceResultText!.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: NexoColors.bg,
                    borderRadius: BorderRadius.circular(9),
                    border: Border.all(color: NexoColors.border),
                  ),
                  child: Text(
                    _voiceResultText!,
                    style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12, height: 1.4),
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
      ],
    );
  }

  // =========================================================================
  // VIEW 5: LIVE PC SCREEN (preview card -> full-screen RemoteScreenPage)
  // =========================================================================
  Widget _buildScreenView(BuildContext context, RemoteController ctrl) {
    return ListView(
      padding: EdgeInsets.zero,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: bubobGlassBox(radius: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: AspectRatio(
                  aspectRatio: 16 / 9,
                  child: ColoredBox(
                    color: NexoColors.notch,
                    child: ValueListenableBuilder<ScreenFrame?>(
                      valueListenable: ctrl.screenFrame,
                      builder: (context, frame, _) => frame == null
                          ? const Center(
                              child: Icon(Icons.desktop_windows_outlined, size: 36, color: NexoColors.textMuted),
                            )
                          : Image.memory(frame.bytes, gaplessPlayback: true, fit: BoxFit.contain),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              const Text(
                'See your PC screen live',
                style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 15),
              ),
              const SizedBox(height: 4),
              Text(
                ctrl.isConnected
                    ? 'Watch your desktop right here and use it with your fingers. Turn the phone sideways for a bigger view.'
                    : 'Your PC is offline right now. The live screen opens as soon as Bubob reconnects.',
                style: const TextStyle(color: NexoColors.textSecondary, fontSize: 12.5, height: 1.45),
              ),
              const SizedBox(height: 12),
              const Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  _GestureHint(gesture: 'Tap', meaning: 'click'),
                  _GestureHint(gesture: 'Hold', meaning: 'right-click'),
                  _GestureHint(gesture: 'Drag', meaning: 'move & select'),
                  _GestureHint(gesture: 'Two fingers', meaning: 'scroll'),
                  _GestureHint(gesture: 'Pinch', meaning: 'zoom'),
                ],
              ),
              const SizedBox(height: 16),
              SizedBox(
                height: 50,
                child: FilledButton.icon(
                  onPressed: () {
                    HapticFeedback.mediumImpact();
                    RemoteScreenPage.open(context);
                  },
                  icon: const Icon(Icons.cast_rounded, size: 20),
                  label: const Text('Open live screen', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  style: FilledButton.styleFrom(
                    backgroundColor: NexoColors.textPrimary,
                    foregroundColor: NexoColors.bg,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
      ],
    );
  }

  Future<void> _runVoiceAction(BuildContext context, RemoteController ctrl, String mode) async {
    HapticFeedback.lightImpact();
    try {
      final result = await ctrl.speakAndSendToDesktop(mode: mode, locale: _speechLocale);
      if (mounted && result.isNotEmpty) {
        setState(() => _voiceResultText = result);
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }
}

class _ModeSegBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final bool liveDot;
  final VoidCallback onTap;

  const _ModeSegBtn({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
    this.liveDot = false,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            color: selected ? NexoColors.surfaceRaised : Colors.transparent,
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: selected ? NexoColors.border : Colors.transparent),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 15,
                color: liveDot
                    ? NexoColors.danger
                    : selected
                        ? NexoColors.accent
                        : NexoColors.textSecondary,
              ),
              const SizedBox(width: 4),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.fade,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                    color: liveDot
                        ? NexoColors.danger
                        : selected
                            ? NexoColors.textPrimary
                            : NexoColors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _GestureHint extends StatelessWidget {
  final String gesture;
  final String meaning;

  const _GestureHint({required this.gesture, required this.meaning});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: NexoColors.surfaceRaised,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: NexoColors.border),
      ),
      child: Text.rich(
        TextSpan(
          children: [
            TextSpan(
              text: '$gesture ',
              style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w700),
            ),
            TextSpan(text: meaning, style: const TextStyle(color: NexoColors.textSecondary)),
          ],
        ),
        style: const TextStyle(fontSize: 11.5),
      ),
    );
  }
}

class _ModToggleKey extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _ModToggleKey({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: Container(
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? NexoColors.accentMuted : NexoColors.surface,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: active ? NexoColors.accent : NexoColors.border),
          ),
          child: Text(
            label,
            style: NexoText.mono.copyWith(
              fontSize: 11,
              fontWeight: active ? FontWeight.w600 : FontWeight.w400,
              color: active ? NexoColors.accent : NexoColors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

class _KeycapCompact extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _KeycapCompact({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 36,
        alignment: Alignment.center,
        decoration: bubobGlassBox(radius: 8),
        child: Text(label, style: NexoText.mono.copyWith(fontSize: 11)),
      ),
    );
  }
}

class _SoftLetterKey extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  final bool accent;
  final double? width;

  const _SoftLetterKey({
    required this.label,
    required this.onTap,
    this.accent = false,
    this.width,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: accent ? NexoColors.textPrimary : NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(7),
      child: InkWell(
        borderRadius: BorderRadius.circular(7),
        onTap: onTap,
        child: Container(
          width: width,
          height: 38,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(7),
            border: Border.all(color: accent ? Colors.transparent : NexoColors.border),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
              color: accent ? NexoColors.bg : NexoColors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

class _VoiceActionBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool busy;
  final VoidCallback onTap;

  const _VoiceActionBtn({
    required this.icon,
    required this.label,
    required this.busy,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: busy ? null : onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: NexoColors.border),
          ),
          child: Column(
            children: [
              Icon(icon, size: 18, color: busy ? NexoColors.textMuted : NexoColors.textPrimary),
              const SizedBox(height: 5),
              Text(
                busy ? 'Listening...' : label,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 11, color: NexoColors.textPrimary, fontWeight: FontWeight.w500),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DotMatrixPainter extends CustomPainter {
  final bool active;
  _DotMatrixPainter({required this.active});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = active ? const Color(0x40F97316) : const Color(0x16FFFFFF)
      ..style = PaintingStyle.fill;
    const step = 22.0;
    for (double y = step; y < size.height - 26; y += step) {
      for (double x = step; x < size.width - 10; x += step) {
        canvas.drawCircle(Offset(x, y), 1.0, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _DotMatrixPainter oldDelegate) => oldDelegate.active != active;
}

class _ScrollTicksPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0x28FFFFFF)
      ..strokeWidth = 1.2
      ..strokeCap = StrokeCap.round;
    final centerX = size.width / 2;
    for (double y = 44; y < size.height - 44; y += 14) {
      canvas.drawLine(Offset(centerX - 6, y), Offset(centerX + 6, y), paint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _RailChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool accentValue;
  final VoidCallback onTap;

  const _RailChip({
    required this.icon,
    required this.label,
    required this.onTap,
    this.accentValue = false,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceGlass,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          height: 38,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: NexoColors.border),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 15, color: accentValue ? NexoColors.accent : NexoColors.textSecondary),
              const SizedBox(width: 5),
              Text(
                label,
                style: accentValue
                    ? NexoText.mono.copyWith(fontSize: 12, fontWeight: FontWeight.w600)
                    : const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: NexoColors.textPrimary,
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MousePlate extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _MousePlate({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: NexoColors.border),
          ),
          child: Text(
            label,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: NexoColors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

class _KeycapButton extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _KeycapButton({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: NexoColors.border),
          ),
          child: Text(
            label,
            style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textPrimary),
          ),
        ),
      ),
    );
  }
}

class _HardwareButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _HardwareButton({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: NexoColors.border),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 17, color: NexoColors.textPrimary),
              const SizedBox(width: 6),
              Text(label, style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w500)),
            ],
          ),
        ),
      ),
    );
  }
}
