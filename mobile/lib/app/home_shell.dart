import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/models/hub_models.dart';
import '../core/services/remote_controller.dart';
import '../features/control/control_tab.dart';
import '../features/deck/deck_tab.dart';
import '../features/files/files_tab.dart';
import '../features/more/more_tab.dart';
import '../features/pulse/pulse_tab.dart';
import '../features/timers/timers_page.dart';
import '../ui/haptics.dart';
import '../ui/page.dart';
import '../ui/segmented.dart';
import '../ui/toast.dart';
import 'prefs.dart';
import 'theme.dart';

/// The paired app: offline banner, live activity capsules, five tabs and the floating dock.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;

  /// Tabs are built the first time they are opened, then kept alive.
  final Set<int> _visited = {0};

  static const _tabs = <Widget>[
    PulseTab(),
    ControlTab(),
    DeckTab(),
    FilesTab(),
    MoreTab(),
  ];

  static const _nav = [
    (icon: Icons.blur_on_rounded, label: 'Pulse'),
    (icon: Icons.tune_rounded, label: 'Control'),
    (icon: Icons.touch_app_rounded, label: 'Deck'),
    (icon: Icons.folder_copy_outlined, label: 'Files'),
    (icon: Icons.grid_view_rounded, label: 'More'),
  ];

  late final RemoteController _ctrl;
  Set<String> _seenApprovals = {};
  Map<String, String> _seenRuns = {};

  @override
  void initState() {
    super.initState();
    _ctrl = context.read<RemoteController>();
    _seenApprovals = _ctrl.snapshot.pendingApprovals.map((a) => a.id).toSet();
    _seenRuns = {for (final r in _ctrl.snapshot.agentRuns) r.id: r.status};
    _ctrl.addListener(_watchAlerts);
  }

  @override
  void dispose() {
    _ctrl.removeListener(_watchAlerts);
    super.dispose();
  }

  /// In-app heads-ups: a new approval request, or a phone-started agent run finishing.
  void _watchAlerts() {
    if (!mounted) return;
    final snap = _ctrl.snapshot;
    final approvals = snap.pendingApprovals.map((a) => a.id).toSet();
    final runs = {for (final r in snap.agentRuns) r.id: r.status};
    final newApproval = snap.pendingApprovals.where((a) => !_seenApprovals.contains(a.id)).firstOrNull;
    AgentRun? finished;
    for (final r in snap.agentRuns) {
      final before = _seenRuns[r.id];
      if (before == 'running' && r.status != 'running') finished = r;
    }
    _seenApprovals = approvals;
    _seenRuns = runs;

    if (!context.read<AppPrefs>().alerts) return;
    if (newApproval != null) {
      Haptics.medium();
      BubobToast.show(context, '${agentCliLabel(newApproval.agent)} is asking: ${newApproval.title}. Open Pulse to answer.');
    } else if (finished != null) {
      Haptics.light();
      final who = agentCliLabel(finished.cli);
      BubobToast.show(
        context,
        finished.status == 'done' ? '$who finished your request.' : '$who stopped: ${finished.status}.',
        tone: finished.status == 'done' ? ToastTone.success : ToastTone.neutral,
      );
    }
  }

  void _select(int i) {
    if (i == _index) return;
    Haptics.selection();
    setState(() {
      _index = i;
      _visited.add(i);
    });
  }

  @override
  Widget build(BuildContext context) {
    return PopScope<Object?>(
      // Back from another tab goes to Pulse first; back on Pulse leaves the app.
      canPop: _index == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _index != 0) _select(0);
      },
      child: Scaffold(
        backgroundColor: NexoColors.bg,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              const _OfflineBanner(),
              const _LiveCapsules(),
              Expanded(
                child: IndexedStack(
                  index: _index,
                  children: [
                    for (var i = 0; i < _tabs.length; i++)
                      _visited.contains(i)
                          ? TickerMode(enabled: i == _index, child: _tabs[i])
                          : const SizedBox.shrink(),
                  ],
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: _Dock(
          index: _index,
          items: _nav,
          onSelect: _select,
        ),
      ),
    );
  }
}

class _Dock extends StatelessWidget {
  final int index;
  final List<({IconData icon, String label})> items;
  final ValueChanged<int> onSelect;

