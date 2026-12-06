import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/connection_chip.dart';
import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/bubob_face.dart';
import '../../ui/buttons.dart';
import '../../ui/haptics.dart';
import '../../ui/now_playing.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/segmented.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import '../agents/agents_page.dart';
import '../agents/approval_card.dart';
import '../screen/remote_screen_page.dart';
import '../timers/timers_page.dart';
import 'pulse_sheets.dart';
import 'pulse_work_cards.dart';

/// Pulse: Bubob's face, what the PC is up to, agents waiting on you and PC health.
class PulseTab extends StatelessWidget {
  const PulseTab({super.key});

  @override
  Widget build(BuildContext context) {
    final loading = context.select<RemoteController, bool>((c) => !c.hasSnapshot && (c.isConnecting || c.isConnected));
    final ctrl = context.read<RemoteController>();

    return BubobPage(
      title: 'Pulse',
      actions: const [ConnectionChip()],
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshSnapshot);
      },
      children: loading
          ? const [
              _PulseHero(),
              SizedBox(height: BubobSpace.l),
              SkeletonCards(count: 4, height: 110),
            ]
          : const [
              _PulseHero(),
              _ApprovalsSection(),
              _PrayerCard(),
              PulseMonevCard(),
              PulseBriefCard(),
              _AgentsSection(),
              _NowPlayingSection(),
              _CodingSection(),
              _PomodoroSection(),
              _HealthSection(),
              _ProcessesSection(),
            ],
    );
  }
}

// ---------------------------------------------------------------------------
// Hero: Bubob's face, greeting, coding today, glances and quick actions
// ---------------------------------------------------------------------------

class _PulseHero extends StatefulWidget {
  const _PulseHero();

  @override
  State<_PulseHero> createState() => _PulseHeroState();
}

class _PulseHeroState extends State<_PulseHero> {
  BubobMood? _pokeMood;
  Timer? _pokeTimer;
  final List<DateTime> _pokes = [];

  @override
  void dispose() {
    _pokeTimer?.cancel();
    super.dispose();
  }

