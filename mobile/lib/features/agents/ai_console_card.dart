import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/haptics.dart';
import '../../ui/toast.dart';

/// AI console: the live tail of the agent session on the PC plus a composer
/// that sends a prompt to Antigravity / Claude Code / Codex / Gemini.
class AiConsoleCard extends StatefulWidget {
  const AiConsoleCard({super.key});

  @override
  State<AiConsoleCard> createState() => _AiConsoleCardState();
}

class _AiConsoleCardState extends State<AiConsoleCard> {
  static const _clis = ['antigravity', 'claude_code', 'codex', 'gemini'];
  static const _visibleLines = 6;

  final TextEditingController _promptCtrl = TextEditingController();
  String? _cli;
  String? _cwd;
  bool _sending = false;
  String? _stoppingId;
  String? _error;
  bool _showActivityLines = false;

  @override
  void dispose() {
    _promptCtrl.dispose();
    super.dispose();
  }

  String _effectiveCli(String defaultCli) {
    final picked = _cli;
    if (picked != null) return picked;
    return _clis.contains(defaultCli) ? defaultCli : _clis.first;
  }

  String? _effectiveCwd(List<String> workspaces) {
    final picked = _cwd;
    if (picked != null && workspaces.contains(picked)) return picked;
    return workspaces.isEmpty ? null : workspaces.first;
  }

  static AgentRun? _latestRun(List<AgentRun> runs) {
    AgentRun? best;
    for (final r in runs) {
      if (best == null || r.startedAt > best.startedAt) best = r;
    }
    return best;
  }

  static String _folderName(String path) {
    final parts = path.split(RegExp(r'[\\/]')).where((s) => s.isNotEmpty).toList();
    return parts.isEmpty ? path : parts.last;
  }

  static String _friendlyError(Object e) => friendlyError(e);

