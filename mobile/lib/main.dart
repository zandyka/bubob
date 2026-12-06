import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'screens/home_shell.dart';
import 'screens/pairing_screen.dart';
import 'services/remote_controller.dart';
import 'theme/nexo_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const NexoRemoteApp());
}

class NexoRemoteApp extends StatelessWidget {
  const NexoRemoteApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => RemoteController()..init(),
      child: MaterialApp(
        title: 'Bubob',
        debugShowCheckedModeBanner: false,
        themeMode: ThemeMode.dark,
        darkTheme: ThemeData(
          useMaterial3: true,
          brightness: Brightness.dark,
          fontFamily: BubobFonts.ui,
          colorScheme: const ColorScheme.dark(
            primary: NexoColors.accent,
            secondary: NexoColors.textPrimary,
            surface: NexoColors.bg,
          ),
          scaffoldBackgroundColor: NexoColors.bg,
          snackBarTheme: const SnackBarThemeData(
            backgroundColor: NexoColors.surfaceRaised,
            contentTextStyle: TextStyle(color: NexoColors.textPrimary, fontSize: 13),
          ),
        ),
        home: const _RootGate(),
      ),
    );
  }
}

class _RootGate extends StatelessWidget {
  const _RootGate();

  @override
  Widget build(BuildContext context) {
    final isPaired = context.select<RemoteController, bool>((c) => c.isPaired);
    return isPaired
        ? const HomeShell(key: ValueKey('home_shell'))
        : const PairingScreen(key: ValueKey('pairing_screen'));
  }
}
