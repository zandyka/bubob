import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';

/// Pulse-tab "AI console": the live tail of the agent session on the PC plus a
/// small composer to send a prompt to Claude Code / Codex / Gemini.
class AiConsoleCard extends StatefulWidget {
  const AiConsoleCard({super.key});

  @override
  State<AiConsoleCard> createState() => _AiConsoleCardState();
}

class _AiConsoleCardState extends State<AiConsoleCard> {
  static const _clis = ['claude_code', 'codex', 'gemini'];
  static const _visibleLines = 6;

  final TextEditingController _promptCtrl = TextEditingController();
  String? _cli;
  String? _cwd;
  bool _sending = false;
  String? _stoppingId;
  String? _error;

  @override
  void dispose() {
    _promptCtrl.dispose();
    super.dispose();
  }

  String _effectiveCli(HubSnapshot snap) {
    final picked = _cli;
    if (picked != null) return picked;
    return _clis.contains(snap.defaultAgentCli) ? snap.defaultAgentCli : _clis.first;
  }

  String? _effectiveCwd(HubSnapshot snap) {
    final picked = _cwd;
    if (picked != null && snap.agentWorkspaces.contains(picked)) return picked;
    return snap.agentWorkspaces.isEmpty ? null : snap.agentWorkspaces.first;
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

  static String _friendlyError(Object e) {
    final msg = e.toString().replaceFirst('Exception: ', '');
    if (msg.startsWith('TimeoutException')) return 'Your PC took too long to answer. Try again in a moment.';
    if (msg.startsWith('SocketException') || msg.startsWith('ClientException')) {
      return 'Bubob can\'t reach your PC right now.';
    }
    return msg;
  }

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
      HapticFeedback.mediumImpact();
      if (mounted) _promptCtrl.clear();
    } catch (e) {
      if (mounted) setState(() => _error = _friendlyError(e));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _stop(RemoteController ctrl, AgentRun run) async {
    HapticFeedback.lightImpact();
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

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();
    final snap = ctrl.snapshot;
    final feed = snap.agentFeed;
    final cli = _effectiveCli(snap);
    final cwd = _effectiveCwd(snap);

    final latestRun = _latestRun(snap.agentRuns);
    final running = latestRun?.isRunning ?? false;

    final lines = feed.lines.length > _visibleLines
        ? feed.lines.sublist(feed.lines.length - _visibleLines)
        : feed.lines;

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      decoration: bubobGlassBox(
        radius: 20,
        borderColor: running ? NexoColors.accentBorder : NexoColors.border,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header
          Row(
            children: [
              const Icon(Icons.chat_bubble_outline_rounded, size: 15, color: NexoColors.textSecondary),
              const SizedBox(width: 7),
              const Text('AI console', style: NexoText.sectionLabel),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  feed.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11.5, color: NexoColors.textMuted),
                ),
              ),
              if (running) ...[
                Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(color: NexoColors.accent, shape: BoxShape.circle),
                ),
                const SizedBox(width: 5),
                const Text('working', style: TextStyle(fontSize: 11.5, color: NexoColors.accent)),
              ],
            ],
          ),
          const SizedBox(height: 10),

          // Live feed tail
          if (lines.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 6),
              child: Text(
                'Nothing happening yet. When Claude Code, Codex or Gemini gets busy on your PC, you\'ll see it here.',
                style: TextStyle(fontSize: 12.5, height: 1.45, color: NexoColors.textMuted),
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

          // Agent picker + workspace
          Row(
            children: [
              for (final id in _clis) ...[
                _AgentChip(
                  label: agentCliLabel(id),
                  selected: id == cli,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    setState(() => _cli = id);
                  },
                ),
                const SizedBox(width: 6),
              ],
            ],
          ),
          if (snap.agentWorkspaces.isNotEmpty) ...[
            const SizedBox(height: 8),
            Container(
              height: 38,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                color: NexoColors.bg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: NexoColors.border),
              ),
              child: Row(
                children: [
                  const Icon(Icons.folder_outlined, size: 16, color: NexoColors.textMuted),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        value: cwd,
                        isExpanded: true,
                        isDense: true,
                        dropdownColor: NexoColors.surfaceRaised,
                        iconEnabledColor: NexoColors.textSecondary,
                        style: const TextStyle(fontSize: 12.5, color: NexoColors.textPrimary),
                        items: [
                          for (final w in snap.agentWorkspaces)
                            DropdownMenuItem<String>(
                              value: w,
                              child: Text(_folderName(w), maxLines: 1, overflow: TextOverflow.ellipsis),
                            ),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _cwd = v);
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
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
                    fillColor: NexoColors.bg,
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
                      borderSide: const BorderSide(color: NexoColors.accent),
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
          NexoColors.accent,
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
      'running' => ('$who is working on it', NexoColors.accent),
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
          color: selected ? NexoColors.accentMuted : NexoColors.surfaceRaised,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: selected ? NexoColors.accentBorder : NexoColors.border),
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
