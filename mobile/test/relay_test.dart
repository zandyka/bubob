import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/core/relay/phoenix_channel.dart';
import 'package:nexo_remote/core/relay/relay_crypto.dart';
import 'package:nexo_remote/core/relay/relay_link.dart';

// Produced by the desktop (Node) implementation: desktop/electron/services/relay/relayCrypto.ts.
const _vectorKey = 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc';
const _vectorPairId = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const _vectorChannel = 'bubob-5a4e686de8fc4c11cf0c6c8b1d1b564e1b97885c';
const _vectorPcBox = '13f4eddbfa32b3ae251693cd2b2a7379a6d62a5321b462d5985559cd14166e8a';
const _vectorPhoneBox = '343c00c0fee141ccb23c4bd40e74fd7a3d1ff0fb4013090af9e9da9a45090843';
const _vectorEnvelope = {
  'id': '00000000-0000-4000-8000-000000000001',
  'at': 1765000000000,
  'from': 'pc',
  'body': {
    'k': 'events',
    'items': [
      {
        'type': 'ping',
        'data': {'t': 1},
      },
    ],
  },
};
// Shape-only test keys (not real secrets).
const _anonJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0.c2lnbmF0dXJl';
const _serviceJwt =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ.c2lnbmF0dXJl';
const _publishable = 'sb_publishable_AbCdEf123456_-xyz';
const _sealedByNode =
    'f6+6E2IZsn6eRpX70li77XZNUfxWPXNpp1v1/daYrJTsH4y/iE5vZqcn+jTo4xp93DiS9VoW80qC5LukmSw5IVnTMJ1YZumo84ZmjTm6wvYNZvcisaktjA5YNhIkzIfa36lPbAI4ytoI16qwNw35tq3MHoVtWIpULu5+moIsVRG1aldRbOU=';

class _FakeTransport implements RelayTransport {
  final RelayChannelListener onEvent;
  final List<String> sent = [];
  bool joined = false;
  bool started = false;

  _FakeTransport(this.onEvent);

  @override
  bool get isJoined => joined;

  @override
  void start() => started = true;

  @override
  void stop() => joined = false;

  @override
  bool send(String sealed) {
    if (!joined) return false;
    sent.add(sealed);
    return true;
  }

  void join() {
    joined = true;
    onEvent(const RelayChannelEvent(RelayChannelEventKind.joined));
  }

  void deliver(String sealed) => onEvent(RelayChannelEvent(RelayChannelEventKind.message, sealed: sealed));
}

Future<void> _settle() => Future<void>.delayed(const Duration(milliseconds: 60));

