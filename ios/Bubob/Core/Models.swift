import Foundation
import UIKit

// MARK: - Pairing & Profile

struct RelayConfig: Codable, Equatable {
    let url: String
    let anonKey: String
    let pairId: String
    let key: String

    enum CodingKeys: String, CodingKey {
        case url = "u"
        case anonKey = "a"
        case pairId = "p"
        case key = "k"
    }

    var pairIdBytes: Data { RelayCrypto.base64UrlDecode(pairId) ?? Data() }
    var keyBytes: Data { RelayCrypto.base64UrlDecode(key) ?? Data() }

    static func parse(from dict: [String: Any]?) -> RelayConfig? {
        guard let dict,
              let rawU = dict["u"] as? String,
              let rawA = dict["a"] as? String,
              let rawP = dict["p"] as? String,
              let rawK = dict["k"] as? String
        else { return nil }

        let cleanUrl = rawU.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard let parsed = URL(string: cleanUrl),
              let scheme = parsed.scheme?.lowercased(),
              (scheme == "https" || scheme == "http"),
              let host = parsed.host, !host.isEmpty
        else { return nil }

        let cleanKey = rawA.replacingOccurrences(of: "\\s+|[\"']", with: "", options: .regularExpression)
        guard RelayCrypto.anonKeyProblem(cleanKey) == nil else { return nil }

        guard let pData = RelayCrypto.base64UrlDecode(rawP), pData.count == 32,
              let kData = RelayCrypto.base64UrlDecode(rawK), kData.count == 32
        else { return nil }

        return RelayConfig(
            url: cleanUrl,
            anonKey: cleanKey,
            pairId: rawP.trimmingCharacters(in: .whitespacesAndNewlines),
            key: rawK.trimmingCharacters(in: .whitespacesAndNewlines)
        )
    }
}

struct PcProfile: Codable, Equatable {
    var host: String
    var port: Int
    var token: String
    var pcName: String
    var fallbackHosts: [String]
    var relay: RelayConfig?

    var allCandidateHosts: [String] {
        var seen = Set<String>()
        var out: [String] = []
        for raw in [host] + fallbackHosts {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = trimmed.lowercased()
            if !trimmed.isEmpty && !seen.contains(key) {
                seen.insert(key)
                out.append(trimmed)
            }
        }
        return out
    }

    /// True for RFC1918 / link-local / mDNS hosts that only work on the same local Wi-Fi.
    static func isLocalLanHost(_ raw: String) -> Bool {
        let lower = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let h: String
        if let u = URL(string: lower), let hostPart = u.host {
            h = hostPart
        } else {
            h = lower.components(separatedBy: ":").first ?? lower
        }
        if h.hasPrefix("192.168.") || h.hasPrefix("10.") || h.hasPrefix("169.254.") || h.hasSuffix(".local") || h == "localhost" || h == "127.0.0.1" {
            return true
        }
        if h.hasPrefix("172.") {
            let parts = h.split(separator: ".")
            if parts.count >= 2, let second = Int(parts[1]), (16...31).contains(second) {
                return true
            }
        }
        return false
    }

    /// Hosts ordered for smart Wi-Fi priority: on Wi-Fi prefer local LAN first; on cellular skip local LAN IPs.
    func prioritizedHosts(onWifi: Bool) -> [String] {
        let all = allCandidateHosts
        if onWifi {
            let lan = all.filter { Self.isLocalLanHost($0) }
            let remote = all.filter { !Self.isLocalLanHost($0) }
            return lan + remote
        } else {
            // On cellular (4G/5G): only try non-LAN hosts (Tailscale 100.x or https:// tunnels), never waste time on 192.168.x.x!
            return all.filter { !Self.isLocalLanHost($0) }
        }
    }

    func httpBase(for targetHost: String? = nil) -> String {
        let h = (targetHost ?? host).trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        if h.hasPrefix("http://") || h.hasPrefix("https://") { return h }
        return "http://\(h):\(port)"
    }

    func wsUrl(for targetHost: String? = nil) -> String {
        let base = httpBase(for: targetHost)
        let wsBase: String
        if base.hasPrefix("https://") {
            wsBase = "wss://" + base.dropFirst("https://".count)
        } else if base.hasPrefix("http://") {
            wsBase = "ws://" + base.dropFirst("http://".count)
        } else {
            wsBase = "ws://\(base)"
        }
        let encoded = token.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? token
        return "\(wsBase)/ws?token=\(encoded)"
    }
}

