import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/bubob_face.dart';
import '../../ui/buttons.dart';
import '../../ui/haptics.dart';
import '../../ui/toast.dart';

/// An agent asking permission to run a tool: Allow / Deny (same banner as the notch).
class ApprovalCard extends StatefulWidget {
  final PendingApprovalItem item;

  const ApprovalCard({super.key, required this.item});

  @override
  State<ApprovalCard> createState() => _ApprovalCardState();
}

class _ApprovalCardState extends State<ApprovalCard> {
  String? _busy;

  Future<void> _resolve(String decision) async {
    setState(() => _busy = decision);
    if (decision == 'allow') Haptics.medium();
    await runGuarded(context, () => context.read<RemoteController>().resolveApproval(widget.item.id, decision));
    if (mounted) setState(() => _busy = null);
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
    return Container(
      padding: const EdgeInsets.all(BubobSpace.l),
      decoration: BoxDecoration(
        color: NexoColors.notch,
        borderRadius: BorderRadius.circular(BubobRadii.l + 4),
        border: Border.all(color: BubobTheme.of(context).accentBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const BubobFace(mood: BubobMood.alert, width: 38),
              const SizedBox(width: BubobSpace.m),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(item.title, style: NexoText.title),
                    Text(
                      '${agentCliLabel(item.agent)} · ${item.toolName}',
                      style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (item.detail.isNotEmpty) ...[
            const SizedBox(height: BubobSpace.m),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(BubobSpace.m),
              decoration: BoxDecoration(color: NexoColors.surface, borderRadius: BorderRadius.circular(BubobRadii.s)),
              child: Text(
                item.detail,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 12, height: 1.4, color: NexoColors.textSecondary),
              ),
            ),
          ],
          const SizedBox(height: BubobSpace.m),
          Row(
            children: [
              Expanded(
                child: BubobButton.secondary(
                  expand: true,
                  label: 'Deny',
                  compact: true,
                  busy: _busy == 'deny',
                  onPressed: _busy == null ? () => _resolve('deny') : null,
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              Expanded(
                child: BubobButton(
                  expand: true,
                  label: 'Allow',
                  compact: true,
                  busy: _busy == 'allow',
                  onPressed: _busy == null ? () => _resolve('allow') : null,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
