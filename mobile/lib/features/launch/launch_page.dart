import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';

/// Launch: the PC's shortcuts, one-tap PC actions, the terminal and phone mirroring.
class LaunchPage extends StatefulWidget {
  const LaunchPage({super.key});

  @override
  State<LaunchPage> createState() => _LaunchPageState();
}

class _LaunchPageState extends State<LaunchPage> {
  final _cmd = TextEditingController();
  bool _running = false;
  String? _runningAction;

  List<CommandAction>? _actions;
  String? _actionsError;
  bool _loadingActions = true;

  @override
  void initState() {
    super.initState();
    // setState is not allowed during initState: load after the first frame.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _loadActions();
    });
  }

  @override
  void dispose() {
    _cmd.dispose();
    super.dispose();
  }

  Future<void> _loadActions() async {
    setState(() {
      _loadingActions = true;
      _actionsError = null;
    });
    try {
      final list = await context.read<RemoteController>().fetchCommandActions();
      if (mounted) setState(() => _actions = list);
    } catch (e) {
      if (mounted) setState(() => _actionsError = friendlyError(e));
    } finally {
      if (mounted) setState(() => _loadingActions = false);
    }
  }

  Future<void> _runAction(CommandAction a) async {
    setState(() => _runningAction = a.id);
    final msg = await runGuardedValue(context, () async => await context.read<RemoteController>().runCommandAction(a.id) ?? '');
    if (!mounted) return;
    setState(() => _runningAction = null);
    if (msg != null) BubobToast.success(context, msg.isEmpty ? '${a.title}: done' : msg);
  }

  Future<void> _runShortcut(QuickShortcut sc) async {
    Haptics.light();
    final out = await runGuardedValue(context, () => context.read<RemoteController>().runShortcut(sc.id));
    if (out != null && mounted) BubobToast.success(context, out == 'Executed' ? 'Opened ${sc.name}' : '${sc.name}: $out');
  }

  Future<void> _runCommand() async {
    final cmd = _cmd.text.trim();
    if (cmd.isEmpty || _running) return;
    FocusScope.of(context).unfocus();
    setState(() => _running = true);
    await runGuarded(context, () => context.read<RemoteController>().runTerminalCommand(cmd));
    if (mounted) setState(() => _running = false);
  }

  static IconData _iconFor(String name) {
    switch (name) {
      case 'antigravity':
        return Icons.rocket_launch_outlined;
      case 'code':
        return Icons.code_rounded;
      case 'terminal':
        return Icons.terminal_rounded;
      case 'music':
        return Icons.music_note_rounded;
      case 'globe':
        return Icons.public_rounded;
      case 'folder':
        return Icons.folder_outlined;
      case 'activity':
        return Icons.monitor_heart_outlined;
      default:
        return Icons.north_east_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (List<QuickShortcut>, bool, String)>(
      (c) => (c.snapshot.shortcuts, c.snapshot.allowArbitraryTerminal, c.lastTerminalOutput),
    );
    final (shortcuts, allowShell, output) = s;

    return BubobScaffold(
      title: 'Launch',
      subtitle: 'Open apps and run handy actions on your PC.',
      onRefresh: () async {
        await runGuarded(context, context.read<RemoteController>().refreshSnapshot);
        if (mounted) await _loadActions();
      },
      children: [
        const SectionHeader('Shortcuts'),
        if (shortcuts.isEmpty)
          const BubobCard(
            child: Text('No shortcuts yet. Add them on the PC in Bubob Control Center.', style: NexoText.secondary),
          )
        else
          LayoutBuilder(
            builder: (context, box) {
              final w = (box.maxWidth - BubobSpace.s) / 2;
              return Wrap(
                spacing: BubobSpace.s,
                runSpacing: BubobSpace.s,
                children: [
                  for (final sc in shortcuts)
                    SizedBox(
                      width: w,
                      child: BubobCard(
                        padding: const EdgeInsets.symmetric(horizontal: BubobSpace.m, vertical: BubobSpace.m),
                        borderColor: sc.id == 'antigravity' ? BubobTheme.of(context).accentBorder : null,
                        onTap: () => _runShortcut(sc),
                        child: Row(
                          children: [
                            RowIcon(_iconFor(sc.icon), color: sc.id == 'antigravity' ? BubobTheme.of(context).accent : null),
                            const SizedBox(width: BubobSpace.m),
                            Expanded(
                              child: Text(
                                sc.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: NexoColors.textPrimary),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        SectionHeader('Quick actions', actionLabel: 'Reload', onAction: _loadActions),
        _buildActions(),
        const SectionHeader('Terminal'),
        if (!allowShell)
          const BubobCard(
            child: Row(
              children: [
                Icon(Icons.lock_outline_rounded, size: 20, color: NexoColors.textSecondary),
                SizedBox(width: BubobSpace.m),
                Expanded(
                  child: Text(
                    'Running commands is off. Turn on "Allow terminal commands from the phone" in Bubob settings on the PC.',
                    style: NexoText.secondary,
                  ),
                ),
              ],
            ),
          )
        else ...[
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _cmd,
                  autocorrect: false,
                  textInputAction: TextInputAction.go,
                  onSubmitted: (_) => _runCommand(),
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 14, color: NexoColors.textPrimary),
                  decoration: bubobInput(hintText: 'git status'),
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              BubobButton(label: 'Run', busy: _running, onPressed: _runCommand),
            ],
          ),
          if (output.isNotEmpty) ...[
            const SizedBox(height: BubobSpace.m),
            Container(
              width: double.infinity,
              constraints: const BoxConstraints(maxHeight: 320),
              padding: const EdgeInsets.all(BubobSpace.m),
              decoration: BoxDecoration(
                color: NexoColors.notch,
                borderRadius: BorderRadius.circular(BubobRadii.m),
                border: Border.all(color: NexoColors.border),
              ),
              child: SingleChildScrollView(
                child: SelectableText(
                  output,
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12, height: 1.45, color: NexoColors.textSecondary),
                ),
              ),
            ),
          ],
        ],
        const SectionHeader('Show this phone on your PC'),
        const _MirrorPhoneCard(),
      ],
    );
  }

  Widget _buildActions() {
    final actions = _actions;
    if (_loadingActions && actions == null) return const SkeletonCards(count: 2, height: 56);
    if (_actionsError != null && actions == null) {
      return BubobCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(_actionsError!, style: NexoText.secondary),
            const SizedBox(height: BubobSpace.m),
            BubobButton.secondary(label: 'Try again', compact: true, onPressed: _loadActions),
          ],
        ),
      );
    }
    if (actions == null || actions.isEmpty) {
      return const BubobCard(
        child: Text('Your PC has no quick actions yet. Update Bubob on the PC to get them.', style: NexoText.secondary),
      );
    }
    final groups = <String, List<CommandAction>>{};
    for (final a in actions) {
      groups.putIfAbsent(a.group.isEmpty ? 'Other' : a.group, () => []).add(a);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final entry in groups.entries) ...[
          if (groups.length > 1)
            Padding(
              padding: const EdgeInsets.fromLTRB(4, BubobSpace.s, 4, BubobSpace.s),
              child: Text(entry.key, style: NexoText.caption),
            ),
          BubobGroup(
            children: [
              for (final a in entry.value)
                BubobRow(
                  icon: Icons.bolt_rounded,
                  title: a.title,
                  subtitle: a.hint,
                  trailing: _runningAction == a.id
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.play_arrow_rounded, color: NexoColors.textMuted),
                  onTap: _runningAction == null ? () => _runAction(a) : null,
                ),
            ],
          ),
          const SizedBox(height: BubobSpace.s),
        ],
      ],
    );
  }
}