struct PcLastSeen: Equatable {
    let online: Bool
    let pcName: String
    let at: Date

    func describe(now: Date = Date(), fallbackName: String = "PC Windows") -> String {
        let name = pcName.isEmpty ? fallbackName : pcName
        let clamped = at > now ? now : at
        let cal = Calendar.current
        let sameDay = cal.isDate(clamped, inSameDayAs: now)
        let fmt = DateFormatter()
        fmt.dateFormat = "HH:mm"
        let hhmm = fmt.string(from: clamped)

        let mins = max(0, Int(now.timeIntervalSince(clamped) / 60))
        let ago: String
        if mins < 1 { ago = "baru saja" }
        else if mins < 60 { ago = "\(mins) mnt" }
        else if mins < 1440 { ago = "\(mins / 60) jam" }
        else { ago = "\(mins / 1440) hari" }

        if !online {
            return sameDay ? "\(name) dimatikan pukul \(hhmm)" : "\(name) mati \(ago) lalu"
        }
        return sameDay ? "\(name) offline pukul \(hhmm)" : "\(name) terakhir online \(ago) lalu"
    }
}

// MARK: - Live Screen Frame & Quality Presets

struct ScreenFrameData {
    let image: UIImage
    let width: Int
    let height: Int
    let seq: Int
    let cursorX: Double?
    let cursorY: Double?
    let receivedAt: Date
}

enum ScreenQualityPreset: String, CaseIterable, Identifiable {
    case low = "Low"
    case normal = "Normal"
    case sharp = "Sharp"

    var id: String { rawValue }

    var fps: Int {
        switch self {
        case .low: return 6
        case .normal: return 8
        case .sharp: return 12
        }
    }

    var maxWidth: Int {
        switch self {
        case .low: return 640
        case .normal: return 960
        case .sharp: return 1280
        }
    }

    var jpegQuality: Int {
        switch self {
        case .low: return 45
        case .normal: return 55
        case .sharp: return 65
        }
    }
}

// MARK: - Hub Snapshot Models (matches desktop/shared/types.ts & mobile/lib/core/models/hub_models.dart)

struct HubSnapshot: Equatable {
    var pcName: String = "Windows PC"
    var telemetry = TelemetryData()
    var coding = CodingStats()
    var ai = AiTokenStats()
    var pomodoro = PomodoroState()
    var audio = AudioState()
    var brightness = BrightnessState()
    var media = MediaNowPlaying()
    var lyrics = SyncedLyricsState()
    var mic = MicState()
    var monev = MonevBridgeState()
    var shutdownTimer = ShutdownTimerState()
    var prayer: PrayerTimesState? = nil
    var reminders: [ReminderItem] = []
    var downloads: [PcDownloadItem] = []
    var agents: [LiveAgentSession] = []
    var agentFeed = AgentFeed()
    var agentRuns: [AgentRun] = []
    var agentWorkspaces: [String] = []
    var defaultAgentCli: String = "antigravity"
    var pendingApprovals: [PendingApprovalItem] = []
    var meetings: [MeetingNote] = []
    var files: [TransferFileItem] = []
    var screenshots: [SyncedScreenshotItem] = []
    var clipboard = ClipboardState()
    var timers: [TimerItem] = []
    var shortcuts: [ShortcutItem] = []
    var keepAwakeUntil: Int64? = nil
    var privacyBlur: Bool = false
    var standbyActive: Bool = false
    var relayStatus = RelayStatusInfo()
    var appearance = AppearanceConfig()

