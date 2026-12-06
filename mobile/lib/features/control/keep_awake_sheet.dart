import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/section.dart';
import '../../ui/sheets.dart';
import '../../ui/toast.dart';

const _choices = [
  (minutes: 30, label: 'For 30 minutes'),
  (minutes: 60, label: 'For 1 hour'),
  (minutes: 120, label: 'For 2 hours'),
  (minutes: 240, label: 'For 4 hours'),
  (minutes: 0, label: 'Until I turn it off'),
];

/// "Keep awake": stops the PC from sleeping for a while (the notch shows a coffee cup).
Future<void> showKeepAwakeSheet(BuildContext context) {
  return showBubobSheet<void>(
    context,
    title: 'Keep your PC awake',
    subtitle: "The PC won't sleep or turn its screen off while this is on.",
    builder: (sheetCtx) => const _KeepAwakeBody(),
  );
}

/// Human summary of [until] ("On until 14:30", "On", "Off").
String keepAwakeSummary(int? until, DateTime now) {
  if (until == null) return 'Off';
  if (until == 0) return 'On until you turn it off';
  if (until <= now.millisecondsSinceEpoch) return 'Off';
  return 'On until ${formatTimeOfDay(until)}';
}

class _KeepAwakeBody extends StatelessWidget {
  const _KeepAwakeBody();

  @override
  Widget build(BuildContext context) {
    final until = context.select<RemoteController, int?>((c) => c.snapshot.keepAwakeUntil);
    final ctrl = context.read<RemoteController>();
    final on = until != null && (until == 0 || until > DateTime.now().millisecondsSinceEpoch);

    void apply(int? minutes, String message) {
      if (tryLive(context, () => ctrl.setKeepAwake(minutes))) {
        BubobToast.success(context, message);
        Navigator.pop(context);
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        BubobGroup(
          children: [
            BubobRow(
              icon: Icons.coffee_outlined,
              iconColor: on ? BubobTheme.of(context).accent : null,
              title: keepAwakeSummary(until, DateTime.now()),
              subtitle: on ? 'Tap a choice to change it' : 'Pick how long',
            ),
            for (final c in _choices)
              BubobRow(
                title: c.label,
                onTap: () => apply(c.minutes, c.minutes == 0 ? 'Your PC stays awake' : 'Your PC stays awake ${c.label.toLowerCase()}'),
              ),
            if (on)
              BubobRow(
                icon: Icons.bedtime_outlined,
                title: 'Turn off',
                subtitle: 'Let the PC sleep normally again',
                onTap: () => apply(null, 'Keep awake is off'),
              ),
          ],
        ),
      ],
    );
  }
}
