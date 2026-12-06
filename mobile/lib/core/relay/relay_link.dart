// Bubob Relay v1, phone side: tunnels the app's existing WebSocket frames
// ({k:'ws'}) and JSON REST calls ({k:'http'}) to the PC through the owner's
// Supabase Realtime channel, end-to-end sealed. See relayService.ts on the desktop.

import 'dart:async';

import 'phoenix_channel.dart';
import 'relay_crypto.dart';

/// The relay could not carry the request (not joined, stopped, or the PC never answered).
class RelayUnavailableException implements Exception {
  final String message;
  const RelayUnavailableException([this.message = 'Not connected to your PC over the internet']);

  @override
  String toString() => 'Exception: $message';
}

class RelayHttpResult {
  final int status;
  final Object? body;
  const RelayHttpResult(this.status, this.body);
}

class RelayPairResult {
  final String token;
  final String? deviceId;
  final String? pcName;
  const RelayPairResult({required this.token, this.deviceId, this.pcName});
}

class RelayLinkStatus {
  /// Joined the Supabase channel.
  final bool joined;

  /// The PC answered our hello with ok: events and requests flow.
  final bool ready;

  /// Set when the PC refused the hello (e.g. the phone is no longer paired).
  final String? error;
  final String? pcName;

  const RelayLinkStatus({this.joined = false, this.ready = false, this.error, this.pcName});
}

class RelayLink {
  final RelayConfig config;

  /// Device token from pairing. Null while pairing over the relay.
  final String? token;
  final String deviceName;

  /// PC events, each shaped like a WebSocket frame: {type, data}.
  final void Function(List<Map<String, dynamic>> items)? onEvents;
  final void Function(RelayLinkStatus status)? onStatus;
  final RelayTransportFactory? transportFactory;
  final Duration helloEvery;

  /// Mouse moves and scrolls are merged for this long to spare the relay quota.
  final Duration coalesceEvery;

  /// The PC forgets a phone 60s after its last hello; treat the PC as gone after this long without an ack.
  final Duration ackTimeout;

  RelayLink({
    required this.config,
    this.token,
    this.deviceName = 'Android Phone',
    this.onEvents,
    this.onStatus,
    this.transportFactory,
    this.helloEvery = const Duration(seconds: 20),
    this.coalesceEvery = const Duration(milliseconds: 70),
    this.ackTimeout = const Duration(seconds: 50),
  });

  late final List<int> _key = config.keyBytes;
  RelayTransport? _transport;
  bool _stopped = false;
  bool _active = true;
  bool _ready = false;
  String? _error;
  String? _pcName;
  DateTime? _lastAckAt;
  Timer? _helloTimer;
  Timer? _coalesceTimer;
  Future<void> _outbox = Future<void>.value();
  Future<void> _inbox = Future<void>.value();
  final Set<String> _seen = <String>{};
  final Map<String, Completer<RelayHttpResult>> _pendingHttp = {};
  Completer<RelayPairResult>? _pendingPair;
  Completer<void>? _joinWaiter;

  int _moveDx = 0;
  int _moveDy = 0;
  int _scrollDx = 0;
  int _scrollDy = 0;
  Map<String, dynamic>? _pointerMove;

  bool get isJoined => _transport?.isJoined ?? false;
  bool get isReady => _ready && isJoined;
  RelayLinkStatus get status => RelayLinkStatus(joined: isJoined, ready: isReady, error: _error, pcName: _pcName);

  /// Derives the channel name and starts joining. Safe to call once.
  Future<void> start() async {
    if (_transport != null || _stopped) return;
    final channel = await relayChannelName(config.pairIdBytes);
    if (_stopped) return;
    final make = transportFactory ??
        (String name, RelayChannelListener listener) => PhoenixChannel(
              url: config.url,
              anonKey: config.anonKey,
              channel: name,
              onEvent: listener,
            );
    final transport = make(channel, _onChannelEvent);
    _transport = transport;
    _helloTimer = Timer.periodic(helloEvery, (_) => _helloTick());
    transport.start();
  }

  /// Completes once the channel is joined; throws [TimeoutException] after [timeout].
  Future<void> waitJoined(Duration timeout) {
    if (isJoined) return Future<void>.value();
    final waiter = _joinWaiter ??= Completer<void>();
    return waiter.future.timeout(timeout);
  }