    static func parse(_ d: [String: Any]) -> HubSnapshot {
        var s = HubSnapshot()
        if let name = d["pcName"] as? String, !name.isEmpty { s.pcName = name }
        if let m = d["telemetry"] as? [String: Any] { s.telemetry = TelemetryData.parse(m) }
        if let m = d["coding"] as? [String: Any] { s.coding = CodingStats.parse(m) }
        if let m = d["ai"] as? [String: Any] { s.ai = AiTokenStats.parse(m) }
        if let m = d["pomodoro"] as? [String: Any] { s.pomodoro = PomodoroState.parse(m) }
        if let m = d["audio"] as? [String: Any] { s.audio = AudioState.parse(m) }
        if let m = d["brightness"] as? [String: Any] { s.brightness = BrightnessState.parse(m) }
        if let m = d["media"] as? [String: Any] { s.media = MediaNowPlaying.parse(m) }
        if let m = d["lyrics"] as? [String: Any] { s.lyrics = SyncedLyricsState.parse(m) }
        if let m = d["mic"] as? [String: Any] { s.mic = MicState.parse(m) }
        if let m = d["monev"] as? [String: Any] { s.monev = MonevBridgeState.parse(m) }
        if let m = d["shutdownTimer"] as? [String: Any] { s.shutdownTimer = ShutdownTimerState.parse(m) }
        s.prayer = PrayerTimesState.parse(d["prayer"])
        if let arr = d["reminders"] as? [[String: Any]] { s.reminders = arr.map(ReminderItem.parse) }
        s.downloads = PcDownloadItem.parseList(d["downloads"])
        if let arr = d["agents"] as? [[String: Any]] { s.agents = arr.map(LiveAgentSession.parse) }
        if let m = d["agentFeed"] as? [String: Any] { s.agentFeed = AgentFeed.parse(m) }
        if let arr = d["agentRuns"] as? [[String: Any]] { s.agentRuns = arr.map(AgentRun.parse) }
        if let arr = d["agentWorkspaces"] as? [String] { s.agentWorkspaces = arr }
        if let cli = d["defaultAgentCli"] as? String, !cli.isEmpty { s.defaultAgentCli = cli }
        if let arr = d["pendingApprovals"] as? [[String: Any]] { s.pendingApprovals = arr.map(PendingApprovalItem.parse) }
        if let arr = d["meetings"] as? [[String: Any]] { s.meetings = arr.map(MeetingNote.parse) }
        if let arr = d["files"] as? [[String: Any]] { s.files = arr.map(TransferFileItem.parse) }
        if let arr = d["screenshots"] as? [[String: Any]] { s.screenshots = arr.map(SyncedScreenshotItem.parse) }
        if let m = d["clipboard"] as? [String: Any] { s.clipboard = ClipboardState.parse(m) }
        s.timers = TimerItem.parseList(d["timers"])
        if let arr = d["shortcuts"] as? [[String: Any]] { s.shortcuts = arr.map(ShortcutItem.parse) }
        s.keepAwakeUntil = parseKeepAwakeUntil(d["keepAwakeUntil"])
        s.privacyBlur = (d["privacyBlur"] as? Bool) ?? false
        s.standbyActive = (d["standbyActive"] as? Bool) ?? false
        if let m = d["relayStatus"] as? [String: Any] { s.relayStatus = RelayStatusInfo.parse(m) }
        if let m = d["appearance"] as? [String: Any] { s.appearance = AppearanceConfig.parse(m) }
        return s
    }
}

func parseKeepAwakeUntil(_ value: Any?) -> Int64? {
    if value == nil || value is NSNull { return nil }
    if let n = value as? NSNumber { return n.int64Value }
    if let d = value as? [String: Any] {
        return parseKeepAwakeUntil(d["until"] ?? d["keepAwakeUntil"])
    }
    return nil
}

struct AppearanceConfig: Equatable {
    var theme: String = "obsidian"
    var glassStrength: String = "medium"

    static func parse(_ d: [String: Any]) -> AppearanceConfig {
        AppearanceConfig(
            theme: (d["theme"] as? String) ?? "obsidian",
            glassStrength: (d["glassStrength"] as? String) ?? "medium"
        )
    }
}

struct RelayStatusInfo: Equatable {
    var configured: Bool = false
    var state: String = "off"
    var phoneActive: Bool = false
    var error: String? = nil

    static func parse(_ d: [String: Any]) -> RelayStatusInfo {
        RelayStatusInfo(
            configured: (d["configured"] as? Bool) ?? false,
            state: (d["state"] as? String) ?? "off",
            phoneActive: (d["phoneActive"] as? Bool) ?? false,
            error: d["error"] as? String
        )
    }
}

struct TelemetryData: Equatable {
    var cpuPercent: Double = 0
    var ramPercent: Double = 0
    var ramUsedGb: Double = 0
    var ramTotalGb: Double = 0
    var batteryPercent: Int = 100
    var isCharging: Bool = false
    var hasBattery: Bool = false
    var netDownKbps: Double = 0
    var netUpKbps: Double = 0

