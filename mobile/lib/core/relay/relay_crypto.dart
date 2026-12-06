// Bubob Relay v1: end-to-end sealing for the internet relay (no Tailscale needed).
//
// Mirrors desktop/electron/services/relay/relayCrypto.ts byte for byte.
// Pure Dart on purpose (no Flutter imports) so it also runs under plain `dart`.
//
// Wire format of a sealed string:
//   base64( nonce[12] + ciphertext + tag[16] )   ChaCha20-Poly1305 (IETF)
//   plaintext = zlib( utf8 JSON envelope )      RFC 1950, same as Node's zlib.deflateSync
//   AAD       = "bubob-relay/v1/aad/" + purpose ("live" or "box/" + boxId)

import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';

const int relayVersion = 1;
const String relayAadPrefix = 'bubob-relay/v1/aad/';
const String relayDerivePrefix = 'bubob-relay/v1/';

/// Purpose used for every message on the live broadcast channel.
const String relayLivePurpose = 'live';

final Random _rng = Random.secure();
final ZLibCodec _zlib = ZLibCodec();
final Cipher _aead = Chacha20.poly1305Aead();

/// base64url without padding (what the desktop puts in the QR).
String relayB64urlEncode(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');

/// Accepts base64url or standard base64, with or without padding.
Uint8List relayB64urlDecode(String text) {
  final s = text.trim().replaceAll('-', '+').replaceAll('_', '/').replaceAll('=', '');
  final padded = s.padRight(s.length + (4 - s.length % 4) % 4, '=');
  return base64.decode(padded);
}

String _hex(List<int> bytes) {
  final sb = StringBuffer();
  for (final b in bytes) {
    sb.write(b.toRadixString(16).padLeft(2, '0'));
  }
  return sb.toString();
}

/// hex(sha256("bubob-relay/v1/" + purpose + pairId)): names that reveal nothing about the key.
Future<String> relayDerive(List<int> pairId, String purpose) async {
  final input = <int>[
    ...utf8.encode(relayDerivePrefix),
    ...utf8.encode(purpose),
    ...pairId,
  ];
  final hash = await Sha256().hash(input);
  return _hex(hash.bytes);
}

/// Supabase Realtime channel both sides join (without the "realtime:" prefix).
Future<String> relayChannelName(List<int> pairId) async {
  final d = await relayDerive(pairId, 'channel');
  return 'bubob-${d.substring(0, 40)}';
}

/// Storage slot id for the "last seen" box of [who] ("pc" or "phone").
Future<String> relayBoxId(List<int> pairId, String who) => relayDerive(pairId, 'box/$who');

/// Random RFC 4122 version 4 UUID.
String relayUuidV4() {
  final b = List<int>.generate(16, (_) => _rng.nextInt(256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  final h = _hex(b);
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-'
      '${h.substring(16, 20)}-${h.substring(20)}';
}

/// What travels inside every sealed string.
class RelayEnvelope {
  final String id;
  final int at; // ms since epoch
  final String from; // "phone" | "pc"
  final Object? body;

  const RelayEnvelope({required this.id, required this.at, required this.from, required this.body});

  /// A fresh envelope with a random id and the current time.
  factory RelayEnvelope.create(String from, Object? body, {DateTime? now}) => RelayEnvelope(
        id: relayUuidV4(),
        at: (now ?? DateTime.now()).millisecondsSinceEpoch,
        from: from,
        body: body,
      );

  Map<String, Object?> toJson() => {'id': id, 'at': at, 'from': from, 'body': body};

  /// Null unless [json] has a string id, a numeric at and from "pc" or "phone".
  static RelayEnvelope? tryParse(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final at = json['at'];
    final from = json['from'];
    if (id is! String || at is! num || (from != 'pc' && from != 'phone')) return null;
    return RelayEnvelope(id: id, at: at.toInt(), from: from as String, body: json['body']);
  }
}

/// Seal [envelope] for [purpose]. Returns standard base64 of nonce + ciphertext + tag.
Future<String> relaySeal(List<int> key, RelayEnvelope envelope, String purpose) async {
  final nonce = List<int>.generate(12, (_) => _rng.nextInt(256));
  final plain = _zlib.encode(utf8.encode(jsonEncode(envelope.toJson())));
  final box = await _aead.encrypt(
    plain,
    secretKey: SecretKey(List<int>.of(key)),
    nonce: nonce,
    aad: utf8.encode('$relayAadPrefix$purpose'),
  );
  final mac = box.mac.bytes;
  final out = Uint8List(nonce.length + box.cipherText.length + mac.length)
    ..setAll(0, nonce)
    ..setAll(nonce.length, box.cipherText)
    ..setAll(nonce.length + box.cipherText.length, mac);
  return base64.encode(out);
}

/// Opens a sealed string. Returns null for anything that fails authentication or doesn't parse.
Future<RelayEnvelope?> relayOpen(List<int> key, String sealed, String purpose) async {
  try {
    final raw = base64.decode(sealed.trim());
    if (raw.length < 12 + 16 + 1) return null;
    final box = SecretBox(
      raw.sublist(12, raw.length - 16),
      nonce: raw.sublist(0, 12),
      mac: Mac(raw.sublist(raw.length - 16)),
    );
    final plain = await _aead.decrypt(
      box,
      secretKey: SecretKey(List<int>.of(key)),
      aad: utf8.encode('$relayAadPrefix$purpose'),
    );
    final json = jsonDecode(utf8.decode(_zlib.decode(plain)));
    return RelayEnvelope.tryParse(json);
  } catch (_) {
    return null;
  }
}

/// Why a Supabase key can't be used by the relay, or null when it is a public key.
///
/// Mirrors `anonKeyProblem` in desktop/electron/services/relay/relayCrypto.ts:
/// accepts a legacy anon JWT or a new `sb_publishable_…` key; never a
/// `sb_secret_…` key or a JWT whose role is `service_role`.
String? relayAnonKeyProblem(String key) {
  final k = key.replaceAll(RegExp(r'\s+'), '').replaceAll(RegExp('["\']'), '');
  if (k.isEmpty) return 'empty';
  if (k.startsWith('sb_secret_')) return 'secret';
  if (k.startsWith('sb_publishable_')) {
    return RegExp(r'^sb_publishable_[A-Za-z0-9_-]{10,200}$').hasMatch(k) ? null : 'shape';
  }
  final parts = k.split('.');
  if (parts.length != 3 || parts.any((p) => p.isEmpty) || k.length > 2048) return 'shape';
  try {
    final payload = jsonDecode(utf8.decode(relayB64urlDecode(parts[1])));
    if (payload is! Map) return 'shape';
    if (payload['role'] == 'service_role') return 'secret';
  } catch (_) {
    return 'shape';
  }
  return null;
}

/// The relay part of the pairing QR: `relay: {u, a, p, k}`.
class RelayConfig {
  /// Supabase project URL, e.g. https://xyz.supabase.co
  final String url;

  /// Supabase public key: a legacy anon JWT or a `sb_publishable_…` key.
  final String anonKey;

  /// 32-byte pair id, base64url.
  final String pairId;

  /// 32-byte ChaCha20-Poly1305 key, base64url.
  final String key;

  const RelayConfig({required this.url, required this.anonKey, required this.pairId, required this.key});

  Uint8List get pairIdBytes => relayB64urlDecode(pairId);
  Uint8List get keyBytes => relayB64urlDecode(key);

  /// Parses the QR's `relay` object (or a stored profile copy). Null when anything is missing or malformed.
  static RelayConfig? tryParse(Object? json) {
    if (json is! Map) return null;
    final u = json['u'];
    final a = json['a'];
    final p = json['p'];
    final k = json['k'];
    if (u is! String || a is! String || p is! String || k is! String) return null;
    final url = u.trim().replaceAll(RegExp(r'/+$'), '');
    final uri = Uri.tryParse(url);
    if (uri == null || !(uri.isScheme('https') || uri.isScheme('http')) || uri.host.isEmpty) return null;
    // Public keys only: a secret / service_role key must never live on a phone.
    if (relayAnonKeyProblem(a) != null) return null;
    try {
      if (relayB64urlDecode(p).length != 32 || relayB64urlDecode(k).length != 32) return null;
    } catch (_) {
      return null;
    }
    final anon = a.replaceAll(RegExp(r'\s+'), '').replaceAll(RegExp('["\']'), '');
    return RelayConfig(url: url, anonKey: anon, pairId: p.trim(), key: k.trim());
  }

  Map<String, String> toJson() => {'u': url, 'a': anonKey, 'p': pairId, 'k': key};
}
