import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/segmented.dart';
import '../../ui/sheets.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import '../control/keep_awake_sheet.dart';

/// Timers on the PC, keep awake, today's prayer times and reminders.
class TimersPage extends StatelessWidget {
  const TimersPage({super.key});

  @override
  Widget build(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    return BubobScaffold(
      title: 'Timers',
      subtitle: 'Countdowns ring on your PC and show in the notch.',
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshSnapshot);
      },
      children: const [
        _TimersSection(),
        _KeepAwakeSection(),
        _PrayerSection(),
        _RemindersSection(),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// PC timers
// ---------------------------------------------------------------------------

class _TimersSection extends StatelessWidget {
  const _TimersSection();

  static const _presets = [5, 10, 15, 25, 45, 60];

  Future<void> _custom(BuildContext context) async {
    final result = await showBubobSheet<(int, String)>(
      context,
      title: 'New timer',
      builder: (sheetCtx) => const _NewTimerForm(),
    );
    if (result == null || !context.mounted) return;
    final (minutes, label) = result;
    tryLive(
      context,
      () => context.read<RemoteController>().startTimer(minutes, label: label),
      success: 'Timer started on your PC',
    );
  }

  @override
  Widget build(BuildContext context) {
    final timers = context.select<RemoteController, List<PcTimer>>((c) => c.snapshot.timers);
    final ctrl = context.read<RemoteController>();
    final anyRunning = timers.any((t) => !t.paused);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Start a timer'),
        Wrap(
          spacing: BubobSpace.s,
          runSpacing: BubobSpace.s,
          children: [
            for (final m in _presets)
              BubobChip(
                label: m < 60 ? '$m min' : '1 hour',
                onTap: () => tryLive(context, () => ctrl.startTimer(m), success: '$m minute timer started'),
              ),
            BubobChip(label: 'Custom', icon: Icons.add_rounded, onTap: () => _custom(context)),
          ],
        ),
        SectionHeader(timers.isEmpty ? 'Running' : 'Running (${timers.length})'),
        if (timers.isEmpty)
          const BubobCard(
            child: EmptyState(
              compact: true,
              icon: Icons.timer_outlined,
              title: 'No timers',
              message: 'Start one above. It counts down on your PC, even when this phone is locked.',
            ),
          )
        else
          SecondTicker(
            enabled: anyRunning,
            builder: (context, now) => BubobGroup(
              children: [for (final t in timers.take(10)) _TimerRow(timer: t, now: now)],
            ),
          ),
      ],
    );
  }
}

class _TimerRow extends StatelessWidget {
  final PcTimer timer;
  final DateTime now;

  const _TimerRow({required this.timer, required this.now});

  @override
  Widget build(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    final left = timer.remainingAt(now);
    return Padding(
      padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.m, BubobSpace.s, BubobSpace.m),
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
                      timer.label.isEmpty ? 'Timer' : timer.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13, color: NexoColors.textSecondary, fontWeight: FontWeight.w600),
                    ),
                    Text(
                      formatCountdown(left),
                      style: NexoText.display(30, color: timer.paused ? NexoColors.textMuted : NexoColors.textPrimary),
                    ),
                  ],
                ),
              ),
              BubobIconButton(
                icon: timer.paused ? Icons.play_arrow_rounded : Icons.pause_rounded,
                label: timer.paused ? 'Resume timer' : 'Pause timer',
                onPressed: () => tryLive(context, () => ctrl.pauseTimer(timer.id, !timer.paused)),
              ),
              const SizedBox(width: BubobSpace.s),
              BubobIconButton(
                icon: Icons.close_rounded,
                label: 'Cancel timer',
                onPressed: () => tryLive(context, () => ctrl.cancelTimer(timer.id)),
              ),
            ],
          ),
          const SizedBox(height: BubobSpace.s),
          Padding(
            padding: const EdgeInsets.only(right: BubobSpace.s),
            child: BubobProgressBar(
              value: timer.progressAt(now),
              color: timer.paused ? NexoColors.textMuted : BubobTheme.of(context).accent,
              height: 3,
            ),
          ),
        ],
      ),
    );
  }
}

