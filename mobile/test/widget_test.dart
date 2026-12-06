import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/main.dart';
import 'package:nexo_remote/models/hub_models.dart';
import 'package:nexo_remote/screens/input_screen_tab.dart';
import 'package:nexo_remote/services/remote_controller.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('HubSnapshot parses Bubob desktop payload including Antigravity quota, meetings, lyrics, mic, and reminders', () {
    final snap = HubSnapshot.fromJson({
      'pcName': 'DEV-PC',
      'brand': {'appName': 'Bubob'},
      'telemetry': {'cpuPercent': 24.5, 'ramUsedGb': 8.2, 'ramTotalGb': 16.0},
      'coding': {'isCodingNow': true, 'activeApp': 'VS Code', 'todaySeconds': 3900, 'streakDays': 5},
      'ai': {
        'todayTokens': 42500,
        'todayCostUsd': 0.14,
        'antigravityQuota': {
          'windowHours': 5,
          'limitTokens': 2000000,
          'usedWindowTokens': 400000,
          'remainingTokens': 1600000,
          'remainingPercent': 80,
          'sessionsInWindow': 2,
          'calibrated': true,
        },
      },
      'meetings': [
        {
          'id': 'm1',
          'title': 'Sprint Brief',
          'createdAt': 1700000000000,
          'durationSec': 125,
          'source': 'phone_live',
          'status': 'ready',
          'transcript': 'Besok harus kirim laporan ke klien.',
          'summary': 'Persiapan kirim laporan ke klien besok.',
          'keyPoints': ['Laporan final'],
          'actionPlan': [
            {'id': 'a1', 'text': 'Kirim laporan ke klien besok', 'done': false}
          ],
        }
      ],
      'audio': {
        'available': true,
        'masterVolume': 65,
        'apps': [
          {'pid': 123, 'processName': 'Spotify', 'displayName': 'Spotify', 'volume': 80, 'muted': false, 'active': true}
        ]
      },
      'audioDevices': {
        'outputs': [
          {'id': 'dev-1', 'name': 'Headphones', 'isDefault': true, 'flow': 'output'}
        ]
      },
      'waveOutDevices': [
        {'index': -1, 'name': 'System Default Output'},
        {'index': 0, 'name': 'Headphones'}
      ],
      'mic': {
        'available': true,
        'muted': false,
        'volume': 95,
        'deviceName': 'USB Mic',
        'inUse': true,
        'activeApps': ['Discord']
      },
      'lyrics': {
        'synced': true,
        'activeLineText': 'Hello from LRCLIB',
        'nextLineText': 'Next lyric line'
      },
      'reminders': [
        {'id': 'r1', 'title': 'Standup', 'dueAt': 1700000000000, 'repeat': 'daily', 'done': false}
      ]
    });

    expect(snap.pcName, 'DEV-PC');
    expect(snap.appName, 'Bubob');
    expect(snap.coding.isCodingNow, true);
    expect(snap.ai.antigravityQuota.remainingPercent, 80);
    expect(snap.ai.antigravityQuota.remainingTokens, 1600000);
    expect(snap.meetings.length, 1);
    expect(snap.meetings.first.actionPlan.first.text, 'Kirim laporan ke klien besok');
    expect(snap.audio.apps.length, 1);
    expect(snap.audioOutputs.length, 1);
    expect(snap.waveOutDevices.length, 2);
    expect(snap.mic.inUse, true);
    expect(snap.lyrics.activeLineText, 'Hello from LRCLIB');
    expect(snap.reminders.first.title, 'Standup');
    expect(formatDurationShort(3900), '1h 05m');
    expect(formatTokensCompact(42500), '42.5k');
  });

  testWidgets('Shows Bubob PairingScreen when no PC profile is saved', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const NexoRemoteApp());
    await tester.pump();
    expect(find.text('Pair with Bubob Desktop'), findsOneWidget);
    expect(find.text('Scan Desktop QR Code'), findsOneWidget);
  });

  testWidgets('Deck tab switches cleanly between Pad, Keys, Mic, and Brief', (tester) async {
    final ctrl = RemoteController();
    await tester.pumpWidget(
      ChangeNotifierProvider<RemoteController>.value(
        value: ctrl,
        child: const MaterialApp(home: Scaffold(body: InputScreenTab())),
      ),
    );

    expect(find.text('Pad'), findsOneWidget);
    expect(find.text('Keys'), findsOneWidget);
    expect(find.text('Mic'), findsOneWidget);
    expect(find.text('Brief'), findsOneWidget);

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

    // Switch to Brief mode
    await tester.tap(find.text('Brief'));
    await tester.pumpAndSettle();
    expect(find.text('Rekam Brief / Meeting'), findsOneWidget);
    expect(find.text('Mulai Rekam Brief'), findsOneWidget);

    // Switch to the live Screen mode
    await tester.tap(find.text('Screen'));
    await tester.pumpAndSettle();
    expect(find.text('See your PC screen live'), findsOneWidget);
    expect(find.text('Open live screen'), findsOneWidget);
  });

  test('HubSnapshot parses the AI agent console payload null-safely', () {
    final snap = HubSnapshot.fromJson({
      'agentFeed': {
        'label': 'Claude Code · bubob',
        'sessionId': null,
        'lines': [
          {'id': 'l1', 'kind': 'prompt', 'text': 'Fix the build', 'at': 1700000000000},
          {'id': 'l2', 'kind': 'tool', 'text': 'Bash: npm test', 'at': '2026-12-05T10:00:00Z'},
        ],
      },
      'agentRuns': [
        {
          'id': 'r1',
          'cli': 'codex',
          'prompt': 'Add tests',
          'cwd': 'D:/code/app',
          'status': 'running',
          'startedAt': 1700000000000,
          'endedAt': null,
          'costUsd': 0.12,
          'lines': [],
        },
      ],
      'agentWorkspaces': ['D:/code/app', 'C:/work/site'],
      'defaultAgentCli': 'codex',
    });

    expect(snap.agentFeed.label, 'Claude Code · bubob');
    expect(snap.agentFeed.sessionId, isNull);
    expect(snap.agentFeed.lines.length, 2);
    expect(snap.agentFeed.lines[1].kind, 'tool');
    expect(snap.agentFeed.lines[1].at, greaterThan(0));
    expect(snap.agentRuns.single.isRunning, true);
    expect(snap.agentRuns.single.costUsd, 0.12);
    expect(snap.agentRuns.single.endedAt, isNull);
    expect(snap.agentWorkspaces, ['D:/code/app', 'C:/work/site']);
    expect(snap.defaultAgentCli, 'codex');
    expect(agentCliLabel('antigravity'), 'Antigravity');
    expect(agentCliLabel('claude_code'), 'Claude Code');

    const empty = HubSnapshot();
    expect(empty.agentFeed.lines, isEmpty);
    expect(empty.agentRuns, isEmpty);
    expect(HubSnapshot.fromJson(const {}).defaultAgentCli, 'antigravity');
  });
}