  const _Dock({required this.index, required this.items, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 10),
        child: Container(
          height: 66,
          padding: const EdgeInsets.symmetric(horizontal: 6),
          decoration: BoxDecoration(
            color: NexoColors.dock,
            borderRadius: BorderRadius.circular(33),
            border: Border.all(color: NexoColors.border),
            boxShadow: const [BoxShadow(color: Color(0x99000000), blurRadius: 24, offset: Offset(0, 10))],
          ),
          child: Row(
            children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  child: _DockItem(
                    icon: items[i].icon,
                    label: items[i].label,
                    selected: index == i,
                    onTap: () => onSelect(i),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DockItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _DockItem({required this.icon, required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: '$label tab',
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 240),
              curve: Curves.easeOutBack,
              width: selected ? 48 : 36,
              height: 30,
              decoration: BoxDecoration(
                color: selected ? NexoColors.textPrimary : Colors.transparent,
                borderRadius: BorderRadius.circular(15),
              ),
              child: Icon(icon, size: 19, color: selected ? NexoColors.bg : NexoColors.textMuted),
            ),
            const SizedBox(height: 3),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                color: selected ? NexoColors.textPrimary : NexoColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Can't reach your PC" banner with a retry button. Hidden while connected.
class _OfflineBanner extends StatelessWidget {
  const _OfflineBanner();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, bool, String?, String)>(
      (c) => (c.isConnected, c.isConnecting, c.lastError, c.profile?.pcName ?? 'your PC'),
    );
    final (connected, connecting, error, pcName) = s;
    return AnimatedSize(
      duration: const Duration(milliseconds: 260),
      curve: Curves.easeOutCubic,
      alignment: Alignment.topCenter,
      child: connected
          ? const SizedBox(width: double.infinity)
          : Padding(
              padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.s, BubobSpace.l, 0),
              child: Container(
                padding: const EdgeInsets.fromLTRB(BubobSpace.m, 6, 6, 6),
                decoration: BoxDecoration(
                  color: NexoColors.surfaceRaised,
                  borderRadius: BorderRadius.circular(BubobRadii.l),
                  border: Border.all(color: NexoColors.border),
                ),
                child: Row(
                  children: [
                    if (connecting)
                      const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: NexoColors.accent),
                      )
                    else
                      const Icon(Icons.wifi_off_rounded, size: 17, color: NexoColors.textSecondary),
                    const SizedBox(width: BubobSpace.m),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            connecting ? 'Connecting to $pcName…' : "Can't reach $pcName",
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: NexoColors.textPrimary),
                          ),
                          Text(
                            connecting
                                ? (error ?? 'Looking for it on your Wi-Fi')
                                : 'Is Bubob running on the PC, and are you on the same Wi-Fi?',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12, color: NexoColors.textSecondary, height: 1.3),
                          ),
                        ],
                      ),
                    ),
                    if (!connecting)
                      TextButton(
                        onPressed: () {
                          Haptics.light();
                          context.read<RemoteController>().connect();
                        },
                        child: const Text('Retry'),
                      ),
                  ],
                ),
              ),
            ),
    );
  }
}

/// Live activities, like the notch's: live talk, power timer, privacy curtain, the next PC timer.
class _LiveCapsules extends StatelessWidget {
  const _LiveCapsules();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, ShutdownTimerState, bool, List<PcTimer>)>(
      (c) => (c.liveTalkActive, c.snapshot.shutdownTimer, c.snapshot.privacyBlur, c.snapshot.timers),
    );
    final (liveTalk, power, privacy, timers) = s;
    final ctrl = context.read<RemoteController>();
    final running = timers.where((t) => !t.paused).toList();

    return AnimatedSize(
      duration: const Duration(milliseconds: 260),
      curve: Curves.easeOutCubic,
      alignment: Alignment.topCenter,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (liveTalk)
            _Capsule(
              color: NexoColors.danger,
              icon: Icons.mic_rounded,
              level: ctrl.liveTalkLevel,
              text: 'Your voice is playing on the PC',
              actionLabel: 'Stop',
              onAction: () => ctrl.stopLiveTalk(),
            ),
          if (power.active)
            _Capsule(
              color: NexoColors.accent,
              icon: Icons.power_settings_new_rounded,
              text: '${_powerLabel(power.action)} in ${formatClock(power.remainingSec)}',
              actionLabel: 'Cancel',
              onAction: () => ctrl.cancelPowerTimer(),
            ),
          if (privacy)
            _Capsule(
              color: NexoColors.textPrimary,
              icon: Icons.visibility_off_rounded,
              text: 'Your PC screen is covered',
              actionLabel: 'Uncover',
              onAction: () => tryLive(context, () => ctrl.setPrivacyBlur(false)),
            ),
          if (running.isNotEmpty)
            SecondTicker(
              builder: (context, now) {
                final next = running.reduce((a, b) => a.remainingAt(now) <= b.remainingAt(now) ? a : b);
                final label = next.label.isEmpty ? 'Timer' : next.label;
                return _Capsule(
                  color: NexoColors.accent,
                  icon: Icons.timer_outlined,
                  text: '$label · ${formatCountdown(next.remainingAt(now))}${running.length > 1 ? '  +${running.length - 1}' : ''}',
                  actionLabel: 'Open',
                  onAction: () => pushPage<void>(context, const TimersPage()),
                );
              },
            ),
        ],
      ),
    );
  }

  static String _powerLabel(String? action) {
    switch (action) {
      case 'shutdown':
        return 'Shutting down';
      case 'restart':
        return 'Restarting';
      case 'sleep':
        return 'Sleeping';
      case 'hibernate':
        return 'Hibernating';
      default:
        return 'Power action';
    }
  }
}

class _Capsule extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;
  final String actionLabel;
  final VoidCallback onAction;
  final ValueNotifier<double>? level;

  const _Capsule({
    required this.color,
    required this.icon,
    required this.text,
    required this.actionLabel,
    required this.onAction,
    this.level,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.s, BubobSpace.l, 0),
      padding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 17, color: color),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: NexoText.mono.copyWith(fontSize: 13, fontWeight: FontWeight.w700),
            ),
          ),
          if (level != null) ...[
            RepaintBoundary(
              child: SizedBox(
                width: 44,
                height: 4,
                child: ValueListenableBuilder<double>(
                  valueListenable: level!,
                  builder: (context, v, _) => ClipRRect(
                    borderRadius: BorderRadius.circular(2),
                    child: LinearProgressIndicator(
                      value: v.clamp(0.0, 1.0),
                      backgroundColor: NexoColors.border,
                      valueColor: AlwaysStoppedAnimation(color),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(width: BubobSpace.s),
          ],
          TextButton(
            onPressed: () {
              Haptics.light();
              onAction();
            },
            style: TextButton.styleFrom(
              foregroundColor: NexoColors.bg,
              backgroundColor: NexoColors.textPrimary,
              padding: const EdgeInsets.symmetric(horizontal: 16),
            ),
            child: Text(actionLabel, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }
}
