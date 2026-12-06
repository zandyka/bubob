import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../core/models/hub_models.dart';
import '../core/services/remote_controller.dart';
import '../features/onboarding/onboarding_flow.dart';
import '../features/splash/bubob_intro.dart';
import 'home_shell.dart';
import 'prefs.dart';
import 'theme.dart';

/// Root widget: providers, theme and the gate between onboarding and the app.
class BubobApp extends StatelessWidget {
  const BubobApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<AppPrefs>(create: (_) => AppPrefs()..load()),
        ChangeNotifierProvider<RemoteController>(create: (_) => RemoteController()..init()),
      ],
      child: const _ThemedApp(),
    );
  }
}

/// Picks the colour theme (the PC's when "Match my PC" is on, else the phone's)
/// and cross-fades between themes in ~300 ms.
class _ThemedApp extends StatefulWidget {
  const _ThemedApp();

  @override
  State<_ThemedApp> createState() => _ThemedAppState();
}

class _ThemedAppState extends State<_ThemedApp> {
  static final Map<String, ThemeData> _cache = {};

  static ThemeData _themeFor(String theme, String glass) =>
      _cache.putIfAbsent('$theme/$glass', () => buildBubobTheme(BubobTheme.fromIds(theme, glass)));

  @override
  Widget build(BuildContext context) {
    final prefs = context.select<AppPrefs, (bool, String, String, String?, String?)>(
      (p) => (p.matchPc, p.themeId, p.glassStrength, p.lastPcTheme, p.lastPcGlass),
    );
    final pc = context.select<RemoteController, PcAppearance?>((c) => c.snapshot.appearance);
    final (matchPc, phoneTheme, phoneGlass, lastPcTheme, lastPcGlass) = prefs;
    if (pc != null && (pc.theme != lastPcTheme || pc.glassStrength != lastPcGlass)) {
      // Remember the PC's look so the app keeps it while the PC is offline.
      final appPrefs = context.read<AppPrefs>();
      WidgetsBinding.instance.addPostFrameCallback((_) => appPrefs.rememberPcTheme(pc.theme, pc.glassStrength));
    }
    final active = resolveActiveTheme(
      matchPc: matchPc,
      phoneTheme: phoneTheme,
      phoneGlass: phoneGlass,
      pcTheme: pc?.theme,
      pcGlass: pc?.glassStrength,
      lastPcTheme: lastPcTheme,
      lastPcGlass: lastPcGlass,
    );
    final theme = _themeFor(active.theme, active.glass);
    final bg = theme.scaffoldBackgroundColor;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.light,
        systemNavigationBarColor: bg,
        systemNavigationBarIconBrightness: Brightness.light,
      ),
      child: MaterialApp(
        title: 'Bubob',
        debugShowCheckedModeBanner: false,
        themeMode: ThemeMode.dark,
        theme: theme,
        darkTheme: theme,
        themeAnimationDuration: const Duration(milliseconds: 300),
        themeAnimationCurve: Curves.easeOutCubic,
        home: const AppGate(),
      ),
    );
  }
}

/// Splash until the saved pairing is loaded, then onboarding (not paired) or the app.
class AppGate extends StatefulWidget {
  const AppGate({super.key});

  @override
  State<AppGate> createState() => _AppGateState();
}

class _AppGateState extends State<AppGate> {
  late final AppLifecycleListener _lifecycle;

  /// Stays true after pairing succeeds so the "You're all set" step can show.
  bool _onboarding = false;

  /// The animated logo formation plays once per launch, even if loading is instant.
  bool _introDone = false;

  @override
  void initState() {
    super.initState();
    // The internet relay tells the PC when we leave, so it stops sending while the phone sleeps.
    _lifecycle = AppLifecycleListener(onStateChange: _onLifecycle);
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  void _onLifecycle(AppLifecycleState state) {
    final ctrl = context.read<RemoteController>();
    if (state == AppLifecycleState.resumed) {
      ctrl.setAppForeground(true);
    } else if (state == AppLifecycleState.hidden || state == AppLifecycleState.paused) {
      ctrl.setAppForeground(false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Wait for both the saved pairing and the phone preferences, so nothing flashes.
    final ctrlReady = context.select<RemoteController, bool>((c) => c.isReady);
    final prefsReady = context.select<AppPrefs, bool>((p) => p.loaded);
    final ready = ctrlReady && prefsReady;
    final paired = context.select<RemoteController, bool>((c) => c.isPaired);
    if (ready && !paired) _onboarding = true;

    final Widget child;
    if (!ready || !_introDone) {
      child = BubobIntro(
        key: const ValueKey('splash'),
        onDone: () {
          if (mounted) setState(() => _introDone = true);
        },
      );
    } else if (_onboarding) {
      child = OnboardingFlow(
        key: const ValueKey('onboarding'),
        onFinished: () => setState(() => _onboarding = false),
      );
    } else {
      child = const HomeShell(key: ValueKey('home'));
    }
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 420),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      // The app rises in gently from behind the logo.
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: ScaleTransition(scale: Tween<double>(begin: 0.98, end: 1).animate(animation), child: child),
      ),
      child: child,
    );
  }
}
