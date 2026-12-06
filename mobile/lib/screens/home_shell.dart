import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/bubob_face.dart';
import 'controls_tab.dart';
import 'dashboard_tab.dart';
import 'drop_tab.dart';
import 'input_screen_tab.dart';
import 'shortcuts_tab.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;
  BubobMood? _pokeMood;
  Timer? _pokeTimer;
  final List<DateTime> _pokes = [];

  static const _tabs = [
    DashboardTab(),
    ControlsTab(),
    InputScreenTab(),
    DropTab(),
    ShortcutsTab(),
  ];

  static const _nav = [
    (icon: Icons.blur_on_rounded, label: 'Pulse'),
    (icon: Icons.tune_rounded, label: 'Control'),
    (icon: Icons.touch_app_rounded, label: 'Deck'),
    (icon: Icons.swap_vert_rounded, label: 'Drop'),
    (icon: Icons.grid_view_rounded, label: 'Launch'),
  ];

  @override
  void dispose() {
    _pokeTimer?.cancel();
    super.dispose();
  }

  void _poke() {
    HapticFeedback.selectionClick();
    final now = DateTime.now();
    _pokes.removeWhere((t) => now.difference(t).inMilliseconds > 2500);
    _pokes.add(now);
    final n = _pokes.length;
    final BubobMood mood;
    if (n >= 5) {
      _pokes.clear();
      mood = BubobMood.dizzy;
    } else if (n == 3) {
      mood = BubobMood.inLove;
    } else {
      mood = BubobMood.wink;
    }
    _pokeTimer?.cancel();
    setState(() => _pokeMood = mood);
    _pokeTimer = Timer(Duration(milliseconds: mood == BubobMood.dizzy ? 3000 : 1400), () {
      if (mounted) setState(() => _pokeMood = null);
    });
  }

  void _selectTab(int idx) {
    if (_index == idx) return;
    HapticFeedback.selectionClick();
    setState(() => _index = idx);
  }

  void _openRemoteAccessSheet(BuildContext context, RemoteController ctrl) {
    final hostCtrl = TextEditingController();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final prof = ctrl.profile;
          final hosts = prof?.allCandidateHosts ?? const <String>[];
          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Remote access (beda jaringan / 4G / 5G)',
                    style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14.5),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Tambahkan IP Tailscale PC (100.x.y.z) atau URL Cloudflare Tunnel (https://...) agar Bubob otomatis pindah jaringan saat kamu jauh dari Wi-Fi rumah.',
                    style: TextStyle(color: NexoColors.textSecondary, fontSize: 12, height: 1.45),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: hostCtrl,
                          keyboardType: TextInputType.url,
                          style: NexoText.mono.copyWith(fontSize: 13),
                          decoration: InputDecoration(
                            hintText: '100.x.y.z atau https://...',
                            hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12.5),
                            filled: true,
                            fillColor: NexoColors.bg,
                            isDense: true,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: const BorderSide(color: NexoColors.border),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        onPressed: () async {
                          final v = hostCtrl.text.trim();
                          if (v.isEmpty) return;
                          await ctrl.saveRemoteHost(v);
                          hostCtrl.clear();
                          setSheetState(() {});
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: NexoColors.textPrimary,
                          foregroundColor: NexoColors.bg,
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        child: const Text('Simpan', style: TextStyle(fontWeight: FontWeight.w600)),
                      ),
                    ],
                  ),
                  if (hosts.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    const Text('Alamat tersimpan (auto-failover)', style: NexoText.sectionLabel),
                    const SizedBox(height: 6),
                    for (final h in hosts)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          children: [
                            Icon(
                              h == prof?.host ? Icons.check_circle_rounded : Icons.language_rounded,
                              size: 15,
                              color: h == prof?.host ? NexoColors.success : NexoColors.textMuted,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                h,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textPrimary),
                              ),
                            ),
                            if (h != prof?.host)
                              IconButton(
                                visualDensity: VisualDensity.compact,
                                icon: const Icon(Icons.close_rounded, size: 16, color: NexoColors.textMuted),
                                onPressed: () async {
                                  await ctrl.removeFallbackHost(h);
                                  setSheetState(() {});
                                },
                              ),
                          ],
                        ),
                      ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    ).whenComplete(hostCtrl.dispose);
  }

  @override
  Widget build(BuildContext context) {
    final header = context.select<
        RemoteController,
        ({
          bool connected,
          String appName,
          String pcName,
          String? lastError,
          BubobMood mood,
          bool playing,
          bool liveTalkActive,
          double liveTalkLevel,
          bool timerActive,
          String? timerAction,
          int timerRemaining,
        })>((c) {
      final s = c.snapshot;
      return (
        connected: c.isConnected,
        appName: s.appName,
        pcName: s.pcName,
        lastError: c.lastError,
        mood: moodForHub(s, connected: c.isConnected),
        playing: s.media.active && s.media.status == 'playing',
        liveTalkActive: c.liveTalkActive,
        liveTalkLevel: c.liveTalkLevel,
        timerActive: s.shutdownTimer.active,
        timerAction: s.shutdownTimer.action,
        timerRemaining: s.shutdownTimer.remainingSec,
      );
    });
    final ctrl = context.read<RemoteController>();
    final mood = _pokeMood ?? header.mood;
    final playing = header.playing;

    return Scaffold(
      backgroundColor: NexoColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            // Header: Bubob's notch-face, the PC it is linked to, and overflow actions.
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 6, 8),
              child: Row(
                children: [
                  BubobNotchPill(
                    mood: mood,
                    width: 66,
                    height: 32,
                    hangFromTop: true,
                    bobbing: playing && mood == BubobMood.inLove,
                    onPoke: _poke,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          header.appName,
                          style: const TextStyle(
                            color: NexoColors.textPrimary,
                            fontWeight: FontWeight.w600,
                            fontSize: 16,
                            letterSpacing: -0.3,
                          ),
                        ),
                        const SizedBox(height: 1),
                        Row(
                          children: [
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 250),
                              width: 6,
                              height: 6,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: header.connected ? NexoColors.success : NexoColors.textMuted,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                header.connected ? header.pcName : (header.lastError ?? 'Reconnecting…'),
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 12, color: NexoColors.textSecondary),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (!header.connected)
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => ctrl.connect(),
                      icon: const Icon(Icons.refresh_rounded, color: NexoColors.textPrimary, size: 20),
                      tooltip: 'Reconnect',
                    ),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz_rounded, color: NexoColors.textSecondary, size: 22),
                    color: NexoColors.surfaceRaised,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: const BorderSide(color: NexoColors.border),
                    ),
                    onSelected: (val) {
                      if (val == 'remote') {
                        WidgetsBinding.instance.addPostFrameCallback((_) {
                          if (mounted) _openRemoteAccessSheet(context, ctrl);
                        });
                      }
                      if (val == 'unpair') {
                        // Wait for PopupMenuRoute to finish popping before swapping root HomeShell
                        WidgetsBinding.instance.addPostFrameCallback((_) {
                          if (!mounted) return;
                          Navigator.of(context).popUntil((r) => r.isFirst);
                          ctrl.unpair();
                        });
                      }
                      if (val == 'reconnect') ctrl.connect();
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(
                        value: 'remote',
                        child: Text('Remote access (beda jaringan)', style: TextStyle(fontSize: 13, color: NexoColors.textPrimary)),
                      ),
                      PopupMenuItem(
                        value: 'reconnect',
                        child: Text('Reconnect', style: TextStyle(fontSize: 13, color: NexoColors.textPrimary)),
                      ),
                      PopupMenuItem(
                        value: 'unpair',
                        child: Text('Unpair PC', style: TextStyle(fontSize: 13, color: NexoColors.danger)),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Live activity capsules — same idea as the notch's live activities.
            AnimatedSize(
              duration: const Duration(milliseconds: 280),
              curve: Curves.easeOutCubic,
              child: Column(
                children: [
                  if (header.liveTalkActive)
                    _LiveCapsule(
                      dotColor: NexoColors.danger,
                      icon: Icons.mic_rounded,
                      text: 'Your voice is playing on the PC',
                      level: header.liveTalkLevel,
                      actionLabel: 'Stop',
                      onAction: () => ctrl.stopLiveTalk(),
                    ),
                  if (header.timerActive)
                    _LiveCapsule(
                      dotColor: NexoColors.accent,
                      icon: Icons.power_settings_new_rounded,
                      text: '${header.timerAction ?? 'power'} in ${formatClock(header.timerRemaining)}',
                      mono: true,
                      actionLabel: 'Cancel',
                      onAction: () => ctrl.cancelPowerTimer(),
                    ),
                ],
              ),
            ),

            Expanded(
              child: IndexedStack(
                index: _index,
                children: [
                  for (var i = 0; i < _tabs.length; i++)
                    TickerMode(enabled: _index == i, child: _tabs[i]),
                ],
              ),
            ),

            // Floating dock
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 6, 14, 10),
              child: Container(
                height: 64,
                padding: const EdgeInsets.symmetric(horizontal: 6),
                decoration: BoxDecoration(
                  color: NexoColors.dock,
                  borderRadius: BorderRadius.circular(32),
                  border: Border.all(color: NexoColors.border),
                  boxShadow: const [
                    BoxShadow(color: Color(0x99000000), blurRadius: 24, offset: Offset(0, 10)),
                  ],
                ),
                child: Row(
                  children: [
                    for (var i = 0; i < _nav.length; i++)
                      Expanded(
                        child: _DockItem(
                          icon: _nav[i].icon,
                          label: _nav[i].label,
                          selected: _index == i,
                          onTap: () => _selectTab(i),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LiveCapsule extends StatelessWidget {
  final Color dotColor;
  final IconData icon;
  final String text;
  final String actionLabel;
  final VoidCallback onAction;
  final double? level;
  final bool mono;

  const _LiveCapsule({
    required this.dotColor,
    required this.icon,
    required this.text,
    required this.actionLabel,
    required this.onAction,
    this.level,
    this.mono = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      padding: const EdgeInsets.fromLTRB(14, 8, 6, 8),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: dotColor.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 16, color: dotColor),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              overflow: TextOverflow.ellipsis,
              style: mono
                  ? NexoText.mono.copyWith(fontSize: 12.5)
                  : const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w500),
            ),
          ),
          if (level != null) ...[
            SizedBox(
              width: 44,
              height: 4,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(2),
                child: LinearProgressIndicator(
                  value: level!.clamp(0.0, 1.0),
                  backgroundColor: NexoColors.border,
                  valueColor: AlwaysStoppedAnimation(dotColor),
                ),
              ),
            ),
            const SizedBox(width: 8),
          ],
          TextButton(
            onPressed: onAction,
            style: TextButton.styleFrom(
              foregroundColor: NexoColors.bg,
              backgroundColor: NexoColors.textPrimary,
              minimumSize: const Size(0, 30),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              shape: const StadiumBorder(),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text(actionLabel, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}

class _DockItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _DockItem({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 260),
            curve: Curves.easeOutBack,
            width: selected ? 46 : 34,
            height: 30,
            decoration: BoxDecoration(
              color: selected ? NexoColors.textPrimary : Colors.transparent,
              borderRadius: BorderRadius.circular(15),
            ),
            child: Icon(
              icon,
              size: 19,
              color: selected ? NexoColors.bg : NexoColors.textMuted,
            ),
          ),
          const SizedBox(height: 3),
          AnimatedDefaultTextStyle(
            duration: const Duration(milliseconds: 200),
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
              color: selected ? NexoColors.textPrimary : NexoColors.textMuted,
            ),
            child: Text(label),
          ),
        ],
      ),
    );
  }
}
