import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/prefs.dart';
import '../../app/theme.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/backdrop.dart';
import '../../ui/bubob_face.dart';
import '../../ui/buttons.dart';
import 'pairing_screen.dart';

enum _Step { welcome, pair, done }

/// First run: what Bubob does → pair with the PC → you're all set.
class OnboardingFlow extends StatefulWidget {
  final VoidCallback onFinished;

  const OnboardingFlow({super.key, required this.onFinished});

  @override
  State<OnboardingFlow> createState() => _OnboardingFlowState();
}

class _OnboardingFlowState extends State<OnboardingFlow> {
  _Step? _step;

  _Step get _current {
    final s = _step;
    if (s != null) return s;
    final prefs = context.read<AppPrefs>();
    return prefs.welcomeSeen ? _Step.pair : _Step.welcome;
  }

  void _go(_Step s) => setState(() => _step = s);

  @override
  Widget build(BuildContext context) {
    // Rebuild once prefs finish loading (decides whether to show the welcome page).
    context.select<AppPrefs, bool>((p) => p.loaded);
    final step = _current;

    return PopScope<Object?>(
      canPop: step == _Step.welcome,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (step == _Step.pair) _go(_Step.welcome);
        if (step == _Step.done) widget.onFinished();
      },
      // The theme's blob world behind every step (same as BubobScaffold pages).
      child: BubobBackdrop(
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: SafeArea(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 280),
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              child: switch (step) {
                _Step.welcome => _WelcomeStep(
                    key: const ValueKey('welcome'),
                    onNext: () {
                      context.read<AppPrefs>().markWelcomeSeen();
                      _go(_Step.pair);
                    },
                  ),
                _Step.pair => PairingScreen(
                    key: const ValueKey('pair'),
                    onPaired: () => _go(_Step.done),
                  ),
                _Step.done => _DoneStep(
                    key: const ValueKey('done'),
                    onFinish: widget.onFinished,
                  ),
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _WelcomeStep extends StatelessWidget {
  final VoidCallback onNext;

  const _WelcomeStep({super.key, required this.onNext});

  static const _points = [
    (Icons.blur_on_rounded, 'Your PC at a glance', 'Coding time, music, AI agents and how your PC is doing.'),
    (
      Icons.tune_rounded,
      'Control it from anywhere in the room',
      'Sound, media, trackpad, keyboard, the live screen and power.'
    ),
    (Icons.swap_vert_rounded, 'Move things across', 'Files and screenshots go both ways in a tap.'),
  ];

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(BubobSpace.xl, BubobSpace.xl, BubobSpace.xl, BubobSpace.l),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: BubobSpace.xl),
                  const BubobNotchPill(mood: BubobMood.happy, width: 112, height: 54, hangFromTop: true),
                  const SizedBox(height: BubobSpace.xl),
                  Text('Meet Bubob', style: NexoText.display(40)),
                  const SizedBox(height: BubobSpace.s),
                  const Text(
                    "Your PC's little companion, right in your pocket.",
                    style: TextStyle(fontSize: 16, height: 1.4, color: NexoColors.textSecondary),
                  ),
                  const SizedBox(height: BubobSpace.xxl),
                  for (final p in _points) ...[
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BubobTheme.of(context).glassBox(radius: 12, strong: true),
                          child: Icon(p.$1, size: 20, color: NexoColors.textPrimary),
                        ),
                        const SizedBox(width: BubobSpace.m),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(p.$2, style: NexoText.title),
                              const SizedBox(height: 2),
                              Text(p.$3, style: NexoText.secondary),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: BubobSpace.l),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: BubobSpace.m),
          BubobButton(label: 'Get started', icon: Icons.arrow_forward_rounded, expand: true, onPressed: onNext),
          const SizedBox(height: BubobSpace.s),
          const Text(
            'You need Bubob running on your Windows PC.',
            textAlign: TextAlign.center,
            style: NexoText.caption,
          ),
        ],
      ),
    );
  }
}

class _DoneStep extends StatelessWidget {
  final VoidCallback onFinish;

  const _DoneStep({super.key, required this.onFinish});

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (String, bool, bool)>(
      (c) => (c.profile?.pcName ?? 'your PC', c.viaRelay, c.hasRelay),
    );
    final (pcName, viaRelay, hasRelay) = s;
    return Padding(
      padding: const EdgeInsets.fromLTRB(BubobSpace.xl, BubobSpace.xl, BubobSpace.xl, BubobSpace.l),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: BubobSpace.xl),
                  const BubobNotchPill(mood: BubobMood.inLove, width: 112, height: 54, hangFromTop: true),
                  const SizedBox(height: BubobSpace.xl),
                  Text("You're all set", style: NexoText.display(38)),
                  const SizedBox(height: BubobSpace.s),
                  Text(
                    viaRelay ? 'Bubob reached $pcName over the internet.' : 'Bubob is now linked with $pcName.',
                    style: const TextStyle(fontSize: 16, height: 1.4, color: NexoColors.textSecondary),
                  ),
                  const SizedBox(height: BubobSpace.xxl),
                  const _Tip(
                      icon: Icons.blur_on_rounded, text: 'Pulse shows what your PC is up to. Pull down to refresh.'),
                  const _Tip(
                      icon: Icons.touch_app_rounded, text: 'Deck turns your phone into a trackpad, keyboard and mic.'),
                  _Tip(
                    icon: Icons.public_rounded,
                    text: hasRelay
                        ? 'Connect from anywhere is on: away from home, Bubob switches to the internet by itself.'
                        : 'Want it away from home too? Turn on Connect from anywhere on the PC, then scan again.',
                  ),
                ],
              ),
            ),
          ),
          BubobButton(label: 'Start using Bubob', expand: true, onPressed: onFinish),
        ],
      ),
    );
  }
}

class _Tip extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Tip({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: BubobSpace.l),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: NexoColors.textSecondary),
          const SizedBox(width: BubobSpace.m),
          Expanded(
              child: Text(text, style: const TextStyle(fontSize: 14.5, height: 1.45, color: NexoColors.textPrimary))),
        ],
      ),
    );
  }
}