  /// Says bye (when joined) and closes the channel. Pending requests fail.
  Future<void> stop({bool sayBye = true}) async {
    if (_stopped) return;
    final bye = sayBye && isJoined && token != null;
    if (bye) _flushCoalesced();
    _stopped = true;
    _helloTimer?.cancel();
    _helloTimer = null;
    _coalesceTimer?.cancel();
    _coalesceTimer = null;
    _ready = false;
    _failPending(const RelayUnavailableException());
    if (bye) {
      _enqueue({'k': 'bye'});
      try {
        await _outbox.timeout(const Duration(seconds: 2));
      } catch (_) {}
    }
    _transport?.stop();
    _transport = null;
  }

  /// App went to the background: tell the PC to stop sending.
  Future<void> pause() async {
    if (!_active) return;
    _active = false;
    if (isJoined && token != null) {
      _flushCoalesced();
      _enqueue({'k': 'bye'});
      await _outbox;
    }
  }

  /// App is back in the foreground: say hello right away.
  void resume() {
    if (_active) return;
    _active = true;
    _sendHello();
  }

  /// Sends one WebSocket frame ({type, data}) to the PC.
  void sendWs(String type, Map<String, dynamic> data) {
    if (_stopped) return;
    if (type == 'mouse_move') {
      _moveDx += _asInt(data['dx']);
      _moveDy += _asInt(data['dy']);
      _scheduleCoalesce();
      return;
    }
    if (type == 'mouse_scroll') {
      _scrollDx += _asInt(data['deltaX']);
      _scrollDy += _asInt(data['deltaY']);
      _scheduleCoalesce();
      return;
    }
    if (type == 'pointer_abs' && data['action'] == 'move') {
      _pointerMove = data;
      _scheduleCoalesce();
      return;
    }
    // Anything else (a click, a key) must land after the moves queued before it.
    _flushCoalesced();
    _enqueue({
      'k': 'ws',
      'msg': {'type': type, 'data': data},
    });
  }