    static func parse(_ d: [String: Any]) -> TelemetryData {
        TelemetryData(
            cpuPercent: num(d["cpuPercent"]),
            ramPercent: num(d["ramPercent"]),
            ramUsedGb: num(d["ramUsedGb"]),
            ramTotalGb: num(d["ramTotalGb"]),
            batteryPercent: Int(num(d["batteryPercent"], fallback: 100)),
            isCharging: (d["isCharging"] as? Bool) ?? false,
            hasBattery: (d["hasBattery"] as? Bool) ?? false,
            netDownKbps: num(d["netDownKbps"]),
            netUpKbps: num(d["netUpKbps"])
        )
    }
}

struct CodingStats: Equatable {
    var todaySeconds: Int = 0
    var streakDays: Int = 0
    var isCodingNow: Bool = false
    var activeApp: String? = nil
    var activeProject: String? = nil

    static func parse(_ d: [String: Any]) -> CodingStats {
        CodingStats(
            todaySeconds: Int(num(d["todaySeconds"])),
            streakDays: Int(num(d["streakDays"])),
            isCodingNow: (d["isCodingNow"] as? Bool) ?? false,
            activeApp: d["activeApp"] as? String,
            activeProject: d["activeProject"] as? String
        )
    }
}

struct AntigravityQuota: Equatable {
    var remainingPercent: Int = 100
    var usedTokens: Int = 0
    var limitTokens: Int = 2_000_000
    var resetInMinutes: Int = 0

    static func parse(_ d: [String: Any]) -> AntigravityQuota {
        AntigravityQuota(
            remainingPercent: Int(num(d["remainingPercent"], fallback: 100)),
            usedTokens: Int(num(d["usedTokens"])),
            limitTokens: Int(num(d["limitTokens"], fallback: 2_000_000)),
            resetInMinutes: Int(num(d["resetInMinutes"]))
        )
    }
}

struct AiTokenStats: Equatable {
    var todayTotalTokens: Int = 0
    var todayCostUsd: Double = 0
    var antigravityQuota = AntigravityQuota()

    static func parse(_ d: [String: Any]) -> AiTokenStats {
        AiTokenStats(
            todayTotalTokens: Int(num(d["todayTotalTokens"])),
            todayCostUsd: num(d["todayCostUsd"]),
            antigravityQuota: (d["antigravityQuota"] as? [String: Any]).map(AntigravityQuota.parse) ?? AntigravityQuota()
        )
    }
}

struct PomodoroState: Equatable {
    var running: Bool = false
    var phase: String = "focus"
    var remainingSec: Int = 1500
    var totalSec: Int = 1500
    var completedCycles: Int = 0

    static func parse(_ d: [String: Any]) -> PomodoroState {
        PomodoroState(
            running: (d["running"] as? Bool) ?? false,
            phase: (d["phase"] as? String) ?? "focus",
            remainingSec: Int(num(d["remainingSec"], fallback: 1500)),
            totalSec: Int(num(d["totalSec"], fallback: 1500)),
            completedCycles: Int(num(d["completedFocusCycles"] ?? d["completedCycles"]))
        )
    }
}

struct AppAudioItem: Identifiable, Equatable {
    var id: Int { pid }
    var pid: Int
    var processName: String
    var displayName: String
    var volume: Int
    var muted: Bool

    static func parse(_ d: [String: Any]) -> AppAudioItem {
        AppAudioItem(
            pid: Int(num(d["pid"])),
            processName: (d["processName"] as? String) ?? "App",
            displayName: (d["displayName"] as? String) ?? (d["processName"] as? String) ?? "App",
            volume: Int(num(d["volume"])),
            muted: (d["muted"] as? Bool) ?? false
        )
    }
}

struct AudioOutputDevice: Identifiable, Equatable {
    var id: String
    var name: String
    var isDefault: Bool

    static func parse(_ d: [String: Any]) -> AudioOutputDevice {
        AudioOutputDevice(
            id: (d["id"] as? String) ?? UUID().uuidString,
            name: (d["name"] as? String) ?? "Speaker",
            isDefault: (d["isDefault"] as? Bool) ?? false
        )
    }
}