  Future<void> _send(RemoteController ctrl, String cli, String? cwd) async {
    final prompt = _promptCtrl.text.trim();
    if (prompt.isEmpty || _sending) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await ctrl.runAgentPrompt(cli: cli, prompt: prompt, cwd: cwd);
      Haptics.medium();
      if (mounted) _promptCtrl.clear();
    } catch (e) {
      if (mounted) setState(() => _error = _friendlyError(e));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _stop(RemoteController ctrl, AgentRun run) async {
    Haptics.light();
    setState(() {
      _stoppingId = run.id;
      _error = null;
    });
    try {
      await ctrl.stopAgentRun(run.id);
    } catch (e) {
      if (mounted) setState(() => _error = _friendlyError(e));
    } finally {
      if (mounted) setState(() => _stoppingId = null);
    }
  }

  void _openWorkspacePicker(BuildContext context, List<String> workspaces, String? current) {
    if (workspaces.isEmpty) return;
    Haptics.selection();
    final filterCtrl = TextEditingController();
    showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final q = filterCtrl.text.trim().toLowerCase();
          final filtered = q.isEmpty
              ? workspaces
              : workspaces
                  .where((w) => _folderName(w).toLowerCase().contains(q) || w.toLowerCase().contains(q))
                  .toList();
          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(16, 14, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
              child: ConstrainedBox(
                constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.65),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.folder_open_rounded, size: 17, color: BubobTheme.of(context).accent),
                        const SizedBox(width: 8),
                        const Text(
                          'Pick a project folder',
                          style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14.5),
                        ),
                        const Spacer(),
                        Text(
                          '${workspaces.length}',
                          style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textMuted),
                        ),
                      ],
                    ),
                    if (workspaces.length > 6) ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: filterCtrl,
                        onChanged: (_) => setSheetState(() {}),
                        style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13),
                        decoration: InputDecoration(
                          hintText: 'Search folders…',
                          hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12.5),
                          prefixIcon: const Icon(Icons.search_rounded, size: 17, color: NexoColors.textMuted),
                          filled: true,
                          fillColor: BubobTheme.of(context).glassFill,
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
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
                            borderSide: BorderSide(color: BubobTheme.of(context).accent),
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const Divider(color: NexoColors.borderSubtle, height: 1),
                        itemBuilder: (_, i) {
                          final w = filtered[i];
                          final selected = w == current;
                          return ListTile(
                            dense: true,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                            leading: Icon(
                              selected ? Icons.check_circle_rounded : Icons.folder_outlined,
                              size: 18,
                              color: selected ? BubobTheme.of(context).accent : NexoColors.textMuted,
                            ),
                            title: Text(
                              _folderName(w),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                                color: NexoColors.textPrimary,
                              ),
                            ),
                            subtitle: Text(
                              w,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textMuted),
                            ),
                            onTap: () => Navigator.pop(ctx, w),
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    ).then((picked) {
      filterCtrl.dispose();
      if (picked != null && mounted) {
        Haptics.selection();
        setState(() => _cwd = picked);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    // Only the agent parts of the snapshot rebuild this card.
    final parts = context.select<RemoteController, (AgentFeed, List<AgentRun>, List<String>, String)>(
      (c) => (c.snapshot.agentFeed, c.snapshot.agentRuns, c.snapshot.agentWorkspaces, c.snapshot.defaultAgentCli),
    );
    final ctrl = context.read<RemoteController>();
    final (feed, agentRuns, agentWorkspaces, defaultAgentCli) = parts;
    final cli = _effectiveCli(defaultAgentCli);
    final cwd = _effectiveCwd(agentWorkspaces);

    final latestRun = _latestRun(agentRuns);
    final running = latestRun?.isRunning ?? false;
    final vibecode = feed.vibecode;
    final working = running || vibecode?.status == 'working';

    final lines = feed.lines.length > _visibleLines
        ? feed.lines.sublist(feed.lines.length - _visibleLines)
        : feed.lines;

    return Container(
      padding: const EdgeInsets.fromLTRB(BubobSpace.l, 14, BubobSpace.l, BubobSpace.l),
      decoration: BoxDecoration(
        color: BubobTheme.of(context).glassFill,
        borderRadius: BorderRadius.circular(BubobRadii.l),
        border: Border.all(color: working ? BubobTheme.of(context).accentBorder : NexoColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header
          Row(
            children: [
              Icon(Icons.auto_awesome_rounded, size: 15, color: BubobTheme.of(context).accent),
              const SizedBox(width: 7),
              Text(
                vibecode != null ? 'Live progress' : 'Live feed',
                style: NexoText.title.copyWith(fontSize: 14),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  vibecode != null ? '${vibecode.project} · ${vibecode.ideLabel}' : feed.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11.5, color: NexoColors.textMuted),
                ),
              ),
              if (vibecode != null)
                GestureDetector(
                  onTap: () {
                    Haptics.selection();
                    setState(() => _showActivityLines = !_showActivityLines);
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    margin: const EdgeInsets.only(right: 6),
                    decoration: BoxDecoration(
                      color: NexoColors.surfaceRaised,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: NexoColors.border),
                    ),
                    child: Text(
                      _showActivityLines ? 'Cards' : 'Log',
                      style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textSecondary),
                    ),
                  ),
                ),
              if (working) ...[
                Container(
                  width: 6,
                  height: 6,
                  decoration: BoxDecoration(color: BubobTheme.of(context).accent, shape: BoxShape.circle),
                ),
                const SizedBox(width: 5),
                Text('live', style: TextStyle(fontSize: 11.5, color: BubobTheme.of(context).accent)),
              ],
            ],
          ),
          const SizedBox(height: 10),

          // Structured Antigravity / Claude Vibecoding Progress (Steps + Diff + Command)
          if (vibecode != null && !_showActivityLines)
            _VibecodeProgressView(vibecode: vibecode)
          else if (lines.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 6),
              child: Text(
                'Nothing running yet. When Antigravity or Claude Code works on your PC, its steps, changes and commands show up here live.',
                style: TextStyle(fontSize: 13, height: 1.45, color: NexoColors.textMuted),
              ),
            )
          else
            for (final line in lines) _FeedLine(line: line),

          // Latest run status
          if (latestRun case final run?) ...[
            const SizedBox(height: 8),
            _RunStatusRow(
              run: run,
              stopping: _stoppingId == run.id,
              onStop: () => _stop(ctrl, run),
            ),
          ],

          const SizedBox(height: 12),
          const Divider(color: NexoColors.borderSubtle, height: 1),
          const SizedBox(height: 12),

          // Agent picker (scrollable so Antigravity + Claude Code + Codex + Gemini always fit cleanly)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final id in _clis) ...[
                  _AgentChip(
                    label: agentCliLabel(id),
                    selected: id == cli,
                    onTap: () {
                      Haptics.selection();
                      setState(() => _cli = id);
                    },
                  ),
                  const SizedBox(width: 6),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
          // Project / Workspace picker (bottom sheet instead of DropdownButton to avoid overlay crashes)
          Material(
            color: NexoColors.bg,
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: agentWorkspaces.isEmpty
                  ? null
                  : () => _openWorkspacePicker(context, agentWorkspaces, cwd),
              child: Container(
                height: 38,
                padding: const EdgeInsets.symmetric(horizontal: 10),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: NexoColors.border),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.folder_outlined,
                      size: 16,
                      color: cwd != null ? BubobTheme.of(context).accent : NexoColors.textMuted,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        cwd != null ? _folderName(cwd) : 'Default folder (add project folders on the PC)',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: cwd != null ? NexoColors.textPrimary : NexoColors.textMuted,
                        ),
                      ),
                    ),
                    if (agentWorkspaces.isNotEmpty) ...[
                      Text(
                        '${agentWorkspaces.length}',
                        style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textMuted),
                      ),
                      const SizedBox(width: 4),
                      const Icon(Icons.unfold_more_rounded, size: 16, color: NexoColors.textSecondary),
                    ],
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),

          // Composer
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: TextField(
                  controller: _promptCtrl,
                  minLines: 1,
                  maxLines: 4,
                  textCapitalization: TextCapitalization.sentences,
                  style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13.5, height: 1.35),
                  decoration: InputDecoration(
                    hintText: 'Ask ${agentCliLabel(cli)} to do something…',
                    hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 13),
                    filled: true,
                    fillColor: BubobTheme.of(context).glassFill,
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: const BorderSide(color: NexoColors.border),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: const BorderSide(color: NexoColors.border),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide(color: BubobTheme.of(context).accent),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Material(
                color: _sending ? NexoColors.surfaceRaised : NexoColors.textPrimary,
                shape: const CircleBorder(),
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: _sending ? null : () => _send(ctrl, cli, cwd),
                  child: SizedBox(
                    width: 42,
                    height: 42,
                    child: _sending
                        ? const Padding(
                            padding: EdgeInsets.all(12),
                            child: CircularProgressIndicator(strokeWidth: 2, color: NexoColors.textSecondary),
                          )
                        : const Icon(Icons.arrow_upward_rounded, size: 20, color: NexoColors.bg),
                  ),
                ),
              ),
            ],
          ),

          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              _error!,
              style: const TextStyle(fontSize: 12, height: 1.4, color: NexoColors.danger),
            ),
          ],
        ],
      ),
    );
  }
}