class _NewTimerForm extends StatefulWidget {
  const _NewTimerForm();

  @override
  State<_NewTimerForm> createState() => _NewTimerFormState();
}

class _NewTimerFormState extends State<_NewTimerForm> {
  final _minutes = TextEditingController(text: '20');
  final _label = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _minutes.dispose();
    _label.dispose();
    super.dispose();
  }

  void _submit() {
    final m = int.tryParse(_minutes.text.trim());
    if (m == null || m < 1 || m > 24 * 60) {
      setState(() => _error = 'Enter between 1 and 1440 minutes.');
      return;
    }
    Navigator.pop(context, (m, _label.text.trim()));
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _label,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 15),
          decoration: bubobInput(labelText: 'Name (optional)', hintText: 'Tea, laundry, stand up…'),
        ),
        const SizedBox(height: BubobSpace.m),
        TextField(
          controller: _minutes,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          style: NexoText.mono.copyWith(fontSize: 18),
          decoration: bubobInput(labelText: 'Minutes', errorText: _error),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: BubobSpace.l),
        BubobButton(label: 'Start timer', icon: Icons.timer_outlined, expand: true, onPressed: _submit),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Keep awake
// ---------------------------------------------------------------------------

class _KeepAwakeSection extends StatelessWidget {
  const _KeepAwakeSection();

  @override
  Widget build(BuildContext context) {
    final until = context.select<RemoteController, int?>((c) => c.snapshot.keepAwakeUntil);
    final summary = keepAwakeSummary(until, DateTime.now());
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Keep awake'),
        BubobGroup(
          children: [
            BubobRow(
              icon: Icons.coffee_outlined,
              iconColor: summary == 'Off' ? null : BubobTheme.of(context).accent,
              title: summary == 'Off' ? 'Your PC can sleep' : 'Your PC stays awake',
              subtitle: summary,
              chevron: true,
              onTap: () => showKeepAwakeSheet(context),
            ),
          ],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Prayer times
// ---------------------------------------------------------------------------

class _PrayerSection extends StatelessWidget {
  const _PrayerSection();

  @override
  Widget build(BuildContext context) {
    final prayer = context.select<RemoteController, PrayerTimesState?>((c) => c.snapshot.prayer);
    if (prayer == null) return const SizedBox.shrink();
    final next = prayer.next;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(
          'Prayer times today',
          trailing: prayer.label.isEmpty ? null : Text(prayer.label, style: NexoText.caption),
        ),
        BubobGroup(
          children: [
            for (final id in prayerOrder)
              if (prayer.times[id] != null)
                _PrayerRow(name: id, at: prayer.times[id]!, isNext: next?.name == id),
          ],
        ),
      ],
    );
  }
}

class _PrayerRow extends StatelessWidget {
  final String name;
  final int at;
  final bool isNext;

  const _PrayerRow({required this.name, required this.at, required this.isNext});

