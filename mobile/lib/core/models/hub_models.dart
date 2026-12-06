import '../../app/theme_presets.dart';
import '../relay/relay_crypto.dart';

String buildBubobHttpBase(String rawHost, int port) {
  final h = rawHost.trim().replaceAll(RegExp(r'/+$'), '');
  if (h.startsWith('https://') || h.startsWith('http://')) {
    return h;
  }
  return 'http://$h:$port';
}

String buildBubobWsUrl(String rawHost, int port, String token) {
  final base = buildBubobHttpBase(rawHost, port);
  final wsBase = base.startsWith('https://')
      ? 'wss://${base.substring(8)}'
      : base.startsWith('http://')
          ? 'ws://${base.substring(7)}'
          : 'ws://$base';
  return '$wsBase/ws?token=$token';
}

class PcProfile {
  final String host;
  final int port;
  final String token;
  final String pcName;
  final List<String> fallbackHosts;

  /// Internet relay ("Connect from anywhere") secrets from the pairing QR, if the PC offered them.
  final RelayConfig? relay;

  const PcProfile({
    required this.host,
    required this.port,
    required this.token,
    required this.pcName,
    this.fallbackHosts = const [],
    this.relay,
  });

  String get httpBase => buildBubobHttpBase(host, port);
  String get wsUrl => buildBubobWsUrl(host, port, token);

  /// Deduplicated list of primary + fallback addresses (e.g. Wi-Fi LAN + Tailscale 100.x + HTTPS tunnel).
  List<String> get allCandidateHosts {
    final seen = <String>{};
    final out = <String>[];
    for (final raw in [host, ...fallbackHosts]) {
      final clean = raw.trim().replaceAll(RegExp(r'/+$'), '');
      if (clean.isEmpty) continue;
      if (seen.add(clean.toLowerCase())) out.add(clean);
    }
    return out;
  }

  PcProfile copyWith({
    String? host,
    int? port,
    String? token,
    String? pcName,
    List<String>? fallbackHosts,
    RelayConfig? relay,
  }) =>
      PcProfile(
        host: host ?? this.host,
        port: port ?? this.port,
        token: token ?? this.token,
        pcName: pcName ?? this.pcName,
        fallbackHosts: fallbackHosts ?? this.fallbackHosts,
        relay: relay ?? this.relay,
      );

  Map<String, dynamic> toJson() => {
        'host': host,
        'port': port,
        'token': token,
        'pcName': pcName,
        'fallbackHosts': fallbackHosts,
        'relay': relay?.toJson(),
      };

  factory PcProfile.fromJson(Map<String, dynamic> json) => PcProfile(
        host: (json['host'] ?? '') as String,
        port: (json['port'] as num?)?.toInt() ?? 47821,
        token: (json['token'] ?? '') as String,
        pcName: (json['pcName'] ?? 'Windows PC') as String,
        fallbackHosts: ((json['fallbackHosts'] as List?) ?? []).map((e) => e.toString()).toList(),
        relay: RelayConfig.tryParse(json['relay']),
      );
}

class TelemetryData {
  final double cpuPercent;
  final double ramPercent;
  final double ramUsedGb;
  final double ramTotalGb;
  final double diskPercent;
  final double diskUsedGb;
  final double diskTotalGb;
  final bool hasBattery;
  final int batteryPercent;
  final bool isCharging;
  final double netDownKbps;
  final double netUpKbps;
  final String hostname;

  const TelemetryData({
    this.cpuPercent = 0,
    this.ramPercent = 0,
    this.ramUsedGb = 0,
    this.ramTotalGb = 0,
    this.diskPercent = 0,
    this.diskUsedGb = 0,
    this.diskTotalGb = 0,
    this.hasBattery = false,
    this.batteryPercent = 100,
    this.isCharging = true,
    this.netDownKbps = 0,
    this.netUpKbps = 0,
    this.hostname = 'PC',
  });

  factory TelemetryData.fromJson(Map<String, dynamic> j) => TelemetryData(
        cpuPercent: (j['cpuPercent'] as num?)?.toDouble() ?? 0,
        ramPercent: (j['ramPercent'] as num?)?.toDouble() ?? 0,
        ramUsedGb: (j['ramUsedGb'] as num?)?.toDouble() ?? 0,
        ramTotalGb: (j['ramTotalGb'] as num?)?.toDouble() ?? 0,
        diskPercent: (j['diskPercent'] as num?)?.toDouble() ?? 0,
        diskUsedGb: (j['diskUsedGb'] as num?)?.toDouble() ?? 0,
        diskTotalGb: (j['diskTotalGb'] as num?)?.toDouble() ?? 0,
        hasBattery: (j['hasBattery'] as bool?) ?? false,
        batteryPercent: (j['batteryPercent'] as num?)?.toInt() ?? 100,
        isCharging: (j['isCharging'] as bool?) ?? true,
        netDownKbps: (j['netDownKbps'] as num?)?.toDouble() ?? 0,
        netUpKbps: (j['netUpKbps'] as num?)?.toDouble() ?? 0,
        hostname: (j['hostname'] as String?) ?? 'PC',
      );
}

class CodingStats {
  final bool isCodingNow;
  final bool isIdle;
  final String? activeApp;
  final String? activeProject;
  final int todaySeconds;
  final int weekSeconds;
  final int streakDays;

  const CodingStats({
    this.isCodingNow = false,
    this.isIdle = false,
    this.activeApp,
    this.activeProject,
    this.todaySeconds = 0,
    this.weekSeconds = 0,
    this.streakDays = 0,
  });

  factory CodingStats.fromJson(Map<String, dynamic> j) => CodingStats(
        isCodingNow: (j['isCodingNow'] as bool?) ?? false,
        isIdle: (j['isIdle'] as bool?) ?? false,
        activeApp: j['activeApp'] as String?,
        activeProject: j['activeProject'] as String?,
        todaySeconds: (j['todaySeconds'] as num?)?.toInt() ?? 0,
        weekSeconds: (j['weekSeconds'] as num?)?.toInt() ?? 0,
        streakDays: (j['streakDays'] as num?)?.toInt() ?? 0,
      );
}

class AiSourceSummary {
  final String source;
  final String label;
  final int todayTokens;
  final double todayCostUsd;
  final bool estimated;

  const AiSourceSummary({
    required this.source,
    required this.label,
    required this.todayTokens,
    required this.todayCostUsd,
    required this.estimated,
  });

  factory AiSourceSummary.fromJson(Map<String, dynamic> j) => AiSourceSummary(
        source: (j['source'] as String?) ?? '',
        label: (j['label'] as String?) ?? '',
        todayTokens: (j['todayTokens'] as num?)?.toInt() ?? 0,
        todayCostUsd: (j['todayCostUsd'] as num?)?.toDouble() ?? 0,
        estimated: (j['estimated'] as bool?) ?? false,
      );
}

class AntigravityQuotaState {
  final int windowHours;
  final int limitTokens;
  final int usedWindowTokens;
  final int remainingTokens;
  final int remainingPercent;
  final int? resetAt;
  final int sessionsInWindow;
  final bool calibrated;

  const AntigravityQuotaState({
    this.windowHours = 5,
    this.limitTokens = 2000000,
    this.usedWindowTokens = 0,
    this.remainingTokens = 2000000,
    this.remainingPercent = 100,
    this.resetAt,
    this.sessionsInWindow = 0,
    this.calibrated = false,
  });

