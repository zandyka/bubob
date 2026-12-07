import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/core/models/hub_models.dart';
import 'package:nexo_remote/core/relay/relay_crypto.dart';
import 'package:nexo_remote/core/services/remote_controller.dart';
import 'package:nexo_remote/features/briefs/brief_recorder_view.dart';
import 'package:nexo_remote/features/deck/deck_tab.dart';
import 'package:nexo_remote/features/pulse/pulse_work_cards.dart';
import 'package:nexo_remote/features/splash/bubob_intro.dart';
import 'package:nexo_remote/main.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('PcProfile keeps the Connect from anywhere block across save and load', () {
    final relay = RelayConfig.tryParse({
      'u': 'https://xyz.supabase.co',
      'a': 'sb_publishable_test_key_123',
      'p': 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
      'k': 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc',
    });
    expect(relay, isNotNull);
    final prof = PcProfile(host: '192.168.1.5', port: 47821, token: 'tok', pcName: 'DEV-PC', relay: relay);
    final back = PcProfile.fromJson(jsonDecode(jsonEncode(prof.toJson())) as Map<String, dynamic>);
    expect(back.relay?.url, 'https://xyz.supabase.co');
    expect(back.relay?.keyBytes.length, 32);
    expect(back.copyWith(host: '100.64.0.2').relay?.pairId, relay!.pairId);
    expect(PcProfile.fromJson(const {'host': '192.168.1.5', 'token': 'tok'}).relay, isNull);
    expect(RemoteController().viaRelay, isFalse);
  });

  testWidgets('First run shows the welcome step, then pairing', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const BubobApp());
    await _skipSplash(tester);
    expect(find.text('Meet Bubob'), findsOneWidget);
    expect(find.text('Get started'), findsOneWidget);

    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();
    expect(find.text('Pair with your PC'), findsOneWidget);
    expect(find.text('Scan QR code'), findsOneWidget);

    // Manual pairing explains a missing PIN instead of failing silently.
    await tester.tap(find.text('Enter the address and PIN instead'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, '192.168.1.12');
    await tester.ensureVisible(find.text('Pair with PIN'));
    await tester.tap(find.text('Pair with PIN'));
    await tester.pumpAndSettle();
    expect(find.text('The PIN is the 6 digits shown on your PC.'), findsOneWidget);
  });

  testWidgets('Skips the welcome step once it has been seen', (tester) async {
    SharedPreferences.setMockInitialValues({'bubob_welcome_seen_v1': true});
    await tester.pumpWidget(const BubobApp());
    await _skipSplash(tester);
    expect(find.text('Pair with your PC'), findsOneWidget);
    expect(find.text('Meet Bubob'), findsNothing);
  });

  testWidgets('Deck tab switches cleanly between Pad, Keys, Mic and Screen (Brief moved to Pulse)', (tester) async {
    final ctrl = RemoteController();
    await tester.pumpWidget(
      ChangeNotifierProvider<RemoteController>.value(
        value: ctrl,
        child: const MaterialApp(home: Scaffold(body: DeckTab())),
      ),
    );

    expect(find.text('Pad'), findsOneWidget);
    expect(find.text('Keys'), findsOneWidget);
    expect(find.text('Mic'), findsOneWidget);
    expect(find.text('Screen'), findsOneWidget);
    expect(find.text('Brief'), findsNothing);

    // Switch to Keys mode
    await tester.tap(find.text('Keys'));
    await tester.pumpAndSettle();
    expect(find.text('Live keystrokes on'), findsOneWidget);
    expect(find.text('Ctrl'), findsOneWidget);

    // Switch to Mic mode
    await tester.tap(find.text('Mic'));
    await tester.pumpAndSettle();
    expect(find.text('Live phone mic to desktop'), findsOneWidget);
    expect(find.text('Hold to talk'), findsOneWidget);

    // Switch to the live Screen mode
    await tester.tap(find.text('Screen'));
    await tester.pumpAndSettle();
    expect(find.text('See your PC screen live'), findsOneWidget);
    expect(find.text('Open live screen'), findsOneWidget);
  });

  testWidgets('Pulse brief card opens the full brief recorder', (tester) async {
    final ctrl = RemoteController();
    await tester.pumpWidget(
      ChangeNotifierProvider<RemoteController>.value(
        value: ctrl,
        child: const MaterialApp(
          home: Scaffold(body: SingleChildScrollView(child: PulseBriefCard())),
        ),
      ),
    );
    expect(find.text('Brief & meeting notes'), findsOneWidget);
    expect(find.text('Record a brief'), findsOneWidget);

    await tester.tap(find.text('Record'));
    await tester.pumpAndSettle();
    expect(find.text('Rekam Brief / Meeting'), findsOneWidget);
    expect(find.text('Mulai Rekam Brief'), findsOneWidget);
  });

  testWidgets('Pulse Monev card shows the helper offline state', (tester) async {
    final ctrl = RemoteController();
    await tester.pumpWidget(
      ChangeNotifierProvider<RemoteController>.value(
        value: ctrl,
        child: const MaterialApp(
          home: Scaffold(body: SingleChildScrollView(child: PulseMonevCard())),
        ),
      ),
    );
    expect(find.text('Monev Helper is offline'), findsOneWidget);
    expect(find.text('Isi dengan AI'), findsOneWidget);
    expect(find.text('Buka Monev'), findsOneWidget);
  });

  testWidgets('Brief detail memory chips truncate without horizontal overflow on narrow phones', (tester) async {
    const longTitle = 'Implementation Plan: Penerapan Model AI HandSpeak (Akurasi Tinggi & Pipeline End-to-End)';
    final ctrl = _SeededRemoteController(
      const HubSnapshot(
        meetings: [
          MeetingNote(
            id: 'm1',
            title: 'betul betul',
            createdAt: 1700000000000,
            durationSec: 112,
            source: 'live',
            status: 'ready',
            transcript: 'betul betul',
            summary: 'betul betul',
            keyPoints: ['betul betul'],
            actionPlan: [],
            matchedMemories: [
              MeetingMemoryRef(title: longTitle, fileName: 'plan.md'),
              MeetingMemoryRef(title: 'HandSpeak — Rencana Implementasi Backend & AI Model', fileName: 'backend.md'),
            ],
          ),
        ],
      ),
    );

    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      ChangeNotifierProvider<RemoteController>.value(
        value: ctrl,
        child: const MaterialApp(
          home: Scaffold(
            body: Padding(
              padding: EdgeInsets.all(16),
              child: BriefRecorderView(initialNoteId: 'm1'),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text(longTitle), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}

class _SeededRemoteController extends RemoteController {
  final HubSnapshot _seeded;
  _SeededRemoteController(this._seeded);

  @override
  HubSnapshot get snapshot => _seeded;
}

/// The animated splash waits for the first frame plus a short delay before it
/// starts, so pumpAndSettle alone never gets past it: tap to skip, as a user can.
Future<void> _skipSplash(WidgetTester tester) async {
  await tester.pump();
  await tester.tap(find.byType(BubobIntro), warnIfMissed: false);
  await tester.pumpAndSettle();
}
