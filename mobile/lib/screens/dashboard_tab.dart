import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/ai_console_card.dart';
import '../widgets/bubob_face.dart';
import '../widgets/now_playing_strip.dart';
import 'remote_screen_page.dart';

class DashboardTab extends StatelessWidget {
  const DashboardTab({super.key});

  void _openQuotaCalibrateSheet(BuildContext context, AntigravityQuotaState q) {
    final ctrl = context.read<RemoteController>();
    final pctCtrl = TextEditingController(text: '${q.remainingPercent}');
    final limitCtrl = TextEditingController(text: (q.limitTokens / 1000000).toStringAsFixed(1));

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Calibrate Antigravity quota',
                style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w500, fontSize: 14)),
            const SizedBox(height: 4),
            const Text('Sinkronkan persentase sisa kuota dengan indikator di Antigravity agar tracking akurat.',
                style: TextStyle(color: NexoColors.textSecondary, fontSize: 12)),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: pctCtrl,
                    keyboardType: TextInputType.number,
                    style: NexoText.mono.copyWith(fontSize: 14),
                    decoration: InputDecoration(
                      labelText: 'Sisa kuota (%)',
                      labelStyle: const TextStyle(fontSize: 12, color: NexoColors.textSecondary),
                      filled: true,
                      fillColor: NexoColors.bg,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: limitCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    style: NexoText.mono.copyWith(fontSize: 14),
                    decoration: InputDecoration(
                      labelText: 'Budget (M tok / 5h)',
                      labelStyle: const TextStyle(fontSize: 12, color: NexoColors.textSecondary),
                      filled: true,
                      fillColor: NexoColors.bg,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                final pct = double.tryParse(pctCtrl.text.trim())?.clamp(0.0, 100.0);
                final limM = double.tryParse(limitCtrl.text.trim());
                await ctrl.calibrateAntigravityQuota(
                  remainingPercent: pct,
                  limitTokens: limM != null ? (limM * 1000000).round() : null,
                );
                if (ctx.mounted) Navigator.pop(ctx);
              },
              style: FilledButton.styleFrom(
                backgroundColor: NexoColors.textPrimary,
                foregroundColor: NexoColors.bg,
                padding: const EdgeInsets.symmetric(vertical: 13),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
              ),
              child: const Text('Sync Quota', style: TextStyle(fontWeight: FontWeight.w600)),
            ),
          ],
        ),
      ),
    ).whenComplete(() {
      pctCtrl.dispose();
      limitCtrl.dispose();
    });
  }

  String _formatResetCountdown(int? resetAt) {
    if (resetAt == null) return '';
    final diffMs = resetAt - DateTime.now().millisecondsSinceEpoch;
    if (diffMs <= 60000) return '<1m';
    final mins = diffMs ~/ 60000;
    final h = mins ~/ 60;
    final m = mins % 60;
    return h > 0 ? '${h}h ${m}m' : '${m}m';
  }

  void _openAskScreenSheet(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    final qCtrl = TextEditingController();
    String? answer;
    String? error;
    bool busy = false;
    bool includeScreen = true;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Text('Ask about PC screen',
                      style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
                  const Spacer(),
                  GestureDetector(
                    onTap: () => setModalState(() => includeScreen = !includeScreen),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: includeScreen ? NexoColors.accentMuted : NexoColors.surfaceRaised,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: includeScreen ? NexoColors.accentBorder : NexoColors.border),
                      ),
                      child: Text(
                        includeScreen ? 'Screen attached' : 'Text only',
                        style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textPrimary),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: qCtrl,
                      style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13),
                      decoration: InputDecoration(
                        hintText: 'What is on my laptop screen?',
                        hintStyle: const TextStyle(color: NexoColors.textMuted),
                        filled: true,
                        fillColor: NexoColors.bg,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: NexoColors.border),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    height: 44,
                    child: FilledButton(
                      onPressed: busy
                          ? null
                          : () async {
                              final q = qCtrl.text.trim();
                              if (q.isEmpty) return;
                              setModalState(() {
                                busy = true;
                                error = null;
                              });
                              try {
                                final res = await ctrl.askPcScreen(q, includeScreen: includeScreen);
                                setModalState(() {
                                  answer = res;
                                  busy = false;
                                });
                              } catch (e) {
                                setModalState(() {
                                  error = e.toString().replaceFirst('Exception: ', '');
                                  busy = false;
                                });
                              }
                            },
                      style: FilledButton.styleFrom(
                        backgroundColor: NexoColors.textPrimary,
                        foregroundColor: NexoColors.bg,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                      ),
                      child: Text(busy ? '...' : 'Ask', style: const TextStyle(fontWeight: FontWeight.w600)),
                    ),
                  ),
                ],
              ),
              if (error != null) ...[
                const SizedBox(height: 12),
                Text(error!, style: const TextStyle(color: NexoColors.danger, fontSize: 12)),
              ],
              if (answer != null) ...[
                const SizedBox(height: 12),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 260),
                  child: SingleChildScrollView(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: NexoColors.bg,
                        borderRadius: BorderRadius.circular(9),
                        border: Border.all(color: NexoColors.border),
                      ),
                      child: SelectableText(
                        answer!,
                        style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5, height: 1.45),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    ).whenComplete(qCtrl.dispose);
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();
    final snap = ctrl.snapshot;
    final t = snap.telemetry;
    final coding = snap.coding;
    final ai = snap.ai;
    final pomo = snap.pomodoro;

    return RefreshIndicator(
      color: NexoColors.accent,
      backgroundColor: NexoColors.surface,
      onRefresh: () => ctrl.refreshSnapshot(),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 4, 18, 28),
        children: [
          _PulseHero(
            snap: snap,
            connected: ctrl.isConnected,
            onAsk: () => _openAskScreenSheet(context),
            onLiveScreen: () {
              HapticFeedback.mediumImpact();
              RemoteScreenPage.open(context);
            },
            onStandby: () {
              HapticFeedback.lightImpact();
              ctrl.toggleStandbyDisplay();
            },
            onPomodoro: () {
              HapticFeedback.lightImpact();
              ctrl.pomodoroAction('toggle');
            },
          ),
          const SizedBox(height: 14),

          // Talk to Claude Code / Codex / Gemini on the PC.
          const AiConsoleCard(),
          const SizedBox(height: 14),

          // Pending agent approvals — same banner as the desktop notch.
          ...snap.pendingApprovals.map(
            (item) => Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
              decoration: BoxDecoration(
                color: NexoColors.notch,
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: NexoColors.accentBorder),
                boxShadow: const [
                  BoxShadow(color: Color(0x33F97316), blurRadius: 18, spreadRadius: -6),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const BubobFace(mood: BubobMood.alert, width: 36),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          item.title,
                          style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 13.5),
                        ),
                      ),
                    ],
                  ),
                  if (item.detail.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(
                      item.detail,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: NexoText.mono.copyWith(fontSize: 11.5, color: NexoColors.textSecondary),
                    ),
                  ],
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: _PillButton(
                          label: 'Deny',
                          onTap: () {
                            HapticFeedback.lightImpact();
                            ctrl.resolveApproval(item.id, 'deny');
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _PillButton(
                          label: 'Allow',
                          primary: true,
                          onTap: () {
                            HapticFeedback.mediumImpact();
                            ctrl.resolveApproval(item.id, 'allow');
                          },
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          // Live local AI agents (Antigravity / Claude Code / Codex / Hermes)
          if (snap.agents.isNotEmpty) ...[
          const Divider(color: NexoColors.borderSubtle, height: 1),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('AI agents', style: NexoText.sectionLabel),
                const SizedBox(height: 10),
                ...snap.agents.take(3).map(
                        (a) => Container(
                          margin: const EdgeInsets.only(bottom: 6),
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                          decoration: BoxDecoration(
                            color: NexoColors.surface,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: a.status == 'working' ? NexoColors.accentBorder : NexoColors.border,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    width: 6,
                                    height: 6,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: a.status == 'working' ? NexoColors.accent : NexoColors.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(width: 7),
                                  Text(a.label,
                                      style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600)),
                                  const SizedBox(width: 6),
                                  Text(a.project, style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted)),
                                  const Spacer(),
                                  Text(
                                    a.status,
                                    style: NexoText.mono.copyWith(
                                      fontSize: 10,
                                      color: a.status == 'working' ? NexoColors.accent : NexoColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                a.latestSummary,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 11.5, color: NexoColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                      ),
              ],
            ),
          ),
          ],

          const Divider(color: NexoColors.borderSubtle, height: 1),

          if (snap.media.active) ...[
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: NowPlayingStrip(
                media: snap.media,
                lyrics: snap.lyrics,
                onControl: (act) => ctrl.mediaAction(act),
              ),
            ),
            const Divider(color: NexoColors.borderSubtle, height: 1),
          ],

          // Section 1: Coding Hours (flat architectural section, zero puffy bubble)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Text('Coding', style: NexoText.sectionLabel),
                    if (coding.isCodingNow) ...[
                      const SizedBox(width: 8),
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(color: NexoColors.accent, shape: BoxShape.circle),
                      ),
                      const SizedBox(width: 5),
                      Text('active', style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textPrimary)),
                    ],
                    const Spacer(),
                    Text(
                      '7d ${formatDurationShort(coding.weekSeconds)} · ${coding.streakDays}d streak',
                      style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textSecondary),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(formatDurationShort(coding.todaySeconds), style: NexoText.metric(36)),
                if (coding.activeApp != null) ...[
                  const SizedBox(height: 6),
                  Text(
                    coding.activeProject != null
                        ? '${coding.activeApp} / ${coding.activeProject}'
                        : coding.activeApp!,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: NexoColors.textSecondary),
                  ),
                ],
              ],
            ),
          ),

          const Divider(color: NexoColors.borderSubtle, height: 1),

          // Section 2: Antigravity Remaining Quota + AI Token Spend
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Antigravity Remaining Model Quota Card
                Builder(
                  builder: (_) {
                    final q = ai.antigravityQuota;
                    final resetStr = _formatResetCountdown(q.resetAt);
                    final barColor = q.remainingPercent <= 20
                        ? NexoColors.danger
                        : q.remainingPercent <= 45
                            ? NexoColors.accent
                            : NexoColors.textPrimary;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 14),
                      padding: const EdgeInsets.all(12),
                      decoration: bubobGlassBox(radius: 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.speed_rounded, size: 15, color: NexoColors.accent),
                              const SizedBox(width: 6),
                              Text(
                                'Antigravity · ${q.windowHours}h',
                                style: const TextStyle(
                                  color: NexoColors.textPrimary,
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                              const Spacer(),
                              Text(
                                '${q.remainingPercent}%',
                                style: NexoText.metric(
                                  15,
                                  color: q.remainingPercent <= 20 ? NexoColors.danger : NexoColors.textPrimary,
                                ),
                              ),
                              const SizedBox(width: 8),
                              GestureDetector(
                                onTap: () => _openQuotaCalibrateSheet(context, q),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: NexoColors.surfaceRaised,
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: NexoColors.border),
                                  ),
                                  child: Text('Sync', style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textSecondary)),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(3),
                            child: LinearProgressIndicator(
                              minHeight: 4,
                              value: (q.remainingPercent / 100.0).clamp(0.0, 1.0),
                              backgroundColor: NexoColors.border,
                              valueColor: AlwaysStoppedAnimation(barColor),
                            ),
                          ),
                          const SizedBox(height: 7),
                          Row(
                            children: [
                              Text(
                                'Sisa ${formatTokensCompact(q.remainingTokens)} / ${formatTokensCompact(q.limitTokens)}',
                                style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textSecondary),
                              ),
                              const Spacer(),
                              if (resetStr.isNotEmpty)
                                Text(
                                  'reset $resetStr',
                                  style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.accent),
                                ),
                            ],
                          ),
                        ],
                      ),
                    );
                  },
                ),

                Row(
                  children: [
                    const Text('AI tokens', style: NexoText.sectionLabel),
                    const Spacer(),
                    Text(
                      'mo ${formatTokensCompact(ai.monthTokens)} · \$${ai.monthCostUsd.toStringAsFixed(2)}',
                      style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textSecondary),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Text(formatTokensCompact(ai.todayTokens), style: NexoText.metric(30)),
                    const SizedBox(width: 10),
                    Text(
                      '\$${ai.todayCostUsd.toStringAsFixed(2)}',
                      style: NexoText.metric(14, color: NexoColors.accent),
                    ),
                  ],
                ),
                if (ai.sources.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  ...ai.sources.map(
                    (s) => Padding(
                      padding: const EdgeInsets.only(bottom: 7),
                      child: Row(
                        children: [
                          Text(s.label, style: const TextStyle(fontSize: 12, color: NexoColors.textSecondary)),
                          if (s.estimated)
                            Padding(
                              padding: const EdgeInsets.only(left: 6),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                decoration: BoxDecoration(
                                  border: Border.all(color: NexoColors.border),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text('est', style: NexoText.mono.copyWith(fontSize: 9, color: NexoColors.textMuted)),
                              ),
                            ),
                          const Spacer(),
                          Text(
                            '${formatTokensCompact(s.todayTokens)} / \$${s.todayCostUsd.toStringAsFixed(2)}',
                            style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textPrimary),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),

          const Divider(color: NexoColors.borderSubtle, height: 1),

          // Section 3: Synchronized Pomodoro Timer
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 14),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${pomo.phase.replaceAll('_', ' ')} · cycle ${pomo.completedFocusCycles}',
                            style: const TextStyle(fontSize: 12, color: NexoColors.textSecondary),
                          ),
                          const SizedBox(height: 4),
                          Text(formatClock(pomo.remainingSec), style: NexoText.metric(28)),
                        ],
                      ),
                    ),
                    FilledButton(
                      onPressed: () {
                        HapticFeedback.lightImpact();
                        ctrl.pomodoroAction('toggle');
                      },
                      style: FilledButton.styleFrom(
                        backgroundColor: pomo.running ? NexoColors.accent : NexoColors.textPrimary,
                        foregroundColor: NexoColors.bg,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      ),
                      child: Text(pomo.running ? 'Pause' : 'Start', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                    ),
                    const SizedBox(width: 6),
                    _SmallIconBtn(
                      icon: Icons.refresh_rounded,
                      onTap: () => ctrl.pomodoroAction('reset'),
                    ),
                    const SizedBox(width: 6),
                    _SmallIconBtn(
                      icon: Icons.skip_next_rounded,
                      onTap: () => ctrl.pomodoroAction('skip'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: LinearProgressIndicator(
                    minHeight: 3,
                    value: pomo.totalSec > 0
                        ? ((pomo.totalSec - pomo.remainingSec) / pomo.totalSec).clamp(0.0, 1.0)
                        : 0,
                    backgroundColor: NexoColors.borderSubtle,
                    valueColor: AlwaysStoppedAnimation(pomo.running ? NexoColors.accent : NexoColors.textMuted),
                  ),
                ),
              ],
            ),
          ),

          const Divider(color: NexoColors.borderSubtle, height: 1),

          // Section 4: Hardware Telemetry 2x2 hairline matrix (no nested boxes)
          Padding(
            padding: const EdgeInsets.only(top: 14),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: _TelemetryCell(
                        label: 'CPU',
                        value: '${t.cpuPercent.toStringAsFixed(0)}%',
                        sub: t.hostname,
                      ),
                    ),
                    Container(width: 1, height: 48, color: NexoColors.borderSubtle),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.only(left: 16),
                        child: _TelemetryCell(
                          label: 'RAM',
                          value: '${t.ramUsedGb.toStringAsFixed(1)} GB',
                          sub: '${t.ramPercent.toStringAsFixed(0)}% / ${t.ramTotalGb.toStringAsFixed(0)}G',
                        ),
                      ),
                    ),
                  ],
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 14),
                  child: Divider(color: NexoColors.borderSubtle, height: 1),
                ),
                Row(
                  children: [
                    Expanded(
                      child: _TelemetryCell(
                        label: t.hasBattery ? 'Battery' : 'Disk C:',
                        value: t.hasBattery ? '${t.batteryPercent}%' : '${t.diskPercent.toStringAsFixed(0)}%',
                        sub: t.hasBattery
                            ? (t.isCharging ? 'AC power' : 'discharging')
                            : '${t.diskUsedGb.toStringAsFixed(0)} / ${t.diskTotalGb.toStringAsFixed(0)}G',
                      ),
                    ),
                    Container(width: 1, height: 48, color: NexoColors.borderSubtle),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.only(left: 16),
                        child: _TelemetryCell(
                          label: 'Network',
                          value: '↓ ${t.netDownKbps.toStringAsFixed(0)} KB/s',
                          sub: '↑ ${t.netUpKbps.toStringAsFixed(0)} KB/s',
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          if (snap.topProcesses.isNotEmpty) ...[
            const SizedBox(height: 16),
            const Divider(color: NexoColors.borderSubtle, height: 1),
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Top memory processes', style: NexoText.sectionLabel),
                  const SizedBox(height: 10),
                  ...snap.topProcesses.take(5).map(
                        (proc) => Padding(
                          padding: const EdgeInsets.only(bottom: 7),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  proc.name,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12, color: NexoColors.textPrimary),
                                ),
                              ),
                              Text(
                                '${proc.memMb.toStringAsFixed(0)} MB',
                                style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                      ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _TelemetryCell extends StatelessWidget {
  final String label;
  final String value;
  final String sub;

  const _TelemetryCell({required this.label, required this.value, required this.sub});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 11, color: NexoColors.textSecondary)),
        const SizedBox(height: 4),
        Text(value, style: NexoText.metric(20)),
        const SizedBox(height: 2),
        Text(sub, overflow: TextOverflow.ellipsis, style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted)),
      ],
    );
  }
}