struct AudioState: Equatable {
    var available: Bool = true
    var masterVolume: Int = 50
    var masterMuted: Bool = false
    var deviceName: String = "Speakers"
    var apps: [AppAudioItem] = []

    static func parse(_ d: [String: Any]) -> AudioState {
        AudioState(
            available: (d["available"] as? Bool) ?? true,
            masterVolume: Int(num(d["masterVolume"], fallback: 50)),
            masterMuted: (d["masterMuted"] as? Bool) ?? false,
            deviceName: (d["deviceName"] as? String) ?? "Speakers",
            apps: ((d["apps"] as? [[String: Any]]) ?? []).map(AppAudioItem.parse)
        )
    }
}

struct BrightnessState: Equatable {
    var supported: Bool = false
    var brightness: Int = 70

    static func parse(_ d: [String: Any]) -> BrightnessState {
        BrightnessState(
            supported: (d["supported"] as? Bool) ?? false,
            brightness: Int(num(d["brightness"], fallback: 70))
        )
    }
}

struct MediaNowPlaying: Equatable {
    var active: Bool = false
    var title: String = ""
    var artist: String = ""
    var album: String = ""
    var genre: String = ""
    var status: String = "stopped"
    var positionSec: Int = 0
    var durationSec: Int = 0
    var thumbnailDataUrl: String? = nil

    static func parse(_ d: [String: Any]) -> MediaNowPlaying {
        MediaNowPlaying(
            active: (d["active"] as? Bool) ?? false,
            title: (d["title"] as? String) ?? "",
            artist: (d["artist"] as? String) ?? "",
            album: (d["album"] as? String) ?? "",
            genre: (d["genre"] as? String) ?? "",
            status: (d["status"] as? String) ?? "stopped",
            positionSec: Int(num(d["positionSec"])),
            durationSec: Int(num(d["durationSec"])),
            thumbnailDataUrl: d["thumbnailDataUrl"] as? String
        )
    }
}

struct SyncedLyricsState: Equatable {
    var activeLineText: String = ""

    static func parse(_ d: [String: Any]) -> SyncedLyricsState {
        SyncedLyricsState(activeLineText: (d["activeLineText"] as? String) ?? "")
    }
}

struct MicState: Equatable {
    var available: Bool = true
    var muted: Bool = false
    var inUse: Bool = false

    static func parse(_ d: [String: Any]) -> MicState {
        MicState(
            available: (d["available"] as? Bool) ?? true,
            muted: (d["muted"] as? Bool) ?? false,
            inUse: (d["inUse"] as? Bool) ?? false
        )
    }
}

struct MonevBridgeState: Equatable {
    var connected: Bool = false
    var todayDate: String = ""
    var submittedToday: Bool = false
    var lastSubmittedDate: String? = nil
    var reminderEnabled: Bool = true
    var todayReminderTime: String = "17:00"
    var autoFallbackEnabled: Bool = true
    var autoFallbackTime: String = "17:30"

    static func parse(_ d: [String: Any]) -> MonevBridgeState {
        MonevBridgeState(
            connected: (d["connected"] as? Bool) ?? false,
            todayDate: (d["todayDate"] as? String) ?? "",
            submittedToday: (d["submittedToday"] as? Bool) ?? false,
            lastSubmittedDate: d["lastSubmittedDate"] as? String,
            reminderEnabled: (d["reminderEnabled"] as? Bool) ?? true,
            todayReminderTime: (d["todayReminderTime"] as? String) ?? "17:00",
            autoFallbackEnabled: (d["autoFallbackEnabled"] as? Bool) ?? true,
            autoFallbackTime: (d["autoFallbackTime"] as? String) ?? "17:30"
        )
    }
}

struct ShutdownTimerState: Equatable {
    var active: Bool = false
    var action: String? = nil
    var remainingSec: Int = 0

    static func parse(_ d: [String: Any]) -> ShutdownTimerState {
        ShutdownTimerState(
            active: (d["active"] as? Bool) ?? false,
            action: d["action"] as? String,
            remainingSec: Int(num(d["remainingSec"]))
        )
    }
}

struct PrayerNext: Equatable {
    var name: String
    var atMs: Int64
}