  /// Poke Bubob: wink, three quick pokes = in love, five = dizzy.
  void _poke() {
    Haptics.selection();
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

  @override
  Widget build(BuildContext context) {
    final h = context.select<RemoteController,
        ({BubobMood mood, bool connected, bool playing, CodingStats coding, int quota, PomodoroState pomo, bool standby})>(
      (c) {
        final s = c.snapshot;
        return (
          mood: moodForHub(s, connected: c.isConnected),
          connected: c.isConnected,
          playing: s.media.isPlaying,
          coding: s.coding,
          quota: s.ai.antigravityQuota.remainingPercent,
          pomo: s.pomodoro,
          standby: s.standbyActive,
        );
      },
    );
    final ctrl = context.read<RemoteController>();
    final mood = _pokeMood ?? h.mood;

    return Container(
      padding: const EdgeInsets.fromLTRB(BubobSpace.gutter, 0, BubobSpace.gutter, BubobSpace.l),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(BubobRadii.m),
          topRight: Radius.circular(BubobRadii.m),
          bottomLeft: Radius.circular(BubobRadii.xl + 4),
          bottomRight: Radius.circular(BubobRadii.xl + 4),
        ),
        border: Border.all(color: NexoColors.borderSubtle),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Padding(
              padding: const EdgeInsets.only(top: BubobSpace.l, bottom: BubobSpace.s),
              child: BubobFace(
                mood: mood,
                width: 66,
                bobbing: h.playing && mood == BubobMood.inLove,
                onPoke: _poke,
              ),
            ),
          ),
          Text(
            h.connected ? bubobGreeting(DateTime.now()) : 'Waiting for your PC',
            style: const TextStyle(fontSize: 14, color: NexoColors.textSecondary, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: BubobSpace.xs),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                formatDurationShort(h.coding.todaySeconds),
                style: NexoText.display(44, color: h.coding.isCodingNow ? BubobTheme.of(context).accent : NexoColors.textPrimary),
              ),
              const SizedBox(width: BubobSpace.s),
              const Flexible(
                child: Text('coding today', style: TextStyle(fontSize: 14, color: NexoColors.textMuted)),
              ),
            ],
          ),
          const SizedBox(height: BubobSpace.l),
          Container(
            height: 44,
            decoration: BoxDecoration(
              color: const Color(0x0FFFFFFF),
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: NexoColors.borderSubtle),
            ),
            child: Row(
              children: [
                _Glance(
                  icon: Icons.speed_rounded,
                  text: '${h.quota}%',
                  semantics: 'Antigravity quota ${h.quota} percent left',
                  tone: h.quota <= 20 ? NexoColors.danger : null,
                ),
                const _GlanceDivider(),
                _Glance(
                  icon: Icons.local_fire_department_outlined,
                  text: '${h.coding.streakDays}d',
                  semantics: '${h.coding.streakDays} day coding streak',
                ),
                const _GlanceDivider(),
                _Glance(
                  icon: Icons.timer_outlined,
                  text: formatClock(h.pomo.remainingSec),
                  semantics: h.pomo.running ? 'Focus timer running. Pause' : 'Focus timer. Start',
                  tone: h.pomo.running ? BubobTheme.of(context).accent : null,
                  onTap: () => runGuarded(context, () => ctrl.pomodoroAction('toggle')),
                ),
              ],
            ),
          ),
          const SizedBox(height: BubobSpace.m),
          Row(
            children: [
              Expanded(
                flex: 6,
                child: BubobButton(
                  expand: true,
                  label: 'Live screen',
                  icon: Icons.cast_rounded,
                  compact: true,
                  onPressed: () => RemoteScreenPage.open(context),
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              Expanded(
                flex: 5,
                child: BubobButton.secondary(
                  expand: true,
                  label: 'Ask',
                  icon: Icons.visibility_outlined,
                  compact: true,
                  onPressed: () => showAskPcSheet(context),
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              BubobIconButton(
                icon: Icons.nightlight_round,
                label: h.standby ? 'Turn off the standby screen' : 'Show the standby screen on the PC',
                active: h.standby,
                size: 40,
                onPressed: () => runGuarded(context, () => ctrl.toggleStandbyDisplay()),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _GlanceDivider extends StatelessWidget {
  const _GlanceDivider();

  @override
  Widget build(BuildContext context) =>
      const SizedBox(width: 1, height: 18, child: ColoredBox(color: NexoColors.border));
}

class _Glance extends StatelessWidget {
  final IconData icon;
  final String text;
  final String semantics;
  final Color? tone;
  final VoidCallback? onTap;

  const _Glance({required this.icon, required this.text, required this.semantics, this.tone, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Semantics(
        label: semantics,
        button: onTap != null,
        excludeSemantics: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: onTap == null
              ? null
              : () {
                  Haptics.light();
                  onTap!();
                },
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: NexoColors.textMuted),
              const SizedBox(width: 6),
              Text(text, style: NexoText.mono.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700, color: tone)),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Approvals waiting on you
// ---------------------------------------------------------------------------

class _ApprovalsSection extends StatelessWidget {
  const _ApprovalsSection();

  @override
  Widget build(BuildContext context) {
    final items = context.select<RemoteController, List<PendingApprovalItem>>((c) => c.snapshot.pendingApprovals);
    if (items.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(items.length == 1 ? 'Waiting for you' : '${items.length} requests waiting for you'),
        for (final item in items.take(5)) ...[
          ApprovalCard(item: item),
          const SizedBox(height: BubobSpace.s),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Next prayer
// ---------------------------------------------------------------------------

class _PrayerCard extends StatelessWidget {
  const _PrayerCard();

  @override
  Widget build(BuildContext context) {
    final prayer = context.select<RemoteController, PrayerTimesState?>((c) => c.snapshot.prayer);
    final next = prayer?.next;
    if (prayer == null || next == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: BubobSpace.l),
      child: BubobCard(
        padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l, vertical: BubobSpace.m),
        onTap: () => pushPage<void>(context, const TimersPage()),
        child: Row(
          children: [
            const RowIcon(Icons.mosque_outlined),
            const SizedBox(width: BubobSpace.m),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${prayerLabel(next.name)} at ${formatTimeOfDay(next.at)}', style: NexoText.title),
                  SecondTicker(
                    builder: (context, now) => Text(
                      [formatRelativeFuture(next.at, now), if (prayer.label.isNotEmpty) prayer.label].join(' · '),
                      style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                    ),
                  ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, color: NexoColors.textMuted),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// AI agents summary
// ---------------------------------------------------------------------------

class _AgentsSection extends StatelessWidget {
  const _AgentsSection();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (List<LiveAgentSession>, List<AgentRun>, AgentFeed)>(
      (c) => (c.snapshot.agents, c.snapshot.agentRuns, c.snapshot.agentFeed),
    );
    final (agents, runs, feed) = s;
    AgentRun? latest;
    for (final r in runs) {
      if (latest == null || r.startedAt > latest.startedAt) latest = r;
    }
    final vibe = feed.vibecode;
    void open() => pushPage<void>(context, const AgentsPage());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader('AI agents', actionLabel: 'Open console', onAction: open),
        BubobGroup(
          children: [
            if (vibe != null)
              BubobRow(
                icon: Icons.auto_awesome_rounded,
                iconColor: vibe.status == 'working' ? BubobTheme.of(context).accent : null,
                title: vibe.focus.isNotEmpty ? vibe.focus : '${vibe.ideLabel} is active',
                subtitle: [
                  if (vibe.project.isNotEmpty) vibe.project,
                  if (vibe.steps.isNotEmpty)
                    '${vibe.steps.where((x) => x.status == 'done').length}/${vibe.steps.length} steps',
                  if (vibe.changedFilesCount > 0) '${vibe.changedFilesCount} files changed',
                ].join(' · '),
                chevron: true,
                onTap: open,
              ),
            for (final a in agents.take(3))
              BubobRow(
                icon: Icons.smart_toy_outlined,
                iconColor: a.status == 'working' ? BubobTheme.of(context).accent : null,
                title: a.project.isEmpty ? a.label : '${a.label} · ${a.project}',
                subtitle: a.latestSummary.isEmpty ? a.status : a.latestSummary,
                subtitleLines: 1,
                trailing: a.status == 'working' ? const LiveDot() : null,
                onTap: open,
              ),
            if (latest != null)
              BubobRow(
                icon: latest.isRunning ? Icons.play_circle_outline_rounded : Icons.check_circle_outline_rounded,
                iconColor: latest.isRunning ? BubobTheme.of(context).accent : null,
                title: latest.isRunning
                    ? '${agentCliLabel(latest.cli)} is working on your request'
                    : 'Last request: ${latest.status}',
                subtitle: latest.prompt,
                subtitleLines: 1,
                chevron: true,
                onTap: open,
              ),
            if (vibe == null && agents.isEmpty && latest == null)
              BubobRow(
                icon: Icons.auto_awesome_outlined,
                title: 'Ask an agent to do something',
                subtitle: 'Claude Code, Codex, Gemini or Antigravity on your PC.',
                chevron: true,
                onTap: open,
              ),
          ],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Now playing
// ---------------------------------------------------------------------------

class _NowPlayingSection extends StatelessWidget {
  const _NowPlayingSection();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (MediaNowPlaying, SyncedLyricsState)>(
      (c) => (c.snapshot.media, c.snapshot.lyrics),
    );
    final (media, lyrics) = s;
    if (!media.active) return const SizedBox.shrink();
    final ctrl = context.read<RemoteController>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Now playing'),
        BubobCard(
          child: NowPlayingStrip(
            media: media,
            lyrics: lyrics,
            onControl: (a) => runGuarded(context, () => ctrl.mediaAction(a)),
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Coding, AI tokens and the Antigravity quota
// ---------------------------------------------------------------------------

class _CodingSection extends StatelessWidget {
  const _CodingSection();

  static String _resetIn(int? resetAt) {
    if (resetAt == null) return '';
    final diffMs = resetAt - DateTime.now().millisecondsSinceEpoch;
    if (diffMs <= 60000) return 'resets in under a minute';
    final mins = diffMs ~/ 60000;
    final h = mins ~/ 60;
    final m = mins % 60;
    return h > 0 ? 'resets in ${h}h ${m}m' : 'resets in ${m}m';
  }

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (CodingStats, AiTokenStats)>((c) => (c.snapshot.coding, c.snapshot.ai));
    final (coding, ai) = s;
    final q = ai.antigravityQuota;
    final quotaColor = q.remainingPercent <= 20
        ? NexoColors.danger
        : q.remainingPercent <= 45
            ? BubobTheme.of(context).accent
            : NexoColors.textPrimary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Coding and AI'),
        BubobCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: StatFigure(
                      label: coding.isCodingNow ? 'Coding now' : 'Today',
                      value: formatDurationShort(coding.todaySeconds),
                      sub: coding.activeApp == null
                          ? null
                          : coding.activeProject != null
                              ? '${coding.activeApp} · ${coding.activeProject}'
                              : coding.activeApp,
                      tone: coding.isCodingNow ? BubobTheme.of(context).accent : null,
                      size: 26,
                    ),
                  ),
                  Expanded(
                    child: StatFigure(
                      label: 'This week',
                      value: formatDurationShort(coding.weekSeconds),
                      sub: '${coding.streakDays} day streak',
                      size: 26,
                    ),
                  ),
                ],
              ),
              const Padding(padding: EdgeInsets.symmetric(vertical: BubobSpace.l), child: Divider()),
              Row(
                children: [
                  Expanded(
                    child: StatFigure(
                      label: 'AI tokens today',
                      value: formatTokensCompact(ai.todayTokens),
                      sub: '\$${ai.todayCostUsd.toStringAsFixed(2)} today',
                      size: 26,
                    ),
                  ),
                  Expanded(
                    child: StatFigure(
                      label: 'This month',
                      value: formatTokensCompact(ai.monthTokens),
                      sub: '\$${ai.monthCostUsd.toStringAsFixed(2)}',
                      size: 26,
                    ),
                  ),
                ],
              ),
              if (ai.sources.isNotEmpty) ...[
                const SizedBox(height: BubobSpace.m),
                for (final src in ai.sources.take(6))
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            src.estimated ? '${src.label} (estimate)' : src.label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13, color: NexoColors.textSecondary),
                          ),
                        ),
                        Text(
                          '${formatTokensCompact(src.todayTokens)} · \$${src.todayCostUsd.toStringAsFixed(2)}',
                          style: NexoText.mono.copyWith(fontSize: 13),
                        ),
                      ],
                    ),
                  ),
              ],
              const Padding(padding: EdgeInsets.symmetric(vertical: BubobSpace.l), child: Divider()),
              Row(
                children: [
                  Expanded(
                    child: Text('Antigravity · ${q.windowHours}h window', style: NexoText.title.copyWith(fontSize: 14)),
                  ),
                  Text('${q.remainingPercent}%', style: NexoText.metric(18, color: quotaColor)),
                ],
              ),
              const SizedBox(height: BubobSpace.s),
              BubobProgressBar(value: q.remainingPercent / 100.0, color: quotaColor, height: 6),
              const SizedBox(height: BubobSpace.s),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      [
                        '${formatTokensCompact(q.remainingTokens)} of ${formatTokensCompact(q.limitTokens)} left',
                        if (_resetIn(q.resetAt).isNotEmpty) _resetIn(q.resetAt),
                      ].join(' · '),
                      style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                    ),
                  ),
                  BubobButton.ghost(label: 'Calibrate', compact: true, onPressed: () => showQuotaSheet(context, q)),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Pomodoro (synced with the notch)
// ---------------------------------------------------------------------------

class _PomodoroSection extends StatelessWidget {
  const _PomodoroSection();

  @override
  Widget build(BuildContext context) {
    final pomo = context.select<RemoteController, PomodoroState>((c) => c.snapshot.pomodoro);
    final ctrl = context.read<RemoteController>();
    final phase = switch (pomo.phase) {
      'focus' => 'Focus',
      'short_break' => 'Short break',
      'long_break' => 'Long break',
      _ => pomo.phase.replaceAll('_', ' '),
    };
    final progress = pomo.totalSec > 0 ? (pomo.totalSec - pomo.remainingSec) / pomo.totalSec : 0.0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Focus timer'),
        BubobCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '$phase · ${pomo.completedFocusCycles} done',
                          style: const TextStyle(fontSize: 13, color: NexoColors.textSecondary, fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 2),
                        Text(formatClock(pomo.remainingSec), style: NexoText.display(36)),
                      ],
                    ),
                  ),
                  BubobIconButton(
                    icon: Icons.refresh_rounded,
                    label: 'Reset focus timer',
                    onPressed: () => runGuarded(context, () => ctrl.pomodoroAction('reset')),
                  ),
                  const SizedBox(width: BubobSpace.s),
                  BubobIconButton(
                    icon: Icons.skip_next_rounded,
                    label: 'Skip to the next phase',
                    onPressed: () => runGuarded(context, () => ctrl.pomodoroAction('skip')),
                  ),
                  const SizedBox(width: BubobSpace.s),
                  BubobButton(
                    label: pomo.running ? 'Pause' : 'Start',
                    compact: true,
                    onPressed: () => runGuarded(context, () => ctrl.pomodoroAction('toggle')),
                  ),
                ],
              ),
              const SizedBox(height: BubobSpace.m),
              BubobProgressBar(value: progress, color: pomo.running ? BubobTheme.of(context).accent : NexoColors.textMuted),
            ],
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// PC health
// ---------------------------------------------------------------------------

class _HealthSection extends StatelessWidget {
  const _HealthSection();

  @override
  Widget build(BuildContext context) {
    final t = context.select<RemoteController, TelemetryData>((c) => c.snapshot.telemetry);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader('PC health', trailing: Text(t.hostname, style: NexoText.caption)),
        BubobCard(
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: StatFigure(
                      label: 'Processor',
                      value: '${t.cpuPercent.toStringAsFixed(0)}%',
                      tone: t.cpuPercent >= 90 ? NexoColors.danger : null,
                    ),
                  ),
                  Expanded(
                    child: StatFigure(
                      label: 'Memory',
                      value: '${t.ramUsedGb.toStringAsFixed(1)} GB',
                      sub: '${t.ramPercent.toStringAsFixed(0)}% of ${t.ramTotalGb.toStringAsFixed(0)} GB',
                    ),
                  ),
                ],
              ),
              const Padding(padding: EdgeInsets.symmetric(vertical: BubobSpace.l), child: Divider()),
              Row(
                children: [
                  Expanded(
                    child: t.hasBattery
                        ? StatFigure(
                            label: 'Battery',
                            value: '${t.batteryPercent}%',
                            sub: t.isCharging ? 'Plugged in' : 'On battery',
                            tone: !t.isCharging && t.batteryPercent <= 15 ? NexoColors.danger : null,
                          )
                        : StatFigure(
                            label: 'Disk C:',
                            value: '${t.diskPercent.toStringAsFixed(0)}%',
                            sub: '${t.diskUsedGb.toStringAsFixed(0)} of ${t.diskTotalGb.toStringAsFixed(0)} GB',
                          ),
                  ),
                  Expanded(
                    child: StatFigure(
                      label: 'Network',
                      value: '${t.netDownKbps.toStringAsFixed(0)} KB/s',
                      sub: 'Up ${t.netUpKbps.toStringAsFixed(0)} KB/s',
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ProcessesSection extends StatelessWidget {
  const _ProcessesSection();

  @override
  Widget build(BuildContext context) {
    final procs = context.select<RemoteController, List<ProcessInfo>>((c) => c.snapshot.topProcesses);
    if (procs.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Using the most memory'),
        BubobGroup(
          children: [
            for (final p in procs.take(5))
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l, vertical: 13),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        p.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: NexoColors.textPrimary),
                      ),
                    ),
                    Text('${p.memMb.toStringAsFixed(0)} MB', style: NexoText.mono.copyWith(fontSize: 13, color: NexoColors.textSecondary)),
                  ],
                ),
              ),
          ],
        ),
      ],
    );
  }
}