/// "Show this phone on your PC": the PC mirrors and controls this phone with scrcpy over ADB.
class _MirrorPhoneCard extends StatelessWidget {
  const _MirrorPhoneCard();

  static const _steps = [
    'Open Settings > About phone and tap Build number 7 times. That unlocks Developer options.',
    "In Settings > Developer options, turn on Wireless debugging (same Wi-Fi as the PC), or USB debugging if you're using a cable.",
    'On your PC, open Bubob Control Center > Phone and press Mirror phone. If this phone asks to allow debugging, tap Allow.',
  ];

  @override
  Widget build(BuildContext context) {
    return BubobCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'See this phone in a window on your PC and use it with your mouse and keyboard. One-time setup:',
            style: NexoText.secondary,
          ),
          const SizedBox(height: BubobSpace.m),
          for (var i = 0; i < _steps.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: BubobSpace.m),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 24,
                    height: 24,
                    alignment: Alignment.center,
                    decoration: const BoxDecoration(color: NexoColors.fill, shape: BoxShape.circle),
                    child: Text('${i + 1}', style: NexoText.mono.copyWith(fontSize: 12, fontWeight: FontWeight.w800)),
                  ),
                  const SizedBox(width: BubobSpace.m),
                  Expanded(child: Text(_steps[i], style: const TextStyle(fontSize: 13.5, height: 1.45, color: NexoColors.textPrimary))),
                ],
              ),
            ),
          BubobButton.secondary(
            label: 'Open phone settings',
            icon: Icons.settings_outlined,
            compact: true,
            onPressed: () async {
              final opened = await context.read<RemoteController>().openPhoneSettings();
              if (!opened && context.mounted) {
                BubobToast.show(context, "Couldn't open Settings from here. Open it from your home screen.");
              }
            },
          ),
        ],
      ),
    );
  }
}
