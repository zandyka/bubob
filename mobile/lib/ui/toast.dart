import 'dart:async';

import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'haptics.dart';

enum ToastTone { neutral, success, error }

/// Turns controller / network exceptions into one friendly sentence.
String friendlyError(Object error) {
  if (error is TimeoutException) return 'Your PC took too long to answer. Try again in a moment.';
  final raw = error.toString().replaceFirst('Exception: ', '').trim();
  if (raw.startsWith('TimeoutException')) return 'Your PC took too long to answer. Try again in a moment.';
  if (raw.startsWith('SocketException') ||
      raw.startsWith('ClientException') ||
      raw.startsWith('HandshakeException') ||
      raw.startsWith('HttpException')) {
    return "Bubob can't reach your PC right now. Check that both are on the same Wi-Fi.";
  }
  if (raw == 'Not paired') return 'Pair with your PC first.';
  if (raw.isEmpty) return 'Something went wrong. Try again.';
  return raw;
}

/// Floating, rounded snackbars in Bubob's style. Always replaces the current one.
class BubobToast {
  BubobToast._();

  static void show(BuildContext context, String message, {ToastTone tone = ToastTone.neutral, Duration? duration}) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    final IconData icon;
    final Color color;
    switch (tone) {
      case ToastTone.success:
        icon = Icons.check_circle_rounded;
        color = NexoColors.success;
      case ToastTone.error:
        icon = Icons.error_outline_rounded;
        color = NexoColors.danger;
      case ToastTone.neutral:
        icon = Icons.info_outline_rounded;
        color = NexoColors.textSecondary;
    }
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          duration: duration ?? Duration(milliseconds: tone == ToastTone.error ? 4200 : 2600),
          content: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 1),
                child: Icon(icon, size: 18, color: color),
              ),
              const SizedBox(width: BubobSpace.m),
              Expanded(child: Text(message)),
            ],
          ),
        ),
      );
  }

  static void success(BuildContext context, String message) => show(context, message, tone: ToastTone.success);

  static void error(BuildContext context, Object error) {
    Haptics.light();
    show(context, error is String ? error : friendlyError(error), tone: ToastTone.error);
  }
}

/// Runs [action]; shows [success] (if any) or a friendly error toast. True when it worked.
Future<bool> runGuarded(
  BuildContext context,
  Future<void> Function() action, {
  String? success,
}) async {
  try {
    await action();
    if (success != null && context.mounted) BubobToast.success(context, success);
    return true;
  } catch (e) {
    if (context.mounted) BubobToast.error(context, e);
    return false;
  }
}

/// Like [runGuarded] but hands back the action's result (null on failure).
Future<T?> runGuardedValue<T extends Object>(BuildContext context, Future<T> Function() action) async {
  try {
    return await action();
  } catch (e) {
    if (context.mounted) BubobToast.error(context, e);
    return null;
  }
}

/// Same as [runGuarded] for synchronous controller calls (WS actions that throw when offline).
bool tryLive(BuildContext context, void Function() action, {String? success}) {
  try {
    action();
    if (success != null) BubobToast.success(context, success);
    return true;
  } catch (e) {
    BubobToast.error(context, e);
    return false;
  }
}
