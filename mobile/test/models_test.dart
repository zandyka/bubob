// Pure-Dart model tests (no Flutter needed): parsing of the PC's snapshot and REST payloads.
import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/core/models/hub_models.dart';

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

  test('HubSnapshot parses PC timers, keep awake, privacy curtain, prayer times, downloads and relay status', () {
    final now = DateTime.fromMillisecondsSinceEpoch(1765000000000);
    final snap = HubSnapshot.fromJson({
      'timers': [
        {'id': 't1', 'label': 'Tea', 'durationSec': 300, 'remainingSec': 300, 'endsAt': 1765000120000, 'paused': false},
        {'id': 't2', 'label': '', 'durationSec': 600, 'remainingSec': 420, 'endsAt': null, 'paused': true},
        {'label': 'no id is dropped'},
      ],
      'keepAwakeUntil': 0,
      'privacyBlur': true,
      'prayer': {
        'label': 'Jakarta',
        'date': '2026-12-06',
        'times': {
          'fajr': 1764970000000,
          'sunrise': 1764975000000,
          'dhuhr': 1764997000000,
          'asr': 1765008000000,
          'maghrib': 1765018000000,
          'isha': 1765022000000,
        },
        'next': {'name': 'asr', 'at': 1765008000000},
      },
      'downloads': [
        {'name': 'video.mp4', 'sizeBytes': 1048576, 'updatedAt': 1765000000000},
      ],
      'relayStatus': {'configured': true, 'state': 'live', 'phoneActive': true, 'lastPhoneAt': 1765000000000, 'error': null},
    });

    expect(snap.timers.length, 2);
    expect(snap.timers.first.remainingAt(now), 120);
    expect(snap.timers.first.progressAt(now), closeTo(0.6, 0.001));
    expect(snap.timers[1].paused, isTrue);
    expect(snap.timers[1].remainingAt(now), 420);
    expect(snap.keepAwakeUntil, 0);
    expect(snap.keepAwakeActiveAt(now), isTrue);
    expect(snap.privacyBlur, isTrue);
    expect(snap.prayer?.times.length, 6);
    expect(snap.prayer?.next?.name, 'asr');
    expect(prayerLabel('asr'), 'Ashar');
    expect(prayerLabel('fajr'), 'Subuh');
    expect(snap.downloads.single.name, 'video.mp4');
    expect(snap.relayStatus.isLive, isTrue);

    const empty = HubSnapshot();
    expect(empty.keepAwakeUntil, isNull);
    expect(empty.keepAwakeActiveAt(now), isFalse);
    expect(HubSnapshot.fromJson(const {}).prayer, isNull);
    expect(HubSnapshot.fromJson(const {'keepAwakeUntil': null}).keepAwakeUntil, isNull);

    // copyWith can clear nullable fields and keeps the rest.
    final off = snap.copyWith(keepAwakeUntil: null, prayer: null);
    expect(off.keepAwakeUntil, isNull);
    expect(off.prayer, isNull);
    expect(off.timers.length, 2);
    expect(snap.copyWith(privacyBlur: false).keepAwakeUntil, 0);

    expect(parseKeepAwakeUntil({'until': 1765000600000}), 1765000600000);
    expect(parseKeepAwakeUntil(null), isNull);
    expect(formatCountdown(65), '1:05');
    expect(formatCountdown(3725), '1:02:05');
  });

  test('Parses PC ports and quick actions', () {
    final ports = parsePorts({
      'ports': [
        {'port': 5173, 'pid': 42, 'process': 'node.exe', 'address': '127.0.0.1', 'protocol': 'tcp'},
        {'port': 3000, 'pid': 7, 'process': 'python.exe', 'address': '0.0.0.0', 'protocol': 'tcp'},
        {'port': 0, 'pid': 1},
      ],
    });
    expect(ports.map((p) => p.port), [3000, 5173]);
    expect(ports.last.process, 'node.exe');

    final actions = parseCommandActions({
      'actions': [
        {'id': 'dark_mode', 'title': 'Toggle dark mode', 'group': 'Windows'},
        {'id': 'lock', 'title': 'Lock', 'group': 'Windows', 'hint': 'Win+L'},
        {'id': '', 'title': 'broken'},
      ],
    });
    expect(actions.length, 2);
    expect(actions[1].hint, 'Win+L');
    expect(actions[0].hint, isNull);
  });
}