class _FeedLine extends StatelessWidget {
  final AgentLine line;

  const _FeedLine({required this.line});

  @override
  Widget build(BuildContext context) {
    final text = line.text.trim().isEmpty ? '…' : line.text.trim();
    switch (line.kind) {
      case 'tool':
        return Padding(
          padding: const EdgeInsets.only(bottom: 5),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
            decoration: BoxDecoration(
              color: NexoColors.surfaceRaised,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: NexoColors.borderSubtle),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 1),
                  child: Icon(Icons.build_rounded, size: 12, color: NexoColors.textMuted),
                ),
                const SizedBox(width: 7),
                Expanded(
                  child: Text(
                    text,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 11,
                      height: 1.4,
                      color: NexoColors.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      case 'error':
        return _iconLine(Icons.error_outline_rounded, NexoColors.danger, text, NexoColors.danger);
      case 'prompt':
        return _iconLine(
          Icons.subdirectory_arrow_right_rounded,
          BubobTheme.of(context).accent,
          text,
          NexoColors.textPrimary,
          weight: FontWeight.w700,
        );
      case 'result':
        return _iconLine(Icons.check_circle_outline_rounded, NexoColors.success, text, NexoColors.textPrimary);
      case 'status':
        return Padding(
          padding: const EdgeInsets.only(bottom: 5),
          child: Text(
            text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11.5, fontStyle: FontStyle.italic, color: NexoColors.textMuted),
          ),
        );
      default:
        return Padding(
          padding: const EdgeInsets.only(bottom: 5),
          child: Text(
            text,
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 12.5, height: 1.4, color: NexoColors.textPrimary),
          ),
        );
    }
  }

  Widget _iconLine(IconData icon, Color iconColor, String text, Color textColor, {FontWeight? weight}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(icon, size: 13, color: iconColor),
          ),
          const SizedBox(width: 7),
          Expanded(
            child: Text(
              text,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12.5, height: 1.4, color: textColor, fontWeight: weight),
            ),
          ),
        ],
      ),
    );
  }
}

