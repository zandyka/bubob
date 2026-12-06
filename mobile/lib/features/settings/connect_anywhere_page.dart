import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';

/// "Connect from anywhere": how Bubob reaches the PC away from home, plus optional Tailscale / tunnel hosts.
class ConnectAnywherePage extends StatefulWidget {
  const ConnectAnywherePage({super.key});

  @override
  State<ConnectAnywherePage> createState() => _ConnectAnywherePageState();
}

class _ConnectAnywherePageState extends State<ConnectAnywherePage> {
  final _host = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _host.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final v = _host.text.trim();
    if (v.isEmpty) {
      BubobToast.show(context, 'Type a Tailscale address (100.x.y.z) or an https:// tunnel address.');
      return;
    }
    setState(() => _saving = true);
    final ok = await runGuarded(context, () => context.read<RemoteController>().saveRemoteHost(v), success: 'Address saved');
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) _host.clear();
  }

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, bool, RelayStatusInfo, PcProfile?)>(
      (c) => (c.hasRelay, c.viaRelay, c.snapshot.relayStatus, c.profile),
    );
    final (hasRelay, viaRelay, relay, profile) = s;
    final hosts = profile?.allCandidateHosts ?? const <String>[];
    final activeHost = profile?.host ?? '';
    final ctrl = context.read<RemoteController>();

    final String title;
    final String body;
    final NoticeTone tone;
    if (!hasRelay) {
      title = 'Not set up yet';
      body = 'On the PC, open Bubob Control Center > Phone and turn on Connect from anywhere. '
          'Then unpair this phone in Settings and scan the new QR code.';
      tone = NoticeTone.info;
    } else if (viaRelay) {
      title = 'Connected over the internet';
      body = 'Controls, media, timers and the live screen work from here. Sending files and live talk need the same Wi-Fi. '
          'Bubob switches back to Wi-Fi by itself.';
      tone = NoticeTone.success;
    } else {
      title = 'Ready when you leave home';
      body = "When the phone can't see the PC on Wi-Fi, Bubob reconnects over the internet on its own, end-to-end encrypted.";
      tone = NoticeTone.success;
    }

    return BubobScaffold(
      title: 'Connect from anywhere',
      subtitle: 'Reach your PC from mobile data or another Wi-Fi.',
      children: [
        const SizedBox(height: BubobSpace.s),
        NoticeBanner(title: title, message: body, tone: tone, icon: hasRelay ? Icons.public_rounded : Icons.public_off_rounded),
        if (hasRelay) ...[
          const SectionHeader('Relay as your PC sees it'),
          BubobGroup(
            children: [
              BubobRow(
                icon: Icons.cloud_outlined,
                iconColor: relay.isLive ? NexoColors.success : null,
                title: switch (relay.state) {
                  'live' => 'Online',
                  'connecting' => 'Connecting',
                  _ => relay.configured ? 'Off' : 'Not configured on the PC',
                },
                subtitle: relay.error ?? (relay.phoneActive ? 'This phone is talking to it' : 'Waiting for a phone'),
              ),
            ],
          ),
        ],
        const SectionHeader('How it works'),
        const BubobCard(
          child: Text(
            "Bubob Relay uses your own free Supabase project as a meeting point. Everything is sealed on the PC and on "
            "this phone with a key that only travels in the QR code, so the relay can't read it. Bubob always tries your "
            'Wi-Fi first.',
            style: NexoText.secondary,
          ),
        ),
        const SectionHeader('Tailscale or a tunnel (optional)'),
        const Padding(
          padding: EdgeInsets.fromLTRB(4, 0, 4, BubobSpace.m),
          child: Text(
            'Already use Tailscale (100.x.y.z) or a Cloudflare Tunnel (https://…)? Add it and Bubob tries it before the relay.',
            style: NexoText.secondary,
          ),
        ),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _host,
                keyboardType: TextInputType.url,
                autocorrect: false,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _save(),
                style: NexoText.mono.copyWith(fontSize: 14),
                decoration: bubobInput(hintText: '100.x.y.z or https://…'),
              ),
            ),
            const SizedBox(width: BubobSpace.s),
            BubobButton(label: 'Add', busy: _saving, onPressed: _save),
          ],
        ),
        if (hosts.isNotEmpty) ...[
          const SectionHeader('Addresses Bubob tries, in order'),
          BubobGroup(
            children: [
              for (final h in hosts)
                BubobRow(
                  icon: h == activeHost && !viaRelay ? Icons.check_circle_rounded : Icons.language_rounded,
                  iconColor: h == activeHost && !viaRelay ? NexoColors.success : null,
                  title: h,
                  subtitle: h == activeHost ? 'Last one that worked' : null,
                  trailing: h == activeHost
                      ? null
                      : BubobIconButton(
                          icon: Icons.close_rounded,
                          label: 'Remove $h',
                          filled: false,
                          color: NexoColors.textMuted,
                          onPressed: () => runGuarded(context, () => ctrl.removeFallbackHost(h)),
                        ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}