/// Top of Pulse: a black notch card with Bubob's face — the phone-side twin of the desktop notch.
class _PulseHero extends StatelessWidget {
  final HubSnapshot snap;
  final bool connected;
  final VoidCallback onAsk;
  final VoidCallback onLiveScreen;
  final VoidCallback onStandby;
  final VoidCallback onPomodoro;

  const _PulseHero({
    required this.snap,
    required this.connected,
    required this.onAsk,
    required this.onLiveScreen,
    required this.onStandby,
    required this.onPomodoro,
  });

  static const _divider = SizedBox(
    width: 1,
    height: 16,
    child: ColoredBox(color: NexoColors.border),
  );

  @override
  Widget build(BuildContext context) {
    final mood = moodForHub(snap, connected: connected);
    final playing = snap.media.active && snap.media.status == 'playing';
    final q = snap.ai.antigravityQuota;
    final coding = snap.coding;
    final pomo = snap.pomodoro;

    return Container(
      padding: const EdgeInsets.fromLTRB(18, 0, 18, 16),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(14),
          topRight: Radius.circular(14),
          bottomLeft: Radius.circular(30),
          bottomRight: Radius.circular(30),
        ),
        border: Border.all(color: NexoColors.borderSubtle),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Padding(
              padding: const EdgeInsets.only(top: 14, bottom: 8),
              child: BubobFace(
                mood: mood,
                width: 62,
                bobbing: playing && mood == BubobMood.inLove,
              ),
            ),
          ),
          Text(
            connected ? bubobGreeting(DateTime.now()) : 'Waiting for your PC',
            style: const TextStyle(fontSize: 13, color: NexoColors.textSecondary),
          ),
          const SizedBox(height: 4),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                formatDurationShort(coding.todaySeconds),
                style: NexoText.display(42, color: coding.isCodingNow ? NexoColors.accent : NexoColors.textPrimary),
              ),
              const SizedBox(width: 8),
              const Text('coding today', style: TextStyle(fontSize: 13, color: NexoColors.textMuted)),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            height: 40,
            decoration: BoxDecoration(
              color: const Color(0x0FFFFFFF),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: NexoColors.borderSubtle),
            ),
            child: Row(
              children: [
                _Glance(
                  icon: Icons.speed_rounded,
                  text: '${q.remainingPercent}%',
                  tone: q.remainingPercent <= 20 ? NexoColors.danger : null,
                ),
                _divider,
                _Glance(
                  icon: Icons.local_fire_department_outlined,
                  text: '${coding.streakDays}d',
                ),
                _divider,
                _Glance(
                  icon: Icons.timer_outlined,
                  text: formatClock(pomo.remainingSec),
                  tone: pomo.running ? NexoColors.accent : null,
                  onTap: onPomodoro,
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                flex: 6,
                child: _PillButton(
                  label: 'Live screen',
                  icon: Icons.cast_rounded,
                  primary: true,
                  onTap: onLiveScreen,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                flex: 5,
                child: _PillButton(label: 'Ask', icon: Icons.visibility_outlined, onTap: onAsk),
              ),
              const SizedBox(width: 8),
              _RoundPillButton(
                icon: Icons.nightlight_round,
                tooltip: snap.standbyActive ? 'Standby on' : 'Standby',
                active: snap.standbyActive,
                onTap: onStandby,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Glance extends StatelessWidget {
  final IconData icon;
  final String text;
  final Color? tone;
  final VoidCallback? onTap;

  const _Glance({required this.icon, required this.text, this.tone, this.onTap});

  @override
  Widget build(BuildContext context) {
    final color = tone ?? NexoColors.textPrimary;
    return Expanded(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 15, color: NexoColors.textMuted),
            const SizedBox(width: 6),
            Text(text, style: NexoText.mono.copyWith(fontSize: 12.5, color: color)),
          ],
        ),
      ),
    );
  }
}

