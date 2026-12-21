import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/models/monev_schedule.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import '../briefs/briefs_page.dart';
import '../monev/monev_page.dart';

// ---------------------------------------------------------------------------
// Brief & meeting notes
// ---------------------------------------------------------------------------

/// Pulse card: record a brief (opens the full recorder) and the latest briefs.
class PulseBriefCard extends StatelessWidget {
  const PulseBriefCard({super.key});

  static String statusLine(MeetingNote m) {
    if (m.status == 'processing') return 'Writing the plan…';
    if (m.status == 'error' || m.error != null) return "Couldn't finish";
    final done = m.actionPlan.where((a) => a.done).length;
    if (m.actionPlan.isNotEmpty) return '$done of ${m.actionPlan.length} steps done';
    return formatClock(m.durationSec);
  }

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (List<MeetingNote>, bool, bool)>(
      (c) => (c.snapshot.meetings, c.meetingRecording, c.meetingProcessing),
    );
    final (meetings, recording, processing) = s;
    final t = BubobTheme.of(context);
    final latest = [...meetings]..sort((a, b) => b.createdAt.compareTo(a.createdAt));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(
          'Brief & meeting notes',
          actionLabel: meetings.isEmpty ? null : 'All briefs',
          onAction: () => pushPage<void>(context, const BriefsPage()),
        ),
        BubobGroup(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.m, BubobSpace.m, BubobSpace.m),
              child: Row(
                children: [
                  RowIcon(
                    recording ? Icons.graphic_eq_rounded : Icons.assignment_outlined,
                    color: recording ? NexoColors.danger : t.accent,
                    background: recording ? NexoColors.dangerMuted : t.accentMuted,
                  ),
                  const SizedBox(width: BubobSpace.m),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          recording
                              ? 'Recording a brief'
                              : processing
                              ? 'Writing your plan…'
                              : 'Record a brief',
                          style: NexoText.title,
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Transcript, summary and action plan, synced to the PC.',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12.5, color: NexoColors.textSecondary, height: 1.35),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: BubobSpace.s),
                  recording
                      ? BubobButton.destructive(
                          label: 'Open',
                          icon: Icons.stop_rounded,
                          compact: true,
                          onPressed: () => pushPage<void>(context, const BriefsPage()),
                        )
                      : BubobButton(
                          label: 'Record',
                          icon: Icons.fiber_manual_record_rounded,
                          compact: true,
                          onPressed: () => pushPage<void>(context, const BriefsPage()),
                        ),
                ],
              ),
            ),
            for (final m in latest.take(3))
              BubobRow(
                title: m.title,
                subtitle: [statusLine(m), if (m.summary.isNotEmpty) m.summary].join(' · '),
                subtitleLines: 1,
                trailing: m.status == 'processing'
                    ? LiveDot(color: t.accent)
                    : m.status == 'error' || m.error != null
                    ? const LiveDot(color: NexoColors.danger)
                    : const LiveDot(color: NexoColors.success),
                chevron: true,
                onTap: () => pushPage<void>(context, BriefsPage(openNoteId: m.id)),
              ),
          ],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Monev (daily report)
// ---------------------------------------------------------------------------

/// Pulse card: today's Monev status with one-tap "Fill with AI" and "Open Monev".
/// Uses the same Monev Helper commands as the Monev page.
class PulseMonevCard extends StatefulWidget {
  const PulseMonevCard({super.key});

  @override
  State<PulseMonevCard> createState() => _PulseMonevCardState();
}

class _PulseMonevCardState extends State<PulseMonevCard> {
  String? _running;

  /// The status follows the clock (17:00 reminder): re-check once a minute.
  Timer? _minute;

  @override
  void initState() {
    super.initState();
    _minute = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _minute?.cancel();
    super.dispose();
  }

  Future<void> _exec(String action, {Map<String, dynamic>? payload, String? success}) async {
    if (_running != null) return;
    setState(() => _running = action);
    final ok = await runGuarded(
      context,
      () => context.read<RemoteController>().runMonevCommand(action, payload: payload),
      success: success,
    );
    if (ok) Haptics.medium();
    if (mounted) setState(() => _running = null);
  }