  factory AntigravityQuotaState.fromJson(Map<String, dynamic> j) => AntigravityQuotaState(
        windowHours: (j['windowHours'] as num?)?.toInt() ?? 5,
        limitTokens: (j['limitTokens'] as num?)?.toInt() ?? 2000000,
        usedWindowTokens: (j['usedWindowTokens'] as num?)?.toInt() ?? 0,
        remainingTokens: (j['remainingTokens'] as num?)?.toInt() ?? 2000000,
        remainingPercent: (j['remainingPercent'] as num?)?.toInt() ?? 100,
        resetAt: (j['resetAt'] as num?)?.toInt(),
        sessionsInWindow: (j['sessionsInWindow'] as num?)?.toInt() ?? 0,
        calibrated: (j['calibrated'] as bool?) ?? false,
      );
}

class AiTokenStats {
  final int todayTokens;
  final double todayCostUsd;
  final int monthTokens;
  final double monthCostUsd;
  final List<AiSourceSummary> sources;
  final AntigravityQuotaState antigravityQuota;

  const AiTokenStats({
    this.todayTokens = 0,
    this.todayCostUsd = 0,
    this.monthTokens = 0,
    this.monthCostUsd = 0,
    this.sources = const [],
    this.antigravityQuota = const AntigravityQuotaState(),
  });

  factory AiTokenStats.fromJson(Map<String, dynamic> j) => AiTokenStats(
        todayTokens: (j['todayTokens'] as num?)?.toInt() ?? 0,
        todayCostUsd: (j['todayCostUsd'] as num?)?.toDouble() ?? 0,
        monthTokens: (j['monthTokens'] as num?)?.toInt() ?? 0,
        monthCostUsd: (j['monthCostUsd'] as num?)?.toDouble() ?? 0,
        sources: ((j['sources'] as List?) ?? [])
            .map((e) => AiSourceSummary.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
        antigravityQuota: j['antigravityQuota'] is Map
            ? AntigravityQuotaState.fromJson(Map<String, dynamic>.from(j['antigravityQuota'] as Map))
            : const AntigravityQuotaState(),
      );
}

class MeetingActionItem {
  final String id;
  final String text;
  final bool done;
  final String? owner;

  const MeetingActionItem({
    required this.id,
    required this.text,
    required this.done,
    this.owner,
  });

  factory MeetingActionItem.fromJson(Map<String, dynamic> j) => MeetingActionItem(
        id: (j['id'] as String?) ?? '',
        text: (j['text'] as String?) ?? '',
        done: (j['done'] as bool?) ?? false,
        owner: j['owner'] as String?,
      );
}

class MeetingMemoryRef {
  final String title;
  final String fileName;
  final List<String> matchedTerms;

  const MeetingMemoryRef({
    required this.title,
    required this.fileName,
    this.matchedTerms = const [],
  });

  factory MeetingMemoryRef.fromJson(Map<String, dynamic> j) => MeetingMemoryRef(
        title: (j['title'] as String?) ?? '',
        fileName: (j['fileName'] as String?) ?? '',
        matchedTerms: ((j['matchedTerms'] as List?) ?? []).map((e) => e.toString()).toList(),
      );
}

class MemoryIndexStats {
  final int totalDocs;
  final List<String> recentTopics;

  const MemoryIndexStats({this.totalDocs = 0, this.recentTopics = const []});

  factory MemoryIndexStats.fromJson(Map<String, dynamic> j) => MemoryIndexStats(
        totalDocs: (j['totalDocs'] as num?)?.toInt() ?? 0,
        recentTopics: ((j['recentTopics'] as List?) ?? []).map((e) => e.toString()).toList(),
      );
}

class MeetingNote {
  final String id;
  final String title;
  final int createdAt;
  final int durationSec;
  final String source;
  final String status;
  final String transcript;
  final String summary;
  final List<String> keyPoints;
  final List<MeetingActionItem> actionPlan;
  final List<MeetingMemoryRef> matchedMemories;
  final String? error;

  const MeetingNote({
    required this.id,
    required this.title,
    required this.createdAt,
    required this.durationSec,
    required this.source,
    required this.status,
    required this.transcript,
    required this.summary,
    required this.keyPoints,
    required this.actionPlan,
    this.matchedMemories = const [],
    this.error,
  });