class _RunStatusRow extends StatelessWidget {
  final AgentRun run;
  final bool stopping;
  final VoidCallback onStop;

  const _RunStatusRow({required this.run, required this.stopping, required this.onStop});

  @override
  Widget build(BuildContext context) {
    final who = agentCliLabel(run.cli);
    final (String label, Color color) = switch (run.status) {
      'running' => ('$who is working on it', BubobTheme.of(context).accent),
      'done' => ('$who finished', NexoColors.success),
      'error' => ('$who hit a problem', NexoColors.danger),
      'stopped' => ('Stopped', NexoColors.textMuted),
      _ => (run.status, NexoColors.textSecondary),
    };
    final cost = run.costUsd;

    return Container(
      padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color),
                ),
                if (run.prompt.isNotEmpty)
                  Text(
                    run.prompt,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, color: NexoColors.textSecondary),
                  ),
              ],
            ),
          ),
          if (cost != null && cost > 0) ...[
            const SizedBox(width: 6),
            Text(
              '\$${cost.toStringAsFixed(2)}',
              style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textSecondary),
            ),
          ],
          if (run.isRunning) ...[
            const SizedBox(width: 6),
            TextButton(
              onPressed: stopping ? null : onStop,
              style: TextButton.styleFrom(
                foregroundColor: NexoColors.bg,
                backgroundColor: NexoColors.textPrimary,
                disabledBackgroundColor: NexoColors.surfaceRaised,
                minimumSize: const Size(0, 30),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                shape: const StadiumBorder(),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text(
                stopping ? 'Stopping…' : 'Stop',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
              ),
            ),
          ] else
            const SizedBox(width: 4),
        ],
      ),
    );
  }
}

class _AgentChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _AgentChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? BubobTheme.of(context).accentMuted : NexoColors.surfaceRaised,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: selected ? BubobTheme.of(context).accentBorder : NexoColors.border),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? NexoColors.textPrimary : NexoColors.textSecondary,
          ),
        ),
      ),
    );
  }
}

class _VibecodeProgressView extends StatelessWidget {
  final VibecodeProgress vibecode;

  const _VibecodeProgressView({required this.vibecode});

  String _workedText(int sec) {
    if (sec <= 0) return 'now';
    if (sec < 60) return '${sec}s';
    final m = sec ~/ 60;
    final s = sec % 60;
    return s > 0 && m < 10 ? '${m}m ${s}s' : '${m}m';
  }

