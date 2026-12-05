import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';

class PhoneMicChunk {
  final String pcmBase64;
  final double level;

  const PhoneMicChunk({required this.pcmBase64, required this.level});
}

class PhoneMicService {
  static const _method = MethodChannel('bubob/audio');
  static const _events = EventChannel('bubob/audio_stream');
  static const _screenshotEvents = EventChannel('bubob/screenshots_stream');

  StreamSubscription<dynamic>? _sub;
  StreamSubscription<dynamic>? _ssSub;

  bool get isSupported => Platform.isAndroid;

  Future<bool> ensurePermission() async {
    if (!isSupported) return false;
    try {
      final has = await _method.invokeMethod<bool>('hasPermission') ?? false;
      if (has) return true;
      return await _method.invokeMethod<bool>('requestPermission') ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> startStreaming({
    required void Function(PhoneMicChunk chunk) onChunk,
    int sampleRate = 16000,
  }) async {
    if (!isSupported) return false;
    final ok = await ensurePermission();
    if (!ok) return false;

    await stopStreaming();
    _sub = _events.receiveBroadcastStream().listen(
      (event) {
        if (event is Map) {
          final pcm = (event['pcmBase64'] as String?) ?? '';
          final level = (event['level'] as num?)?.toDouble() ?? 0.0;
          if (pcm.isNotEmpty) {
            onChunk(PhoneMicChunk(pcmBase64: pcm, level: level.clamp(0.0, 1.0)));
          }
        }
      },
      onError: (_) {},
    );

    final started = await _method.invokeMethod<bool>('startStream', {'sampleRate': sampleRate}) ?? false;
    if (!started) {
      await _sub?.cancel();
      _sub = null;
    }
    return started;
  }

  Future<void> stopStreaming() async {
    await _sub?.cancel();
    _sub = null;
    if (!isSupported) return;
    try {
      await _method.invokeMethod('stopStream');
    } catch (_) {}
  }

  Future<String> recognizeSpeechOnce({String locale = 'id-ID'}) async {
    if (!isSupported) {
      throw Exception('Speech recognition requires Android');
    }
    final ok = await ensurePermission();
    if (!ok) {
      throw Exception('Microphone permission denied');
    }
    final text = await _method.invokeMethod<String>('startSpeechToText', {'locale': locale});
    return (text ?? '').trim();
  }

  Future<void> stopSpeechToText() async {
    if (!isSupported) return;
    try {
      await _method.invokeMethod('stopSpeechToText');
    } catch (_) {}
  }

  Future<bool> startMeetingRecording({
    required void Function(double level) onLevel,
    int sampleRate = 16000,
  }) async {
    if (!isSupported) return false;
    final ok = await ensurePermission();
    if (!ok) return false;

    await stopStreaming();
    _sub = _events.receiveBroadcastStream().listen(
      (event) {
        if (event is Map && event['kind'] == 'meeting_level') {
          final level = (event['level'] as num?)?.toDouble() ?? 0.0;
          onLevel(level.clamp(0.0, 1.0));
        }
      },
      onError: (_) {},
    );

    final started = await _method.invokeMethod<bool>('startMeetingRecord', {'sampleRate': sampleRate}) ?? false;
    if (!started) {
      await _sub?.cancel();
      _sub = null;
    }
    return started;
  }

  Future<({String path, int durationSec, int bytes})> stopMeetingRecording() async {
    await _sub?.cancel();
    _sub = null;
    if (!isSupported) return (path: '', durationSec: 0, bytes: 0);
    final raw = await _method.invokeMethod<Map<dynamic, dynamic>>('stopMeetingRecord');
    final map = raw ?? const {};
    return (
      path: (map['path'] as String?) ?? '',
      durationSec: (map['durationSec'] as num?)?.toInt() ?? 0,
      bytes: (map['bytes'] as num?)?.toInt() ?? 0,
    );
  }

  Future<bool> openExternalApp({required String packageName, required String fallbackUrl}) async {
    if (!isSupported) return false;
    try {
      return await _method.invokeMethod<bool>('openExternalApp', {
            'packageName': packageName,
            'fallbackUrl': fallbackUrl,
          }) ??
          false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> ensureImagesPermission() async {
    if (!isSupported) return false;
    try {
      final has = await _method.invokeMethod<bool>('hasImagesPermission') ?? false;
      if (has) return true;
      return await _method.invokeMethod<bool>('requestImagesPermission') ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> startScreenshotWatcher({
    required void Function(String path, String name, String mimeType) onNewScreenshot,
  }) async {
    if (!isSupported) return false;
    final ok = await ensureImagesPermission();
    if (!ok) return false;

    await stopScreenshotWatcher();
    _ssSub = _screenshotEvents.receiveBroadcastStream().listen(
      (event) {
        if (event is Map) {
          final p = (event['path'] as String?) ?? '';
          final n = (event['name'] as String?) ?? 'phone_ss.png';
          final m = (event['mimeType'] as String?) ?? 'image/png';
          if (p.isNotEmpty) onNewScreenshot(p, n, m);
        }
      },
      onError: (_) {},
    );

    final started = await _method.invokeMethod<bool>('startScreenshotWatcher') ?? false;
    if (!started) {
      await _ssSub?.cancel();
      _ssSub = null;
    }
    return started;
  }

  Future<void> stopScreenshotWatcher() async {
    await _ssSub?.cancel();
    _ssSub = null;
    if (!isSupported) return;
    try {
      await _method.invokeMethod('stopScreenshotWatcher');
    } catch (_) {}
  }

  Future<({String path, String name, String mimeType})?> getLatestPhoneScreenshot() async {
    if (!isSupported) return null;
    final ok = await ensureImagesPermission();
    if (!ok) return null;
    final raw = await _method.invokeMethod<Map<dynamic, dynamic>>('getLatestPhoneScreenshot');
    if (raw == null) return null;
    final p = (raw['path'] as String?) ?? '';
    if (p.isEmpty) return null;
    return (
      path: p,
      name: (raw['name'] as String?) ?? 'phone_ss.png',
      mimeType: (raw['mimeType'] as String?) ?? 'image/png',
    );
  }

  Future<bool> saveImageToGallery({
    required Uint8List bytes,
    required String name,
    String mimeType = 'image/png',
  }) async {
    if (!isSupported) return false;
    try {
      return await _method.invokeMethod<bool>('saveImageToGallery', {
            'bytes': bytes,
            'name': name,
            'mimeType': mimeType,
          }) ??
          false;
    } catch (_) {
      return false;
    }
  }
}
