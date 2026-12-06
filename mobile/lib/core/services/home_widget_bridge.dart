import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../models/hub_models.dart';

/// Actions the home-screen widget's buttons ask for (intent extra `bubob_action`).
enum WidgetAction {
  lock('lock'),
  keepAwake('keep_awake');

  const WidgetAction(this.id);
  final String id;

  static WidgetAction? byId(String? id) {
    for (final a in WidgetAction.values) {
      if (a.id == id) return a;
    }
    return null;
  }
}

/// The compact summary the Android home-screen widget renders.
/// Pure data; [toJson] is what Kotlin stores in SharedPreferences.
Map<String, Object?> buildHomeWidgetSummary({
  required String pcName,
  required bool connected,
  required HubSnapshot snapshot,
  required int accentArgb,
  required DateTime now,
}) {
  final quota = snapshot.ai.antigravityQuota.remainingPercent;
  String next = '';
  final nowMs = now.millisecondsSinceEpoch;
  final running = snapshot.timers.where((t) => !t.paused).toList();
  if (running.isNotEmpty) {
    final t = running.reduce((a, b) => a.remainingAt(now) <= b.remainingAt(now) ? a : b);
    final label = t.label.isEmpty ? 'Timer' : t.label;
    // Widgets don't tick; show when it ends rather than a countdown.
    final endsAt = nowMs + t.remainingAt(now) * 1000;
    next = '$label · ${formatTimeOfDay(endsAt)}';
  } else {
    final prayer = snapshot.prayer?.next;
    if (prayer != null && prayer.at > nowMs) next = '${prayerLabel(prayer.name)} ${formatTimeOfDay(prayer.at)}';
  }
  return {
    'pcName': pcName,
    'connected': connected,
    'coding': formatDurationShort(snapshot.coding.todaySeconds),
    'codingNow': snapshot.coding.isCodingNow,
    'quota': quota,
    'next': next,
    'accent': accentArgb,
    'updatedAt': nowMs,
  };
}

/// Talks to MainActivity over the existing `bubob/audio` MethodChannel.
class HomeWidgetBridge {
  HomeWidgetBridge._();

  static const _method = MethodChannel('bubob/audio');

  /// Hands the summary to Kotlin, which stores it and redraws every Bubob widget.
  /// Safe everywhere: a no-op off Android, in tests and on an older native side.
  static Future<void> update(Map<String, Object?> summary) async {
    if (!_isAndroid) return;
    try {
      await _method.invokeMethod<bool>('updateHomeWidget', {'json': jsonEncode(summary)});
    } on MissingPluginException {
      // No native handler (tests, or an older build): nothing to draw.
    } on PlatformException {
      // Native side failed to save or redraw; the next update retries.
    } catch (_) {
      // e.g. a value jsonEncode can't handle: never crash the app over the widget.
    }
  }

  /// The widget button that opened the app (once; cleared after reading).
  static Future<WidgetAction?> takeLaunchAction() async {
    if (!_isAndroid) return null;
    try {
      return WidgetAction.byId(await _method.invokeMethod<String>('takeWidgetAction'));
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    } catch (_) {
      return null;
    }
  }

  static bool get _isAndroid => !kIsWeb && Platform.isAndroid;
}