  @override
  Widget build(BuildContext context) {
    final monev = context.select<RemoteController, MonevBridgeState>((c) => c.snapshot.monev);
    final t = BubobTheme.of(context);
    final busy = _running != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader('Monev', actionLabel: 'Details', onAction: () => pushPage<void>(context, const MonevPage())),
        Builder(
          builder: (context) {
            final now = DateTime.now();
            final status = monevDayStatus(monev, now);
            final (IconData icon, Color tone, String title, String sub) = switch (status) {
              MonevDayStatus.helperOffline => (
                Icons.extension_off_outlined,
                NexoColors.textSecondary,
                'Monev Helper is offline',
                'Open Chrome on the PC so the extension can connect.',
              ),
              MonevDayStatus.submitted => (
                Icons.check_circle_outline_rounded,
                NexoColors.success,
                'Sudah absen hari ini',
                'Today\'s report is in.',
              ),
              MonevDayStatus.dayOff => (
                Icons.beach_access_outlined,
                NexoColors.textSecondary,
                'Libur hari ini',
                monevHolidayName(now) ?? 'Weekend, nothing to fill.',
              ),
              MonevDayStatus.pending => (
                Icons.edit_note_rounded,
                NexoColors.textSecondary,
                'Belum absen hari ini',
                'Reminder from ${monev.todayReminderTime}.',
              ),
              MonevDayStatus.due => (
                Icons.edit_note_rounded,
                t.accent,
                'Belum absen hari ini',
                monev.autoFallbackEnabled ? 'Auto-fill at ${monev.autoFallbackTime} if you forget.' : 'Fill it in now.',
              ),
            };
            final canRun = status != MonevDayStatus.helperOffline && !busy;
            return Container(
              padding: const EdgeInsets.all(BubobSpace.l),
              decoration: t.glassBox(borderColor: status == MonevDayStatus.due ? t.accentBorder : null),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      RowIcon(icon, color: tone),
                      const SizedBox(width: BubobSpace.m),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              style: NexoText.title.copyWith(color: status == MonevDayStatus.due ? tone : null),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              sub,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary, height: 1.35),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (status != MonevDayStatus.submitted && status != MonevDayStatus.dayOff) ...[
                    const SizedBox(height: BubobSpace.m),
                    Row(
                      children: [
                        Expanded(
                          child: BubobButton(
                            expand: true,
                            compact: true,
                            label: 'Isi dengan AI',
                            icon: Icons.auto_awesome_rounded,
                            busy: _running == 'generate_ai_and_fill',
                            onPressed: canRun
                                ? () => _exec(
                                    'generate_ai_and_fill',
                                    payload: const {'notes': '', 'autoSubmit': false, 'checkConfirmation': true},
                                    success: 'AI selesai mengisi form Monev di PC',
                                  )
                                : null,
                          ),
                        ),
                        const SizedBox(width: BubobSpace.s),
                        Expanded(
                          child: BubobButton.secondary(
                            expand: true,
                            compact: true,
                            label: 'Buka Monev',
                            icon: Icons.open_in_browser_rounded,
                            busy: _running == 'open_monev',
                            onPressed: canRun ? () => _exec('open_monev', success: 'Tab Monev dibuka di PC') : null,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: BubobSpace.s),
                    BubobButton.secondary(
                      expand: true,
                      compact: true,
                      label: 'Sudah absen hari ini',
                      icon: Icons.check_circle_outline_rounded,
                      busy: _running == 'mark_submitted_today',
                      onPressed: !busy
                          ? () => _exec(
                                'mark_submitted_today',
                                success: 'Monev ditandai sudah absen — notif hari ini dimatikan',
                              )
                          : null,
                    ),
                  ],
                ],
              ),
            );
          },
        ),
      ],
    );
  }
}
