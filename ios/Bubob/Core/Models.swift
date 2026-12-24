import Foundation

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

    func describe(now: Date = Date(), fallbackName: String = "Your PC") -> String {
        let name = pcName.isEmpty ? fallbackName : pcName
        let clamped = at > now ? now : at
        let cal = Calendar.current
        let sameDay = cal.isDate(clamped, inSameDayAs: now)
        let fmt = DateFormatter()
        fmt.dateFormat = "HH:mm"
        let hhmm = fmt.string(from: clamped)

        let mins = max(0, Int(now.timeIntervalSince(clamped) / 60))
        let ago: String
        if mins < 1 { ago = "moments" }
        else if mins < 60 { ago = "\(mins) min" }
        else if mins < 1440 { ago = "\(mins / 60) h" }
        else {
            let days = mins / 1440
            ago = days == 1 ? "1 day" : "\(days) days"
        }

        if !online {
            return sameDay ? "\(name) turned off at \(hhmm)" : "\(name) turned off \(ago) ago"
        }
        return sameDay ? "\(name) went offline at \(hhmm)" : "\(name) was last seen \(ago) ago"
    }
}

// MARK: - Hub Snapshot Models (matches desktop/shared/types.ts)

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
        if let arr = d["timers"] as? [[String: Any]] { s.timers = arr.map(TimerItem.parse) }
        if let arr = d["shortcuts"] as? [[String: Any]] { s.shortcuts = arr.map(ShortcutItem.parse) }
        if let n = d["keepAwakeUntil"] as? NSNumber { s.keepAwakeUntil = n.int64Value }
        s.privacyBlur = (d["privacyBlur"] as? Bool) ?? false
        s.standbyActive = (d["standbyActive"] as? Bool) ?? false
        if let m = d["relayStatus"] as? [String: Any] { s.relayStatus = RelayStatusInfo.parse(m) }
        if let m = d["appearance"] as? [String: Any] { s.appearance = AppearanceConfig.parse(m) }
        return s
    }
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
            completedCycles: Int(num(d["completedCycles"]))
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
    var paused: Bool
    var remainingSec: Int
    var endsAt: Int64?

    static func parse(_ d: [String: Any]) -> TimerItem {
        TimerItem(
            id: (d["id"] as? String) ?? UUID().uuidString,
            label: (d["label"] as? String) ?? "Timer",
            paused: (d["paused"] as? Bool) ?? false,
            remainingSec: Int(num(d["remainingSec"])),
            endsAt: (d["endsAt"] as? NSNumber)?.int64Value
        )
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

    static func parse(_ d: [String: Any]) -> PcPortItem {
        PcPortItem(
            pid: Int(num(d["pid"])),
            port: Int(num(d["port"])),
            process: (d["process"] as? String) ?? "process"
        )
    }
}

struct QuickCommandAction: Identifiable, Equatable {
    var id: String
    var title: String
    var group: String

    static func parse(_ d: [String: Any]) -> QuickCommandAction {
        QuickCommandAction(
            id: (d["id"] as? String) ?? UUID().uuidString,
            title: (d["title"] as? String) ?? "",
            group: (d["group"] as? String) ?? "System"
        )
    }
}

private func num(_ value: Any?, fallback: Double = 0) -> Double {
    if let n = value as? NSNumber { return n.doubleValue }
    if let s = value as? String, let d = Double(s) { return d }
    return fallback
}