struct PrayerTimesState: Equatable {
    static let order = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]

    var label: String = ""
    var date: String = ""
    var times: [String: Int64] = [:]
    var next: PrayerNext? = nil

    static func labelIndo(_ id: String) -> String {
        switch id {
        case "fajr": return "Subuh"
        case "sunrise": return "Terbit"
        case "dhuhr": return "Dzuhur"
        case "asr": return "Ashar"
        case "maghrib": return "Maghrib"
        case "isha": return "Isya"
        default: return id.capitalized
        }
    }

    static func formatTime(_ ms: Int64) -> String {
        let fmt = DateFormatter()
        fmt.dateFormat = "HH:mm"
        return fmt.string(from: Date(timeIntervalSince1970: Double(ms) / 1000.0))
    }

    static func parse(_ raw: Any?) -> PrayerTimesState? {
        guard let d = raw as? [String: Any] else { return nil }
        var times: [String: Int64] = [:]
        if let rawTimes = d["times"] as? [String: Any] {
            for id in order {
                let v = Int64(num(rawTimes[id]))
                if v > 0 { times[id] = v }
            }
        }
        var nextObj: PrayerNext?
        if let n = d["next"] as? [String: Any],
           let name = n["name"] as? String, !name.isEmpty {
            let at = Int64(num(n["at"]))
            if at > 0 { nextObj = PrayerNext(name: name, atMs: at) }
        }
        if times.isEmpty && nextObj == nil { return nil }
        return PrayerTimesState(
            label: (d["label"] as? String) ?? "",
            date: (d["date"] as? String) ?? "",
            times: times,
            next: nextObj
        )
    }
}

struct ReminderItem: Identifiable, Equatable {
    var id: String
    var title: String
    var dueAt: Int64
    var repeatRule: String
    var done: Bool

    static func parse(_ d: [String: Any]) -> ReminderItem {
        ReminderItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            title: (d["title"] as? String) ?? "",
            dueAt: Int64(num(d["dueAt"])),
            repeatRule: (d["repeat"] as? String) ?? "none",
            done: (d["done"] as? Bool) ?? false
        )
    }
}

struct PcDownloadItem: Identifiable, Equatable {
    var id: String { "\(name)-\(updatedAt)" }
    var name: String
    var sizeBytes: Int64
    var updatedAt: Int64

    static func parse(_ d: [String: Any]) -> PcDownloadItem {
        PcDownloadItem(
            name: (d["name"] as? String) ?? "Download",
            sizeBytes: Int64(num(d["sizeBytes"])),
            updatedAt: Int64(num(d["updatedAt"]))
        )
    }

    static func parseList(_ raw: Any?) -> [PcDownloadItem] {
        let list: [[String: Any]]
        if let arr = raw as? [[String: Any]] { list = arr }
        else if let m = raw as? [String: Any], let arr = m["downloads"] as? [[String: Any]] { list = arr }
        else { list = [] }
        return list.map(parse)
    }
}

struct LiveAgentSession: Identifiable, Equatable {
    var id: String
    var label: String
    var project: String
    var status: String
    var latestSummary: String

    static func parse(_ d: [String: Any]) -> LiveAgentSession {
        LiveAgentSession(
            id: (d["id"] as? String) ?? UUID().uuidString,
            label: (d["label"] as? String) ?? "Agent",
            project: (d["project"] as? String) ?? "",
            status: (d["status"] as? String) ?? "idle",
            latestSummary: (d["latestSummary"] as? String) ?? ""
        )
    }
}

struct AgentFeedLine: Identifiable, Equatable {
    var id: String
    var kind: String
    var text: String

    static func parse(_ d: [String: Any]) -> AgentFeedLine {
        AgentFeedLine(
            id: (d["id"] as? String) ?? UUID().uuidString,
            kind: (d["kind"] as? String) ?? "text",
            text: (d["text"] as? String) ?? ""
        )
    }
}

struct AgentFeed: Equatable {
    var label: String = ""
    var lines: [AgentFeedLine] = []

    static func parse(_ d: [String: Any]) -> AgentFeed {
        AgentFeed(
            label: (d["label"] as? String) ?? "",
            lines: ((d["lines"] as? [[String: Any]]) ?? []).map(AgentFeedLine.parse)
        )
    }
}

struct AgentRun: Identifiable, Equatable {
    var id: String
    var cli: String
    var prompt: String
    var status: String
    var output: String

