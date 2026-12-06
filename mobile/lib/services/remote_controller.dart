import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../models/hub_models.dart';
import 'phone_mic_service.dart';

/// One decoded JPEG frame of the PC's live screen stream.
class ScreenFrame {
  final Uint8List bytes;
  final int width;
  final int height;
  final int seq;

  /// Remote cursor position, normalized 0..1 on the PC's primary display (null when unknown).
  final double? cursorX;
  final double? cursorY;
  final DateTime receivedAt;

  const ScreenFrame({
    required this.bytes,
    required this.width,
    required this.height,
    required this.seq,
    required this.receivedAt,
    this.cursorX,
    this.cursorY,
  });
}

/// Live-screen quality presets (fps / max width / JPEG quality).
class ScreenQuality {
  final String label;
  final int fps;
  final int maxWidth;
  final int quality;

  const ScreenQuality(this.label, this.fps, this.maxWidth, this.quality);

  static const low = ScreenQuality('Low', 6, 640, 45);
  static const normal = ScreenQuality('Normal', 8, 960, 55);
  static const sharp = ScreenQuality('Sharp', 12, 1280, 65);
  static const all = [low, normal, sharp];
}

class RemoteController extends ChangeNotifier {
  static const _profileKey = 'nexo_pc_profile_v1';

  final PhoneMicService _micService = PhoneMicService();
  PcProfile? _profile;
  HubSnapshot _snapshot = const HubSnapshot();
  bool _connected = false;
  bool _connecting = false;
  String? _lastError;
  Uint8List? _lastScreenshot;
  bool _loadingScreenshot = false;
  String _lastTerminalOutput = '';
  double? _uploadProgress;
  String? _uploadingName;
  final Map<String, double> _downloadProgress = {};

  // Phone-to-PC Live Voice Intercom state
  bool _liveTalkActive = false;
  double _liveTalkLevel = 0.0;
  double _voiceGain = 1.2;
  int _voiceDeviceIndex = -1;
  bool _speechListening = false;
  String _lastVoiceTranscript = '';

  // Meeting / Brief Recorder state
  bool _meetingRecording = false;
  double _meetingRecordLevel = 0.0;
  bool _meetingProcessing = false;

  // 2-Way Screenshot Auto-Sync state
  bool _autoScreenshotSync = false;
  bool _syncingScreenshot = false;

  // Live PC screen stream. Frames go through their own notifier so 8+ fps
  // never rebuilds the whole app via notifyListeners().
  final ValueNotifier<ScreenFrame?> screenFrame = ValueNotifier<ScreenFrame?>(null);
  Map<String, dynamic>? _screenRequest; // non-null while a page wants the stream
  bool _screenActive = false;
  int _screenFps = 0;

  WebSocketChannel? _channel;
  StreamSubscription? _wsSub;
  Timer? _reconnectTimer;
  Timer? _wsNotifyTimer;
  final Map<String, String> _lastWsPayloadByType = {};
  bool _disposed = false;

  void _scheduleWsNotify() {
    if (_disposed || _wsNotifyTimer != null) return;
    _wsNotifyTimer = Timer(const Duration(milliseconds: 110), () {
      _wsNotifyTimer = null;
      if (!_disposed) notifyListeners();
    });
  }

  void _safeNotify() {
    if (!_disposed) notifyListeners();
  }

