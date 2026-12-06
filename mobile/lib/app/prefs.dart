import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../ui/haptics.dart';

/// Phone-only preferences (never sent to the PC).
class AppPrefs extends ChangeNotifier {
  static const _hapticsKey = 'bubob_haptics_v1';
  static const _alertsKey = 'bubob_alerts_v1';
  static const _welcomeKey = 'bubob_welcome_seen_v1';

  /// Shown in Settings > About. Keep in step with `version:` in pubspec.yaml.
  static const appVersion = '1.1.0';

  bool _haptics = true;
  bool _alerts = true;
  bool _welcomeSeen = false;
  bool _loaded = false;

  bool get haptics => _haptics;

  /// In-app heads-ups (an agent asks for approval, a run finishes).
  bool get alerts => _alerts;
  bool get welcomeSeen => _welcomeSeen;
  bool get loaded => _loaded;

  Future<void> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      _haptics = p.getBool(_hapticsKey) ?? true;
      _alerts = p.getBool(_alertsKey) ?? true;
      _welcomeSeen = p.getBool(_welcomeKey) ?? false;
    } catch (_) {
      // Defaults are fine.
    }
    Haptics.enabled = _haptics;
    _loaded = true;
    notifyListeners();
  }

  Future<void> setHaptics(bool on) async {
    _haptics = on;
    Haptics.enabled = on;
    notifyListeners();
    await _save(_hapticsKey, on);
  }

  Future<void> setAlerts(bool on) async {
    _alerts = on;
    notifyListeners();
    await _save(_alertsKey, on);
  }

  Future<void> markWelcomeSeen() async {
    if (_welcomeSeen) return;
    _welcomeSeen = true;
    notifyListeners();
    await _save(_welcomeKey, true);
  }

  Future<void> _save(String key, bool value) async {
    try {
      final p = await SharedPreferences.getInstance();
      await p.setBool(key, value);
    } catch (_) {}
  }
}
