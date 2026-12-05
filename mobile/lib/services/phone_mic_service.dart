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

  StreamSubscription<dynamic>? _sub;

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
}