    static func parse(_ d: [String: Any]) -> AgentRun {
        AgentRun(
            id: (d["id"] as? String) ?? UUID().uuidString,
            cli: (d["cli"] as? String) ?? "antigravity",
            prompt: (d["prompt"] as? String) ?? "",
            status: (d["status"] as? String) ?? "running",
            output: (d["output"] as? String) ?? ""
        )
    }
}

struct PendingApprovalItem: Identifiable, Equatable {
    var id: String
    var agent: String
    var toolName: String
    var title: String
    var detail: String

    static func parse(_ d: [String: Any]) -> PendingApprovalItem {
        PendingApprovalItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            agent: (d["agent"] as? String) ?? "Agent",
            toolName: (d["toolName"] as? String) ?? "",
            title: (d["title"] as? String) ?? "Approval requested",
            detail: (d["detail"] as? String) ?? ""
        )
    }
}

struct MeetingActionItem: Identifiable, Equatable {
    var id: String
    var text: String
    var done: Bool

    static func parse(_ d: [String: Any]) -> MeetingActionItem {
        MeetingActionItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            text: (d["text"] as? String) ?? "",
            done: (d["done"] as? Bool) ?? false
        )
    }
}

struct MeetingNote: Identifiable, Equatable {
    var id: String
    var title: String
    var durationSec: Int
    var status: String
    var transcript: String
    var summary: String
    var keyPoints: [String]
    var actionPlan: [MeetingActionItem]

    static func parse(_ d: [String: Any]) -> MeetingNote {
        MeetingNote(
            id: (d["id"] as? String) ?? UUID().uuidString,
            title: (d["title"] as? String) ?? "Brief",
            durationSec: Int(num(d["durationSec"])),
            status: (d["status"] as? String) ?? "ready",
            transcript: (d["transcript"] as? String) ?? "",
            summary: (d["summary"] as? String) ?? "",
            keyPoints: (d["keyPoints"] as? [String]) ?? [],
            actionPlan: ((d["actionPlan"] as? [[String: Any]]) ?? []).map(MeetingActionItem.parse)
        )
    }
}

struct TransferFileItem: Identifiable, Equatable {
    var id: String
    var name: String
    var sizeBytes: Int64
    var source: String

    static func parse(_ d: [String: Any]) -> TransferFileItem {
        TransferFileItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            name: (d["name"] as? String) ?? "File",
            sizeBytes: Int64(num(d["sizeBytes"])),
            source: (d["source"] as? String) ?? "pc"
        )
    }
}

struct FsBookmark: Identifiable, Equatable {
    var id: String { path }
    var label: String
    var path: String
    var kind: String

    static func parse(_ d: [String: Any]) -> FsBookmark {
        FsBookmark(
            label: (d["label"] as? String) ?? "",
            path: (d["path"] as? String) ?? "",
            kind: (d["kind"] as? String) ?? "folder"
        )
    }
}

struct FsEntry: Identifiable, Equatable {
    var id: String { path }
    var name: String
    var path: String
    var isDir: Bool
    var sizeBytes: Int64
    var mtimeMs: Int64
    var ext: String

    static func parse(_ d: [String: Any]) -> FsEntry {
        FsEntry(
            name: (d["name"] as? String) ?? "",
            path: (d["path"] as? String) ?? "",
            isDir: (d["isDir"] as? Bool) ?? false,
            sizeBytes: Int64(num(d["sizeBytes"])),
            mtimeMs: Int64(num(d["mtimeMs"])),
            ext: (d["ext"] as? String) ?? ""
        )
    }
}

struct FsListing: Equatable {
    var currentPath: String = ""
    var parentPath: String? = nil
    var entries: [FsEntry] = []

    static func parse(_ d: [String: Any]) -> FsListing {
        FsListing(
            currentPath: (d["currentPath"] as? String) ?? "",
            parentPath: d["parentPath"] as? String,
            entries: ((d["entries"] as? [[String: Any]]) ?? []).map(FsEntry.parse)
        )
    }
}

struct SyncedScreenshotItem: Identifiable, Equatable {
    var id: String
    var name: String
    var source: String
    var thumbnailDataUrl: String?

    static func parse(_ d: [String: Any]) -> SyncedScreenshotItem {
        SyncedScreenshotItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            name: (d["name"] as? String) ?? "Screenshot",
            source: (d["source"] as? String) ?? "pc",
            thumbnailDataUrl: d["thumbnailDataUrl"] as? String
        )
    }
}

