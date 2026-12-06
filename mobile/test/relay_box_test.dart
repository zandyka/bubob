import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/core/relay/relay_box.dart';
import 'package:nexo_remote/core/relay/relay_crypto.dart';

// Same shape-only vectors as relay_test.dart (not real secrets).
const _key = 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc';
const _pairId = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const _pcBox = '13f4eddbfa32b3ae251693cd2b2a7379a6d62a5321b462d5985559cd14166e8a';

void main() {
  final key = relayB64urlDecode(_key);
  final config = RelayConfig.tryParse({
    'u': 'https://xyz.supabase.co',
    'a': 'sb_publishable_test_key_123',
    'p': _pairId,
    'k': _key,
  })!;

  Future<String> sealBox(Map<String, Object?> body, {String from = 'pc', String? boxId}) => relaySeal(
    key,
    RelayEnvelope(id: relayUuidV4(), at: 1765000000000, from: from, body: body),
    'box/${boxId ?? _pcBox}',
  );

  test('opens a PC box sealed with relaySeal', () async {
    final at = DateTime(2026, 12, 6, 21, 40).millisecondsSinceEpoch;
    final sealed = await sealBox({'online': true, 'pcName': 'DEV-PC', 'at': at});
    final seen = await parsePcBoxResponse(key, _pcBox, [
      {'box': sealed, 'updated_at': '2026-12-06T14:40:00+00:00'},
    ]);
    expect(seen, isNotNull);
    expect(seen!.online, isTrue);
    expect(seen.pcName, 'DEV-PC');
    expect(seen.at.millisecondsSinceEpoch, at);
  });

  test('rejects empty lists, wrong purpose, phone boxes and garbage', () async {
    expect(await parsePcBoxResponse(key, _pcBox, []), isNull);
    expect(await parsePcBoxResponse(key, _pcBox, {'box': 'x'}), isNull);
    expect(
      await parsePcBoxResponse(key, _pcBox, [
        {'box': 'not-base64!'},
      ]),
      isNull,
    );
    final other = await sealBox({'online': true, 'pcName': 'X', 'at': 1}, boxId: 'someone-else');
    expect(
      await parsePcBoxResponse(key, _pcBox, [
        {'box': other},
      ]),
      isNull,
    );
    final phone = await sealBox({'online': true, 'pcName': 'X', 'at': 1}, from: 'phone');
    expect(
      await parsePcBoxResponse(key, _pcBox, [
        {'box': phone},
      ]),
      isNull,
    );
  });

  test('fetch posts bubob_get with the derived box id and the anon key', () async {
    final sealed = await sealBox({'online': false, 'pcName': 'DEV-PC', 'at': 1765000000000});
    late Uri calledUrl;
    late Map<String, String> calledHeaders;
    late String calledBody;
    final seen = await fetchPcLastSeen(
      config,
      post: (url, headers, body) async {
        calledUrl = url;
        calledHeaders = headers;
        calledBody = body;
        return (
          status: 200,
          body: jsonEncode([
            {'box': sealed, 'updated_at': 'now'},
          ]),
        );
      },
    );
    expect(calledUrl.toString(), 'https://xyz.supabase.co/rest/v1/rpc/bubob_get');
    expect(calledHeaders['apikey'], 'sb_publishable_test_key_123');
    expect(calledHeaders['Authorization'], 'Bearer sb_publishable_test_key_123');
    expect(jsonDecode(calledBody), {'p_id': _pcBox});
    expect(seen?.online, isFalse);

    final none = await fetchPcLastSeen(config, post: (_, _, _) async => (status: 200, body: '[]'));
    expect(none, isNull);
    final failed = await fetchPcLastSeen(config, post: (_, _, _) async => (status: 404, body: '{}'));
    expect(failed, isNull);
  });

  test('describes the last sighting for the offline banner', () {
    final now = DateTime(2026, 12, 6, 23, 0);
    expect(
      describePcLastSeen(PcLastSeen(online: true, pcName: 'DEV-PC', at: DateTime(2026, 12, 6, 21, 40)), now),
      'DEV-PC went offline at 21:40',
    );
    expect(
      describePcLastSeen(PcLastSeen(online: false, pcName: 'DEV-PC', at: DateTime(2026, 12, 6, 18, 5)), now),
      'DEV-PC turned off at 18:05',
    );
    expect(
      describePcLastSeen(
        PcLastSeen(online: true, pcName: '', at: DateTime(2026, 12, 5, 20, 0)),
        now,
        fallbackName: 'Laptop',
      ),
      'Laptop was last seen 1 day ago',
    );
    expect(
      describePcLastSeen(
        PcLastSeen(online: true, pcName: 'DEV-PC', at: DateTime(2026, 12, 6, 21, 0)),
        DateTime(2026, 12, 7, 0, 30),
      ),
      'DEV-PC was last seen 3 h ago',
    );
  });
}