class _PillButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback onTap;
  final bool primary;
  final bool active;

  const _PillButton({
    required this.label,
    required this.onTap,
    this.icon,
    this.primary = false,
    this.active = false,
  });

  @override
  Widget build(BuildContext context) {
    final bg = primary
        ? NexoColors.textPrimary
        : active
            ? NexoColors.accentMuted
            : const Color(0x14FFFFFF);
    final fg = primary
        ? NexoColors.bg
        : active
            ? NexoColors.accent
            : NexoColors.textPrimary;
    return Material(
      color: bg,
      shape: StadiumBorder(
        side: BorderSide(color: active ? NexoColors.accentBorder : Colors.transparent),
      ),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: onTap,
        child: SizedBox(
          height: 40,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: 7),
              ],
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: fg),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Round icon-only sibling of [_PillButton] (keeps the hero action row to three items).
class _RoundPillButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final bool active;

  const _RoundPillButton({
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.active = false,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: active ? NexoColors.accentMuted : const Color(0x14FFFFFF),
        shape: CircleBorder(
          side: BorderSide(color: active ? NexoColors.accentBorder : Colors.transparent),
        ),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: SizedBox(
            width: 40,
            height: 40,
            child: Icon(icon, size: 18, color: active ? NexoColors.accent : NexoColors.textPrimary),
          ),
        ),
      ),
    );
  }
}

class _SmallIconBtn extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  const _SmallIconBtn({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surface,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: NexoColors.border),
          ),
          child: Icon(icon, size: 18, color: NexoColors.textSecondary),
        ),
      ),
    );
  }
}