  factory MeetingNote.fromJson(Map<String, dynamic> j) => MeetingNote(
        id: (j['id'] as String?) ?? '',
        title: (j['title'] as String?) ?? 'Office Brief',
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
        durationSec: (j['durationSec'] as num?)?.toInt() ?? 0,
        source: (j['source'] as String?) ?? 'phone_audio',
        status: (j['status'] as String?) ?? 'ready',
        transcript: (j['transcript'] as String?) ?? '',
        summary: (j['summary'] as String?) ?? '',
        keyPoints: ((j['keyPoints'] as List?) ?? []).map((e) => e.toString()).toList(),
        actionPlan: ((j['actionPlan'] as List?) ?? [])
            .map((e) => MeetingActionItem.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
        matchedMemories: ((j['matchedMemories'] as List?) ?? [])
            .map((e) => MeetingMemoryRef.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
        error: j['error'] as String?,
      );
}

class PomodoroState {
  final String phase;
  final bool running;
  final int remainingSec;
  final int totalSec;
  final int completedFocusCycles;

  const PomodoroState({
    this.phase = 'focus',
    this.running = false,
    this.remainingSec = 1500,
    this.totalSec = 1500,
    this.completedFocusCycles = 0,
  });

  factory PomodoroState.fromJson(Map<String, dynamic> j) => PomodoroState(
        phase: (j['phase'] as String?) ?? 'focus',
        running: (j['running'] as bool?) ?? false,
        remainingSec: (j['remainingSec'] as num?)?.toInt() ?? 1500,
        totalSec: (j['totalSec'] as num?)?.toInt() ?? 1500,
        completedFocusCycles: (j['completedFocusCycles'] as num?)?.toInt() ?? 0,
      );
}

class AudioAppSession {
  final int pid;
  final String processName;
  final String displayName;
  final int volume;
  final bool muted;
  final bool active;

  const AudioAppSession({
    required this.pid,
    required this.processName,
    required this.displayName,
    required this.volume,
    required this.muted,
    required this.active,
  });

  factory AudioAppSession.fromJson(Map<String, dynamic> j) => AudioAppSession(
        pid: (j['pid'] as num?)?.toInt() ?? 0,
        processName: (j['processName'] as String?) ?? 'App',
        displayName: (j['displayName'] as String?) ?? 'App',
        volume: (j['volume'] as num?)?.toInt() ?? 100,
        muted: (j['muted'] as bool?) ?? false,
        active: (j['active'] as bool?) ?? false,
      );
}

class AudioState {
  final bool available;
  final int masterVolume;
  final bool masterMuted;
  final String deviceName;
  final List<AudioAppSession> apps;

  const AudioState({
    this.available = false,
    this.masterVolume = 50,
    this.masterMuted = false,
    this.deviceName = 'Speakers',
    this.apps = const [],
  });

  factory AudioState.fromJson(Map<String, dynamic> j) => AudioState(
        available: (j['available'] as bool?) ?? false,
        masterVolume: (j['masterVolume'] as num?)?.toInt() ?? 50,
        masterMuted: (j['masterMuted'] as bool?) ?? false,
        deviceName: (j['deviceName'] as String?) ?? 'Speakers',
        apps: ((j['apps'] as List?) ?? [])
            .map((e) => AudioAppSession.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
}

class BrightnessState {
  final bool supported;
  final int brightness;

  const BrightnessState({this.supported = false, this.brightness = 100});

  factory BrightnessState.fromJson(Map<String, dynamic> j) => BrightnessState(
        supported: (j['supported'] as bool?) ?? false,
        brightness: (j['brightness'] as num?)?.toInt() ?? 100,
      );
}

class MediaNowPlaying {
  final bool active;
  final bool isSpotify;
  final String sourceApp;
  final String title;
  final String artist;
  final String album;
  final String status;
  final int positionSec;
  final int durationSec;
  final String? thumbnailDataUrl;

  const MediaNowPlaying({
    this.active = false,
    this.isSpotify = false,
    this.sourceApp = '',
    this.title = '',
    this.artist = '',
    this.album = '',
    this.status = 'stopped',
    this.positionSec = 0,
    this.durationSec = 0,
    this.thumbnailDataUrl,
  });

  bool get isPlaying => active && status == 'playing';

  factory MediaNowPlaying.fromJson(Map<String, dynamic> j) => MediaNowPlaying(
        active: (j['active'] as bool?) ?? false,
        isSpotify: (j['isSpotify'] as bool?) ?? false,
        sourceApp: (j['sourceApp'] as String?) ?? '',
        title: (j['title'] as String?) ?? '',
        artist: (j['artist'] as String?) ?? '',
        album: (j['album'] as String?) ?? '',
        status: (j['status'] as String?) ?? 'stopped',
        positionSec: (j['positionSec'] as num?)?.toInt() ?? 0,
        durationSec: (j['durationSec'] as num?)?.toInt() ?? 0,
        thumbnailDataUrl: j['thumbnailDataUrl'] as String?,
      );
}

class SyncedScreenshotItem {
  final String id;
  final String name;
  final String source; // 'pc' | 'phone'
  final int sizeBytes;
  final String thumbnailDataUrl;
  final int createdAt;

  const SyncedScreenshotItem({
    required this.id,
    required this.name,
    required this.source,
    required this.sizeBytes,
    required this.thumbnailDataUrl,
    required this.createdAt,
  });

  factory SyncedScreenshotItem.fromJson(Map<String, dynamic> j) => SyncedScreenshotItem(
        id: (j['id'] as String?) ?? '',
        name: (j['name'] as String?) ?? 'screenshot.png',
        source: (j['source'] as String?) ?? 'pc',
        sizeBytes: (j['sizeBytes'] as num?)?.toInt() ?? 0,
        thumbnailDataUrl: (j['thumbnailDataUrl'] as String?) ?? '',
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      );
}

class TransferFileItem {
  final String id;
  final String name;
  final int sizeBytes;
  final String mimeType;
  final String direction; // 'pc_to_phone' | 'phone_to_pc'
  final int createdAt;

  const TransferFileItem({
    required this.id,
    required this.name,
    required this.sizeBytes,
    required this.mimeType,
    required this.direction,
    required this.createdAt,
  });

  factory TransferFileItem.fromJson(Map<String, dynamic> j) => TransferFileItem(
        id: (j['id'] as String?) ?? '',
        name: (j['name'] as String?) ?? 'file',
        sizeBytes: (j['sizeBytes'] as num?)?.toInt() ?? 0,
        mimeType: (j['mimeType'] as String?) ?? 'application/octet-stream',
        direction: (j['direction'] as String?) ?? 'pc_to_phone',
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      );
}

class ProcessInfo {
  final int pid;
  final String name;
  final double memMb;

  const ProcessInfo({required this.pid, required this.name, required this.memMb});

  factory ProcessInfo.fromJson(Map<String, dynamic> j) => ProcessInfo(
        pid: (j['pid'] as num?)?.toInt() ?? 0,
        name: (j['name'] as String?) ?? '',
        memMb: (j['memMb'] as num?)?.toDouble() ?? 0,
      );
}

class FsBookmark {
  final String label;
  final String path;
  final String kind;

  const FsBookmark({required this.label, required this.path, required this.kind});

  factory FsBookmark.fromJson(Map<String, dynamic> j) => FsBookmark(
        label: (j['label'] as String?) ?? '',
        path: (j['path'] as String?) ?? '',
        kind: (j['kind'] as String?) ?? 'folder',
      );
}

class FsEntry {
  final String name;
  final String path;
  final bool isDir;
  final int sizeBytes;
  final int mtimeMs;
  final String ext;

  const FsEntry({
    required this.name,
    required this.path,
    required this.isDir,
    required this.sizeBytes,
    required this.mtimeMs,
    required this.ext,
  });

  factory FsEntry.fromJson(Map<String, dynamic> j) => FsEntry(
        name: (j['name'] as String?) ?? '',
        path: (j['path'] as String?) ?? '',
        isDir: (j['isDir'] as bool?) ?? false,
        sizeBytes: (j['sizeBytes'] as num?)?.toInt() ?? 0,
        mtimeMs: (j['mtimeMs'] as num?)?.toInt() ?? 0,
        ext: (j['ext'] as String?) ?? '',
      );
}

class FsListing {
  final String currentPath;
  final String? parentPath;
  final List<FsEntry> entries;

  const FsListing({
    required this.currentPath,
    required this.parentPath,
    required this.entries,
  });

  factory FsListing.fromJson(Map<String, dynamic> j) => FsListing(
        currentPath: (j['currentPath'] as String?) ?? '',
        parentPath: j['parentPath'] as String?,
        entries: ((j['entries'] as List?) ?? [])
            .map((e) => FsEntry.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
}

class MonevReportPreview {
  final String uraian;
  final String pembelajaran;
  final String kendala;

  const MonevReportPreview({
    this.uraian = '',
    this.pembelajaran = '',
    this.kendala = '',
  });

  factory MonevReportPreview.fromJson(Map<String, dynamic> j) => MonevReportPreview(
        uraian: (j['uraian'] as String?) ?? '',
        pembelajaran: (j['pembelajaran'] as String?) ?? '',
        kendala: (j['kendala'] as String?) ?? '',
      );
}

class MonevBridgeState {
  final bool connected;
  final String todayDate;
  final bool submittedToday;
  final String? lastSubmittedDate;
  final bool reminderEnabled;
  final String todayReminderTime;
  final bool autoFallbackEnabled;
  final String autoFallbackTime;
  final bool autoFallbackAutoSubmit;
  final MonevReportPreview? lastReport;

  const MonevBridgeState({
    this.connected = false,
    this.todayDate = '',
    this.submittedToday = false,
    this.lastSubmittedDate,
    this.reminderEnabled = true,
    this.todayReminderTime = '17:00',
    this.autoFallbackEnabled = true,
    this.autoFallbackTime = '17:30',
    this.autoFallbackAutoSubmit = true,
    this.lastReport,
  });

  factory MonevBridgeState.fromJson(Map<String, dynamic> j) => MonevBridgeState(
        connected: (j['connected'] as bool?) ?? false,
        todayDate: (j['todayDate'] as String?) ?? '',
        submittedToday: (j['submittedToday'] as bool?) ?? false,
        lastSubmittedDate: j['lastSubmittedDate'] as String?,
        reminderEnabled: (j['reminderEnabled'] as bool?) ?? true,
        todayReminderTime: (j['todayReminderTime'] as String?) ?? '17:00',
        autoFallbackEnabled: (j['autoFallbackEnabled'] as bool?) ?? true,
        autoFallbackTime: (j['autoFallbackTime'] as String?) ?? '17:30',
        autoFallbackAutoSubmit: (j['autoFallbackAutoSubmit'] as bool?) ?? true,
        lastReport: j['lastReport'] is Map
            ? MonevReportPreview.fromJson(Map<String, dynamic>.from(j['lastReport'] as Map))
            : null,
      );
}

class ShutdownTimerState {
  final bool active;
  final String? action;
  final int remainingSec;

  const ShutdownTimerState({this.active = false, this.action, this.remainingSec = 0});

  factory ShutdownTimerState.fromJson(Map<String, dynamic> j) => ShutdownTimerState(
        active: (j['active'] as bool?) ?? false,
        action: j['action'] as String?,
        remainingSec: (j['remainingSec'] as num?)?.toInt() ?? 0,
      );
}

class QuickShortcut {
  final String id;
  final String name;
  final String icon;
  final String kind;
  final String target;

  const QuickShortcut({
    required this.id,
    required this.name,
    required this.icon,
    required this.kind,
    required this.target,
  });

  factory QuickShortcut.fromJson(Map<String, dynamic> j) => QuickShortcut(
        id: (j['id'] as String?) ?? '',
        name: (j['name'] as String?) ?? '',
        icon: (j['icon'] as String?) ?? 'terminal',
        kind: (j['kind'] as String?) ?? 'command',
        target: (j['target'] as String?) ?? '',
      );
}

class LiveAgentSession {
  final String id;
  final String agent;
  final String label;
  final String project;
  final String status;
  final String latestSummary;

  const LiveAgentSession({
    required this.id,
    required this.agent,
    required this.label,
    required this.project,
    required this.status,
    required this.latestSummary,
  });

  factory LiveAgentSession.fromJson(Map<String, dynamic> j) => LiveAgentSession(
        id: (j['id'] as String?) ?? '',
        agent: (j['agent'] as String?) ?? '',
        label: (j['label'] as String?) ?? 'Agent',
        project: (j['project'] as String?) ?? '',
        status: (j['status'] as String?) ?? 'idle',
        latestSummary: (j['latestSummary'] as String?) ?? '',
      );
}

class PendingApprovalItem {
  final String id;
  final String agent;
  final String toolName;
  final String title;
  final String detail;

  const PendingApprovalItem({
    required this.id,
    required this.agent,
    required this.toolName,
    required this.title,
    required this.detail,
  });

  factory PendingApprovalItem.fromJson(Map<String, dynamic> j) => PendingApprovalItem(
        id: (j['id'] as String?) ?? '',
        agent: (j['agent'] as String?) ?? 'claude_code',
        toolName: (j['toolName'] as String?) ?? 'Tool',
        title: (j['title'] as String?) ?? 'Permission request',
        detail: (j['detail'] as String?) ?? '',
      );
}

/// Lenient number parser: accepts num, numeric strings, or ISO dates (epoch ms).
int _parseEpochOrInt(dynamic v) {
  if (v is num) return v.toInt();
  if (v is String) {
    final asInt = int.tryParse(v);
    if (asInt != null) return asInt;
    final asDate = DateTime.tryParse(v);
    if (asDate != null) return asDate.millisecondsSinceEpoch;
  }
  return 0;
}

double? _parseDoubleOrNull(dynamic v) {
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v);
  return null;
}

String _parseString(dynamic v, [String fallback = '']) {
  if (v == null) return fallback;
  if (v is String) return v;
  return v.toString();
}

List<Map<String, dynamic>> _parseMapList(dynamic v) {
  if (v is! List) return const [];
  return v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}

/// One line of a live AI agent session tail (shared by `agentFeed` and `agentRuns`).
class AgentLine {
  final String id;

  /// 'prompt' | 'text' | 'tool' | 'result' | 'error' | 'status'
  final String kind;
  final String text;
  final int at;

  const AgentLine({
    required this.id,
    required this.kind,
    required this.text,
    this.at = 0,
  });

  factory AgentLine.fromJson(Map<String, dynamic> j) => AgentLine(
        id: _parseString(j['id']),
        kind: _parseString(j['kind'], 'text'),
        text: _parseString(j['text']),
        at: _parseEpochOrInt(j['at']),
      );
}

class VibecodeStep {
  final String title;
  final String status; // 'done' | 'in_progress' | 'pending' | 'failed' | 'skipped'

  const VibecodeStep({required this.title, required this.status});

  factory VibecodeStep.fromJson(Map<String, dynamic> j) => VibecodeStep(
        title: _parseString(j['title']),
        status: _parseString(j['status'], 'pending'),
      );
}

class VibecodeDiffLine {
  final String kind; // 'add' | 'del' | 'ctx'
  final String text;

  const VibecodeDiffLine({required this.kind, required this.text});

  factory VibecodeDiffLine.fromJson(Map<String, dynamic> j) => VibecodeDiffLine(
        kind: _parseString(j['kind'], 'ctx'),
        text: _parseString(j['text']),
      );
}

class VibecodeDiff {
  final String fileName;
  final int added;
  final int removed;
  final List<VibecodeDiffLine> lines;

  const VibecodeDiff({
    required this.fileName,
    this.added = 0,
    this.removed = 0,
    this.lines = const [],
  });

  factory VibecodeDiff.fromJson(Map<String, dynamic> j) => VibecodeDiff(
        fileName: _parseString(j['fileName']),
        added: _parseEpochOrInt(j['added']),
        removed: _parseEpochOrInt(j['removed']),
        lines: _parseMapList(j['lines']).map(VibecodeDiffLine.fromJson).toList(),
      );
}

class VibecodeCommand {
  final String summary;
  final String command;
  final String outputTail;
  final String status; // 'running' | 'done' | 'failed'

  const VibecodeCommand({
    required this.summary,
    this.command = '',
    this.outputTail = '',
    this.status = 'done',
  });

  factory VibecodeCommand.fromJson(Map<String, dynamic> j) => VibecodeCommand(
        summary: _parseString(j['summary']),
        command: _parseString(j['command']),
        outputTail: _parseString(j['outputTail']),
        status: _parseString(j['status'], 'done'),
      );
}

class VibecodeProgress {
  final String agent;
  final String ideLabel;
  final String project;
  final String status;
  final String focus;
  final int workedSec;
  final List<VibecodeStep> steps;
  final VibecodeDiff? latestDiff;
  final int changedFilesCount;
  final int totalAdded;
  final int totalRemoved;
  final VibecodeCommand? latestCommand;
  final String latestReply;

  const VibecodeProgress({
    required this.agent,
    required this.ideLabel,
    required this.project,
    required this.status,
    required this.focus,
    this.workedSec = 0,
    this.steps = const [],
    this.latestDiff,
    this.changedFilesCount = 0,
    this.totalAdded = 0,
    this.totalRemoved = 0,
    this.latestCommand,
    this.latestReply = '',
  });

  factory VibecodeProgress.fromJson(Map<String, dynamic> j) => VibecodeProgress(
        agent: _parseString(j['agent']),
        ideLabel: _parseString(j['ideLabel'], 'Antigravity'),
        project: _parseString(j['project']),
        status: _parseString(j['status'], 'idle'),
        focus: _parseString(j['focus']),
        workedSec: _parseEpochOrInt(j['workedSec']),
        steps: _parseMapList(j['steps']).map(VibecodeStep.fromJson).toList(),
        latestDiff: j['latestDiff'] is Map
            ? VibecodeDiff.fromJson(Map<String, dynamic>.from(j['latestDiff'] as Map))
            : null,
        changedFilesCount: _parseEpochOrInt(j['changedFilesCount']),
        totalAdded: _parseEpochOrInt(j['totalAdded']),
        totalRemoved: _parseEpochOrInt(j['totalRemoved']),
        latestCommand: j['latestCommand'] is Map
            ? VibecodeCommand.fromJson(Map<String, dynamic>.from(j['latestCommand'] as Map))
            : null,
        latestReply: _parseString(j['latestReply']),
      );
}

/// Tail of the live AI agent session on the PC.
class AgentFeed {
  final String label;
  final String? sessionId;
  final List<AgentLine> lines;
  final VibecodeProgress? vibecode;

  const AgentFeed({this.label = '', this.sessionId, this.lines = const [], this.vibecode});

  bool get isEmpty => lines.isEmpty && vibecode == null;

  factory AgentFeed.fromJson(Map<String, dynamic> j) => AgentFeed(
        label: _parseString(j['label']),
        sessionId: j['sessionId'] == null ? null : _parseString(j['sessionId']),
        lines: _parseMapList(j['lines']).map(AgentLine.fromJson).toList(),
        vibecode: j['vibecode'] is Map
            ? VibecodeProgress.fromJson(Map<String, dynamic>.from(j['vibecode'] as Map))
            : null,
      );
}

/// A prompt the phone (or PC) started through a CLI agent on the PC.
class AgentRun {
  final String id;

  /// 'claude_code' | 'codex' | 'gemini'
  final String cli;
  final String prompt;
  final String cwd;

  /// 'running' | 'done' | 'error' | 'stopped'
  final String status;
  final int startedAt;
  final int? endedAt;
  final double? costUsd;
  final List<AgentLine> lines;

  const AgentRun({
    required this.id,
    required this.cli,
    required this.prompt,
    this.cwd = '',
    this.status = 'running',
    this.startedAt = 0,
    this.endedAt,
    this.costUsd,
    this.lines = const [],
  });

  bool get isRunning => status == 'running';

  factory AgentRun.fromJson(Map<String, dynamic> j) => AgentRun(
        id: _parseString(j['id']),
        cli: _parseString(j['cli'], 'claude_code'),
        prompt: _parseString(j['prompt']),
        cwd: _parseString(j['cwd']),
        status: _parseString(j['status'], 'running'),
        startedAt: _parseEpochOrInt(j['startedAt']),
        endedAt: j['endedAt'] == null ? null : _parseEpochOrInt(j['endedAt']),
        costUsd: _parseDoubleOrNull(j['costUsd']),
        lines: _parseMapList(j['lines']).map(AgentLine.fromJson).toList(),
      );
}

/// Friendly name for an agent CLI id.
String agentCliLabel(String cli) {
  switch (cli) {
    case 'antigravity':
      return 'Antigravity';
    case 'claude_code':
      return 'Claude Code';
    case 'codex':
      return 'Codex';
    case 'gemini':
      return 'Gemini';
    default:
      return cli.isEmpty ? 'Agent' : cli;
  }
}

List<AgentRun> parseAgentRuns(dynamic v) => _parseMapList(v).map(AgentRun.fromJson).toList();

class AudioDeviceItem {
  final String id;
  final String name;
  final bool isDefault;
  final String flow;

  const AudioDeviceItem({
    required this.id,
    required this.name,
    required this.isDefault,
    required this.flow,
  });

  factory AudioDeviceItem.fromJson(Map<String, dynamic> j) => AudioDeviceItem(
        id: (j['id'] as String?) ?? '',
        name: (j['name'] as String?) ?? 'Device',
        isDefault: (j['isDefault'] as bool?) ?? false,
        flow: (j['flow'] as String?) ?? 'output',
      );
}

class WaveOutDevice {
  final int index;
  final String name;

  const WaveOutDevice({required this.index, required this.name});

  factory WaveOutDevice.fromJson(Map<String, dynamic> j) => WaveOutDevice(
        index: (j['index'] as num?)?.toInt() ?? -1,
        name: (j['name'] as String?) ?? 'System Default Output',
      );
}

class MicState {
  final bool available;
  final bool muted;
  final int volume;
  final String deviceName;
  final bool inUse;
  final List<String> activeApps;

  const MicState({
    this.available = false,
    this.muted = false,
    this.volume = 100,
    this.deviceName = 'Microphone',
    this.inUse = false,
    this.activeApps = const [],
  });

  factory MicState.fromJson(Map<String, dynamic> j) => MicState(
        available: (j['available'] as bool?) ?? false,
        muted: (j['muted'] as bool?) ?? false,
        volume: (j['volume'] as num?)?.toInt() ?? 100,
        deviceName: (j['deviceName'] as String?) ?? 'Microphone',
        inUse: (j['inUse'] as bool?) ?? false,
        activeApps: ((j['activeApps'] as List?) ?? []).map((e) => e.toString()).toList(),
      );
}

class SyncedLyricsState {
  final bool synced;
  final String activeLineText;
  final String nextLineText;

  const SyncedLyricsState({
    this.synced = false,
    this.activeLineText = '',
    this.nextLineText = '',
  });

  factory SyncedLyricsState.fromJson(Map<String, dynamic> j) => SyncedLyricsState(
        synced: (j['synced'] as bool?) ?? false,
        activeLineText: (j['activeLineText'] as String?) ?? '',
        nextLineText: (j['nextLineText'] as String?) ?? '',
      );
}

class ReminderItem {
  final String id;
  final String title;
  final int dueAt;
  final String repeat;
  final bool done;

  const ReminderItem({
    required this.id,
    required this.title,
    required this.dueAt,
    required this.repeat,
    required this.done,
  });

  factory ReminderItem.fromJson(Map<String, dynamic> j) => ReminderItem(
        id: (j['id'] as String?) ?? '',
        title: (j['title'] as String?) ?? '',
        dueAt: (j['dueAt'] as num?)?.toInt() ?? 0,
        repeat: (j['repeat'] as String?) ?? 'none',
        done: (j['done'] as bool?) ?? false,
      );
}

// ---------------------------------------------------------------------------
// PC timers, keep awake, prayer times, downloads, relay status, ports, actions
// ---------------------------------------------------------------------------

int? _parseEpochOrNull(dynamic v) {
  if (v == null) return null;
  final n = _parseEpochOrInt(v);
  return n == 0 && v is! num ? null : n;
}

bool _parseBool(dynamic v, [bool fallback = false]) {
  if (v is bool) return v;
  if (v is num) return v != 0;
  if (v is String) return v == 'true' || v == '1';
  return fallback;
}

/// A countdown timer running on the PC (shown in the notch too).
class PcTimer {
  final String id;
  final String label;
  final int durationSec;
  final int remainingSec;

  /// When the timer ends (ms epoch), or null while paused.
  final int? endsAt;
  final bool paused;

  const PcTimer({
    required this.id,
    this.label = '',
    this.durationSec = 0,
    this.remainingSec = 0,
    this.endsAt,
    this.paused = false,
  });

  /// Seconds left at [now]: counts down locally from [endsAt] between PC updates.
  int remainingAt(DateTime now) {
    final end = endsAt;
    if (paused || end == null) return remainingSec < 0 ? 0 : remainingSec;
    final left = ((end - now.millisecondsSinceEpoch) / 1000).ceil();
    return left < 0 ? 0 : left;
  }

  /// 0..1 of the time already spent.
  double progressAt(DateTime now) {
    if (durationSec <= 0) return 0;
    return (1 - remainingAt(now) / durationSec).clamp(0.0, 1.0);
  }

  PcTimer copyWith({bool? paused, int? remainingSec, Object? endsAt = _unset}) => PcTimer(
        id: id,
        label: label,
        durationSec: durationSec,
        remainingSec: remainingSec ?? this.remainingSec,
        endsAt: identical(endsAt, _unset) ? this.endsAt : endsAt as int?,
        paused: paused ?? this.paused,
      );

  factory PcTimer.fromJson(Map<String, dynamic> j) => PcTimer(
        id: _parseString(j['id']),
        label: _parseString(j['label']),
        durationSec: _parseEpochOrInt(j['durationSec']),
        remainingSec: _parseEpochOrInt(j['remainingSec']),
        endsAt: _parseEpochOrNull(j['endsAt']),
        paused: _parseBool(j['paused']),
      );
}

List<PcTimer> parsePcTimers(dynamic v) {
  final list = v is Map ? v['timers'] : v;
  return _parseMapList(list).map(PcTimer.fromJson).where((t) => t.id.isNotEmpty).toList();
}

/// Prayer ids in day order, as sent by the desktop.
const prayerOrder = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

/// Indonesian names used across Bubob.
String prayerLabel(String name) {
  switch (name) {
    case 'fajr':
      return 'Subuh';
    case 'sunrise':
      return 'Terbit';
    case 'dhuhr':
      return 'Dzuhur';
    case 'asr':
      return 'Ashar';
    case 'maghrib':
      return 'Maghrib';
    case 'isha':
      return 'Isya';
    default:
      return name.isEmpty ? 'Prayer' : name;
  }
}

class PrayerNext {
  final String name;
  final int at;

  const PrayerNext({required this.name, required this.at});
}

/// Today's prayer times, computed offline on the PC for the weather city.
class PrayerTimesState {
  final String label;
  final String date;

  /// prayer id -> ms epoch
  final Map<String, int> times;
  final PrayerNext? next;

  const PrayerTimesState({this.label = '', this.date = '', this.times = const {}, this.next});

  static PrayerTimesState? tryParse(dynamic v) {
    if (v is! Map) return null;
    final j = Map<String, dynamic>.from(v);
    final rawTimes = j['times'] is Map ? Map<String, dynamic>.from(j['times'] as Map) : const <String, dynamic>{};
    final times = <String, int>{};
    for (final id in prayerOrder) {
      final at = _parseEpochOrInt(rawTimes[id]);
      if (at > 0) times[id] = at;
    }
    PrayerNext? next;
    if (j['next'] is Map) {
      final n = Map<String, dynamic>.from(j['next'] as Map);
      final at = _parseEpochOrInt(n['at']);
      final name = _parseString(n['name']);
      if (at > 0 && name.isNotEmpty) next = PrayerNext(name: name, at: at);
    }
    if (times.isEmpty && next == null) return null;
    return PrayerTimesState(label: _parseString(j['label']), date: _parseString(j['date']), times: times, next: next);
  }
}

/// A file the PC's browser is downloading right now.
class PcDownloadItem {
  final String name;
  final int sizeBytes;
  final int updatedAt;

  const PcDownloadItem({required this.name, this.sizeBytes = 0, this.updatedAt = 0});

  factory PcDownloadItem.fromJson(Map<String, dynamic> j) => PcDownloadItem(
        name: _parseString(j['name'], 'Download'),
        sizeBytes: _parseEpochOrInt(j['sizeBytes']),
        updatedAt: _parseEpochOrInt(j['updatedAt']),
      );
}

List<PcDownloadItem> parsePcDownloads(dynamic v) {
  final list = v is Map ? v['downloads'] : v;
  return _parseMapList(list).map(PcDownloadItem.fromJson).toList();
}

/// "Connect from anywhere" state as the PC sees it.
class RelayStatusInfo {
  final bool configured;

  /// 'off' | 'connecting' | 'live'
  final String state;
  final bool phoneActive;
  final int? lastPhoneAt;
  final String? error;

  const RelayStatusInfo({
    this.configured = false,
    this.state = 'off',
    this.phoneActive = false,
    this.lastPhoneAt,
    this.error,
  });

  bool get isLive => state == 'live';

  factory RelayStatusInfo.fromJson(Map<String, dynamic> j) => RelayStatusInfo(
        configured: _parseBool(j['configured']),
        state: _parseString(j['state'], 'off'),
        phoneActive: _parseBool(j['phoneActive']),
        lastPhoneAt: _parseEpochOrNull(j['lastPhoneAt']),
        error: j['error'] == null ? null : _parseString(j['error']),
      );
}

/// A listening network port on the PC (PC tools).
class PortInfo {
  final int port;
  final int pid;
  final String process;
  final String address;
  final String protocol;

  const PortInfo({
    required this.port,
    required this.pid,
    this.process = '',
    this.address = '',
    this.protocol = 'tcp',
  });

  factory PortInfo.fromJson(Map<String, dynamic> j) => PortInfo(
        port: _parseEpochOrInt(j['port']),
        pid: _parseEpochOrInt(j['pid']),
        process: _parseString(j['process']),
        address: _parseString(j['address']),
        protocol: _parseString(j['protocol'], 'tcp'),
      );
}

List<PortInfo> parsePorts(dynamic v) {
  final list = v is Map ? v['ports'] : v;
  final out = _parseMapList(list).map(PortInfo.fromJson).where((p) => p.port > 0).toList();
  out.sort((a, b) => a.port.compareTo(b.port));
  return out;
}

/// A one-tap PC action from the PC's command palette.
class CommandAction {
  final String id;
  final String title;
  final String group;
  final String? hint;

  const CommandAction({required this.id, required this.title, this.group = '', this.hint});

  factory CommandAction.fromJson(Map<String, dynamic> j) {
    final hint = j['hint'];
    return CommandAction(
      id: _parseString(j['id']),
      title: _parseString(j['title']),
      group: _parseString(j['group']),
      hint: hint is String && hint.trim().isNotEmpty ? hint.trim() : null,
    );
  }
}

List<CommandAction> parseCommandActions(dynamic v) {
  final list = v is Map ? v['actions'] : v;
  return _parseMapList(list).map(CommandAction.fromJson).where((a) => a.id.isNotEmpty && a.title.isNotEmpty).toList();
}

const Object _unset = Object();

/// The PC's look (`snapshot.appearance`). The phone only needs [theme] and
/// [glassStrength]; the rest is kept for completeness. Unknown theme ids
/// become Obsidian, unknown glass strengths Medium.
class PcAppearance {
  final String accent;
  final String eyeStyle;
  final String eyeColor;
  final double notchScale;
  final String personality;
  final String standbyClock;
  final bool standbyPixelShift;
  final bool standbyNightDim;
  final String theme;
  final String glassStrength;

  const PcAppearance({
    this.accent = '',
    this.eyeStyle = '',
    this.eyeColor = '',
    this.notchScale = 1,
    this.personality = '',
    this.standbyClock = '',
    this.standbyPixelShift = false,
    this.standbyNightDim = false,
    this.theme = defaultThemeId,
    this.glassStrength = 'medium',
  });

  static PcAppearance? tryParse(dynamic v) {
    if (v is! Map) return null;
    final j = Map<String, dynamic>.from(v);
    return PcAppearance(
      accent: _parseString(j['accent']),
      eyeStyle: _parseString(j['eyeStyle']),
      eyeColor: _parseString(j['eyeColor']),
      notchScale: _parseDoubleOrNull(j['notchScale']) ?? 1,
      personality: _parseString(j['personality']),
      standbyClock: _parseString(j['standbyClock']),
      standbyPixelShift: _parseBool(j['standbyPixelShift']),
      standbyNightDim: _parseBool(j['standbyNightDim']),
      theme: themePresetById(j['theme'] is String ? j['theme'] as String : null).id,
      glassStrength: GlassStrength.byId(j['glassStrength'] is String ? j['glassStrength'] as String : null).id,
    );
  }
}

class HubSnapshot {
  final String pcName;
  final String appName;
  final String? customLogoUrl;
  final TelemetryData telemetry;
  final List<ProcessInfo> topProcesses;
  final CodingStats coding;
  final AiTokenStats ai;
  final List<LiveAgentSession> agents;
  final List<PendingApprovalItem> pendingApprovals;
  final PomodoroState pomodoro;
  final AudioState audio;
  final List<AudioDeviceItem> audioOutputs;
  final List<WaveOutDevice> waveOutDevices;
  final MicState mic;
  final BrightnessState brightness;
  final MediaNowPlaying media;
  final SyncedLyricsState lyrics;
  final List<TransferFileItem> files;
  final List<SyncedScreenshotItem> screenshots;
  final bool standbyActive;
  final List<ReminderItem> reminders;
  final List<MeetingNote> meetings;
  final MemoryIndexStats memoryStats;
  final String dropDir;
  final MonevBridgeState monev;
  final ShutdownTimerState shutdownTimer;
  final List<QuickShortcut> shortcuts;
  final bool allowArbitraryTerminal;
  final AgentFeed agentFeed;
  final List<AgentRun> agentRuns;
  final List<String> agentWorkspaces;
  final String defaultAgentCli;
  final List<PcTimer> timers;

  /// null = keep awake off, 0 = on with no end, otherwise the end time (ms epoch).
  final int? keepAwakeUntil;
  final bool privacyBlur;
  final PrayerTimesState? prayer;
  final List<PcDownloadItem> downloads;
  final RelayStatusInfo relayStatus;

  /// Null when the PC is too old to send its appearance.
  final PcAppearance? appearance;

  const HubSnapshot({
    this.pcName = 'Windows PC',
    this.appName = 'Bubob',
    this.customLogoUrl,
    this.telemetry = const TelemetryData(),
    this.topProcesses = const [],
    this.coding = const CodingStats(),
    this.ai = const AiTokenStats(),
    this.agents = const [],
    this.pendingApprovals = const [],
    this.pomodoro = const PomodoroState(),
    this.audio = const AudioState(),
    this.audioOutputs = const [],
    this.waveOutDevices = const [],
    this.mic = const MicState(),
    this.brightness = const BrightnessState(),
    this.media = const MediaNowPlaying(),
    this.lyrics = const SyncedLyricsState(),
    this.files = const [],
    this.screenshots = const [],
    this.standbyActive = false,
    this.reminders = const [],
    this.meetings = const [],
    this.memoryStats = const MemoryIndexStats(),
    this.dropDir = '',
    this.monev = const MonevBridgeState(),
    this.shutdownTimer = const ShutdownTimerState(),
    this.shortcuts = const [],
    this.allowArbitraryTerminal = false,
    this.agentFeed = const AgentFeed(),
    this.agentRuns = const [],
    this.agentWorkspaces = const [],
    this.defaultAgentCli = 'antigravity',
    this.timers = const [],
    this.keepAwakeUntil,
    this.privacyBlur = false,
    this.prayer,
    this.downloads = const [],
    this.relayStatus = const RelayStatusInfo(),
    this.appearance,
  });

  /// Keep awake is on (indefinitely, or until a time that has not passed yet).
  bool keepAwakeActiveAt(DateTime now) {
    final until = keepAwakeUntil;
    if (until == null) return false;
    return until == 0 || until > now.millisecondsSinceEpoch;
  }

  HubSnapshot copyWith({
    TelemetryData? telemetry,
    List<ProcessInfo>? topProcesses,
    CodingStats? coding,
    AiTokenStats? ai,
    List<LiveAgentSession>? agents,
    List<PendingApprovalItem>? pendingApprovals,
    PomodoroState? pomodoro,
    AudioState? audio,
    List<AudioDeviceItem>? audioOutputs,
    List<WaveOutDevice>? waveOutDevices,
    MicState? mic,
    BrightnessState? brightness,
    MediaNowPlaying? media,
    SyncedLyricsState? lyrics,
    List<TransferFileItem>? files,
    List<SyncedScreenshotItem>? screenshots,
    bool? standbyActive,
    List<ReminderItem>? reminders,
    List<MeetingNote>? meetings,
    MemoryIndexStats? memoryStats,
    MonevBridgeState? monev,
    ShutdownTimerState? shutdownTimer,
    AgentFeed? agentFeed,
    List<AgentRun>? agentRuns,
    List<PcTimer>? timers,
    Object? keepAwakeUntil = _unset,
    bool? privacyBlur,
    Object? prayer = _unset,
    List<PcDownloadItem>? downloads,
    RelayStatusInfo? relayStatus,
    PcAppearance? appearance,
  }) =>
      HubSnapshot(
        pcName: pcName,
        appName: appName,
        customLogoUrl: customLogoUrl,
        telemetry: telemetry ?? this.telemetry,
        topProcesses: topProcesses ?? this.topProcesses,
        coding: coding ?? this.coding,
        ai: ai ?? this.ai,
        agents: agents ?? this.agents,
        pendingApprovals: pendingApprovals ?? this.pendingApprovals,
        pomodoro: pomodoro ?? this.pomodoro,
        audio: audio ?? this.audio,
        audioOutputs: audioOutputs ?? this.audioOutputs,
        waveOutDevices: waveOutDevices ?? this.waveOutDevices,
        mic: mic ?? this.mic,
        brightness: brightness ?? this.brightness,
        media: media ?? this.media,
        lyrics: lyrics ?? this.lyrics,
        files: files ?? this.files,
        screenshots: screenshots ?? this.screenshots,
        standbyActive: standbyActive ?? this.standbyActive,
        reminders: reminders ?? this.reminders,
        meetings: meetings ?? this.meetings,
        memoryStats: memoryStats ?? this.memoryStats,
        dropDir: dropDir,
        monev: monev ?? this.monev,
        shutdownTimer: shutdownTimer ?? this.shutdownTimer,
        shortcuts: shortcuts,
        allowArbitraryTerminal: allowArbitraryTerminal,
        agentFeed: agentFeed ?? this.agentFeed,
        agentRuns: agentRuns ?? this.agentRuns,
        agentWorkspaces: agentWorkspaces,
        defaultAgentCli: defaultAgentCli,
        timers: timers ?? this.timers,
        keepAwakeUntil: identical(keepAwakeUntil, _unset) ? this.keepAwakeUntil : keepAwakeUntil as int?,
        privacyBlur: privacyBlur ?? this.privacyBlur,
        prayer: identical(prayer, _unset) ? this.prayer : prayer as PrayerTimesState?,
        downloads: downloads ?? this.downloads,
        relayStatus: relayStatus ?? this.relayStatus,
        appearance: appearance ?? this.appearance,
      );

  factory HubSnapshot.fromJson(Map<String, dynamic> j) {
    final brand = j['brand'] is Map ? Map<String, dynamic>.from(j['brand'] as Map) : <String, dynamic>{};
    final devices = j['audioDevices'] is Map ? Map<String, dynamic>.from(j['audioDevices'] as Map) : <String, dynamic>{};
    return HubSnapshot(
      pcName: (j['pcName'] as String?) ?? 'Windows PC',
      appName: (brand['appName'] as String?) ?? 'Bubob',
      customLogoUrl: brand['customLogoUrl'] as String?,
      telemetry: j['telemetry'] is Map
          ? TelemetryData.fromJson(Map<String, dynamic>.from(j['telemetry'] as Map))
          : const TelemetryData(),
      topProcesses: ((j['topProcesses'] as List?) ?? [])
          .map((e) => ProcessInfo.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      coding: j['coding'] is Map
          ? CodingStats.fromJson(Map<String, dynamic>.from(j['coding'] as Map))
          : const CodingStats(),
      ai: j['ai'] is Map
          ? AiTokenStats.fromJson(Map<String, dynamic>.from(j['ai'] as Map))
          : const AiTokenStats(),
      agents: ((j['agents'] as List?) ?? [])
          .map((e) => LiveAgentSession.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      pendingApprovals: ((j['pendingApprovals'] as List?) ?? [])
          .map((e) => PendingApprovalItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      pomodoro: j['pomodoro'] is Map
          ? PomodoroState.fromJson(Map<String, dynamic>.from(j['pomodoro'] as Map))
          : const PomodoroState(),
      audio: j['audio'] is Map
          ? AudioState.fromJson(Map<String, dynamic>.from(j['audio'] as Map))
          : const AudioState(),
      audioOutputs: ((devices['outputs'] as List?) ?? [])
          .map((e) => AudioDeviceItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      waveOutDevices: ((j['waveOutDevices'] as List?) ?? [])
          .map((e) => WaveOutDevice.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      mic: j['mic'] is Map
          ? MicState.fromJson(Map<String, dynamic>.from(j['mic'] as Map))
          : const MicState(),
      brightness: j['brightness'] is Map
          ? BrightnessState.fromJson(Map<String, dynamic>.from(j['brightness'] as Map))
          : const BrightnessState(),
      media: j['media'] is Map
          ? MediaNowPlaying.fromJson(Map<String, dynamic>.from(j['media'] as Map))
          : const MediaNowPlaying(),
      lyrics: j['lyrics'] is Map
          ? SyncedLyricsState.fromJson(Map<String, dynamic>.from(j['lyrics'] as Map))
          : const SyncedLyricsState(),
      files: ((j['files'] as List?) ?? [])
          .map((e) => TransferFileItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      screenshots: ((j['screenshots'] as List?) ?? [])
          .map((e) => SyncedScreenshotItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      standbyActive: (j['standbyActive'] as bool?) ?? false,
      reminders: ((j['reminders'] as List?) ?? [])
          .map((e) => ReminderItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      meetings: ((j['meetings'] as List?) ?? [])
          .map((e) => MeetingNote.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      memoryStats: j['memoryStats'] is Map
          ? MemoryIndexStats.fromJson(Map<String, dynamic>.from(j['memoryStats'] as Map))
          : const MemoryIndexStats(),
      dropDir: (j['dropDir'] as String?) ?? '',
      monev: j['monev'] is Map
          ? MonevBridgeState.fromJson(Map<String, dynamic>.from(j['monev'] as Map))
          : const MonevBridgeState(),
      shutdownTimer: j['shutdownTimer'] is Map
          ? ShutdownTimerState.fromJson(Map<String, dynamic>.from(j['shutdownTimer'] as Map))
          : const ShutdownTimerState(),
      shortcuts: ((j['shortcuts'] as List?) ?? [])
          .map((e) => QuickShortcut.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      allowArbitraryTerminal: (j['allowArbitraryTerminal'] as bool?) ?? false,
      agentFeed: j['agentFeed'] is Map
          ? AgentFeed.fromJson(Map<String, dynamic>.from(j['agentFeed'] as Map))
          : const AgentFeed(),
      agentRuns: parseAgentRuns(j['agentRuns']),
      agentWorkspaces: j['agentWorkspaces'] is List
          ? (j['agentWorkspaces'] as List).where((e) => e != null).map((e) => e.toString()).toList()
          : const [],
      defaultAgentCli: (j['defaultAgentCli'] is String && (j['defaultAgentCli'] as String).isNotEmpty)
          ? j['defaultAgentCli'] as String
          : 'antigravity',
      timers: parsePcTimers(j['timers']),
      keepAwakeUntil: parseKeepAwakeUntil(j['keepAwakeUntil']),
      privacyBlur: _parseBool(j['privacyBlur']),
      prayer: PrayerTimesState.tryParse(j['prayer']),
      downloads: parsePcDownloads(j['downloads']),
      relayStatus: j['relayStatus'] is Map
          ? RelayStatusInfo.fromJson(Map<String, dynamic>.from(j['relayStatus'] as Map))
          : const RelayStatusInfo(),
      appearance: PcAppearance.tryParse(j['appearance']),
    );
  }
}

/// `keepAwakeUntil` as sent by the PC: null (off), 0 (no end) or an end time in ms.
int? parseKeepAwakeUntil(dynamic v) {
  if (v is Map) return parseKeepAwakeUntil(v['until'] ?? v['keepAwakeUntil']);
  if (v is num) return v.toInt() < 0 ? null : v.toInt();
  if (v is String) {
    final n = int.tryParse(v);
    if (n != null) return n < 0 ? null : n;
  }
  return null;
}

/// "12:05" in the phone's local time.
String formatTimeOfDay(int epochMs) {
  final t = DateTime.fromMillisecondsSinceEpoch(epochMs);
  return '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
}

/// "1:05:09" / "4:09" countdown.
String formatCountdown(int totalSeconds) {
  final secs = totalSeconds < 0 ? 0 : totalSeconds;
  final h = secs ~/ 3600;
  final m = (secs % 3600) ~/ 60;
  final s = secs % 60;
  if (h > 0) return '$h:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  return '$m:${s.toString().padLeft(2, '0')}';
}

/// "in 25 min" / "in 1 h 10 min" / "now".
String formatRelativeFuture(int epochMs, DateTime now) {
  final mins = ((epochMs - now.millisecondsSinceEpoch) / 60000).ceil();
  if (mins <= 0) return 'now';
  if (mins < 60) return 'in $mins min';
  final h = mins ~/ 60;
  final m = mins % 60;
  return m == 0 ? 'in $h h' : 'in $h h $m min';
}

String formatBytesCompact(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  if (bytes < 1024 * 1024 * 1024) return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(2)} GB';
}

String formatDurationShort(int totalSeconds) {
  final secs = totalSeconds < 0 ? 0 : totalSeconds;
  final h = secs ~/ 3600;
  final m = (secs % 3600) ~/ 60;
  final s = secs % 60;
  if (h > 0) return '${h}h ${m.toString().padLeft(2, '0')}m';
  if (m > 0) return '${m}m ${s.toString().padLeft(2, '0')}s';
  return '${s}s';
}

String formatClock(int totalSeconds) {
  final secs = totalSeconds < 0 ? 0 : totalSeconds;
  final m = secs ~/ 60;
  final s = secs % 60;
  return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
}

String formatTokensCompact(int tokens) {
  if (tokens >= 1000000) return '${(tokens / 1000000).toStringAsFixed(2)}M';
  if (tokens >= 1000) return '${(tokens / 1000).toStringAsFixed(1)}k';
  return '$tokens';
}
