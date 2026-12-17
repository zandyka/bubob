// Minimal Supabase Realtime Broadcast client speaking the Phoenix protocol
// directly (no SDK): join one public broadcast channel, heartbeat every 25s,
// rejoin with a growing delay. Mirrors desktop/electron/services/relay/phoenixChannel.ts.

import 'dart:async';
import 'dart:convert';

import 'package:web_socket_channel/web_socket_channel.dart';

/// Broadcast event name both sides use.
const String relayBroadcastEvent = 'bubob';

enum RelayChannelEventKind { joined, message, disconnected }

class RelayChannelEvent {
  final RelayChannelEventKind kind;

  /// The sealed string, for [RelayChannelEventKind.message].
  final String? sealed;
  final String? reason;

  const RelayChannelEvent(this.kind, {this.sealed, this.reason});
}

typedef RelayChannelListener = void Function(RelayChannelEvent event);

/// What the relay link needs from a channel. Lets tests swap in a fake.
abstract class RelayTransport {
  bool get isJoined;
  void start();
  void stop();

  /// Broadcast a sealed string to everyone else on the channel. False when not joined.
  bool send(String sealed);
}

/// Creates the transport for [channel] (name without the "realtime:" prefix).
typedef RelayTransportFactory = RelayTransport Function(String channel, RelayChannelListener onEvent);

/// wss://host/realtime/v1/websocket?apikey=...&vsn=1.0.0
Uri relaySocketUri(String url, String anonKey) {
  final base = Uri.parse(url);
  return Uri(
    scheme: base.scheme == 'http' ? 'ws' : 'wss',
    host: base.host,
    port: base.hasPort ? base.port : null,
    path: '/realtime/v1/websocket',
    queryParameters: {'apikey': anonKey, 'vsn': '1.0.0'},
  );
}

class PhoenixChannel implements RelayTransport {
  final String url;
  final String anonKey;
  final RelayChannelListener onEvent;
  final WebSocketChannel Function(Uri uri) connector;
  final List<Duration> reconnectDelays;
  final Duration heartbeatEvery;
  final Duration joinTimeout;
  final String _topic;

  WebSocketChannel? _ws;
  StreamSubscription<dynamic>? _sub;
  int _ref = 0;
  String _joinRef = '';
  String? _pendingHeartbeatRef;
  bool _joined = false;
  bool _running = false;
  int _attempt = 0;
  Timer? _heartbeat;
  Timer? _reconnect;
  Timer? _joinTimer;

  PhoenixChannel({
    required this.url,
    required this.anonKey,
    required String channel,
    required this.onEvent,
    WebSocketChannel Function(Uri uri)? connector,
    this.reconnectDelays = const [
      Duration(seconds: 1),
      Duration(seconds: 2),
      Duration(seconds: 5),
      Duration(seconds: 10),
      Duration(seconds: 30),
    ],
    this.heartbeatEvery = const Duration(seconds: 25),
    this.joinTimeout = const Duration(seconds: 12),
  })  : connector = connector ?? WebSocketChannel.connect,
        _topic = 'realtime:$channel';

  @override
  bool get isJoined => _joined;

  @override
  void start() {
    if (_running) return;
    _running = true;
    _connect();
  }

  @override
  void stop() {
    _running = false;
    _reconnect?.cancel();
    _reconnect = null;
    _heartbeat?.cancel();
    _heartbeat = null;
    _joinTimer?.cancel();
    _joinTimer = null;
    _pendingHeartbeatRef = null;
    final ws = _ws;
    _ws = null;
    _sub?.cancel();
    _sub = null;
    try {
      ws?.sink.close(1000);
    } catch (_) {}
    if (_joined) {
      _joined = false;
      onEvent(const RelayChannelEvent(RelayChannelEventKind.disconnected, reason: 'stopped'));
    }
  }