  PcProfile? get profile => _profile;
  HubSnapshot get snapshot => _snapshot;
  bool get isPaired => _profile != null;
  bool get isConnected => _connected;
  bool get isConnecting => _connecting;
  String? get lastError => _lastError;
  Uint8List? get lastScreenshot => _lastScreenshot;
  bool get loadingScreenshot => _loadingScreenshot;
  String get lastTerminalOutput => _lastTerminalOutput;
  double? get uploadProgress => _uploadProgress;
  String? get uploadingName => _uploadingName;
  double? downloadProgressFor(String id) => _downloadProgress[id];
  bool get liveTalkActive => _liveTalkActive;
  double get liveTalkLevel => _liveTalkLevel;
  double get voiceGain => _voiceGain;
  int get voiceDeviceIndex => _voiceDeviceIndex;
  bool get speechListening => _speechListening;
  String get lastVoiceTranscript => _lastVoiceTranscript;
  bool get meetingRecording => _meetingRecording;
  double get meetingRecordLevel => _meetingRecordLevel;
  bool get meetingProcessing => _meetingProcessing;
  bool get autoScreenshotSync => _autoScreenshotSync;
  bool get syncingScreenshot => _syncingScreenshot;
  bool get screenStreamWanted => _screenRequest != null;
  bool get screenStreamActive => _screenActive;
  int get screenStreamFps => _screenFps;

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_profileKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        _profile = PcProfile.fromJson(jsonDecode(raw) as Map<String, dynamic>);
        notifyListeners();
        await connect();
      } catch (_) {
        // Ignore corrupted stored profile
      }
    }
  }

  Future<void> pairWithQrJson(String rawQr, {String deviceName = 'Android Phone'}) async {
    final decoded = jsonDecode(rawQr) as Map<String, dynamic>;
    final qrType = decoded['type'];
    if (qrType != 'bubob_pair_v1' && qrType != 'nexo_pair_v1') {
      throw Exception('Invalid Bubob QR code');
    }
    final port = (decoded['port'] as num?)?.toInt() ?? 47821;
    final pin = (decoded['pin'] as String?) ?? '';
    final hosts = <String>{
      if (decoded['host'] is String) decoded['host'] as String,
      if (decoded['hosts'] is List) ...((decoded['hosts'] as List).map((e) => e.toString())),
    }.toList();

    Exception? lastErr;
    for (final host in hosts) {
      try {
        final others = hosts.where((h) => h != host).toList();
        await pairManual(host: host, port: port, pin: pin, deviceName: deviceName, fallbackHosts: others);
        return;
      } catch (e) {
        lastErr = Exception(e.toString());
      }
    }
    throw lastErr ?? Exception('Could not reach PC over Wi-Fi or Tailscale');
  }

  Future<void> pairManual({
    required String host,
    required int port,
    required String pin,
    String deviceName = 'Android Phone',
    List<String> fallbackHosts = const [],
  }) async {
    final cleanHost = host.trim().replaceAll(RegExp(r'/+$'), '');
    final httpBase = buildBubobHttpBase(cleanHost, port);
    final uri = Uri.parse('$httpBase/api/pair');
    final res = await http
        .post(
          uri,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'pin': pin.trim(), 'deviceName': deviceName}),
        )
        .timeout(const Duration(seconds: 7));

    if (res.statusCode != 200) {
      final err = _extractError(res.body) ?? 'Pairing failed (${res.statusCode})';
      throw Exception(err);
    }

    final data = jsonDecode(res.body) as Map<String, dynamic>;
    _profile = PcProfile(
      host: cleanHost,
      port: port,
      token: data['token'] as String,
      pcName: (data['pcName'] as String?) ?? 'Windows PC',
      fallbackHosts: fallbackHosts,
    );

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_profileKey, jsonEncode(_profile!.toJson()));
    _lastError = null;
    notifyListeners();
    await connect();
  }

  /// Add or update a remote host (Tailscale 100.x.y.z IP or https:// tunnel URL) for cross-network failover.
  Future<void> saveRemoteHost(String remoteHost) async {
    final prof = _profile;
    if (prof == null) return;
    final clean = remoteHost.trim().replaceAll(RegExp(r'/+$'), '');
    if (clean.isEmpty) return;
    final merged = <String>[
      for (final h in prof.allCandidateHosts)
        if (h.toLowerCase() != clean.toLowerCase()) h,
      clean,
    ];
    final next = prof.copyWith(
      fallbackHosts: merged.where((h) => h.toLowerCase() != prof.host.toLowerCase()).toList(),
    );
    _profile = next;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_profileKey, jsonEncode(next.toJson()));
    notifyListeners();
    if (!_connected) {
      await connect();
    }
  }

  Future<void> removeFallbackHost(String hostToRemove) async {
    final prof = _profile;
    if (prof == null) return;
    final next = prof.copyWith(
      fallbackHosts: prof.fallbackHosts
          .where((h) => h.toLowerCase() != hostToRemove.toLowerCase())
          .toList(),
    );
    _profile = next;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_profileKey, jsonEncode(next.toJson()));
    notifyListeners();
  }

  Future<void> unpair() async {
    stopScreenStream();
    _disconnectWs();
    _profile = null;
    _connected = false;
    _lastScreenshot = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_profileKey);
    notifyListeners();
  }

  Future<void> connect() async {
    final prof = _profile;
    if (prof == null || _disposed) return;

    _disconnectWs();
    _connecting = true;
    _lastError = null;
    notifyListeners();

    final candidates = prof.allCandidateHosts;
    WebSocketChannel? connectedChannel;
    String? activeHost;

    for (final candidate in candidates) {
      if (_disposed) return;
      WebSocketChannel? attempt;
      try {
        final wsUrl = buildBubobWsUrl(candidate, prof.port, prof.token);
        attempt = WebSocketChannel.connect(Uri.parse(wsUrl));
        await attempt.ready.timeout(Duration(seconds: candidates.length > 1 ? 4 : 5));
        connectedChannel = attempt;
        activeHost = candidate;
        break;
      } catch (_) {
        try {
          attempt?.sink.close();
        } catch (_) {}
      }
    }

    if (connectedChannel != null && activeHost != null) {
      // Promote working host (e.g. Tailscale/HTTPS when away from home Wi-Fi) while keeping all fallbacks
      if (activeHost != prof.host) {
        final updated = prof.copyWith(
          host: activeHost,
          fallbackHosts: candidates.where((h) => h != activeHost).toList(),
        );
        _profile = updated;
        unawaited(SharedPreferences.getInstance().then((p) => p.setString(_profileKey, jsonEncode(updated.toJson()))));
      }

      _channel = connectedChannel;
      _connected = true;
      _connecting = false;
      notifyListeners();

      _wsSub = connectedChannel.stream.listen(
        _handleWsMessage,
        onError: (err) {
          _connected = false;
          _connecting = false;
          _screenActive = false;
          _lastError = 'Connection error';
          if (_liveTalkActive) {
            _liveTalkActive = false;
            _liveTalkLevel = 0.0;
            unawaited(_micService.stopStreaming());
          }
          notifyListeners();
          _scheduleReconnect();
        },
        onDone: () {
          _connected = false;
          _connecting = false;
          _screenActive = false;
          if (_liveTalkActive) {
            _liveTalkActive = false;
            _liveTalkLevel = 0.0;
            unawaited(_micService.stopStreaming());
          }
          notifyListeners();
          _scheduleReconnect();
        },
      );

      // A live-screen page was open while we reconnected: resume its stream.
      final pendingScreen = _screenRequest;
      if (pendingScreen != null) {
        _sendWs('screen_start', pendingScreen);
      }
    } else {
      _connected = false;
      _connecting = false;
      _lastError = 'Cannot reach ${prof.host}';
      notifyListeners();
      _scheduleReconnect();
    }
  }

  void _handleWsMessage(dynamic raw) {
    try {
      final rawStr = raw.toString();
      final map = jsonDecode(rawStr) as Map<String, dynamic>;
      final type = map['type'] as String?;
      final data = map['data'];
      if (type == 'screen_frame') {
        // Hot path (up to 15 fps): only the frame notifier fires, never notifyListeners().
        if (data is Map) _handleScreenFrame(data);
        return;
      }
      // Deduplicate identical periodic WebSocket payloads so unchanged ticks cause zero rebuilds.
      if (type != null && type != 'snapshot') {
        if (_lastWsPayloadByType[type] == rawStr) return;
        _lastWsPayloadByType[type] = rawStr;
      }
      if (type == 'agent_runs' && data is List) {
        _snapshot = _snapshot.copyWith(agentRuns: parseAgentRuns(data));
        _safeNotify();
        return;
      }
      if (type == 'files' && data is List) {
        _snapshot = _snapshot.copyWith(
          files: data.map((e) => TransferFileItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _scheduleWsNotify();
        return;
      }
      if (type == 'agents' && data is List) {
        _snapshot = _snapshot.copyWith(
          agents: data.map((e) => LiveAgentSession.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _scheduleWsNotify();
        return;
      }
      if (type == 'approvals' && data is List) {
        _snapshot = _snapshot.copyWith(
          pendingApprovals: data.map((e) => PendingApprovalItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _safeNotify();
        return;
      }
      if (type == 'reminders' && data is List) {
        _snapshot = _snapshot.copyWith(
          reminders: data.map((e) => ReminderItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _scheduleWsNotify();
        return;
      }
      if (type == 'meetings' && data is List) {
        _snapshot = _snapshot.copyWith(
          meetings: data.map((e) => MeetingNote.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _scheduleWsNotify();
        return;
      }
      if (type == 'screenshots' && data is List) {
        _snapshot = _snapshot.copyWith(
          screenshots: data.map((e) => SyncedScreenshotItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        );
        _scheduleWsNotify();
        return;
      }
      if (data is! Map) return;
      final d = Map<String, dynamic>.from(data);

      var urgent = false;
      switch (type) {
        case 'snapshot':
          _snapshot = HubSnapshot.fromJson(d);
          _lastWsPayloadByType.clear();
          urgent = true;
          break;
        case 'telemetry':
          _snapshot = _snapshot.copyWith(telemetry: TelemetryData.fromJson(d));
          break;
        case 'coding':
          _snapshot = _snapshot.copyWith(coding: CodingStats.fromJson(d));
          break;
        case 'ai':
          _snapshot = _snapshot.copyWith(ai: AiTokenStats.fromJson(d));
          break;
        case 'pomodoro':
          _snapshot = _snapshot.copyWith(pomodoro: PomodoroState.fromJson(d));
          break;
        case 'audio':
          _snapshot = _snapshot.copyWith(audio: AudioState.fromJson(d));
          break;
        case 'mic':
          _snapshot = _snapshot.copyWith(mic: MicState.fromJson(d));
          break;
        case 'brightness':
          _snapshot = _snapshot.copyWith(brightness: BrightnessState.fromJson(d));
          break;
        case 'media':
          _snapshot = _snapshot.copyWith(media: MediaNowPlaying.fromJson(d));
          break;
        case 'lyrics':
          _snapshot = _snapshot.copyWith(lyrics: SyncedLyricsState.fromJson(d));
          break;
        case 'monev':
          _snapshot = _snapshot.copyWith(monev: MonevBridgeState.fromJson(d));
          break;
        case 'shutdown_timer':
          _snapshot = _snapshot.copyWith(shutdownTimer: ShutdownTimerState.fromJson(d));
          break;
        case 'standby':
          _snapshot = _snapshot.copyWith(standbyActive: (d['active'] as bool?) ?? false);
          urgent = true;
          break;
        case 'agent_feed':
          _snapshot = _snapshot.copyWith(agentFeed: AgentFeed.fromJson(d));
          break;
        case 'screen_state':
          _screenActive = (d['active'] as bool?) ?? false;
          _screenFps = (d['fps'] as num?)?.toInt() ?? _screenFps;
          urgent = true;
          break;
        case 'voice':
          if (d['active'] == false && _liveTalkActive) {
            _liveTalkActive = false;
            _liveTalkLevel = 0.0;
            unawaited(_micService.stopStreaming());
            urgent = true;
          }
          break;
      }
      if (urgent) {
        _wsNotifyTimer?.cancel();
        _wsNotifyTimer = null;
        _safeNotify();
      } else {
        _scheduleWsNotify();
      }
    } catch (_) {
      // Ignore malformed frame
    }
  }

  void _scheduleReconnect() {
    if (_disposed || _profile == null) return;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 4), () {
      if (!_connected && _profile != null) {
        unawaited(connect());
      }
    });
  }

  void _disconnectWs() {
    _reconnectTimer?.cancel();
    _wsNotifyTimer?.cancel();
    _wsNotifyTimer = null;
    _lastWsPayloadByType.clear();
    _wsSub?.cancel();
    _wsSub = null;
    if (_liveTalkActive) {
      _liveTalkActive = false;
      _liveTalkLevel = 0.0;
      unawaited(_micService.stopStreaming());
    }
    try {
      _channel?.sink.close();
    } catch (_) {}
    _channel = null;
  }

  void _sendWs(String type, Map<String, dynamic> data) {
    if (!_connected || _channel == null) return;
    _channel!.sink.add(jsonEncode({'type': type, 'data': data}));
  }

  Map<String, String> get _headers => {
        'Authorization': 'Bearer ${_profile?.token ?? ''}',
        'Content-Type': 'application/json',
      };

  Future<Map<String, dynamic>> _post(String path, [Map<String, dynamic>? body]) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .post(
          Uri.parse('${prof.httpBase}$path'),
          headers: _headers,
          body: jsonEncode(body ?? {}),
        )
        .timeout(const Duration(seconds: 12));
    if (res.statusCode >= 400) {
      throw Exception(_extractError(res.body) ?? 'Request failed (${res.statusCode})');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> _get(String path) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .get(Uri.parse('${prof.httpBase}$path'), headers: _headers)
        .timeout(const Duration(seconds: 8));
    if (res.statusCode >= 400) {
      throw Exception(_extractError(res.body) ?? 'Request failed (${res.statusCode})');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  // --- Remote Actions ---

  Future<void> refreshSnapshot() async {
    final data = await _get('/api/snapshot');
    _snapshot = HubSnapshot.fromJson(data);
    notifyListeners();
  }

  Future<void> executePower(String action) => _post('/api/power', {'action': action});

  Future<void> schedulePowerTimer(String action, double minutes) async {
    final data = await _post('/api/power/timer', {'action': action, 'minutes': minutes});
    _snapshot = _snapshot.copyWith(shutdownTimer: ShutdownTimerState.fromJson(data));
    notifyListeners();
  }

  Future<void> cancelPowerTimer() async {
    final prof = _profile;
    if (prof == null) return;
    final res = await http.delete(Uri.parse('${prof.httpBase}/api/power/timer'), headers: _headers);
    if (res.statusCode == 200) {
      _snapshot = _snapshot.copyWith(
        shutdownTimer: ShutdownTimerState.fromJson(jsonDecode(res.body) as Map<String, dynamic>),
      );
      notifyListeners();
    }
  }

  void setMasterVolumeWs({int? volume, bool? muted}) {
    _sendWs('volume_master', {
      'volume': ?volume,
      'muted': ?muted,
    });
  }

  Future<void> refreshAudio() async {
    final data = await _get('/api/audio');
    _snapshot = _snapshot.copyWith(audio: AudioState.fromJson(data));
    notifyListeners();
  }

  void setAppVolumeWs(int pid, {int? volume, bool? muted}) {
    _sendWs('volume_app', {
      'pid': pid,
      'volume': ?volume,
      'muted': ?muted,
    });
  }

  Future<void> mediaAction(String action) => _post('/api/media', {'action': action});

  void setBrightnessWs(int brightness) {
    _sendWs('brightness_set', {'brightness': brightness});
  }

  void moveMouse(double dx, double dy) {
    _sendWs('mouse_move', {'dx': dx.round(), 'dy': dy.round()});
  }

  void clickMouse(String button, {String action = 'click'}) {
    _sendWs('mouse_click', {'button': button, 'action': action});
  }

  void scrollMouse(int deltaY, {int deltaX = 0}) {
    _sendWs('mouse_scroll', {
      'deltaY': deltaY,
      if (deltaX != 0) 'deltaX': deltaX,
    });
  }

  void typeText(String text) {
    if (text.isEmpty) return;
    _sendWs('key_text', {'text': text});
  }

  void sendKeyCombo(String combo) {
    _sendWs('key_combo', {'combo': combo});
  }

  // --- Live PC Screen (view + touch control) ---

  /// Ask the PC to stream its primary display. Safe to call again to change quality.
  /// Never calls notifyListeners() (it is used from initState).
  void startScreenStream({int fps = 8, int maxWidth = 960, int quality = 55}) {
    final req = <String, dynamic>{
      'fps': fps.clamp(1, 15),
      'maxWidth': maxWidth,
      'quality': quality.clamp(1, 100),
    };
    _screenRequest = req;
    _sendWs('screen_start', req);
  }

  /// Stop the live stream. Keeps the last frame as a preview.
  /// Never calls notifyListeners() (it is used from dispose).
  void stopScreenStream() {
    final wasWanted = _screenRequest != null;
    _screenRequest = null;
    _screenActive = false;
    if (wasWanted) _sendWs('screen_stop', {});
  }

  /// Absolute pointer on the PC's primary display. [x]/[y] are normalized 0..1.
  /// [action]: 'move' | 'click' | 'right' | 'double' | 'down' | 'up'.
  void sendPointerAbs(double x, double y, String action) {
    _sendWs('pointer_abs', {
      'x': x.clamp(0.0, 1.0),
      'y': y.clamp(0.0, 1.0),
      'action': action,
    });
  }

  void _handleScreenFrame(Map data) {
    if (_screenRequest == null) return; // nobody is watching: drop late frames
    final raw = data['jpeg'];
    if (raw is! String || raw.isEmpty) return;
    final comma = raw.indexOf(',');
    final b64 = raw.startsWith('data:') && comma >= 0 ? raw.substring(comma + 1) : raw;
    Uint8List? bytes;
    try {
      bytes = base64Decode(b64);
    } catch (_) {
      bytes = null;
    }
    if (bytes == null || bytes.isEmpty) return;
    final prev = screenFrame.value;
    _screenActive = true;
    screenFrame.value = ScreenFrame(
      bytes: bytes,
      width: (data['w'] as num?)?.toInt() ?? prev?.width ?? 0,
      height: (data['h'] as num?)?.toInt() ?? prev?.height ?? 0,
      seq: (data['seq'] as num?)?.toInt() ?? ((prev?.seq ?? 0) + 1),
      cursorX: (data['cx'] as num?)?.toDouble(),
      cursorY: (data['cy'] as num?)?.toDouble(),
      receivedAt: DateTime.now(),
    );
  }

  // --- AI Agent Console (prompts from the phone to CLI agents on the PC) ---

  /// Starts [prompt] with [cli] ('claude_code' | 'codex' | 'gemini') in [cwd] on the PC.
  /// Throws with the PC's error text (e.g. 403 when the owner disabled phone prompts).
  Future<AgentRun?> runAgentPrompt({
    required String cli,
    required String prompt,
    String? cwd,
  }) async {
    final dir = (cwd == null || cwd.trim().isEmpty) ? null : cwd.trim();
    final data = await _post('/api/agents/run', {
      'cli': cli,
      'prompt': prompt,
      'cwd': ?dir,
    });
    if (data['run'] is! Map) return null;
    final run = AgentRun.fromJson(Map<String, dynamic>.from(data['run'] as Map));
    _upsertAgentRun(run);
    return run;
  }

  Future<void> stopAgentRun(String id) async {
    final data = await _post('/api/agents/stop', {'id': id});
    if (data['run'] is Map) {
      _upsertAgentRun(AgentRun.fromJson(Map<String, dynamic>.from(data['run'] as Map)));
    }
  }

  void _upsertAgentRun(AgentRun run) {
    final runs = [..._snapshot.agentRuns];
    final idx = runs.indexWhere((r) => r.id == run.id);
    if (idx >= 0) {
      runs[idx] = run;
    } else {
      runs.insert(0, run);
    }
    _snapshot = _snapshot.copyWith(agentRuns: runs);
    notifyListeners();
  }

  /// Opens the phone's Settings app (falls back to Android's guide on developer options).
  Future<bool> openPhoneSettings() => _micService.openExternalApp(
        packageName: 'com.android.settings',
        fallbackUrl: 'https://developer.android.com/studio/debug/dev-options',
      );

  Future<String> pullClipboardFromPc() async {
    final data = await _get('/api/clipboard');
    return (data['text'] as String?) ?? '';
  }

  Future<void> pushClipboardToPc(String text) => _post('/api/clipboard', {'text': text});

  Future<void> fetchScreenshot() async {
    final prof = _profile;
    if (prof == null) return;
    _loadingScreenshot = true;
    notifyListeners();
    try {
      final res = await http
          .get(Uri.parse('${prof.httpBase}/api/screenshot?maxWidth=1280&quality=72'), headers: _headers)
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        _lastScreenshot = res.bodyBytes;
      }
    } finally {
      _loadingScreenshot = false;
      notifyListeners();
    }
  }

  Future<void> pomodoroAction(String action) async {
    final data = await _post('/api/pomodoro', {'action': action});
    _snapshot = _snapshot.copyWith(pomodoro: PomodoroState.fromJson(data));
    notifyListeners();
  }

  Future<String> runShortcut(String id) async {
    final data = await _post('/api/shortcuts/$id/run');
    final out = (data['output'] as String?) ?? 'Executed';
    _lastTerminalOutput = out;
    notifyListeners();
    return out;
  }

  Future<String> runTerminalCommand(String command) async {
    final data = await _post('/api/terminal/run', {'command': command});
    final stdout = (data['stdout'] as String?) ?? '';
    final stderr = (data['stderr'] as String?) ?? '';
    final out = [stdout, if (stderr.isNotEmpty) 'ERR:\n$stderr'].where((s) => s.isNotEmpty).join('\n');
    _lastTerminalOutput = out.isEmpty ? '(exit ${data['exitCode']})' : out;
    notifyListeners();
    return _lastTerminalOutput;
  }

  // --- Nexo Drop (Streaming File Transfer) ---

  Future<void> refreshFiles() async {
    final data = await _get('/api/files');
    final list = ((data['files'] as List?) ?? [])
        .map((e) => TransferFileItem.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    _snapshot = _snapshot.copyWith(files: list);
    notifyListeners();
  }

  Future<void> deleteSharedFile(String id) async {
    final prof = _profile;
    if (prof == null) return;
    await http.delete(Uri.parse('${prof.httpBase}/api/files/$id'), headers: _headers);
    await refreshFiles();
  }

  Future<void> uploadFileToPc(File file, {String? fileName}) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');

    final name = fileName ?? file.uri.pathSegments.last;
    final totalBytes = await file.length();
    _uploadingName = name;
    _uploadProgress = 0;
    notifyListeners();

    final client = HttpClient();
    try {
      final req = await client.postUrl(Uri.parse('${prof.httpBase}/api/files/upload'));
      req.headers.set('Authorization', 'Bearer ${prof.token}');
      req.headers.set('Content-Type', 'application/octet-stream');
      req.headers.set('X-File-Name', Uri.encodeComponent(name));
      req.contentLength = totalBytes;

      int sent = 0;
      await for (final chunk in file.openRead()) {
        req.add(chunk);
        sent += chunk.length;
        if (totalBytes > 0) {
          _uploadProgress = (sent / totalBytes).clamp(0.0, 1.0);
          notifyListeners();
        }
      }

      final res = await req.close();
      final body = await res.transform(utf8.decoder).join();
      if (res.statusCode >= 400) {
        throw Exception(_extractError(body) ?? 'Upload failed (${res.statusCode})');
      }
      await refreshFiles();
    } finally {
      client.close();
      _uploadProgress = null;
      _uploadingName = null;
      notifyListeners();
    }
  }

  Future<String> downloadFileFromPc(TransferFileItem item) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');

    _downloadProgress[item.id] = 0;
    notifyListeners();

    final client = HttpClient();
    try {
      final req = await client.getUrl(Uri.parse('${prof.httpBase}/api/files/${item.id}/download'));
      req.headers.set('Authorization', 'Bearer ${prof.token}');
      final res = await req.close();
      if (res.statusCode >= 400) {
        throw Exception('Download failed (${res.statusCode})');
      }

      final saveDir = await _resolveAndroidDownloadDir();
      final destFile = _dedupFile(saveDir, item.name);
      final sink = destFile.openWrite();

      final total = res.contentLength > 0 ? res.contentLength : item.sizeBytes;
      int received = 0;

      try {
        await for (final chunk in res) {
          sink.add(chunk);
          received += chunk.length;
          if (total > 0) {
            _downloadProgress[item.id] = (received / total).clamp(0.0, 1.0);
            notifyListeners();
          }
        }
      } finally {
        await sink.flush();
        await sink.close();
      }

      return destFile.path;
    } finally {
      client.close();
      _downloadProgress.remove(item.id);
      notifyListeners();
    }
  }

  Future<Directory> _resolveAndroidDownloadDir() async {
    // Prefer public Download/Bubob Drop when writable; fall back cleanly to external app Downloads
    if (Platform.isAndroid) {
      final publicDrop = Directory('/storage/emulated/0/Download/Bubob Drop');
      try {
        if (!await publicDrop.exists()) {
          await publicDrop.create(recursive: true);
        }
        final probe = File('${publicDrop.path}/.bubob_probe');
        await probe.writeAsString('ok');
        await probe.delete();
        return publicDrop;
      } catch (_) {
        // Scoped storage restriction on Android 11+ — fall back to app external Downloads folder
      }
    }
    final ext = await getExternalStorageDirectories(type: StorageDirectory.downloads);
    if (ext != null && ext.isNotEmpty) {
      final dir = Directory('${ext.first.path}/Bubob Drop');
      await dir.create(recursive: true);
      return dir;
    }
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}/Bubob Drop');
    await dir.create(recursive: true);
    return dir;
  }

  File _dedupFile(Directory dir, String filename) {
    final safe = filename.replaceAll(RegExp(r'[<>:"/\\|?*]'), '_');
    var candidate = File('${dir.path}/$safe');
    if (!candidate.existsSync()) return candidate;
    final dot = safe.lastIndexOf('.');
    final stem = dot > 0 ? safe.substring(0, dot) : safe;
    final ext = dot > 0 ? safe.substring(dot) : '';
    for (int i = 1; i < 999; i++) {
      candidate = File('${dir.path}/$stem ($i)$ext');
      if (!candidate.existsSync()) return candidate;
    }
    return File('${dir.path}/${DateTime.now().millisecondsSinceEpoch}_$safe');
  }

  // --- Remote Desktop File Explorer ---

  Future<List<FsBookmark>> fetchFsRoots() async {
    final data = await _get('/api/fs/roots');
    return ((data['roots'] as List?) ?? [])
        .map((e) => FsBookmark.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<FsListing> listFsDirectory(String? dirPath, {String? query}) async {
    final params = <String, String>{
      if (dirPath != null && dirPath.isNotEmpty) 'path': dirPath,
      if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
    };
    final qs = params.isEmpty ? '' : '?${Uri(queryParameters: params).query}';
    final data = await _get('/api/fs/list$qs');
    return FsListing.fromJson(data);
  }

  Future<void> openFsPathOnPc(String targetPath) => _post('/api/fs/open', {'path': targetPath});

  Future<void> createFsFolder(String parentDir, String name) =>
      _post('/api/fs/mkdir', {'parentDir': parentDir, 'name': name});

  Future<void> shareFsFileToDrop(String targetPath) async {
    await _post('/api/fs/share', {'path': targetPath});
    await refreshFiles();
  }

  Future<String> downloadFsFile(FsEntry entry) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');

    _downloadProgress[entry.path] = 0;
    notifyListeners();

    final client = HttpClient();
    try {
      final uri = Uri.parse('${prof.httpBase}/api/fs/download?path=${Uri.encodeQueryComponent(entry.path)}');
      final req = await client.getUrl(uri);
      req.headers.set('Authorization', 'Bearer ${prof.token}');
      final res = await req.close();
      if (res.statusCode >= 400) {
        throw Exception('Download failed (${res.statusCode})');
      }

      final saveDir = await _resolveAndroidDownloadDir();
      final destFile = _dedupFile(saveDir, entry.name);
      final sink = destFile.openWrite();
      final total = res.contentLength > 0 ? res.contentLength : entry.sizeBytes;
      int received = 0;
      try {
        await for (final chunk in res) {
          sink.add(chunk);
          received += chunk.length;
          if (total > 0) {
            _downloadProgress[entry.path] = (received / total).clamp(0.0, 1.0);
            notifyListeners();
          }
        }
      } finally {
        await sink.flush();
        await sink.close();
      }
      return destFile.path;
    } finally {
      client.close();
      _downloadProgress.remove(entry.path);
      notifyListeners();
    }
  }

  Future<void> uploadFileToFsDir(String targetDir, File file, {String? fileName}) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');

    final name = fileName ?? file.uri.pathSegments.last;
    final totalBytes = await file.length();
    _uploadingName = name;
    _uploadProgress = 0;
    notifyListeners();

    final client = HttpClient();
    try {
      final uri = Uri.parse('${prof.httpBase}/api/fs/upload?dir=${Uri.encodeQueryComponent(targetDir)}');
      final req = await client.postUrl(uri);
      req.headers.set('Authorization', 'Bearer ${prof.token}');
      req.headers.set('Content-Type', 'application/octet-stream');
      req.headers.set('X-File-Name', Uri.encodeComponent(name));
      req.contentLength = totalBytes;

      int sent = 0;
      await for (final chunk in file.openRead()) {
        req.add(chunk);
        sent += chunk.length;
        if (totalBytes > 0) {
          _uploadProgress = (sent / totalBytes).clamp(0.0, 1.0);
          notifyListeners();
        }
      }

      final res = await req.close();
      final body = await res.transform(utf8.decoder).join();
      if (res.statusCode >= 400) {
        throw Exception(_extractError(body) ?? 'Upload failed (${res.statusCode})');
      }
    } finally {
      client.close();
      _uploadProgress = null;
      _uploadingName = null;
      notifyListeners();
    }
  }

  // --- Remote Monev Helper Control ---

  Future<Map<String, dynamic>> runMonevCommand(String action, {Map<String, dynamic>? payload}) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .post(
          Uri.parse('${prof.httpBase}/api/monev/command'),
          headers: _headers,
          body: jsonEncode({'action': action, 'payload': payload ?? {}}),
        )
        .timeout(const Duration(seconds: 50));

    if (res.statusCode >= 400) {
      throw Exception(_extractError(res.body) ?? 'Monev command failed (${res.statusCode})');
    }

    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (data['state'] is Map) {
      _snapshot = _snapshot.copyWith(
        monev: MonevBridgeState.fromJson(Map<String, dynamic>.from(data['state'] as Map)),
      );
      notifyListeners();
    }
    return data;
  }

  // --- Remote Agent Approvals & Ask PC Screen ---

  Future<void> resolveApproval(String id, String decision) async {
    final data = await _post('/api/agent/approval/$id', {'decision': decision});
    if (data['pending'] is List) {
      _snapshot = _snapshot.copyWith(
        pendingApprovals: (data['pending'] as List)
            .map((e) => PendingApprovalItem.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
      notifyListeners();
    }
  }

  Future<String> askPcScreen(String question, {bool includeScreen = true}) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .post(
          Uri.parse('${prof.httpBase}/api/screen-chat'),
          headers: _headers,
          body: jsonEncode({'question': question, 'includeScreen': includeScreen}),
        )
        .timeout(const Duration(seconds: 60));
    if (res.statusCode >= 400) {
      throw Exception(_extractError(res.body) ?? 'Ask Screen failed (${res.statusCode})');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return (data['answer'] as String?) ?? '';
  }

  String? _extractError(String body) {
    try {
      final map = jsonDecode(body);
      if (map is Map && map['error'] is String) return map['error'] as String;
    } catch (_) {}
    return null;
  }

  // --- Bubob Live Phone Mic -> Desktop Voice Talk & System Controls ---

  Future<bool> startLiveTalk({String speakerName = 'Phone Mic'}) async {
    if (!_connected) throw Exception('Not connected to PC');
    if (_liveTalkActive) return true;

    final hasPerm = await _micService.ensurePermission();
    if (!hasPerm) {
      throw Exception('Microphone permission denied or unavailable');
    }

    // Activate PC playback session BEFORE streaming audio chunks so no early frames are dropped
    _liveTalkActive = true;
    _liveTalkLevel = 0.0;
    _sendWs('voice_start', {
      'sampleRate': 16000,
      'deviceIndex': _voiceDeviceIndex,
      'gain': _voiceGain,
      'speakerName': speakerName,
    });
    notifyListeners();

    final started = await _micService.startStreaming(
      sampleRate: 16000,
      onChunk: (chunk) {
        if (!_liveTalkActive || !_connected) return;
        _liveTalkLevel = chunk.level;
        _sendWs('voice_chunk', {
          'pcmBase64': chunk.pcmBase64,
          'gain': _voiceGain,
        });
        notifyListeners();
      },
    );

    if (!started) {
      _liveTalkActive = false;
      _liveTalkLevel = 0.0;
      _sendWs('voice_stop', {});
      notifyListeners();
      throw Exception('Could not start Android microphone stream');
    }

    return true;
  }

  Future<void> stopLiveTalk() async {
    final wasActive = _liveTalkActive;
    _liveTalkActive = false;
    _liveTalkLevel = 0.0;
    await _micService.stopStreaming();
    if (wasActive) {
      _sendWs('voice_stop', {});
      notifyListeners();
    }
  }

  void setVoiceGain(double gain) {
    _voiceGain = gain.clamp(0.3, 2.5);
    if (_liveTalkActive) {
      _sendWs('voice_gain', {'gain': _voiceGain});
    }
    notifyListeners();
  }

  void setVoiceOutputDevice(int index) {
    _voiceDeviceIndex = index;
    if (_liveTalkActive && _connected) {
      _sendWs('voice_start', {
        'sampleRate': 16000,
        'deviceIndex': _voiceDeviceIndex,
        'gain': _voiceGain,
        'speakerName': 'Phone Mic',
      });
    }
    notifyListeners();
  }

  Future<void> cancelSpeechListening() async {
    await _micService.stopSpeechToText();
    if (_speechListening) {
      _speechListening = false;
      notifyListeners();
    }
  }

  Future<String> speakAndSendToDesktop({
    required String mode, // 'type' | 'notify' | 'ask'
    String locale = 'id-ID',
  }) async {
    if (_liveTalkActive) {
      await stopLiveTalk();
    }
    _speechListening = true;
    notifyListeners();
    try {
      final spoken = await _micService.recognizeSpeechOnce(locale: locale);
      _lastVoiceTranscript = spoken;
      if (spoken.isEmpty) return '';
      final res = await _post('/api/voice/text', {
        'text': spoken,
        'mode': mode,
        'includeScreen': mode == 'ask',
      });
      if (mode == 'ask' && res['answer'] is String) {
        return res['answer'] as String;
      }
      return spoken;
    } finally {
      _speechListening = false;
      notifyListeners();
    }
  }

  Future<void> togglePcMicMute() async {
    final data = await _post('/api/mic', {'toggle': true});
    _snapshot = _snapshot.copyWith(mic: MicState.fromJson(data));
    notifyListeners();
  }

  Future<void> setAudioOutputDevice(String deviceId) async {
    await _post('/api/audio/device', {'deviceId': deviceId});
    await refreshSnapshot();
  }

  Future<String> pickColorOnPc() async {
    final data = await _post('/api/capture/color');
    final color = data['color'] is Map ? Map<String, dynamic>.from(data['color'] as Map) : <String, dynamic>{};
    return (color['hex'] as String?) ?? '';
  }

  Future<void> openPcSystemUri(String uri) => _post('/api/system/quick', {'action': 'open_uri', 'value': uri});

  Future<void> setPcPowerMode(String mode) => _post('/api/system/quick', {'action': 'power_mode', 'value': mode});

  Future<void> addReminder(String title, int minutesFromNow) async {
    final dueAt = DateTime.now().millisecondsSinceEpoch + minutesFromNow * 60 * 1000;
    final data = await _post('/api/reminders', {'title': title, 'dueAt': dueAt});
    if (data['reminders'] is List) {
      _snapshot = _snapshot.copyWith(
        reminders: (data['reminders'] as List)
            .map((e) => ReminderItem.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
      notifyListeners();
    }
  }

  Future<void> completeReminder(String id) async {
    final data = await _post('/api/reminders/$id/done');
    if (data['reminders'] is List) {
      _snapshot = _snapshot.copyWith(
        reminders: (data['reminders'] as List)
            .map((e) => ReminderItem.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
      notifyListeners();
    }
  }

  // --- Antigravity Quota Calibration ---

  Future<void> calibrateAntigravityQuota({
    double? remainingPercent,
    int? limitTokens,
    int? windowHours,
  }) async {
    final data = await _post('/api/ai/quota/calibrate', {
      'remainingPercent': ?remainingPercent,
      'limitTokens': ?limitTokens,
      'windowHours': ?windowHours,
    });
    if (data['ai'] is Map) {
      _snapshot = _snapshot.copyWith(
        ai: AiTokenStats.fromJson(Map<String, dynamic>.from(data['ai'] as Map)),
      );
      notifyListeners();
    }
  }

  // --- Office Brief / Meeting Recorder, Transcript Notepad & Auto Plan ---

  Future<bool> startBriefAudioRecording() async {
    if (_liveTalkActive) await stopLiveTalk();
    final ok = await _micService.startMeetingRecording(
      onLevel: (lvl) {
        _meetingRecordLevel = lvl;
        notifyListeners();
      },
    );
    _meetingRecording = ok;
    _meetingRecordLevel = 0.0;
    notifyListeners();
    return ok;
  }

  Future<MeetingNote> stopBriefAudioAndProcess({
    String? title,
    String locale = 'id-ID',
    String? extraNotes,
  }) async {
    final rec = await _micService.stopMeetingRecording();
    _meetingRecording = false;
    _meetingRecordLevel = 0.0;
    _meetingProcessing = true;
    notifyListeners();

    try {
      final prof = _profile;
      if (prof == null) throw Exception('Not paired with PC');
      if (rec.path.isEmpty) throw Exception('Recording file is empty');

      final file = File(rec.path);
      final bytes = await file.readAsBytes();
      final uri = Uri.parse('${prof.httpBase}/api/meetings/upload-audio');
      final res = await http
          .post(
            uri,
            headers: {
              'Authorization': 'Bearer ${prof.token}',
              'Content-Type': 'audio/wav',
              if (title != null && title.trim().isNotEmpty) 'x-meeting-title': Uri.encodeComponent(title.trim()),
              'x-meeting-duration': '${rec.durationSec}',
              'x-meeting-locale': locale,
              if (extraNotes != null && extraNotes.trim().isNotEmpty)
                'x-meeting-notes': Uri.encodeComponent(extraNotes.trim()),
            },
            body: bytes,
          )
          .timeout(const Duration(seconds: 90));

      try {
        await file.delete();
      } catch (_) {}

      if (res.statusCode != 200) {
        throw Exception(_extractError(res.body) ?? 'Failed to process brief (${res.statusCode})');
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final note = MeetingNote.fromJson(Map<String, dynamic>.from(body['meeting'] as Map));
      await refreshSnapshot();
      return note;
    } finally {
      _meetingProcessing = false;
      notifyListeners();
    }
  }

  Future<String> listenSpeechChunk({String locale = 'id-ID'}) async {
    return _micService.recognizeSpeechOnce(locale: locale);
  }

  Future<MeetingNote> submitBriefTranscript({
    String? title,
    required String transcript,
    int durationSec = 0,
  }) async {
    _meetingProcessing = true;
    notifyListeners();
    try {
      final data = await _post('/api/meetings/from-transcript', {
        if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
        'transcript': transcript,
        'durationSec': durationSec,
      });
      final note = MeetingNote.fromJson(Map<String, dynamic>.from(data['meeting'] as Map));
      await refreshSnapshot();
      return note;
    } finally {
      _meetingProcessing = false;
      notifyListeners();
    }
  }

  Future<MeetingNote?> updateMeeting(
    String id, {
    String? title,
    String? transcript,
    String? summary,
    String? toggleActionId,
    String? addActionText,
    bool resummarize = false,
    bool pushToTodos = false,
  }) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .patch(
          Uri.parse('${prof.httpBase}/api/meetings/$id'),
          headers: _headers,
          body: jsonEncode({
            'title': ?title,
            'transcript': ?transcript,
            'summary': ?summary,
            'toggleActionId': ?toggleActionId,
            'addActionText': ?addActionText,
            if (resummarize) 'resummarize': true,
            if (pushToTodos) 'pushToTodos': true,
          }),
        )
        .timeout(const Duration(seconds: 60));
    if (res.statusCode != 200) {
      throw Exception(_extractError(res.body) ?? 'Update meeting failed');
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    await refreshSnapshot();
    return data['meeting'] is Map ? MeetingNote.fromJson(Map<String, dynamic>.from(data['meeting'] as Map)) : null;
  }

  Future<void> deleteMeeting(String id) async {
    final prof = _profile;
    if (prof == null) return;
    await http
        .delete(Uri.parse('${prof.httpBase}/api/meetings/$id'), headers: _headers)
        .timeout(const Duration(seconds: 8));
    await refreshSnapshot();
  }

  // --- 2-Way Instant Screenshot Sync (Phone <-> Laptop) ---

  Future<bool> setAutoScreenshotSync(bool enabled) async {
    if (!enabled) {
      await _micService.stopScreenshotWatcher();
      _autoScreenshotSync = false;
      notifyListeners();
      return false;
    }

    final started = await _micService.startScreenshotWatcher(
      onNewScreenshot: (path, name, mimeType) {
        if (!_connected || _disposed) return;
        unawaited(
          uploadPhoneScreenshotFile(File(path), name: name, mimeType: mimeType).catchError((_) {}),
        );
      },
    );
    _autoScreenshotSync = started;
    notifyListeners();
    return started;
  }

  Future<void> uploadPhoneScreenshotFile(File file, {String? name, String mimeType = 'image/png'}) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired with PC');
    _syncingScreenshot = true;
    notifyListeners();
    try {
      final bytes = await file.readAsBytes();
      final res = await http
          .post(
            Uri.parse('${prof.httpBase}/api/screenshots/upload'),
            headers: {
              'Authorization': 'Bearer ${prof.token}',
              'Content-Type': mimeType,
              if (name != null && name.isNotEmpty) 'x-screenshot-name': Uri.encodeComponent(name),
            },
            body: bytes,
          )
          .timeout(const Duration(seconds: 30));
      if (res.statusCode != 200) {
        throw Exception(_extractError(res.body) ?? 'Screenshot upload failed');
      }
      await refreshSnapshot();
    } finally {
      _syncingScreenshot = false;
      notifyListeners();
    }
  }

  Future<bool> syncLatestPhoneScreenshot() async {
    final latest = await _micService.getLatestPhoneScreenshot();
    if (latest == null) return false;
    await uploadPhoneScreenshotFile(
      File(latest.path),
      name: latest.name,
      mimeType: latest.mimeType,
    );
    try {
      await File(latest.path).delete();
    } catch (_) {}
    return true;
  }

  Future<Uint8List> fetchFullScreenshotBytes(String id) async {
    final prof = _profile;
    if (prof == null) throw Exception('Not paired');
    final res = await http
        .get(Uri.parse('${prof.httpBase}/api/screenshots/$id/image'), headers: _headers)
        .timeout(const Duration(seconds: 25));
    if (res.statusCode != 200) {
      throw Exception('Failed to load screenshot (${res.statusCode})');
    }
    return res.bodyBytes;
  }

  Future<bool> saveSyncedScreenshotToGallery(SyncedScreenshotItem item) async {
    final bytes = await fetchFullScreenshotBytes(item.id);
    final mime = item.name.toLowerCase().endsWith('.jpg') || item.name.toLowerCase().endsWith('.jpeg')
        ? 'image/jpeg'
        : 'image/png';
    return _micService.saveImageToGallery(bytes: bytes, name: item.name, mimeType: mime);
  }

  Future<void> deleteSyncedScreenshot(String id) async {
    final prof = _profile;
    if (prof == null) return;
    await http
        .delete(Uri.parse('${prof.httpBase}/api/screenshots/$id'), headers: _headers)
        .timeout(const Duration(seconds: 8));
    await refreshSnapshot();
  }

  // --- Bubob Full-Screen Standby Display Toggle ---

  Future<bool> toggleStandbyDisplay({bool? active}) async {
    final res = await _post('/api/standby', {'active': ?active});
    final next = (res['standbyActive'] as bool?) ?? false;
    _snapshot = _snapshot.copyWith(standbyActive: next);
    notifyListeners();
    return next;
  }

  // --- Remote Unlock via Sanctioned Service (Chrome Remote Desktop / Moonlight) ---

  Future<bool> launchRemoteUnlockApp(String provider) async {
    // Wake the Windows monitor first so the Lock Screen PIN box is immediately ready
    if (_connected) {
      unawaited(executePower('wake_screen').catchError((_) {}));
    }
    if (provider == 'moonlight') {
      return _micService.openExternalApp(
        packageName: 'com.limelight',
        fallbackUrl: 'https://play.google.com/store/apps/details?id=com.limelight',
      );
    }
    return _micService.openExternalApp(
      packageName: 'com.google.chromeremotedesktop',
      fallbackUrl: 'https://remotedesktop.google.com/access',
    );
  }

  @override
  void dispose() {
    _disposed = true;
    unawaited(_micService.stopStreaming());
    unawaited(_micService.stopMeetingRecording());
    unawaited(_micService.stopScreenshotWatcher());
    unawaited(_micService.stopSpeechToText());
    stopScreenStream();
    _disconnectWs();
    screenFrame.dispose();
    super.dispose();
  }
}