  /// JSON REST call through the PC's local API. Throws [TimeoutException] after [timeout].
  Future<RelayHttpResult> request(
    String method,
    String path, {
    Object? body,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    if (_stopped || !isJoined) throw const RelayUnavailableException();
    final rid = relayUuidV4();
    final completer = Completer<RelayHttpResult>();
    _pendingHttp[rid] = completer;
    final msg = <String, Object?>{
      'k': 'http',
      'rid': rid,
      'method': method,
      'path': path,
      'token': token ?? '',
    };
    if (body != null) msg['body'] = body;
    _enqueue(msg);
    try {
      return await completer.future.timeout(timeout);
    } finally {
      _pendingHttp.remove(rid);
    }
  }

  /// Pairs with the PIN from the QR when the PC can't be reached directly.
  Future<RelayPairResult> pair(String pin, String name, {Duration timeout = const Duration(seconds: 15)}) async {
    if (_stopped || !isJoined) throw const RelayUnavailableException();
    final completer = Completer<RelayPairResult>();
    _pendingPair = completer;
    _enqueue({'k': 'pair', 'pin': pin, 'deviceName': name});
    try {
      return await completer.future.timeout(timeout);
    } finally {
      if (identical(_pendingPair, completer)) _pendingPair = null;
    }
  }

  // --- inbound ---

  void _onChannelEvent(RelayChannelEvent e) {
    if (_stopped) return;
    switch (e.kind) {
      case RelayChannelEventKind.joined:
        final waiter = _joinWaiter;
        _joinWaiter = null;
        if (waiter != null && !waiter.isCompleted) waiter.complete();
        _emit();
        _sendHello();
        break;
      case RelayChannelEventKind.disconnected:
        _ready = false;
        _emit();
        break;
      case RelayChannelEventKind.message:
        final sealed = e.sealed;
        if (sealed == null) return;
        _inbox = _inbox.then((_) => _onSealed(sealed)).catchError((Object _) {});
        break;
    }
  }

  Future<void> _onSealed(String sealed) async {
    final env = await relayOpen(_key, sealed, relayLivePurpose);
    if (env == null || env.from != 'pc' || _stopped) return;
    if (!_seen.add(env.id)) return;
    if (_seen.length > 512) _seen.remove(_seen.first);
    final body = env.body;
    if (body is! Map) return;
    switch (body['k']) {
      case 'events':
        final items = body['items'];
        if (items is! List) return;
        final out = <Map<String, dynamic>>[
          for (final item in items)
            if (item is Map) Map<String, dynamic>.from(item),
        ];
        if (out.isNotEmpty) onEvents?.call(out);
        return;
      case 'hello_ack':
        if (body['pcName'] is String) _pcName = body['pcName'] as String;
        if (body['ok'] == true) {
          _ready = true;
          _error = null;
          _lastAckAt = DateTime.now();
        } else {
          _ready = false;
          _error = body['error'] is String
              ? body['error'] as String
              : 'Your PC did not accept this phone. Scan the QR again.';
        }
        _emit();
        return;
      case 'http_res':
        final httpWaiter = _pendingHttp.remove(body['rid']?.toString());
        if (httpWaiter == null || httpWaiter.isCompleted) return;
        final status = body['status'];
        httpWaiter.complete(RelayHttpResult(status is num ? status.toInt() : 502, body['body']));
        return;
      case 'paired':
        final pairWaiter = _pendingPair;
        if (pairWaiter == null || pairWaiter.isCompleted) return;
        final tokenValue = body['token'];
        if (body['ok'] == true && tokenValue is String && tokenValue.isNotEmpty) {
          pairWaiter.complete(RelayPairResult(
            token: tokenValue,
            deviceId: body['deviceId']?.toString(),
            pcName: body['pcName'] is String ? body['pcName'] as String : null,
          ));
        } else {
          pairWaiter.completeError(
            Exception(body['error'] is String ? body['error'] as String : 'Pairing over the internet failed'),
          );
        }
        return;
      default:
        return;
    }
  }

  // --- outbound ---

  void _helloTick() {
    if (_stopped || !_active || !isJoined) return;
    final last = _lastAckAt;
    if (_ready && last != null && DateTime.now().difference(last) > ackTimeout) {
      _ready = false;
      _emit();
    }
    _sendHello();
  }

  void _sendHello() {
    final t = token;
    if (t == null || _stopped || !_active || !isJoined) return;
    _enqueue({'k': 'hello', 'token': t, 'deviceName': deviceName});
  }

  void _enqueue(Map<String, Object?> body) {
    _outbox = _outbox.then((_) => _sendNow(body)).catchError((Object _) {});
  }

  Future<void> _sendNow(Map<String, Object?> body) async {
    if (_transport == null || !isJoined) return;
    final sealed = await relaySeal(_key, RelayEnvelope.create('phone', body), relayLivePurpose);
    _transport?.send(sealed);
  }

  void _scheduleCoalesce() {
    _coalesceTimer ??= Timer(coalesceEvery, _flushCoalesced);
  }

  void _flushCoalesced() {
    _coalesceTimer?.cancel();
    _coalesceTimer = null;
    if (_moveDx != 0 || _moveDy != 0) {
      _enqueue({
        'k': 'ws',
        'msg': {
          'type': 'mouse_move',
          'data': {'dx': _moveDx, 'dy': _moveDy},
        },
      });
      _moveDx = 0;
      _moveDy = 0;
    }
    final pointer = _pointerMove;
    if (pointer != null) {
      _pointerMove = null;
      _enqueue({
        'k': 'ws',
        'msg': {'type': 'pointer_abs', 'data': pointer},
      });
    }
    if (_scrollDx != 0 || _scrollDy != 0) {
      final data = <String, Object?>{'deltaY': _scrollDy};
      if (_scrollDx != 0) data['deltaX'] = _scrollDx;
      _enqueue({
        'k': 'ws',
        'msg': {'type': 'mouse_scroll', 'data': data},
      });
      _scrollDx = 0;
      _scrollDy = 0;
    }
  }

  void _emit() => onStatus?.call(status);

  void _failPending(Object error) {
    final pending = _pendingHttp.values.toList();
    _pendingHttp.clear();
    for (final c in pending) {
      if (!c.isCompleted) c.completeError(error);
    }
    final pair = _pendingPair;
    _pendingPair = null;
    if (pair != null && !pair.isCompleted) pair.completeError(error);
    final waiter = _joinWaiter;
    _joinWaiter = null;
    if (waiter != null && !waiter.isCompleted) waiter.completeError(error);
  }

  static int _asInt(Object? v) => v is num ? v.round() : 0;
}