  @override
  Widget build(BuildContext context) {
    final passed = at < DateTime.now().millisecondsSinceEpoch;
    final color = isNext
        ? BubobTheme.of(context).accent
        : passed
            ? NexoColors.textMuted
            : NexoColors.textPrimary;
    return Semantics(
      label: '${prayerLabel(name)} at ${formatTimeOfDay(at)}${isNext ? ', next' : ''}',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l, vertical: 14),
        child: Row(
          children: [
            if (isNext) ...[const LiveDot(), const SizedBox(width: BubobSpace.s)],
            Expanded(
              child: Text(
                prayerLabel(name),
                style: TextStyle(fontSize: 15, fontWeight: isNext ? FontWeight.w800 : FontWeight.w600, color: color),
              ),
            ),
            if (isNext)
              SecondTicker(
                builder: (context, now) => Text(
                  '${formatRelativeFuture(at, now)}  ',
                  style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                ),
              ),
            Text(formatTimeOfDay(at), style: NexoText.metric(16, color: color)),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Reminders (synced with the PC)
// ---------------------------------------------------------------------------

class _RemindersSection extends StatelessWidget {
  const _RemindersSection();

  Future<void> _add(BuildContext context) async {
    final result = await showBubobSheet<(String, int)>(
      context,
      title: 'New reminder',
      subtitle: 'Your PC reminds you in the notch.',
      builder: (_) => const _NewReminderForm(),
    );
    if (result == null || !context.mounted) return;
    final (title, minutes) = result;
    await runGuarded(
      context,
      () => context.read<RemoteController>().addReminder(title, minutes),
      success: 'Reminder set',
    );
  }

  @override
  Widget build(BuildContext context) {
    final reminders = context.select<RemoteController, List<ReminderItem>>((c) => c.snapshot.reminders);
    final open = reminders.where((r) => !r.done).toList()..sort((a, b) => a.dueAt.compareTo(b.dueAt));
    final ctrl = context.read<RemoteController>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader('Reminders', actionLabel: 'Add', onAction: () => _add(context)),
        if (open.isEmpty)
          BubobCard(
            child: Row(
              children: [
                const Expanded(child: Text('No reminders coming up.', style: NexoText.secondary)),
                BubobButton.secondary(label: 'Add', icon: Icons.add_rounded, compact: true, onPressed: () => _add(context)),
              ],
            ),
          )
        else
          BubobGroup(
            children: [
              for (final r in open.take(12))
                BubobRow(
                  icon: Icons.notifications_none_rounded,
                  title: r.title,
                  subtitle: [
                    _when(r.dueAt),
                    if (r.repeat != 'none' && r.repeat.isNotEmpty) 'repeats ${r.repeat}',
                  ].join(' · '),
                  trailing: BubobIconButton(
                    icon: Icons.check_rounded,
                    label: 'Mark ${r.title} as done',
                    onPressed: () => runGuarded(context, () => ctrl.completeReminder(r.id), success: 'Done'),
                  ),
                ),
            ],
          ),
      ],
    );
  }

  static String _when(int dueAt) {
    if (dueAt <= 0) return 'No time set';
    final d = DateTime.fromMillisecondsSinceEpoch(dueAt);
    final now = DateTime.now();
    final sameDay = d.year == now.year && d.month == now.month && d.day == now.day;
    final time = formatTimeOfDay(dueAt);
    if (sameDay) return 'Today $time';
    final tomorrow = now.add(const Duration(days: 1));
    if (d.year == tomorrow.year && d.month == tomorrow.month && d.day == tomorrow.day) return 'Tomorrow $time';
    return '${d.day}/${d.month} $time';
  }
}

class _NewReminderForm extends StatefulWidget {
  const _NewReminderForm();

  @override
  State<_NewReminderForm> createState() => _NewReminderFormState();
}

class _NewReminderFormState extends State<_NewReminderForm> {
  final _title = TextEditingController();
  int _minutes = 30;
  String? _error;

  static const _choices = [(10, 'In 10 min'), (30, 'In 30 min'), (60, 'In 1 hour'), (180, 'In 3 hours'), (1440, 'Tomorrow')];

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  void _submit() {
    final t = _title.text.trim();
    if (t.isEmpty) {
      setState(() => _error = 'What should Bubob remind you about?');
      return;
    }
    Navigator.pop(context, (t, _minutes));
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _title,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 15),
          decoration: bubobInput(hintText: 'Call the client back', errorText: _error),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: BubobSpace.m),
        Wrap(
          spacing: BubobSpace.s,
          runSpacing: BubobSpace.s,
          children: [
            for (final c in _choices)
              BubobChip(label: c.$2, selected: _minutes == c.$1, onTap: () => setState(() => _minutes = c.$1)),
          ],
        ),
        const SizedBox(height: BubobSpace.l),
        BubobButton(label: 'Add reminder', expand: true, onPressed: _submit),
      ],
    );
  }
}
