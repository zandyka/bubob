import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/services/remote_controller.dart';
import '../features/settings/settings_page.dart';
import '../ui/haptics.dart';
import '../ui/page.dart';
import 'theme.dart';

/// Small "Wi-Fi / Internet / Offline" pill for page headers. Opens Settings.
class ConnectionChip extends StatelessWidget {
  const ConnectionChip({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.select<RemoteController, (bool, bool, bool)>(
      (c) => (c.isConnected, c.isConnecting, c.viaRelay),
    );
    final (connected, connecting, viaRelay) = state;
    final String label;
    final Color dot;
    final IconData icon;
    if (connected) {
      label = viaRelay ? 'Internet' : 'Wi-Fi';
      dot = NexoColors.success;
      icon = viaRelay ? Icons.public_rounded : Icons.wifi_rounded;
    } else if (connecting) {
      label = 'Connecting';
      dot = BubobTheme.of(context).accent;
      icon = Icons.sync_rounded;
    } else {
      label = 'Offline';
      dot = NexoColors.textMuted;
      icon = Icons.wifi_off_rounded;
    }
    return Semantics(
      button: true,
      label: 'Connection: $label. Open settings',
      excludeSemantics: true,
      child: Material(
        color: NexoColors.fill,
        shape: const StadiumBorder(side: BorderSide(color: NexoColors.borderSubtle)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            Haptics.selection();
            pushPage<void>(context, const SettingsPage());
          },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: kBubobTouch),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 7,
                    height: 7,
                    decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
                  ),
                  const SizedBox(width: 7),
                  Icon(icon, size: 15, color: NexoColors.textSecondary),
                  const SizedBox(width: 5),
                  Text(
                    label,
                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: NexoColors.textPrimary),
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
