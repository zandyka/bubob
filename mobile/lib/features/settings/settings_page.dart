import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/prefs.dart';
import '../../app/theme.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/bubob_face.dart';
import '../../ui/buttons.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/sheets.dart';
import '../../ui/toast.dart';
import 'appearance_page.dart';
import 'connect_anywhere_page.dart';

/// Settings: connection, this phone, preferences, about and unpair.
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return const BubobScaffold(
      title: 'Settings',
      children: [
        _ConnectionCard(),
        _ConnectionSection(),
        _PhoneSection(),
        _PreferencesSection(),
        _AboutSection(),
        _UnpairSection(),
      ],
    );
  }
}

class _ConnectionCard extends StatelessWidget {
  const _ConnectionCard();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, bool, bool, String, String?)>(
      (c) => (c.isConnected, c.isConnecting, c.viaRelay, c.profile?.pcName ?? 'Your PC', c.lastError),
    );
    final (connected, connecting, viaRelay, pcName, error) = s;
    final status = connected
        ? (viaRelay ? 'Connected over the internet' : 'Connected on your Wi-Fi')
        : connecting
            ? (error ?? 'Connecting…')
            : 'Not connected right now';
    return Container(
      margin: const EdgeInsets.only(top: BubobSpace.s),
      padding: const EdgeInsets.all(BubobSpace.l),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: BorderRadius.circular(BubobRadii.xl),
        border: Border.all(color: NexoColors.borderSubtle),
      ),
      child: Row(
        children: [
          BubobNotchPill(mood: connected ? BubobMood.happy : BubobMood.sleepy, width: 72, height: 36),
          const SizedBox(width: BubobSpace.l),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(pcName, maxLines: 1, overflow: TextOverflow.ellipsis, style: NexoText.display(24)),
                const SizedBox(height: 2),
                Text(
                  status,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: connected ? NexoColors.success : NexoColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ConnectionSection extends StatelessWidget {
  const _ConnectionSection();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, bool, bool, String, int, bool, String)>(
      (c) => (
        c.isConnected,
        c.viaRelay,
        c.hasRelay,
        c.profile?.host ?? '',
        c.profile?.port ?? 47821,
        c.snapshot.relayStatus.isLive,
        c.snapshot.relayStatus.state,
      ),
    );
    final (connected, viaRelay, hasRelay, host, port, relayLive, relayState) = s;
    final ctrl = context.read<RemoteController>();
    final address = host.startsWith('http') ? host : '$host:$port';
    final relaySubtitle = !hasRelay
        ? 'Not set up. Reach your PC away from home.'
        : viaRelay
            ? 'In use right now, end-to-end encrypted'
            : relayLive
                ? 'Ready. Bubob switches over when you leave home.'
                : relayState == 'connecting'
                    ? 'Your PC is connecting to the relay'
                    : 'Ready when your PC is online';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Connection'),
        BubobGroup(
          children: [
            BubobRow(
              icon: viaRelay ? Icons.public_rounded : Icons.wifi_rounded,
              title: viaRelay ? 'Through the internet relay' : 'Directly on your network',
              subtitle: viaRelay ? 'Some things (files, live talk) need the same Wi-Fi' : address,
              subtitleLines: 1,
            ),
            BubobRow(
              icon: Icons.travel_explore_rounded,
              iconColor: hasRelay ? BubobTheme.of(context).accent : null,
              title: 'Connect from anywhere',
              subtitle: relaySubtitle,
              chevron: true,
              onTap: () => pushPage<void>(context, const ConnectAnywherePage()),
            ),
            BubobRow(
              icon: Icons.refresh_rounded,
              title: connected ? 'Reconnect' : 'Try connecting now',
              onTap: () {
                ctrl.connect();
                BubobToast.show(context, 'Reconnecting…');
              },
            ),
          ],
        ),
      ],
    );
  }
}

class _PhoneSection extends StatelessWidget {
  const _PhoneSection();