struct ClipboardItem: Identifiable, Equatable {
    var id: String
    var kind: String
    var text: String?
    var pinned: Bool

    static func parse(_ d: [String: Any]) -> ClipboardItem {
        ClipboardItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            kind: (d["kind"] as? String) ?? "text",
            text: d["text"] as? String,
            pinned: (d["pinned"] as? Bool) ?? false
        )
    }
}

struct ClipboardState: Equatable {
    var items: [ClipboardItem] = []

    static func parse(_ d: [String: Any]) -> ClipboardState {
        ClipboardState(items: ((d["items"] as? [[String: Any]]) ?? []).map(ClipboardItem.parse))
    }
}

struct TimerItem: Identifiable, Equatable {
    var id: String
    var label: String
    var durationSec: Int
    var paused: Bool
    var remainingSec: Int
    var endsAt: Int64?

    func remainingAt(_ now: Date = Date()) -> Int {
        if paused || endsAt == nil { return max(0, remainingSec) }
        let left = Int(ceil(Double(endsAt! - Int64(now.timeIntervalSince1970 * 1000.0)) / 1000.0))
        return max(0, left)
    }

    static func parse(_ d: [String: Any]) -> TimerItem {
        TimerItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            label: (d["label"] as? String) ?? "Timer",
            durationSec: Int(num(d["durationSec"])),
            paused: (d["paused"] as? Bool) ?? false,
            remainingSec: Int(num(d["remainingSec"])),
            endsAt: (d["endsAt"] as? NSNumber)?.int64Value
        )
    }

    static func parseList(_ raw: Any?) -> [TimerItem] {
        let list: [[String: Any]]
        if let arr = raw as? [[String: Any]] { list = arr }
        else if let m = raw as? [String: Any], let arr = m["timers"] as? [[String: Any]] { list = arr }
        else { list = [] }
        return list.map(parse).filter { !$0.id.isEmpty }
    }
}

struct ShortcutItem: Identifiable, Equatable {
    var id: String
    var name: String
    var icon: String

    static func parse(_ d: [String: Any]) -> ShortcutItem {
        ShortcutItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            name: (d["name"] as? String) ?? "App",
            icon: (d["icon"] as? String) ?? "app"
        )
    }
}

struct PcPortItem: Identifiable, Equatable {
    var id: String { "\(pid)-\(port)" }
    var pid: Int
    var port: Int
    var process: String
    var protocolName: String

    static func parse(_ d: [String: Any]) -> PcPortItem {
        PcPortItem(
            pid: Int(num(d["pid"])),
            port: Int(num(d["port"])),
            process: (d["process"] as? String) ?? "process",
            protocolName: (d["protocol"] as? String) ?? "tcp"
        )
    }

    static func parseList(_ raw: Any?) -> [PcPortItem] {
        let list: [[String: Any]]
        if let arr = raw as? [[String: Any]] { list = arr }
        else if let m = raw as? [String: Any], let arr = m["ports"] as? [[String: Any]] { list = arr }
        else { list = [] }
        return list.map(parse).filter { $0.port > 0 }.sorted { $0.port < $1.port }
    }
}

struct QuickCommandAction: Identifiable, Equatable {
    var id: String
    var title: String
    var group: String
    var hint: String?

    static func parse(_ d: [String: Any]) -> QuickCommandAction {
        QuickCommandAction(
            id: (d["id"] as? String) ?? UUID().uuidString,
            title: (d["title"] as? String) ?? "",
            group: (d["group"] as? String) ?? "System",
            hint: d["hint"] as? String
        )
    }

    static func parseList(_ raw: Any?) -> [QuickCommandAction] {
        let list: [[String: Any]]
        if let arr = raw as? [[String: Any]] { list = arr }
        else if let m = raw as? [String: Any], let arr = m["actions"] as? [[String: Any]] { list = arr }
        else { list = [] }
        return list.map(parse).filter { !$0.id.isEmpty && !$0.title.isEmpty }
    }
}

private func num(_ value: Any?, fallback: Double = 0) -> Double {
    if let n = value as? NSNumber { return n.doubleValue }
    if let s = value as? String, let d = Double(s) { return d }
    return fallback
}