  @override
  bool send(String sealed) {
    final ws = _ws;
    if (!_joined || ws == null) return false;
    try {
      ws.sink.add(jsonEncode({
        'topic': _topic,
        'event': 'broadcast',
        'ref': _nextRef(),
        'join_ref': _joinRef,
        'payload': {
          'type': 'broadcast',
          'event': relayBroadcastEvent,
          'payload': {'s': sealed},
        },
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  void _connect() {
    if (!_running) return;
    final WebSocketChannel ws;
    try {
      ws = connector(relaySocketUri(url, anonKey));
    } catch (_) {
      _scheduleReconnect();
      return;
    }
    _ws = ws;
    _joinRef = _nextRef();
    _sub = ws.stream.listen(
      (data) {
        if (!identical(ws, _ws)) return;
        _handle(ws, data is String ? data : utf8.decode(data as List<int>));
      },
      onError: (Object e) => _lost(ws, e.toString()),
      onDone: () => _lost(ws, 'closed'),
    );
    unawaited(_join(ws));
  }

  Future<void> _join(WebSocketChannel ws) async {
    try {
      await ws.ready;
    } catch (e) {
      _lost(ws, e.toString());
      return;
    }
    if (!identical(ws, _ws)) return;
    ws.sink.add(jsonEncode({
      'topic': _topic,
      'event': 'phx_join',
      'ref': _joinRef,
      'join_ref': _joinRef,
      'payload': {
        'config': {
          'broadcast': {'self': false, 'ack': false},
          'presence': {'key': ''},
          'private': false,
        },
        'access_token': anonKey,
      },
    }));
    _joinTimer?.cancel();
    _joinTimer = Timer(joinTimeout, () {
      if (!_joined) _lost(ws, 'join timed out');
    });
    _pendingHeartbeatRef = null;
    _heartbeat?.cancel();
    _heartbeat = Timer.periodic(heartbeatEvery, (_) {
      if (!identical(ws, _ws)) return;
      if (_pendingHeartbeatRef != null) {
        _lost(ws, 'heartbeat timeout');
        return;
      }
      try {
        final hbRef = _nextRef();
        _pendingHeartbeatRef = hbRef;
        ws.sink.add(jsonEncode({'topic': 'phoenix', 'event': 'heartbeat', 'payload': {}, 'ref': hbRef}));
      } catch (_) {}
    });
  }

  void _handle(WebSocketChannel ws, String text) {
    Object? frame;
    try {
      frame = jsonDecode(text);
    } catch (_) {
      return;
    }
    if (frame is! Map) return;
    if (frame['topic'] == 'phoenix' && frame['event'] == 'phx_reply') {
      if (_pendingHeartbeatRef != null && frame['ref']?.toString() == _pendingHeartbeatRef) {
        _pendingHeartbeatRef = null;
      }
      return;
    }
    if (frame['topic'] != _topic) return;
    final payload = frame['payload'];
    switch (frame['event']) {
      case 'phx_reply':
        if (frame['ref']?.toString() != _joinRef) return;
        if (payload is Map && payload['status'] == 'ok') {
          if (_joined) return;
          _joined = true;
          _attempt = 0;
          _joinTimer?.cancel();
          _joinTimer = null;
          onEvent(const RelayChannelEvent(RelayChannelEventKind.joined));
        } else {
          final response = payload is Map ? payload['response'] : null;
          final reason = response is Map ? response['reason']?.toString() : null;
          _lost(ws, reason ?? 'join refused');
        }
        return;
      case 'broadcast':
        if (payload is Map && payload['event'] == relayBroadcastEvent) {
          final inner = payload['payload'];
          if (inner is Map && inner['s'] is String) {
            onEvent(RelayChannelEvent(RelayChannelEventKind.message, sealed: inner['s'] as String));
          }
        }
        return;
      case 'phx_close':
      case 'phx_error':
        _lost(ws, frame['event'].toString());
        return;
      default:
        return;
    }
  }

  void _lost(WebSocketChannel ws, String reason) {
    if (!identical(ws, _ws)) return;
    _ws = null;
    _sub?.cancel();
    _sub = null;
    try {
      ws.sink.close();
    } catch (_) {}
    _heartbeat?.cancel();
    _heartbeat = null;
    _joinTimer?.cancel();
    _joinTimer = null;
    _pendingHeartbeatRef = null;
    _joined = false;
    onEvent(RelayChannelEvent(RelayChannelEventKind.disconnected, reason: reason));
    _scheduleReconnect();
  }

  void _scheduleReconnect() {
    if (!_running) return;
    final delay = reconnectDelays[_attempt < reconnectDelays.length ? _attempt : reconnectDelays.length - 1];
    _attempt++;
    _reconnect?.cancel();
    _reconnect = Timer(delay, _connect);
  }

  String _nextRef() {
    _ref++;
    return '$_ref';
  }
}
