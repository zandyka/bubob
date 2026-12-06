// Bubob Relay v1: the PC's "last seen" box.
//
// The PC seals {online, pcName, at} into a small box every 5 minutes and on
// shutdown (relayService.ts putPcBox). When the phone can't reach the PC, it
// reads that box to say "DEV-PC went offline at 21:40".
// Pure Dart (dart:io HttpClient, no Flutter) so it runs under plain `dart test`.

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'relay_crypto.dart';

/// What the PC last wrote in its box.
class PcLastSeen {
  /// False when the PC wrote the box on its way down (shutdown / quit).
  final bool online;
  final String pcName;

  /// When the PC wrote it (its own clock).
  final DateTime at;

  const PcLastSeen({required this.online, required this.pcName, required this.at});
}

/// A minimal JSON POST, injectable for tests. Returns the status and the body text.
typedef RelayHttpPost = Future<({int status, String body})> Function(Uri url, Map<String, String> headers, String body);

/// Opens the `bubob_get` RPC response for the PC box: `[{"box": "...", "updated_at": "..."}]`.
/// Null when the list is empty, malformed, or the box fails authentication.
Future<PcLastSeen?> parsePcBoxResponse(List<int> key, String boxId, Object? json) async {
  if (json is! List || json.isEmpty) return null;
  final row = json.first;
  if (row is! Map) return null;
  final sealed = row['box'];
  if (sealed is! String || sealed.isEmpty) return null;
  final env = await relayOpen(key, sealed, 'box/$boxId');
  if (env == null || env.from != 'pc') return null;
  final body = env.body;
  if (body is! Map) return null;
  final atRaw = body['at'];
  final atMs = atRaw is num ? atRaw.toInt() : env.at;
  if (atMs <= 0) return null;
  final name = body['pcName'];
  return PcLastSeen(
    online: body['online'] == true,
    pcName: name is String ? name.trim() : '',
    at: DateTime.fromMillisecondsSinceEpoch(atMs),
  );
}

/// Reads the PC's box from the owner's Supabase project. Null when there is none
/// or it can't be read; throws only for programming errors.
Future<PcLastSeen?> fetchPcLastSeen(
  RelayConfig config, {
  RelayHttpPost? post,
  Duration timeout = const Duration(seconds: 8),
}) async {
  try {
    final boxId = await relayBoxId(config.pairIdBytes, 'pc');
    final url = Uri.parse('${config.url}/rest/v1/rpc/bubob_get');
    final headers = {
      'apikey': config.anonKey,
      'Authorization': 'Bearer ${config.anonKey}',
      'Content-Type': 'application/json',
    };
    final res = await (post ?? _ioPost)(url, headers, jsonEncode({'p_id': boxId})).timeout(timeout);
    if (res.status < 200 || res.status >= 300) return null;
    return await parsePcBoxResponse(config.keyBytes, boxId, jsonDecode(res.body));
  } catch (_) {
    return null;
  }
}

Future<({int status, String body})> _ioPost(Uri url, Map<String, String> headers, String body) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
  try {
    final req = await client.postUrl(url);
    headers.forEach(req.headers.set);
    req.add(utf8.encode(body));
    final res = await req.close();
    final text = await res.transform(utf8.decoder).join();
    return (status: res.statusCode, body: text);
  } finally {
    client.close(force: true);
  }
}

String _hhmm(DateTime t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

bool _sameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;

/// "3 min" / "3 h" / "2 days".
String _ago(Duration d) {
  if (d.inMinutes < 1) return 'moments';
  if (d.inMinutes < 60) return '${d.inMinutes} min';
  if (d.inHours < 24) return '${d.inHours} h';
  final days = d.inDays;
  return days == 1 ? '1 day' : '$days days';
}

/// One line for the offline banner:
///   online=false            -> "DEV-PC turned off at 21:40" (or "… turned off 2 days ago")
///   online=true, today      -> "DEV-PC went offline at 21:40"
///   online=true, older      -> "DEV-PC was last seen 3 h ago"
String describePcLastSeen(PcLastSeen seen, DateTime now, {String fallbackName = 'Your PC'}) {
  final name = seen.pcName.isNotEmpty ? seen.pcName : fallbackName;
  final at = seen.at.isAfter(now) ? now : seen.at;
  final today = _sameDay(at, now);
  if (!seen.online) {
    return today ? '$name turned off at ${_hhmm(at)}' : '$name turned off ${_ago(now.difference(at))} ago';
  }
  return today ? '$name went offline at ${_hhmm(at)}' : '$name was last seen ${_ago(now.difference(at))} ago';
}