  @override
  Widget build(BuildContext context) {
    final name = context.select<RemoteController, String>((c) => c.deviceName);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('This phone'),
        BubobGroup(
          children: [
            BubobRow(
              icon: Icons.smartphone_rounded,
              title: 'Phone name',
              subtitle: '$name · the PC sees this name next time you pair',
              chevron: true,
              onTap: () async {
                final next = await promptText(
                  context,
                  title: 'Phone name',
                  message: 'How this phone shows up on your PC.',
                  initial: name,
                  hint: RemoteController.defaultDeviceName,
                  maxLength: 40,
                );
                if (next == null || !context.mounted) return;
                await runGuarded(context, () => context.read<RemoteController>().setDeviceName(next), success: 'Name saved');
              },
            ),
          ],
        ),
      ],
    );
  }
}

class _PreferencesSection extends StatelessWidget {
  const _PreferencesSection();

  @override
  Widget build(BuildContext context) {
    final prefs = context.watch<AppPrefs>();
    final autoShots = context.select<RemoteController, bool>((c) => c.autoScreenshotSync);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Preferences'),
        BubobGroup(
          children: [
            BubobRow(
              icon: Icons.palette_outlined,
              iconColor: BubobTheme.of(context).accent,
              title: 'Appearance',
              subtitle: prefs.matchPc
                  ? 'Glass theme · matches your PC'
                  : 'Glass theme · ${themePresetById(prefs.themeId).name}',
              chevron: true,
              onTap: () => pushPage<void>(context, const AppearancePage()),
            ),
            ToggleRow(
              icon: Icons.vibration_rounded,
              title: 'Haptics',
              subtitle: 'Gentle taps when you press things.',
              value: prefs.haptics,
              onChanged: prefs.setHaptics,
            ),
            ToggleRow(
              icon: Icons.notifications_none_rounded,
              title: 'Heads-ups',
              subtitle: 'Tell me in the app when an agent needs approval or finishes.',
              value: prefs.alerts,
              onChanged: prefs.setAlerts,
            ),
            ToggleRow(
              icon: Icons.screenshot_outlined,
              title: 'Send screenshots to the PC',
              subtitle: 'New phone screenshots are ready to paste on the PC.',
              value: autoShots,
              onChanged: (v) async {
                final ok = await context.read<RemoteController>().setAutoScreenshotSync(v);
                if (v && !ok && context.mounted) {
                  BubobToast.error(context, 'Bubob needs access to your photos for this.');
                }
              },
            ),
          ],
        ),
      ],
    );
  }
}

class _AboutSection extends StatelessWidget {
  const _AboutSection();

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('About'),
        BubobGroup(
          children: [
            const BubobRow(
              icon: Icons.info_outline_rounded,
              title: 'Bubob for Android',
              subtitle: 'Version ${AppPrefs.appVersion}',
            ),
            BubobRow(
              icon: Icons.article_outlined,
              title: 'Open-source licenses',
              chevron: true,
              onTap: () => showLicensePage(
                context: context,
                applicationName: 'Bubob',
                applicationVersion: AppPrefs.appVersion,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _UnpairSection extends StatelessWidget {
  const _UnpairSection();

  @override
  Widget build(BuildContext context) {
    final pcName = context.select<RemoteController, String>((c) => c.profile?.pcName ?? 'your PC');
    return Padding(
      padding: const EdgeInsets.only(top: BubobSpace.xl),
      child: BubobButton.destructive(
        label: 'Unpair from $pcName',
        icon: Icons.link_off_rounded,
        expand: true,
        onPressed: () async {
          final ok = await confirmAction(
            context,
            title: 'Unpair from $pcName?',
            message: "This phone forgets the PC. To use Bubob again you'll scan the QR code on the PC.",
            confirmLabel: 'Unpair',
            destructive: true,
          );
          if (!ok || !context.mounted) return;
          final ctrl = context.read<RemoteController>();
          Navigator.of(context).popUntil((r) => r.isFirst);
          await ctrl.unpair();
        },
      ),
    );
  }
}
