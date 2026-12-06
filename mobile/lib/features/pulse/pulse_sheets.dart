import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/sheets.dart';
import '../../ui/toast.dart';

/// "Ask about my screen": a question for the PC's vision AI, optionally with a screenshot.
Future<void> showAskPcSheet(BuildContext context) {
  return showBubobSheet<void>(
    context,
    title: 'Ask about your PC screen',
    subtitle: "Bubob looks at what's on the PC and answers.",
    builder: (_) => const _AskSheetBody(),
  );
}

class _AskSheetBody extends StatefulWidget {
  const _AskSheetBody();

  @override
  State<_AskSheetBody> createState() => _AskSheetBodyState();
}

class _AskSheetBodyState extends State<_AskSheetBody> {
  final _q = TextEditingController();
  bool _includeScreen = true;
  bool _busy = false;
  String? _answer;
  String? _error;

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    final q = _q.text.trim();
    if (q.isEmpty || _busy) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await context.read<RemoteController>().askPcScreen(q, includeScreen: _includeScreen);
      if (mounted) setState(() => _answer = res.isEmpty ? 'No answer came back. Try asking another way.' : res);
    } catch (e) {
      if (mounted) setState(() => _error = friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _q,
          minLines: 1,
          maxLines: 4,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          textInputAction: TextInputAction.send,
          onSubmitted: (_) => _ask(),
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 15),
          decoration: bubobInput(hintText: "What's on my screen right now?"),
        ),
        const SizedBox(height: BubobSpace.m),
        Row(
          children: [
            BubobChip(
              label: 'Include screen',
              icon: Icons.screenshot_monitor_rounded,
              selected: _includeScreen,
              onTap: () => setState(() => _includeScreen = !_includeScreen),
            ),
            const Spacer(),
            BubobButton(label: 'Ask', icon: Icons.arrow_upward_rounded, busy: _busy, onPressed: _ask, compact: true),
          ],
        ),
        if (_error != null) ...[
          const SizedBox(height: BubobSpace.m),
          Text(_error!, style: const TextStyle(color: NexoColors.danger, fontSize: 13, height: 1.4)),
        ],
        if (_answer != null) ...[
          const SizedBox(height: BubobSpace.l),
          Container(
            padding: const EdgeInsets.all(BubobSpace.l),
            decoration: BoxDecoration(
              color: NexoColors.bg,
              borderRadius: BorderRadius.circular(BubobRadii.m),
              border: Border.all(color: NexoColors.border),
            ),
            child: SelectableText(
              _answer!,
              style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14, height: 1.5),
            ),
          ),
        ],
      ],
    );
  }
}

/// Sync Bubob's Antigravity quota estimate with what Antigravity itself shows.
Future<void> showQuotaSheet(BuildContext context, AntigravityQuotaState q) {
  return showBubobSheet<void>(
    context,
    title: 'Calibrate Antigravity quota',
    subtitle: 'Match the remaining percentage Antigravity shows, so the countdown stays accurate.',
    builder: (sheetCtx) => _QuotaSheetBody(initial: q, sheetContext: sheetCtx),
  );
}

class _QuotaSheetBody extends StatefulWidget {
  final AntigravityQuotaState initial;
  final BuildContext sheetContext;

  const _QuotaSheetBody({required this.initial, required this.sheetContext});

  @override
  State<_QuotaSheetBody> createState() => _QuotaSheetBodyState();
}

class _QuotaSheetBodyState extends State<_QuotaSheetBody> {
  late final _pct = TextEditingController(text: '${widget.initial.remainingPercent}');
  late final _limit = TextEditingController(text: (widget.initial.limitTokens / 1000000).toStringAsFixed(1));
  bool _busy = false;

  @override
  void dispose() {
    _pct.dispose();
    _limit.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final pct = double.tryParse(_pct.text.trim())?.clamp(0.0, 100.0).toDouble();
    final limM = double.tryParse(_limit.text.trim().replaceAll(',', '.'));
    setState(() => _busy = true);
    final ok = await runGuarded(
      context,
      () => context.read<RemoteController>().calibrateAntigravityQuota(
            remainingPercent: pct,
            limitTokens: limM != null ? (limM * 1000000).round() : null,
          ),
      success: 'Quota synced',
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok && widget.sheetContext.mounted) Navigator.pop(widget.sheetContext);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _pct,
                keyboardType: TextInputType.number,
                style: NexoText.mono.copyWith(fontSize: 16),
                decoration: bubobInput(labelText: 'Remaining (%)'),
              ),
            ),
            const SizedBox(width: BubobSpace.m),
            Expanded(
              child: TextField(
                controller: _limit,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                style: NexoText.mono.copyWith(fontSize: 16),
                decoration: bubobInput(labelText: 'Budget (M tokens)'),
              ),
            ),
          ],
        ),
        const SizedBox(height: BubobSpace.l),
        BubobButton(label: 'Sync quota', busy: _busy, expand: true, onPressed: _save),
      ],
    );
  }
}
