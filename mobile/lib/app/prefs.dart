import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../ui/haptics.dart';
import 'theme_presets.dart';

/// Phone-only preferences (never sent to the PC).
class AppPrefs extends ChangeNotifier {
  static const _hapticsKey = 'bubob_haptics_v1';
  static const _alertsKey = 'bubob_alerts_v1';
  static const _welcomeKey = 'bubob_welcome_seen_v1';
  static const _themeKey = 'bubob_theme_v1';
  static const _glassKey = 'bubob_glass_v1';
  static const _matchPcKey = 'bubob_theme_match_pc_v1';
  static const _lastPcThemeKey = 'bubob_last_pc_theme_v1';
  static const _lastPcGlassKey = 'bubob_last_pc_glass_v1';

  /// Shown in Settings > About. Keep in step with `version:` in pubspec.yaml.
  static const appVersion = '1.1.0';

  bool _haptics = true;
  bool _alerts = true;
  bool _welcomeSeen = false;
  bool _loaded = false;
  String _themeId = defaultThemeId;
  String _glass = GlassStrength.medium.id;
  bool _matchPc = true;
  String? _lastPcTheme;
  String? _lastPcGlass;

  bool get haptics => _haptics;

  /// In-app heads-ups (an agent asks for approval, a run finishes).
  bool get alerts => _alerts;
  bool get welcomeSeen => _welcomeSeen;
  bool get loaded => _loaded;

  /// The phone's own colour theme (used when "Match my PC" is off or the PC sent none).
  String get themeId => _themeId;
  String get glassStrength => _glass;

  /// Follow `appearance.theme` / `glassStrength` from the PC when it sends them.
  bool get matchPc => _matchPc;

  /// The PC's theme from the last snapshot, so the app keeps it while offline.
  String? get lastPcTheme => _lastPcTheme;
  String? get lastPcGlass => _lastPcGlass;

  Future<void> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      _haptics = p.getBool(_hapticsKey) ?? true;
      _alerts = p.getBool(_alertsKey) ?? true;
      _welcomeSeen = p.getBool(_welcomeKey) ?? false;
      _themeId = themePresetById(p.getString(_themeKey)).id;
      _glass = GlassStrength.byId(p.getString(_glassKey)).id;
      _matchPc = p.getBool(_matchPcKey) ?? true;
      _lastPcTheme = p.getString(_lastPcThemeKey);
      _lastPcGlass = p.getString(_lastPcGlassKey);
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

  Future<void> setTheme(String id) async {
    final clean = themePresetById(id).id;
    if (clean == _themeId) return;
    _themeId = clean;
    notifyListeners();
    await _saveString(_themeKey, clean);
  }

  Future<void> setGlassStrength(String id) async {
    final clean = GlassStrength.byId(id).id;
    if (clean == _glass) return;
    _glass = clean;
    notifyListeners();
    await _saveString(_glassKey, clean);
  }

  Future<void> setMatchPc(bool on) async {
    if (on == _matchPc) return;
    _matchPc = on;
    notifyListeners();
    await _save(_matchPcKey, on);
  }

  /// Remembers the PC's theme (only notifies when it actually changed).
  Future<void> rememberPcTheme(String theme, String? glass) async {
    final t = themePresetById(theme).id;
    final g = GlassStrength.byId(glass).id;
    if (t == _lastPcTheme && g == _lastPcGlass) return;
    _lastPcTheme = t;
    _lastPcGlass = g;
    notifyListeners();
    await _saveString(_lastPcThemeKey, t);
    await _saveString(_lastPcGlassKey, g);
  }

  Future<void> _saveString(String key, String value) async {
    try {
      final p = await SharedPreferences.getInstance();
      await p.setString(key, value);
    } catch (_) {}
  }

  Future<void> _save(String key, bool value) async {
    try {
      final p = await SharedPreferences.getInstance();
      await p.setBool(key, value);
    } catch (_) {}
  }
}