void main() {
  final key = relayB64urlDecode(_vectorKey);
  final pairId = relayB64urlDecode(_vectorPairId);

  group('relay crypto', () {
    test('derives the same channel and box names as the desktop', () async {
      expect(key.length, 32);
      expect(pairId.length, 32);
      expect(relayB64urlEncode(pairId), _vectorPairId);
      expect(await relayChannelName(pairId), _vectorChannel);
      expect(await relayBoxId(pairId, 'pc'), _vectorPcBox);
      expect(await relayBoxId(pairId, 'phone'), _vectorPhoneBox);
    });

    test('opens a message sealed by the desktop (interop vector)', () async {
      final env = await relayOpen(key, _sealedByNode, relayLivePurpose);
      expect(env, isNotNull);
      expect(env!.toJson(), _vectorEnvelope);
    });

    test('round-trips and rejects the wrong purpose, key or tampering', () async {
      final env = RelayEnvelope.create('phone', {'k': 'hello', 'token': 't'});
      final sealed = await relaySeal(key, env, relayLivePurpose);
      expect((await relayOpen(key, sealed, relayLivePurpose))!.toJson(), env.toJson());
      expect(await relayOpen(key, sealed, 'box/abc'), isNull);
      expect(await relayOpen(List<int>.filled(32, 9), sealed, relayLivePurpose), isNull);
      final raw = base64.decode(sealed);
      raw[20] ^= 0xff;
      expect(await relayOpen(key, base64.encode(raw), relayLivePurpose), isNull);
      expect(await relayOpen(key, 'not base64 at all', relayLivePurpose), isNull);
    });

    test('makes v4 uuids and parses the QR relay block', () {
      expect(relayUuidV4(), matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
      final cfg =
          RelayConfig.tryParse({'u': 'https://xyz.supabase.co/', 'a': _anonJwt, 'p': _vectorPairId, 'k': _vectorKey});
      expect(cfg, isNotNull);
      expect(cfg!.url, 'https://xyz.supabase.co');
      expect(cfg.anonKey, _anonJwt);
      expect(RelayConfig.tryParse(cfg.toJson())!.key, _vectorKey);
      expect(RelayConfig.tryParse({'u': 'https://xyz.supabase.co', 'a': _anonJwt, 'p': 'AAEC', 'k': _vectorKey}), isNull);
      expect(RelayConfig.tryParse({'u': 'https://xyz.supabase.co', 'p': _vectorPairId, 'k': _vectorKey}), isNull);
      expect(RelayConfig.tryParse(null), isNull);
    });

    test('accepts public Supabase keys only (anon JWT or sb_publishable_)', () {
      Map<String, String> qr(String a) => {'u': 'https://xyz.supabase.co', 'a': a, 'p': _vectorPairId, 'k': _vectorKey};

      expect(relayAnonKeyProblem(_anonJwt), isNull);
      expect(relayAnonKeyProblem(_publishable), isNull);
      expect(relayAnonKeyProblem(' "$_publishable" '), isNull);
      expect(relayAnonKeyProblem(_serviceJwt), 'secret');
      expect(relayAnonKeyProblem('sb_secret_AbCdEf123456'), 'secret');
      expect(relayAnonKeyProblem('sb_publishable_short'), 'shape');
      expect(relayAnonKeyProblem('anon'), 'shape');
      expect(relayAnonKeyProblem('a.b'), 'shape');
      expect(relayAnonKeyProblem('a.not-json.c'), 'shape');
      expect(relayAnonKeyProblem(''), 'empty');

      expect(RelayConfig.tryParse(qr(_publishable))?.anonKey, _publishable);
      expect(RelayConfig.tryParse(qr(' $_publishable\t'))?.anonKey, _publishable);
      expect(RelayConfig.tryParse(qr(_serviceJwt)), isNull);
      expect(RelayConfig.tryParse(qr('sb_secret_AbCdEf123456')), isNull);
      expect(RelayConfig.tryParse(qr('anon')), isNull);
    });

    test('builds the Supabase Realtime socket URL', () {
      final uri = relaySocketUri('https://xyz.supabase.co', 'anon.key');
      expect(uri.toString(), 'wss://xyz.supabase.co/realtime/v1/websocket?apikey=anon.key&vsn=1.0.0');
    });
  });

  group('relay link routing', () {
    late _FakeTransport fake;
    late RelayLink link;
    String? channelSeen;
    final events = <Map<String, dynamic>>[];
    final statuses = <RelayLinkStatus>[];

    Future<List<Map<String, dynamic>>> drainSent() async {
      await _settle();
      final out = <Map<String, dynamic>>[];
      for (final s in fake.sent) {
        final env = await relayOpen(key, s, relayLivePurpose);
        expect(env, isNotNull);
        expect(env!.from, 'phone');
        out.add(Map<String, dynamic>.from(env.body as Map));
      }
      fake.sent.clear();
      return out;
    }

    Future<void> fromPc(Map<String, Object?> body, {String from = 'pc', RelayEnvelope? envelope}) async {
      fake.deliver(await relaySeal(key, envelope ?? RelayEnvelope.create(from, body), relayLivePurpose));
      await _settle();
    }

    setUp(() async {
      events.clear();
      statuses.clear();
      link = RelayLink(
        config:
            const RelayConfig(url: 'https://xyz.supabase.co', anonKey: 'anon', pairId: _vectorPairId, key: _vectorKey),
        token: 'good-token',
        deviceName: 'Pixel',
        onEvents: events.addAll,
        onStatus: statuses.add,
        coalesceEvery: const Duration(milliseconds: 20),
        transportFactory: (channel, onEvent) {
          channelSeen = channel;
          return fake = _FakeTransport(onEvent);
        },
      );
      await link.start();
      fake.join();
    });

    tearDown(() => link.stop(sayBye: false));

    test('joins the derived channel and says hello with the device token', () async {
      expect(channelSeen, _vectorChannel);
      expect(fake.started, isTrue);
      expect(await drainSent(), [
        {'k': 'hello', 'token': 'good-token', 'deviceName': 'Pixel'},
      ]);
      expect(link.isReady, isFalse);

      await fromPc({'k': 'hello_ack', 'ok': true, 'pcName': 'TEST-PC'});
      expect(link.isReady, isTrue);
      expect(statuses.last.ready, isTrue);
      expect(statuses.last.pcName, 'TEST-PC');

      await fromPc({'k': 'hello_ack', 'ok': false, 'error': 'This phone is not paired. Scan the QR again.'});
      expect(link.isReady, isFalse);
      expect(statuses.last.error, 'This phone is not paired. Scan the QR again.');
    });

    test('hands PC events to the app once, and ignores duplicates and non-PC senders', () async {
      final batch = RelayEnvelope.create('pc', {
        'k': 'events',
        'items': [
          {
            'type': 'snapshot',
            'data': {'pcName': 'TEST-PC'},
          },
          {
            'type': 'telemetry',
            'data': {'cpuPercent': 12},
          },
        ],
      });
      await fromPc(const {}, envelope: batch);
      await fromPc(const {}, envelope: batch); // replayed id
      await fromPc({
        'k': 'events',
        'items': [
          {'type': 'snapshot', 'data': {}},
        ],
      }, from: 'phone');
      fake.deliver('garbage');
      await _settle();
      expect(events.map((e) => e['type']), ['snapshot', 'telemetry']);
      expect(events.first['data'], {'pcName': 'TEST-PC'});
    });

    test('tunnels WebSocket frames and merges rapid mouse moves', () async {
      await drainSent(); // hello
      link.sendWs('mouse_move', {'dx': 3, 'dy': 1});
      link.sendWs('mouse_move', {'dx': 2, 'dy': -4});
      link.sendWs('mouse_click', {'button': 'left', 'action': 'click'});
      link.sendWs('screen_start', {'fps': 8, 'maxWidth': 960, 'quality': 55});
      expect(await drainSent(), [
        {
          'k': 'ws',
          'msg': {
            'type': 'mouse_move',
            'data': {'dx': 5, 'dy': -3},
          },
        },
        {
          'k': 'ws',
          'msg': {
            'type': 'mouse_click',
            'data': {'button': 'left', 'action': 'click'},
          },
        },
        {
          'k': 'ws',
          'msg': {
            'type': 'screen_start',
            'data': {'fps': 8, 'maxWidth': 960, 'quality': 55},
          },
        },
      ]);

      link.sendWs('mouse_scroll', {'deltaY': -2});
      link.sendWs('mouse_scroll', {'deltaY': -3});
      await Future<void>.delayed(const Duration(milliseconds: 40));
      expect(await drainSent(), [
        {
          'k': 'ws',
          'msg': {
            'type': 'mouse_scroll',
            'data': {'deltaY': -5},
          },
        },
      ]);
    });

    test('carries REST calls with the device token and matches replies by rid', () async {
      await drainSent(); // hello
      final pending = link.request('POST', '/api/media', body: {'action': 'next'});
      final req = (await drainSent()).single;
      expect(req['k'], 'http');
      expect(req['method'], 'POST');
      expect(req['path'], '/api/media');
      expect(req['token'], 'good-token');
      expect(req['body'], {'action': 'next'});
      expect(req['rid'], isA<String>());

      await fromPc({'k': 'http_res', 'rid': 'someone-else', 'status': 500, 'body': null});
      await fromPc({
        'k': 'http_res',
        'rid': req['rid'],
        'status': 200,
        'body': {'ok': true},
      });
      final res = await pending;
      expect(res.status, 200);
      expect(res.body, {'ok': true});

      await expectLater(
        link.request('GET', '/api/snapshot', timeout: const Duration(milliseconds: 80)),
        throwsA(isA<TimeoutException>()),
      );
    });

    test('pairs over the relay with the PIN', () async {
      await drainSent(); // hello
      final pairing = link.pair('123456', 'Pixel');
      expect((await drainSent()).single, {'k': 'pair', 'pin': '123456', 'deviceName': 'Pixel'});
      await fromPc({'k': 'paired', 'ok': true, 'token': 'new-token', 'deviceId': 'd1', 'pcName': 'TEST-PC'});
      final res = await pairing;
      expect(res.token, 'new-token');
      expect(res.deviceId, 'd1');

      final refused = expectLater(link.pair('000000', 'Pixel'), throwsA(isA<Exception>()));
      await drainSent();
      await fromPc({'k': 'paired', 'ok': false, 'error': 'PIN expired or wrong.'});
      await refused;
    });

    test('says bye when paused or stopped, and fails pending requests', () async {
      await drainSent(); // hello
      await link.pause();
      expect(await drainSent(), [
        {'k': 'bye'},
      ]);
      link.resume();
      expect(await drainSent(), [
        {'k': 'hello', 'token': 'good-token', 'deviceName': 'Pixel'},
      ]);

      final pending = expectLater(link.request('GET', '/api/snapshot'), throwsA(isA<RelayUnavailableException>()));
      await _settle();
      fake.sent.clear();
      await link.stop();
      await pending;
      await expectLater(link.request('GET', '/api/snapshot'), throwsA(isA<RelayUnavailableException>()));
    });
  });
}
