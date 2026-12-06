import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'buttons.dart';
import 'fields.dart';
import 'haptics.dart';

/// Bottom sheet in Bubob's style: drag handle, title, safe area and keyboard inset.
/// [builder] gets the sheet's own context (use it for Navigator.pop).
Future<T?> showBubobSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  String? title,
  String? subtitle,
  bool scrollable = true,
  double maxHeightFactor = 0.88,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // The glass surface below draws the fill, border and blur.
    backgroundColor: Colors.transparent,
    elevation: 0,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(BubobRadii.xl))),
    builder: (ctx) {
      final media = MediaQuery.of(ctx);
      final body = builder(ctx);
      return BubobGlassSurface(
        blur: 24,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(BubobRadii.xl)),
        child: Padding(
          padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: media.size.height * maxHeightFactor),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const _Handle(),
                  if (title != null) SheetHeader(title: title, subtitle: subtitle),
                  Flexible(
                    child: scrollable
                        ? SingleChildScrollView(
                            padding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.l),
                            child: body,
                          )
                        : Padding(
                            padding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.l),
                            child: body,
                          ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}

class _Handle extends StatelessWidget {
  const _Handle();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        margin: const EdgeInsets.only(top: 10, bottom: 6),
        width: 38,
        height: 4,
        decoration: BoxDecoration(color: BubobTheme.of(context).glassHighlight, borderRadius: BorderRadius.circular(2)),
      ),
    );
  }
}

class SheetHeader extends StatelessWidget {
  final String title;
  final String? subtitle;

  const SheetHeader({super.key, required this.title, this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(BubobSpace.l + 2, BubobSpace.s, BubobSpace.l + 2, BubobSpace.l),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            header: true,
            child: Text(
              title,
              style: const TextStyle(
                  fontSize: 19, fontWeight: FontWeight.w800, color: NexoColors.textPrimary, letterSpacing: -0.2),
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: BubobSpace.xs),
            Text(subtitle!, style: NexoText.secondary),
          ],
        ],
      ),
    );
  }
}

/// Asks before doing something that can't be undone. Resolves to true when confirmed.
Future<bool> confirmAction(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  bool destructive = false,
  String cancelLabel = 'Cancel',
}) async {
  Haptics.light();
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actionsPadding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.l),
      actions: [
        BubobButton.ghost(label: cancelLabel, compact: true, onPressed: () => Navigator.pop(ctx, false)),
        destructive
            ? BubobButton.destructive(label: confirmLabel, compact: true, onPressed: () => Navigator.pop(ctx, true))
            : BubobButton(label: confirmLabel, compact: true, onPressed: () => Navigator.pop(ctx, true)),
      ],
    ),
  );
  return ok ?? false;
}

/// Single text field dialog. Resolves to the trimmed text, or null when cancelled.
Future<String?> promptText(
  BuildContext context, {
  required String title,
  String? message,
  String initial = '',
  String hint = '',
  String confirmLabel = 'Save',
  TextInputType keyboardType = TextInputType.text,
  int? maxLength,
}) async {
  final ctrl = TextEditingController(text: initial);
  try {
    return await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (message != null) ...[Text(message), const SizedBox(height: BubobSpace.m)],
            TextField(
              controller: ctrl,
              autofocus: true,
              keyboardType: keyboardType,
              maxLength: maxLength,
              style: const TextStyle(color: NexoColors.textPrimary, fontSize: 15),
              decoration: bubobInput(hintText: hint),
              onSubmitted: (v) => Navigator.pop(ctx, v.trim()),
            ),
          ],
        ),
        actionsPadding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.l),
        actions: [
          BubobButton.ghost(label: 'Cancel', compact: true, onPressed: () => Navigator.pop(ctx)),
          BubobButton(label: confirmLabel, compact: true, onPressed: () => Navigator.pop(ctx, ctrl.text.trim())),
        ],
      ),
    );
  } finally {
    // Let the dialog's exit animation finish with the controller still alive.
    Future<void>.delayed(const Duration(milliseconds: 400), ctrl.dispose);
  }
}
