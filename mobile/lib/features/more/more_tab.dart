import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/connection_chip.dart';
import '../../app/theme.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../agents/agents_page.dart';
import '../briefs/briefs_page.dart';
import '../files/screenshots_view.dart';
import '../launch/launch_page.dart';
import '../monev/monev_page.dart';
import '../settings/settings_page.dart';
import '../timers/timers_page.dart';
import '../tools/pc_tools_page.dart';

/// More: everything that isn't a daily tab.
class MoreTab extends StatelessWidget {
  const MoreTab({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (int, int, bool, bool)>(
      (c) => (
        c.snapshot.pendingApprovals.length,
        c.snapshot.timers.length,
        c.snapshot.monev.connected && !c.snapshot.monev.submittedToday,
        c.snapshot.agentRuns.any((r) => r.isRunning),
      ),
    );
    final (approvals, timers, monevDue, agentBusy) = s;

    final items = <_MoreItem>[
      _MoreItem(
        icon: Icons.auto_awesome_rounded,
        title: 'AI agents',
        subtitle: approvals > 0
            ? '$approvals waiting for you'
            : agentBusy
                ? 'Working on your request'
                : 'Console and approvals',
        badge: approvals > 0 || agentBusy,
        page: const AgentsPage(),
      ),
      const _MoreItem(
        icon: Icons.rocket_launch_outlined,
        title: 'Launch',
        subtitle: 'Shortcuts and quick actions',
        page: LaunchPage(),
      ),
      _MoreItem(
        icon: Icons.timer_outlined,
        title: 'Timers',
        subtitle: timers > 0 ? '$timers running' : 'Timers, prayer times, reminders',
        badge: timers > 0,
        page: const TimersPage(),
      ),
      const _MoreItem(
        icon: Icons.assignment_outlined,
        title: 'Briefs',
        subtitle: 'Meeting notes and plans',
        page: BriefsPage(),
      ),
      const _MoreItem(
        icon: Icons.screenshot_outlined,
        title: 'Screenshots',
        subtitle: 'Both ways, ready to paste',
        page: ScreenshotsPage(),
      ),
      _MoreItem(
        icon: Icons.fact_check_outlined,
        title: 'Monev',
        subtitle: monevDue ? 'Not filled in today' : 'Daily report helper',
        badge: monevDue,
        page: const MonevPage(),
      ),
      const _MoreItem(
        icon: Icons.lan_outlined,
        title: 'PC tools',
        subtitle: 'Ports, downloads, memory',
        page: PcToolsPage(),
      ),
      const _MoreItem(
        icon: Icons.settings_outlined,
        title: 'Settings',
        subtitle: 'Connection, phone, about',
        page: SettingsPage(),
      ),
    ];

    return BubobPage(
      title: 'More',
      actions: const [ConnectionChip()],
      children: [
        LayoutBuilder(
          builder: (context, box) {
            const gap = BubobSpace.s + 2;
            final w = (box.maxWidth - gap) / 2;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [for (final it in items) SizedBox(width: w, child: _MoreTile(item: it))],
            );
          },
        ),
      ],
    );
  }
}

class _MoreItem {
  final IconData icon;
  final String title;
  final String subtitle;
  final bool badge;
  final Widget page;

  const _MoreItem({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.page,
    this.badge = false,
  });
}

class _MoreTile extends StatelessWidget {
  final _MoreItem item;

  const _MoreTile({required this.item});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: '${item.title}. ${item.subtitle}',
      excludeSemantics: true,
      child: Material(
        color: BubobTheme.of(context).glassFill,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(BubobRadii.l),
          side: BorderSide(color: item.badge ? BubobTheme.of(context).accentBorder : BubobTheme.of(context).glassBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            Haptics.selection();
            pushPage<void>(context, item.page);
          },
          child: SizedBox(
            height: 122,
            child: Padding(
              padding: const EdgeInsets.all(BubobSpace.l),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 38,
                        height: 38,
                        decoration: BoxDecoration(color: NexoColors.fill, borderRadius: BorderRadius.circular(12)),
                        child: Icon(item.icon, size: 20, color: item.badge ? BubobTheme.of(context).accent : NexoColors.textPrimary),
                      ),
                      const Spacer(),
                      if (item.badge)
                        Container(
                          width: 8,
                          height: 8,
                          decoration: BoxDecoration(color: BubobTheme.of(context).accent, shape: BoxShape.circle),
                        ),
                    ],
                  ),
                  const Spacer(),
                  Text(item.title, style: NexoText.title),
                  const SizedBox(height: 2),
                  Text(
                    item.subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
