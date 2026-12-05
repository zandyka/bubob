import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/motion_logo.dart';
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

  static const _tabs = [
    DashboardTab(),
    ControlsTab(),
    InputScreenTab(),
    DropTab(),
    ShortcutsTab(),
  ];

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();
    final snap = ctrl.snapshot;
    final timer = snap.shutdownTimer;

    return Scaffold(
      backgroundColor: NexoColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            // Compact precision smoked-glass status strip (matches Desktop Glass Notch)
            ClipRect(
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(16, 10, 10, 10),
                  decoration: const BoxDecoration(
                    color: NexoColors.surfaceGlass,
                    border: Border(bottom: BorderSide(color: NexoColors.borderSubtle)),
                  ),
                  child: Row(
                children: [
                  MotionLogo(
                    size: 24,
                    active: ctrl.isConnected,
                    customLogoDataUrl: snap.customLogoUrl,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            Text(
                              snap.appName,
                              style: const TextStyle(
                                color: NexoColors.textPrimary,
                                fontWeight: FontWeight.w500,
                                fontSize: 14,
                                letterSpacing: -0.2,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              width: 6,
                              height: 6,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: ctrl.isConnected
                                    ? NexoColors.success
                                    : NexoColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                        Text(
                          ctrl.isConnected
                              ? '${snap.pcName} · ${ctrl.profile?.host ?? ''}'
                              : (ctrl.lastError ?? 'Reconnecting...'),
                          overflow: TextOverflow.ellipsis,
                          style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted),
                        ),
                      ],
                    ),
                  ),
                  if (!ctrl.isConnected)
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => ctrl.connect(),
                      icon: const Icon(Icons.refresh_rounded, color: NexoColors.textPrimary, size: 19),
                      tooltip: 'Reconnect',
                    ),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz_rounded, color: NexoColors.textSecondary, size: 20),
                    color: NexoColors.surfaceRaised,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                      side: const BorderSide(color: NexoColors.border),
                    ),
                    onSelected: (val) {
                      if (val == 'unpair') ctrl.unpair();
                      if (val == 'reconnect') ctrl.connect();
                    },
                    itemBuilder: (_) => const [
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
              ),
            ),

            if (ctrl.liveTalkActive)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                decoration: const BoxDecoration(
                  color: NexoColors.dangerMuted,
                  border: Border(bottom: BorderSide(color: NexoColors.dangerBorder)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.mic_rounded, size: 15, color: NexoColors.danger),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Phone mic streaming live to PC',
                        style: TextStyle(color: NexoColors.textPrimary, fontSize: 12, fontWeight: FontWeight.w500),
                      ),
                    ),
                    GestureDetector(
                      onTap: () => ctrl.stopLiveTalk(),
                      child: const Text(
                        'Stop',
                        style: TextStyle(color: NexoColors.danger, fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              ),

            if (timer.active)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                decoration: const BoxDecoration(
                  color: NexoColors.accentMuted,
                  border: Border(bottom: BorderSide(color: NexoColors.accentBorder)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.power_settings_new_rounded, size: 15, color: NexoColors.accent),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${timer.action} in ${formatClock(timer.remainingSec)}',
                        style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textPrimary),
                      ),
                    ),
                    GestureDetector(
                      onTap: () => ctrl.cancelPowerTimer(),
                      child: const Text(
                        'Cancel',
                        style: TextStyle(color: NexoColors.accent, fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              ),

            Expanded(child: IndexedStack(index: _index, children: _tabs)),

            // Precision smoked-glass hairline bottom bar
            ClipRect(
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                child: Container(
                  height: 58,
                  decoration: const BoxDecoration(
                    color: NexoColors.surfaceGlass,
                    border: Border(top: BorderSide(color: NexoColors.borderSubtle)),
                  ),
                  child: Row(
                    children: [
                      _NavTab(
                        icon: Icons.show_chart_rounded,
                        label: 'Pulse',
                        selected: _index == 0,
                        onTap: () => _selectTab(0),
                      ),
                      _NavTab(
                        icon: Icons.tune_rounded,
                        label: 'Control',
                        selected: _index == 1,
                        onTap: () => _selectTab(1),
                      ),
                      _NavTab(
                        icon: Icons.keyboard_voice_rounded,
                        label: 'Deck',
                        selected: _index == 2,
                        onTap: () => _selectTab(2),
                      ),
                      _NavTab(
                        icon: Icons.swap_vert_rounded,
                        label: 'Drop',
                        selected: _index == 3,
                        onTap: () => _selectTab(3),
                      ),
                      _NavTab(
                        icon: Icons.grid_view_rounded,
                        label: 'Launch',
                        selected: _index == 4,
                        onTap: () => _selectTab(4),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _selectTab(int idx) {
    if (_index == idx) return;
    HapticFeedback.selectionClick();
    setState(() => _index = idx);
  }
}

class _NavTab extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _NavTab({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 16,
              height: 2,
              margin: const EdgeInsets.only(bottom: 6),
              decoration: BoxDecoration(
                color: selected ? NexoColors.accent : Colors.transparent,
                borderRadius: BorderRadius.circular(1),
              ),
            ),
            Icon(
              icon,
              size: 19,
              color: selected ? NexoColors.textPrimary : NexoColors.textMuted,
            ),
            const SizedBox(height: 3),
            Text(
              label,
              style: TextStyle(
                fontSize: 10,
                fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                color: selected ? NexoColors.textPrimary : NexoColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