  @override
  Widget build(BuildContext context) {
    final doneSteps = vibecode.steps.where((s) => s.status == 'done').length;
    final diff = vibecode.latestDiff;
    final cmd = vibecode.latestCommand;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Focus headline + worked time + diff stats pill
        Row(
          children: [
            Expanded(
              child: Text(
                vibecode.focus.isNotEmpty ? vibecode.focus : '${vibecode.ideLabel} active',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: NexoColors.textPrimary,
                ),
              ),
            ),
            if (vibecode.changedFilesCount > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: NexoColors.surfaceRaised,
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: NexoColors.border),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      '${vibecode.changedFilesCount}f ',
                      style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textSecondary),
                    ),
                    if (vibecode.totalAdded > 0)
                      Text(
                        '+${vibecode.totalAdded}',
                        style: NexoText.mono.copyWith(fontSize: 10, color: const Color(0xFF34D399)),
                      ),
                    if (vibecode.totalRemoved > 0)
                      Text(
                        ' -${vibecode.totalRemoved}',
                        style: NexoText.mono.copyWith(fontSize: 10, color: const Color(0xFFF87171)),
                      ),
                  ],
                ),
              ),
            ],
          ],
        ),

        // Steps checklist card (Antigravity Image 3 style)
        if (vibecode.steps.isNotEmpty) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
            decoration: BoxDecoration(
              color: NexoColors.bg,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: NexoColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      'Worked ${_workedText(vibecode.workedSec)}',
                      style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textMuted),
                    ),
                    const Spacer(),
                    Text(
                      '$doneSteps/${vibecode.steps.length} steps',
                      style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textSecondary),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                for (final step in vibecode.steps.take(5))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Row(
                      children: [
                        Icon(
                          step.status == 'done'
                              ? Icons.check_circle_outline_rounded
                              : step.status == 'in_progress'
                                  ? Icons.radio_button_checked_rounded
                                  : step.status == 'failed'
                                      ? Icons.error_outline_rounded
                                      : Icons.radio_button_unchecked_rounded,
                          size: 13.5,
                          color: step.status == 'done'
                              ? NexoColors.success
                              : step.status == 'in_progress'
                                  ? BubobTheme.of(context).accent
                                  : step.status == 'failed'
                                      ? NexoColors.danger
                                      : NexoColors.textMuted,
                        ),
                        const SizedBox(width: 7),
                        Expanded(
                          child: Text(
                            step.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: step.status == 'in_progress' ? FontWeight.w600 : FontWeight.w400,
                              color: step.status == 'in_progress'
                                  ? NexoColors.textPrimary
                                  : step.status == 'done'
                                      ? NexoColors.textSecondary
                                      : NexoColors.textMuted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],

        // Latest code diff block (Image 1 & Image 5 style)
        if (diff != null && diff.lines.isNotEmpty) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.fromLTRB(10, 7, 10, 8),
            decoration: BoxDecoration(
              color: const Color(0xFF09090B),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: NexoColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        diff.fileName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textSecondary),
                      ),
                    ),
                    Text(
                      '+${diff.added} -${diff.removed}',
                      style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted),
                    ),
                  ],
                ),
                const SizedBox(height: 5),
                for (final ln in diff.lines.take(4))
                  Container(
                    margin: const EdgeInsets.only(bottom: 2),
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: ln.kind == 'del'
                          ? const Color(0x26EF4444)
                          : const Color(0x2410B981),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      '${ln.kind == 'del' ? '-' : '+'} ${ln.text}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: NexoText.mono.copyWith(
                        fontSize: 10.5,
                        color: ln.kind == 'del'
                            ? const Color(0xFFFCA5A5)
                            : const Color(0xFF6EE7B7),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],

        // Latest command block (Image 2 style)
        if (cmd != null) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.fromLTRB(10, 7, 10, 8),
            decoration: BoxDecoration(
              color: const Color(0xFF09090B),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: NexoColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        cmd.summary,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: NexoColors.textSecondary),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      cmd.status,
                      style: NexoText.mono.copyWith(
                        fontSize: 10,
                        color: cmd.status == 'running'
                            ? BubobTheme.of(context).accent
                            : cmd.status == 'failed'
                                ? NexoColors.danger
                                : NexoColors.success,
                      ),
                    ),
                  ],
                ),
                if (cmd.command.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    '\$ ${cmd.command}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textPrimary),
                  ),
                ],
                if (cmd.outputTail.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    cmd.outputTail,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}
