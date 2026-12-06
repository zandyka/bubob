import 'package:flutter/services.dart';

/// App-wide haptics that respect the "Haptics" switch in Settings.
class Haptics {
  Haptics._();

  /// Set by [AppPrefs] when it loads and whenever the switch changes.
  static bool enabled = true;

  static void selection() {
    if (enabled) HapticFeedback.selectionClick();
  }

  static void light() {
    if (enabled) HapticFeedback.lightImpact();
  }

  static void medium() {
    if (enabled) HapticFeedback.mediumImpact();
  }

  static void heavy() {
    if (enabled) HapticFeedback.heavyImpact();
  }
}
