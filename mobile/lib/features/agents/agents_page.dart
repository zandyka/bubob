import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/bubob_face.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import 'ai_console_card.dart';
import 'approval_card.dart';

/// AI agents: requests waiting on you, sessions running on the PC, the console and recent runs.
class AgentsPage extends StatelessWidget {
  const AgentsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    return BubobScaffold(
      title: 'AI agents',
      subtitle: 'Watch and steer the coding agents on your PC.',
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshSnapshot);
      },
      children: const [
        _Approvals(),
        _LiveSessions(),
        SectionHeader('Console'),
        AiConsoleCard(),
        _RecentRuns(),
      ],
    );
  }
}

class _Approvals extends StatelessWidget {
  const _Approvals();

  @override
  Widget build(BuildContext context) {
    final items = context.select<RemoteController, List<PendingApprovalItem>>((c) => c.snapshot.pendingApprovals);
    if (items.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Waiting for you'),
        for (final item in items) ...[
          ApprovalCard(item: item),
          const SizedBox(height: BubobSpace.s),
        ],
      ],
    );
  }
}

class _LiveSessions extends StatelessWidget {
  const _LiveSessions();

  @override
  Widget build(BuildContext context) {
    final agents = context.select<RemoteController, List<LiveAgentSession>>((c) => c.snapshot.agents);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('On your PC now'),
        if (agents.isEmpty)
          const BubobCard(
            child: EmptyState(
              compact: true,
              mood: BubobMood.sleepy,
              title: 'No agents running',
              message: 'When Antigravity, Claude Code, Codex or Hermes works on your PC, it shows up here.',
            ),
          )
        else
          BubobGroup(
            children: [
              for (final a in agents.take(12))
                BubobRow(
                  icon: Icons.smart_toy_outlined,
                  iconColor: a.status == 'working' ? BubobTheme.of(context).accent : null,
                  title: a.project.isEmpty ? a.label : '${a.label} · ${a.project}',
                  subtitle: a.latestSummary.isEmpty ? a.status : a.latestSummary,
                  trailing: a.status == 'working' ? const LiveDot() : Text(a.status, style: NexoText.caption),
                ),
            ],
          ),
      ],
    );
  }
}

class _RecentRuns extends StatelessWidget {
  const _RecentRuns();

  @override
  Widget build(BuildContext context) {
    final runs = context.select<RemoteController, List<AgentRun>>((c) => c.snapshot.agentRuns);
    if (runs.length <= 1) return const SizedBox.shrink();
    final sorted = [...runs]..sort((a, b) => b.startedAt.compareTo(a.startedAt));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Recent requests'),
        BubobGroup(
          children: [
            for (final r in sorted.take(8))
              BubobRow(
                icon: r.isRunning ? Icons.play_circle_outline_rounded : Icons.history_rounded,
                iconColor: r.isRunning ? BubobTheme.of(context).accent : null,
                title: r.prompt.isEmpty ? agentCliLabel(r.cli) : r.prompt,
                subtitle: [
                  agentCliLabel(r.cli),
                  r.status,
                  if (r.costUsd != null && r.costUsd! > 0) '\$${r.costUsd!.toStringAsFixed(2)}',
                ].join(' · '),
                subtitleLines: 1,
              ),
          ],
        ),
      ],
    );
  }
}
