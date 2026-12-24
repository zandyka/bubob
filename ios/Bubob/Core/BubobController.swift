import Foundation
import SwiftUI
import UIKit

/// Isolated observable store for 8–12 FPS live PC screen frames so rapid JPEG updates
/// ONLY redraw the screen viewer and never cause lag in the rest of the app.
@MainActor
final class ScreenStreamStore: ObservableObject {
    @Published var frame: ScreenFrameData?
    @Published var active: Bool = false
    @Published var fps: Int = 0
    @Published var quality: ScreenQualityPreset = .normal
}

/// Isolated observable store for 15–20 Hz live microphone RMS level meter.
@MainActor
final class LiveMicLevelStore: ObservableObject {
    @Published var level: Double = 0
}

/// Main iPhone-to-Windows Bubob state & smart network controller.
///
/// Smart Network Priority:
/// 1. Uses `NWPathMonitor` to detect Wi-Fi vs Cellular in real time.
/// 2. On Wi-Fi: ALWAYS prioritizes direct LAN Wi-Fi (`ws://<ip>:47821/ws`) for ultra-low latency (<20ms).
///    If LAN doesn't answer (e.g. different Wi-Fi network), fails over to Supabase Relay E2E,
///    while probing LAN every 8s and seamlessly promoting back to Wi-Fi with zero downtime!
/// 3. On Cellular (4G/5G): skips unreachable RFC1918 LAN IPs and connects via Supabase Relay in 0ms!
@MainActor
final class BubobController: ObservableObject {
    private static let profileKey = "bubob_ios_pc_profile_v1"
    private static let deviceNameKey = "bubob_ios_device_name_v1"

    @Published var profile: PcProfile?
    @Published var deviceName: String = UIDevice.current.name
    @Published var snapshot = HubSnapshot()
    @Published var isConnected = false
    @Published var isConnecting = false
    @Published var viaRelay = false
    @Published var lanLatencyMs: Int?
    @Published var lastError: String?
    @Published var pcLastSeen: PcLastSeen?
    @Published var toastMessage: String?
    @Published var toastIsError = false

    // Live audio / speech state
    @Published var liveTalkActive = false
    @Published var voiceGain: Double = 1.2
    @Published var speechListening = false
    @Published var liveTranscript = ""

    // On-demand loaded tools & data
    @Published var ports: [PcPortItem] = []
    @Published var quickActions: [QuickCommandAction] = []
    @Published var audioOutputs: [AudioOutputDevice] = []
    @Published var fsRoots: [FsBookmark] = []
    @Published var fsListing = FsListing()
    @Published var fsLoading = false
    @Published var lastTerminalOutput = ""
    @Published var lastAskAnswer = ""
    @Published var lastCapturedScreenshot: UIImage?
    @Published var lastPcClipboardText = ""

    // Isolated high-frequency stores (zero global SwiftUI rebuilds)
    let screenStore = ScreenStreamStore()
    let micLevelStore = LiveMicLevelStore()
    let network = NetworkMonitor()
    let audioMic = AudioMicService()

    private var wsSession: URLSession?
    private var wsTask: URLSessionWebSocketTask?
    private var lanPingTimer: Timer?
    private var relay: RelayLink?
    private var connectGen = 0
    private var reconnectTimer: Timer?
    private var directProbeTimer: Timer?
    private var foreground = true
    private var activeHost: String?
    private var toastTimer: Timer?

    // Low-latency WS dedupe & mouse coalescing on LAN
    private var lastWsRawByType: [String: String] = [:]
    private var lanMouseDx = 0
    private var lanMouseDy = 0
    private var lanMouseTimer: Timer?
    private var volumeThrottleAt: Date = .distantPast
    private var brightThrottleAt: Date = .distantPast

    init() {
        if let savedName = UserDefaults.standard.string(forKey: Self.deviceNameKey), !savedName.isEmpty {
            self.deviceName = savedName
        }

        network.onNetworkChanged = { [weak self] wasWifi, nowWifi, isOnline in
            guard let self else { return }
            self.objectWillChange.send()
            guard self.profile != nil else { return }
            if !isOnline {
                self.lastError = "Tidak ada koneksi internet / Wi-Fi"
                return
            }
            if !wasWifi && nowWifi {
                // Just joined Wi-Fi -> immediately prefer direct LAN Wi-Fi!
                Task { await self.connect(preferWifiUpgrade: true) }
            } else if wasWifi && !nowWifi {
                // Left Wi-Fi onto Cellular -> switch to Supabase Relay in 0ms!
                self.disconnectLanWs()
                Task { await self.connect() }
            }
        }
        network.start()

        if let data = UserDefaults.standard.data(forKey: Self.profileKey),
           let decoded = try? JSONDecoder().decode(PcProfile.self, from: data) {
            self.profile = decoded
            Task { await connect() }
        }
    }

    var isPaired: Bool { profile != nil }
    var hasRelay: Bool { profile?.relay != nil }

    func showToast(_ text: String, error: Bool = false) {
        toastMessage = text
        toastIsError = error
        toastTimer?.invalidate()
        toastTimer = Timer.scheduledTimer(withTimeInterval: 3.2, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.toastMessage = nil }
        }
    }

    func updateDeviceName(_ name: String) {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        deviceName = clean.isEmpty ? UIDevice.current.name : String(clean.prefix(40))
        UserDefaults.standard.set(deviceName, forKey: Self.deviceNameKey)
    }

    func saveRemoteHost(_ remoteHost: String) {
        guard var prof = profile else { return }
        let clean = remoteHost.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard !clean.isEmpty else { return }
        var merged = prof.allCandidateHosts.filter { $0.lowercased() != clean.lowercased() }
        merged.append(clean)
        prof.host = merged.first ?? clean
        prof.fallbackHosts = Array(merged.dropFirst())
        saveProfile(prof)
        showToast("Host remote disimpan")
        Task { await connect() }
    }

    // MARK: - Pairing (QR JSON + Manual IP/PIN + Relay fallback)

    func pairWithQrJson(_ rawQr: String) async throws {
        guard let data = rawQr.data(using: .utf8),
              let decoded = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let qrType = decoded["type"] as? String,
              (qrType == "bubob_pair_v1" || qrType == "nexo_pair_v1")
        else {
            throw NSError(domain: "BubobPair", code: 1, userInfo: [NSLocalizedDescriptionKey: "QR ini bukan dari Bubob. Buka Control Center → Phone di PC Windows lalu scan QR-nya."])
        }

        let port = (decoded["port"] as? NSNumber)?.intValue ?? 47821
        let pin = (decoded["pin"] as? String) ?? ""
        var hosts: [String] = []
        if let h = decoded["host"] as? String, !h.isEmpty { hosts.append(h) }
        if let arr = decoded["hosts"] as? [String] {
            for h in arr where !h.isEmpty && !hosts.contains(h) { hosts.append(h) }
        }
        let relayCfg = RelayConfig.parse(from: decoded["relay"] as? [String: Any])

        // Try LAN hosts first when on Wi-Fi (or non-LAN hosts on cellular)
        let tryHosts = network.isOnWifi ? hosts : hosts.filter { !PcProfile.isLocalLanHost($0) }
        var lastErr: Error?
        for host in tryHosts {
            do {
                let others = hosts.filter { $0 != host }
                try await pairManual(host: host, port: port, pin: pin, fallbackHosts: others, relay: relayCfg)
                return
            } catch {
                lastErr = error
            }
        }

        // Different network (4G/5G or isolated Wi-Fi): pair directly over Supabase Relay!
        if let relayCfg {
            try await pairOverRelay(relay: relayCfg, pin: pin, hosts: hosts, port: port)
            return
        }

        throw lastErr ?? NSError(domain: "BubobPair", code: 2, userInfo: [NSLocalizedDescriptionKey: "Tidak bisa menjangkau PC Windows. Pastikan satu Wi-Fi atau aktifkan Supabase Relay di PC."])
    }

    func pairManual(
        host: String,
        port: Int = 47821,
        pin: String,
        fallbackHosts: [String] = [],
        relay: RelayConfig? = nil
    ) async throws {
        let cleanHost = host.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard !cleanHost.isEmpty else {
            throw NSError(domain: "BubobPair", code: 3, userInfo: [NSLocalizedDescriptionKey: "Masukkan IP PC Windows terlebih dahulu."])
        }

        let temp = PcProfile(host: cleanHost, port: port, token: "", pcName: "Windows PC", fallbackHosts: fallbackHosts, relay: relay)
        guard let url = URL(string: "\(temp.httpBase())/api/pair") else {
            throw NSError(domain: "BubobPair", code: 4, userInfo: [NSLocalizedDescriptionKey: "Format alamat PC tidak valid."])
        }

        var req = URLRequest(url: url, timeoutInterval: 5)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "pin": pin.trimmingCharacters(in: .whitespacesAndNewlines),
            "deviceName": deviceName,
        ])

        let (respData, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse else {
            throw NSError(domain: "BubobPair", code: 5, userInfo: [NSLocalizedDescriptionKey: "Respon server tidak valid."])
        }
        let json = (try? JSONSerialization.jsonObject(with: respData) as? [String: Any]) ?? [:]
        guard http.statusCode == 200, let token = json["token"] as? String, !token.isEmpty else {
            let msg = (json["error"] as? String) ?? "Pairing gagal (HTTP \(http.statusCode)). Cek PIN 6 digit di PC."
            throw NSError(domain: "BubobPair", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: msg])
        }

        let pcName = (json["pcName"] as? String) ?? "Windows PC"
        let saved = PcProfile(host: cleanHost, port: port, token: token, pcName: pcName, fallbackHosts: fallbackHosts, relay: relay)
        saveProfile(saved)
        await connect()
    }

    private func pairOverRelay(relay cfg: RelayConfig, pin: String, hosts: [String], port: Int) async throws {
        let link = RelayLink(config: cfg, token: nil, deviceName: deviceName, onEvents: { _ in }, onStatus: { _ in })
        defer { link.stop(sayBye: false) }
        link.start()
        try await link.waitJoined(timeoutSec: 12)
        let res = try await link.pair(pin: pin.trimmingCharacters(in: .whitespacesAndNewlines), deviceName: deviceName)
        let saved = PcProfile(
            host: hosts.first ?? "",
            port: port,
            token: res.token,
            pcName: res.pcName ?? "Windows PC",
            fallbackHosts: Array(hosts.dropFirst()),
            relay: cfg
        )
        saveProfile(saved)
        await connect()
    }

    func unpair() {
        stopScreenStream()
        stopLiveTalk()
        connectGen += 1
        disconnectLanWs()
        stopRelay()
        reconnectTimer?.invalidate()
        reconnectTimer = nil
        profile = nil
        activeHost = nil
        lanLatencyMs = nil
        isConnected = false
        isConnecting = false
        viaRelay = false
        lastError = nil
        pcLastSeen = nil
        snapshot = HubSnapshot()
        UserDefaults.standard.removeObject(forKey: Self.profileKey)
    }

    private func saveProfile(_ p: PcProfile) {
        self.profile = p
        if let encoded = try? JSONEncoder().encode(p) {
            UserDefaults.standard.set(encoded, forKey: Self.profileKey)
        }
    }

    // MARK: - Smart Network Engine (Wi-Fi Priority + Zero-Downtime Promotion + 0ms Cellular Relay)

    func setForeground(_ fg: Bool) {
        guard foreground != fg else { return }
        foreground = fg
        if let relay {
            if fg { relay.resume() } else { relay.pause() }
        }
        if fg && profile != nil {
            if !isConnected {
                Task { await connect() }
            } else if viaRelay && network.isOnWifi {
                // Returned to foreground on Wi-Fi while on Relay -> immediately try promoting to Wi-Fi!
                Task { await connect(preferWifiUpgrade: true) }
            }
        }
    }

    /// Explicitly checks if PC is reachable on local Wi-Fi right now and promotes immediately.
    func preferWifiNow() async {
        guard profile != nil else { return }
        await connect(preferWifiUpgrade: false)
    }

    func connect(backgroundProbe: Bool = false, preferWifiUpgrade: Bool = false) async {
        guard let prof = profile else { return }
        let isSilentUpgrade = (backgroundProbe || preferWifiUpgrade) && viaRelay && isConnected

        // Keep existing Relay alive during silent upgrade probes so user has 0ms downtime!
        if !isSilentUpgrade {
            connectGen += 1
            disconnectLanWs()
            if !viaRelay {
                isConnecting = true
                lastError = nil
            }
        }
        let gen = connectGen

        let onWifi = network.isOnWifi
        let candidates = prof.prioritizedHosts(onWifi: onWifi)

        var winning: (host: String, latencyMs: Int)?
        if !candidates.isEmpty {
            // Generous 3.5s on Wi-Fi so Local Network permission dialog doesn't force Relay prematurely.
            // Fast 1.8s for non-LAN remote hosts on cellular, or 2.0s during background upgrade probe.
            let timeoutSec: TimeInterval = isSilentUpgrade ? 2.0 : (onWifi ? 3.5 : 1.8)
            winning = await probeDirectHosts(candidates: candidates, prof: prof, timeoutSec: timeoutSec)
        }

        guard gen == connectGen, profile?.token == prof.token else { return }

        if let found = winning {
            // Promote to direct Wi-Fi LAN! Open LAN WS first, then cleanly stop Relay.
            activeHost = found.host
            lanLatencyMs = found.latencyMs
            if found.host != prof.host {
                var updated = prof
                updated.host = found.host
                updated.fallbackHosts = prof.allCandidateHosts.filter { $0 != found.host }
                saveProfile(updated)
            }
            let wasRelay = viaRelay
            stopRelay()
            openLanWebSocket(host: found.host, prof: profile ?? prof)
            if wasRelay {
                showToast("Beralih ke Wi-Fi Lokal (\(found.latencyMs)ms)")
            }
            Task { await syncRelayConfigFromLan(host: found.host, prof: profile ?? prof) }
        } else if isSilentUpgrade {
            // Stay smoothly on Relay; background timer will retry when on Wi-Fi.
            return
        } else if prof.relay != nil {
            lanLatencyMs = nil
            startRelay(prof, forceRestart: !backgroundProbe && relay != nil && !(relay?.isReady ?? false))
        } else {
            lanLatencyMs = nil
            isConnected = false
            isConnecting = false
            lastError = onWifi ? "PC tidak merespons di Wi-Fi (\(prof.host))" : "Aktifkan Wi-Fi atau Supabase Relay di PC"
            scheduleReconnect()
        }
    }

    private func probeDirectHosts(
        candidates: [String],
        prof: PcProfile,
        timeoutSec: TimeInterval
    ) async -> (host: String, latencyMs: Int)? {
        await withTaskGroup(of: (String, Int)?.self) { group in
            for host in candidates {
                group.addTask {
                    guard let url = URL(string: "\(prof.httpBase(for: host))/api/health") else { return nil }
                    var req = URLRequest(url: url, timeoutInterval: timeoutSec)
                    req.cachePolicy = .reloadIgnoringLocalCacheData
                    let started = Date()
                    do {
                        let (_, resp) = try await URLSession.shared.data(for: req)
                        if let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                            let ms = max(1, Int(Date().timeIntervalSince(started) * 1000))
                            return (host, ms)
                        }
                    } catch {}
                    return nil
                }
            }
            for await found in group {
                if let hit = found {
                    group.cancelAll()
                    return hit
                }
            }
            return nil
        }
    }

    private func openLanWebSocket(host: String, prof: PcProfile) {
        guard let url = URL(string: prof.wsUrl(for: host)) else { return }
        disconnectLanWs()

        let cfg = URLSessionConfiguration.default
        cfg.waitsForConnectivity = false
        cfg.timeoutIntervalForRequest = 10
        let sess = URLSession(configuration: cfg)
        let task = sess.webSocketTask(with: url)
        task.maximumMessageSize = 8 * 1024 * 1024
        self.wsSession = sess
        self.wsTask = task
        self.lastWsRawByType.removeAll()
        task.resume()

        isConnected = true
        isConnecting = false
        viaRelay = false
        lastError = nil
        pcLastSeen = nil

        // Keepalive ping every 15s to detect dead LAN sockets immediately
        lanPingTimer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self, weak task] _ in
            guard let self, let task else { return }
            let pingStart = Date()
            task.sendPing { [weak self] err in
                Task { @MainActor in
                    guard let self, self.wsTask === task else { return }
                    if err != nil {
                        self.handleLanDisconnected()
                    } else {
                        self.lanLatencyMs = max(1, Int(Date().timeIntervalSince(pingStart) * 1000))
                    }
                }
            }
        }

        receiveLanLoop(task)
    }

    private func receiveLanLoop(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.wsTask === task else { return }
                switch result {
                case .success(let msg):
                    switch msg {
                    case .string(let text): self.handleWsPayload(text)
                    case .data(let data):
                        if let text = String(data: data, encoding: .utf8) {
                            self.handleWsPayload(text)
                        }
                    @unknown default: break
                    }
                    self.receiveLanLoop(task)
                case .failure:
                    self.handleLanDisconnected()
                }
            }
        }
    }

    private func handleLanDisconnected() {
        disconnectLanWs()
        lanLatencyMs = nil
        isConnected = false
        isConnecting = false
        screenStore.active = false
        stopLiveTalk()
        if let prof = profile, prof.relay != nil {
            startRelay(prof, forceRestart: true)
        } else {
            lastError = "Koneksi Wi-Fi terputus"
            scheduleReconnect()
        }
    }

    private func disconnectLanWs() {
        lanPingTimer?.invalidate()
        lanPingTimer = nil
        lanMouseTimer?.invalidate()
        lanMouseTimer = nil
        wsTask?.cancel(with: .normalClosure, reason: nil)
        wsTask = nil
        wsSession?.invalidateAndCancel()
        wsSession = nil
    }

    private func scheduleReconnect() {
        reconnectTimer?.invalidate()
        reconnectTimer = Timer.scheduledTimer(withTimeInterval: 4, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self, !self.isConnected, !self.viaRelay, self.foreground else { return }
                await self.connect()
            }
        }
    }

    // MARK: - Supabase Relay Transport

    private func startRelay(_ prof: PcProfile, forceRestart: Bool) {
        guard let cfg = prof.relay else { return }
        startDirectProbe()
        if let existing = relay {
            if !forceRestart { return }
            existing.stop(sayBye: false)
            relay = nil
        }

        viaRelay = true
        isConnected = false
        isConnecting = true
        lastWsRawByType.removeAll()
        lastError = "Menghubungkan via internet (Supabase Relay)…"

        let link = RelayLink(
            config: cfg,
            token: prof.token,
            deviceName: deviceName,
            onEvents: { [weak self] items in
                Task { @MainActor in
                    guard let self, self.viaRelay else { return }
                    for item in items {
                        self.handleWsObject(item, rawKey: nil)
                    }
                }
            },
            onStatus: { [weak self] st in
                Task { @MainActor in
                    guard let self, self.viaRelay else { return }
                    if st.ready {
                        self.isConnected = true
                        self.isConnecting = false
                        self.lastError = nil
                        self.pcLastSeen = nil
                    } else if let err = st.error {
                        self.isConnected = false
                        self.isConnecting = false
                        self.lastError = err
                    } else {
                        self.isConnected = false
                        self.isConnecting = true
                        self.screenStore.active = false
                        self.lastError = st.joined ? "Menunggu PC Windows online via internet…" : "Menghubungkan ke Supabase Relay…"
                        Task {
                            if let seen = await RelayLink.fetchPcLastSeen(config: cfg), !self.isConnected {
                                self.pcLastSeen = seen
                            }
                        }
                    }
                }
            }
        )
        relay = link
        link.start()
        if !foreground { link.pause() }
    }

    private func stopRelay() {
        directProbeTimer?.invalidate()
        directProbeTimer = nil
        relay?.stop(sayBye: true)
        relay = nil
        viaRelay = false
    }

    /// Smart Wi-Fi promotion timer: checks every 8s when on Wi-Fi so the phone switches
    /// back to ultra-fast local Wi-Fi as soon as the PC is reachable on the same LAN.
    private func startDirectProbe() {
        guard directProbeTimer == nil else { return }
        directProbeTimer = Timer.scheduledTimer(withTimeInterval: 8, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.viaRelay, self.foreground, self.profile != nil else { return }
                // Only probe aggressively while on Wi-Fi! On cellular save battery.
                guard self.network.isOnWifi else { return }
                await self.connect(backgroundProbe: true)
            }
        }
    }

    private func syncRelayConfigFromLan(host: String, prof: PcProfile) async {
        guard let url = URL(string: "\(prof.httpBase(for: host))/api/relay-config") else { return }
        var req = URLRequest(url: url, timeoutInterval: 4)
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard let http = resp as? HTTPURLResponse, http.statusCode == 200,
                  let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            else { return }
            let fresh = RelayConfig.parse(from: obj["relay"] as? [String: Any])
            guard var current = self.profile, current.token == prof.token, current.relay != fresh else { return }
            current.relay = fresh
            saveProfile(current)
        } catch {}
    }

    // MARK: - Inbound WS / Relay Frame Handling (Deduplicated & Zero-Lag)

    private func handleWsPayload(_ raw: String) {
        guard let data = raw.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return }
        handleWsObject(obj, rawKey: raw)
    }

    private func handleWsObject(_ map: [String: Any], rawKey: String?) {
        guard let type = map["type"] as? String else { return }
        let data = map["data"]

        // Hot path: live PC screen frames ONLY update `screenStore` (never `BubobController`!)
        if type == "screen_frame", let d = data as? [String: Any] {
            let rawJpeg = (d["jpeg"] as? String) ?? (d["dataBase64"] as? String) ?? ""
            guard !rawJpeg.isEmpty else { return }
            let b64: String
            if rawJpeg.hasPrefix("data:"), let comma = rawJpeg.firstIndex(of: ",") {
                b64 = String(rawJpeg[rawJpeg.index(after: comma)...])
            } else {
                b64 = rawJpeg
            }
            if let imgData = Data(base64Encoded: b64), let img = UIImage(data: imgData) {
                screenStore.active = true
                screenStore.frame = ScreenFrameData(
                    image: img,
                    width: (d["w"] as? NSNumber)?.intValue ?? Int(img.size.width),
                    height: (d["h"] as? NSNumber)?.intValue ?? Int(img.size.height),
                    seq: (d["seq"] as? NSNumber)?.intValue ?? ((screenStore.frame?.seq ?? 0) + 1),
                    cursorX: (d["cx"] as? NSNumber)?.doubleValue,
                    cursorY: (d["cy"] as? NSNumber)?.doubleValue,
                    receivedAt: Date()
                )
            }
            return
        }

        if type == "screen_state", let d = data as? [String: Any] {
            screenStore.active = (d["active"] as? Bool) ?? false
            if let f = (d["fps"] as? NSNumber)?.intValue { screenStore.fps = f }
            return
        }

        if type == "voice", let d = data as? [String: Any], (d["active"] as? Bool) == false, liveTalkActive {
            stopLiveTalk()
            return
        }

        // Deduplicate unchanged periodic payloads so SwiftUI never wastes CPU re-rendering
        if let rawKey, type != "snapshot" {
            if lastWsRawByType[type] == rawKey { return }
            lastWsRawByType[type] = rawKey
        }

        switch type {
        case "snapshot":
            if let d = data as? [String: Any] {
                lastWsRawByType.removeAll()
                snapshot = HubSnapshot.parse(d)
            }
        case "telemetry":
            if let d = data as? [String: Any] { snapshot.telemetry = TelemetryData.parse(d) }
        case "coding":
            if let d = data as? [String: Any] { snapshot.coding = CodingStats.parse(d) }
        case "ai":
            if let d = data as? [String: Any] { snapshot.ai = AiTokenStats.parse(d) }
        case "pomodoro":
            if let d = data as? [String: Any] { snapshot.pomodoro = PomodoroState.parse(d) }
        case "audio":
            if let d = data as? [String: Any] { snapshot.audio = AudioState.parse(d) }
        case "brightness":
            if let d = data as? [String: Any] { snapshot.brightness = BrightnessState.parse(d) }
        case "media":
            if let d = data as? [String: Any] { snapshot.media = MediaNowPlaying.parse(d) }
        case "lyrics":
            if let d = data as? [String: Any] { snapshot.lyrics = SyncedLyricsState.parse(d) }
        case "mic":
            if let d = data as? [String: Any] { snapshot.mic = MicState.parse(d) }
        case "monev":
            if let d = data as? [String: Any] { snapshot.monev = MonevBridgeState.parse(d) }
        case "shutdown_timer":
            if let d = data as? [String: Any] { snapshot.shutdownTimer = ShutdownTimerState.parse(d) }
        case "prayer":
            snapshot.prayer = PrayerTimesState.parse(data)
        case "downloads":
            snapshot.downloads = PcDownloadItem.parseList(data)
        case "reminders":
            if let arr = data as? [[String: Any]] { snapshot.reminders = arr.map(ReminderItem.parse) }
        case "appearance":
            if let d = data as? [String: Any] { snapshot.appearance = AppearanceConfig.parse(d) }
        case "relayStatus", "relay_status":
            if let d = data as? [String: Any] { snapshot.relayStatus = RelayStatusInfo.parse(d) }
        case "agents":
            if let arr = data as? [[String: Any]] { snapshot.agents = arr.map(LiveAgentSession.parse) }
        case "agent_feed":
            if let d = data as? [String: Any] { snapshot.agentFeed = AgentFeed.parse(d) }
        case "agent_runs":
            if let arr = data as? [[String: Any]] { snapshot.agentRuns = arr.map(AgentRun.parse) }
        case "approvals":
            if let arr = data as? [[String: Any]] { snapshot.pendingApprovals = arr.map(PendingApprovalItem.parse) }
        case "meetings":
            if let arr = data as? [[String: Any]] { snapshot.meetings = arr.map(MeetingNote.parse) }
        case "files":
            if let arr = data as? [[String: Any]] { snapshot.files = arr.map(TransferFileItem.parse) }
        case "screenshots":
            if let arr = data as? [[String: Any]] { snapshot.screenshots = arr.map(SyncedScreenshotItem.parse) }
        case "timers":
            snapshot.timers = TimerItem.parseList(data)
        case "keep_awake", "keepAwakeUntil":
            snapshot.keepAwakeUntil = parseKeepAwakeUntil(data)
        case "privacy_blur", "privacyBlur":
            if let b = data as? Bool {
                snapshot.privacyBlur = b
            } else if let d = data as? [String: Any] {
                snapshot.privacyBlur = (d["on"] as? Bool) ?? (d["active"] as? Bool) ?? false
            }
        case "standby":
            if let d = data as? [String: Any] { snapshot.standbyActive = (d["active"] as? Bool) ?? false }
        default:
            break
        }
    }

    // MARK: - Transport Primitives (LAN or Supabase Relay)

    func sendWs(_ type: String, data: [String: Any] = [:]) {
        if viaRelay, let relay {
            relay.sendWs(type: type, data: data)
            return
        }
        // Coalesce mouse_move at 60Hz (16ms) on LAN so cursor motion stays silky without flooding Windows!
        if type == "mouse_move" {
            lanMouseDx += (data["dx"] as? Int) ?? 0
            lanMouseDy += (data["dy"] as? Int) ?? 0
            if lanMouseTimer == nil {
                lanMouseTimer = Timer.scheduledTimer(withTimeInterval: 0.016, repeats: false) { [weak self] _ in
                    Task { @MainActor in self?.flushLanMouse() }
                }
            }
            return
        }
        flushLanMouse()
        sendLanWsRaw(type, data: data)
    }

    private func flushLanMouse() {
        lanMouseTimer?.invalidate()
        lanMouseTimer = nil
        guard lanMouseDx != 0 || lanMouseDy != 0 else { return }
        let dx = lanMouseDx
        let dy = lanMouseDy
        lanMouseDx = 0
        lanMouseDy = 0
        sendLanWsRaw("mouse_move", data: ["dx": dx, "dy": dy])
    }

    private func sendLanWsRaw(_ type: String, data: [String: Any]) {
        guard let wsTask,
              let json = try? JSONSerialization.data(withJSONObject: ["type": type, "data": data]),
              let str = String(data: json, encoding: .utf8)
        else { return }
        wsTask.send(.string(str)) { _ in }
    }

    @discardableResult
    func apiRequest(method: String, path: String, body: [String: Any]? = nil, timeoutSec: TimeInterval = 15) async throws -> Any? {
        if viaRelay, let relay {
            if method != "GET" && method != "POST" && method != "DELETE" {
                throw NSError(domain: "BubobAPI", code: 415, userInfo: [NSLocalizedDescriptionKey: "Aksi ini hanya tersedia saat terhubung di satu Wi-Fi dengan PC."])
            }
            let res = try await relay.request(method: method, path: path, body: body, timeoutSec: max(15, timeoutSec))
            if res.status >= 400 {
                let err = ((res.body as? [String: Any])?["error"] as? String) ?? "Request gagal (\(res.status))"
                throw NSError(domain: "BubobAPI", code: res.status, userInfo: [NSLocalizedDescriptionKey: err])
            }
            return res.body
        }

        guard let prof = profile else {
            throw NSError(domain: "BubobAPI", code: 0, userInfo: [NSLocalizedDescriptionKey: "Belum terhubung ke PC."])
        }
        let base = prof.httpBase(for: activeHost)
        guard let url = URL(string: "\(base)\(path)") else {
            throw NSError(domain: "BubobAPI", code: 0, userInfo: [NSLocalizedDescriptionKey: "URL tidak valid"])
        }

        var req = URLRequest(url: url, timeoutInterval: timeoutSec)
        req.httpMethod = method
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 500
        let parsed = try? JSONSerialization.jsonObject(with: data)
        if status >= 400 {
            let err = ((parsed as? [String: Any])?["error"] as? String) ?? "Request gagal (\(status))"
            throw NSError(domain: "BubobAPI", code: status, userInfo: [NSLocalizedDescriptionKey: err])
        }
        return parsed
    }

    // MARK: - High-Level Actions (100% Parity with Desktop & Android)

    func refreshSnapshot() async {
        do {
            if let d = try await apiRequest(method: "GET", path: "/api/snapshot") as? [String: Any] {
                snapshot = HubSnapshot.parse(d)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runMonev(_ action: String, payload: [String: Any] = [:], successMsg: String) async {
        do {
            let res = try await apiRequest(
                method: "POST",
                path: "/api/monev/command",
                body: ["action": action, "payload": payload],
                timeoutSec: 50
            )
            if let d = (res as? [String: Any])?["state"] as? [String: Any] {
                snapshot.monev = MonevBridgeState.parse(d)
            }
            showToast(successMsg)
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func mediaAction(_ action: String) async {
        _ = try? await apiRequest(method: "POST", path: "/api/media", body: ["action": action])
    }

    func setMasterVolume(_ volume: Int? = nil, muted: Bool? = nil, throttled: Bool = false) {
        if throttled && Date().timeIntervalSince(volumeThrottleAt) < 0.06 { return }
        volumeThrottleAt = Date()
        var payload: [String: Any] = [:]
        if let volume { payload["volume"] = volume; snapshot.audio.masterVolume = volume }
        if let muted { payload["muted"] = muted; snapshot.audio.masterMuted = muted }
        lastWsRawByType.removeValue(forKey: "audio")
        sendWs("volume_master", data: payload)
    }

    func setAppVolume(pid: Int, volume: Int? = nil, muted: Bool? = nil) {
        var payload: [String: Any] = ["pid": pid]
        if let volume { payload["volume"] = volume }
        if let muted { payload["muted"] = muted }
        lastWsRawByType.removeValue(forKey: "audio")
        sendWs("volume_app", data: payload)
    }

    func loadAudioDevices() async {
        if let res = try? await apiRequest(method: "GET", path: "/api/audio/devices") as? [String: Any],
           let outputs = res["outputs"] as? [[String: Any]] {
            audioOutputs = outputs.map(AudioOutputDevice.parse)
        }
    }

    func setAudioOutputDevice(deviceId: String, name: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/audio/device", body: ["deviceId": deviceId])
            await loadAudioDevices()
            showToast("Output audio: \(name)")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func setBrightness(_ value: Int, throttled: Bool = false) {
        if throttled && Date().timeIntervalSince(brightThrottleAt) < 0.06 { return }
        brightThrottleAt = Date()
        snapshot.brightness.brightness = value
        lastWsRawByType.removeValue(forKey: "brightness")
        sendWs("brightness_set", data: ["brightness": value])
    }

    func toggleMicMute() async {
        do {
            if let d = try await apiRequest(method: "POST", path: "/api/mic", body: ["toggle": true]) as? [String: Any] {
                snapshot.mic = MicState.parse(d)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    /// Keeps PC awake: nil = off, 0 = forever until turned off, >0 = minutes.
    func setKeepAwake(minutes: Int?) {
        lastWsRawByType.removeValue(forKey: "keep_awake")
        lastWsRawByType.removeValue(forKey: "keepAwakeUntil")
        sendWs("keep_awake", data: ["minutes": minutes ?? NSNull()])
        if let m = minutes {
            snapshot.keepAwakeUntil = m <= 0 ? 0 : Int64(Date().timeIntervalSince1970 * 1000.0) + Int64(m * 60_000)
            showToast(m <= 0 ? "Keep Awake aktif tanpa batas" : "Keep Awake aktif \(m) menit")
        } else {
            snapshot.keepAwakeUntil = nil
            showToast("Keep Awake dimatikan")
        }
    }

    func togglePrivacyBlur() {
        let next = !snapshot.privacyBlur
        snapshot.privacyBlur = next
        lastWsRawByType.removeValue(forKey: "privacy_blur")
        lastWsRawByType.removeValue(forKey: "privacyBlur")
        // Desktop apiServer expects { on: Boolean }!
        sendWs("privacy_blur", data: ["on": next])
        showToast(next ? "Privacy Blur dinyalakan" : "Privacy Blur dimatikan")
    }

    func toggleStandby() async {
        let next = !snapshot.standbyActive
        do {
            let res = try await apiRequest(method: "POST", path: "/api/standby", body: ["active": next])
            if let val = (res as? [String: Any])?["standbyActive"] as? Bool {
                snapshot.standbyActive = val
            } else {
                snapshot.standbyActive = next
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func pomodoroAction(_ action: String, phase: String? = nil) async {
        var body: [String: Any] = ["action": action]
        if let phase { body["phase"] = phase }
        if let d = try? await apiRequest(method: "POST", path: "/api/pomodoro", body: body) as? [String: Any] {
            snapshot.pomodoro = PomodoroState.parse(d)
        }
    }

    func startTimer(minutes: Int, label: String) {
        sendWs("timer_start", data: ["minutes": minutes, "label": label])
        showToast("Timer \(minutes)m dimulai di PC")
    }

    func pauseTimer(id: String, paused: Bool) {
        lastWsRawByType.removeValue(forKey: "timers")
        sendWs("timer_pause", data: ["id": id, "paused": paused])
    }

    func cancelTimer(id: String) {
        lastWsRawByType.removeValue(forKey: "timers")
        sendWs("timer_cancel", data: ["id": id])
        snapshot.timers.removeAll { $0.id == id }
    }

    func powerAction(_ action: String, label: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/power", body: ["action": action])
            showToast("\(label) dikirim ke PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func schedulePowerTimer(action: String, minutes: Int) async {
        do {
            if let d = try await apiRequest(method: "POST", path: "/api/power/timer", body: ["action": action, "minutes": minutes]) as? [String: Any] {
                snapshot.shutdownTimer = ShutdownTimerState.parse(d)
            }
            showToast("Jadwal \(action) dalam \(minutes) menit aktif")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func cancelPowerTimer() async {
        do {
            if let d = try await apiRequest(method: "DELETE", path: "/api/power/timer") as? [String: Any] {
                snapshot.shutdownTimer = ShutdownTimerState.parse(d)
            }
            showToast("Jadwal power dibatalkan")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func addReminder(title: String, minutesFromNow: Int) async {
        let dueAt = Int64(Date().timeIntervalSince1970 * 1000.0) + Int64(minutesFromNow * 60_000)
        do {
            let res = try await apiRequest(method: "POST", path: "/api/reminders", body: ["title": title, "dueAt": dueAt])
            if let arr = (res as? [String: Any])?["reminders"] as? [[String: Any]] {
                snapshot.reminders = arr.map(ReminderItem.parse)
            }
            showToast("Pengingat ditambahkan ke PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func completeReminder(id: String) async {
        do {
            let res = try await apiRequest(method: "POST", path: "/api/reminders/\(id)/done")
            if let arr = (res as? [String: Any])?["reminders"] as? [[String: Any]] {
                snapshot.reminders = arr.map(ReminderItem.parse)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func calibrateAntigravityQuota(remainingPercent: Double) async {
        do {
            let res = try await apiRequest(method: "POST", path: "/api/ai/quota/calibrate", body: ["remainingPercent": remainingPercent])
            if let aiDict = (res as? [String: Any])?["ai"] as? [String: Any] {
                snapshot.ai = AiTokenStats.parse(aiDict)
            }
            showToast("Kuota Antigravity dikalibrasi ke \(Int(remainingPercent))%")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func askPcScreen(question: String, includeScreen: Bool = true) async {
        do {
            let res = try await apiRequest(
                method: "POST",
                path: "/api/screen-chat",
                body: ["question": question, "includeScreen": includeScreen],
                timeoutSec: 60
            )
            lastAskAnswer = ((res as? [String: Any])?["answer"] as? String) ?? "(Tidak ada jawaban)"
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runTerminalCommand(_ command: String) async {
        do {
            let res = try await apiRequest(method: "POST", path: "/api/terminal/run", body: ["command": command], timeoutSec: 30) as? [String: Any]
            let out = (res?["stdout"] as? String) ?? ""
            let err = (res?["stderr"] as? String) ?? ""
            let code = (res?["exitCode"] as? NSNumber)?.intValue ?? 0
            let combined = [out, err.isEmpty ? "" : "ERR:\n\(err)"].filter { !$0.isEmpty }.joined(separator: "\n")
            lastTerminalOutput = combined.isEmpty ? "(exit \(code))" : combined
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runShortcut(_ id: String, name: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/shortcuts/\(id)/run")
            showToast("Membuka \(name) di PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func resolveApproval(id: String, decision: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/agent/approval/\(id)", body: ["decision": decision])
            snapshot.pendingApprovals.removeAll { $0.id == id }
            showToast(decision == "allow" ? "Disetujui" : "Ditolak")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runAgent(cli: String, prompt: String, cwd: String?) async {
        do {
            var body: [String: Any] = ["cli": cli, "prompt": prompt]
            if let cwd, !cwd.isEmpty { body["cwd"] = cwd }
            _ = try await apiRequest(method: "POST", path: "/api/agents/run", body: body)
            showToast("Perintah dikirim ke \(cli)")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func stopAgentRun(id: String) async {
        _ = try? await apiRequest(method: "POST", path: "/api/agents/stop", body: ["id": id])
    }

    func submitBriefTranscript(title: String?, transcript: String, durationSec: Int) async {
        do {
            var body: [String: Any] = ["transcript": transcript, "durationSec": durationSec]
            if let title, !title.isEmpty { body["title"] = title }
            _ = try await apiRequest(method: "POST", path: "/api/meetings/from-transcript", body: body, timeoutSec: 45)
            await refreshSnapshot()
            showToast("Brief tersimpan & sinkron ke PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func toggleBriefAction(meetingId: String, actionId: String) async {
        do {
            _ = try await apiRequest(method: "PATCH", path: "/api/meetings/\(meetingId)", body: ["toggleActionId": actionId])
            await refreshSnapshot()
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func addBriefAction(meetingId: String, text: String) async {
        do {
            _ = try await apiRequest(method: "PATCH", path: "/api/meetings/\(meetingId)", body: ["addActionText": text])
            await refreshSnapshot()
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func deleteMeeting(id: String) async {
        _ = try? await apiRequest(method: "DELETE", path: "/api/meetings/\(id)")
        snapshot.meetings.removeAll { $0.id == id }
    }

    // MARK: - Clipboard, Screenshots & Remote PC File Explorer

    func pullClipboardFromPc() async {
        do {
            if let res = try await apiRequest(method: "GET", path: "/api/clipboard") as? [String: Any],
               let text = res["text"] as? String {
                lastPcClipboardText = text
                if !text.isEmpty {
                    UIPasteboard.general.string = text
                    showToast("Clipboard PC disalin ke iPhone")
                } else {
                    showToast("Clipboard PC sedang kosong")
                }
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func copyTextToPcClipboard(_ text: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/clipboard", body: ["text": text])
            showToast("Teks disalin ke clipboard PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func capturePcScreenshotNow() async {
        guard !viaRelay else {
            showToast("Ambil screenshot full-res butuh satu Wi-Fi (pakai tab Screen jika via Relay)", error: true)
            return
        }
        guard let prof = profile,
              let url = URL(string: "\(prof.httpBase(for: activeHost))/api/screenshot?maxWidth=1280&quality=75")
        else { return }
        var req = URLRequest(url: url, timeoutInterval: 12)
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, http.statusCode == 200, let img = UIImage(data: data) {
                lastCapturedScreenshot = img
                showToast("Screenshot layar PC berhasil diambil")
            } else {
                showToast("Gagal mengambil screenshot PC", error: true)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func saveFullSyncedScreenshot(item: SyncedScreenshotItem) async {
        guard !viaRelay else {
            showToast("Download screenshot full-res membutuhkan satu Wi-Fi", error: true)
            return
        }
        guard let prof = profile,
              let url = URL(string: "\(prof.httpBase(for: activeHost))/api/screenshots/\(item.id)/image")
        else { return }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, http.statusCode == 200, let img = UIImage(data: data) {
                UIImageWriteToSavedPhotosAlbum(img, nil, nil, nil)
                showToast("Screenshot full-res disimpan ke Photos")
            } else {
                showToast("Gagal memuat gambar full-res", error: true)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func sendScreenshotToPc(_ image: UIImage) async {
        guard !viaRelay else {
            showToast("Upload foto butuh satu jaringan Wi-Fi", error: true)
            return
        }
        guard let prof = profile,
              let jpeg = image.jpegData(compressionQuality: 0.85),
              let url = URL(string: "\(prof.httpBase(for: activeHost))/api/screenshots/upload")
        else { return }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        req.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        req.setValue("iphone-\(Int(Date().timeIntervalSince1970)).jpg", forHTTPHeaderField: "x-screenshot-name")
        req.httpBody = jpeg
        do {
            let (_, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) {
                showToast("Foto terkirim & siap Ctrl+V di PC")
                await refreshSnapshot()
            } else {
                showToast("Gagal mengirim foto", error: true)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func deleteSyncedScreenshot(id: String) async {
        _ = try? await apiRequest(method: "DELETE", path: "/api/screenshots/\(id)")
        snapshot.screenshots.removeAll { $0.id == id }
    }

    func loadFsRoots() async {
        if let res = try? await apiRequest(method: "GET", path: "/api/fs/roots") as? [String: Any],
           let arr = res["roots"] as? [[String: Any]] {
            fsRoots = arr.map(FsBookmark.parse)
        }
    }

    func browseFs(path: String?, query: String? = nil) async {
        fsLoading = true
        defer { fsLoading = false }
        var qs: [String] = []
        if let path, !path.isEmpty, let enc = path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            qs.append("path=\(enc)")
        }
        if let query, !query.trimmingCharacters(in: .whitespaces).isEmpty,
           let enc = query.trimmingCharacters(in: .whitespaces).addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            qs.append("q=\(enc)")
        }
        let suffix = qs.isEmpty ? "" : "?\(qs.joined(separator: "&"))"
        do {
            if let res = try await apiRequest(method: "GET", path: "/api/fs/list\(suffix)") as? [String: Any] {
                fsListing = FsListing.parse(res)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func openFsOnPc(path: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/fs/open", body: ["path": path])
            showToast("Dibuka di PC Windows")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func createFsFolder(parentDir: String, name: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/fs/mkdir", body: ["parentDir": parentDir, "name": name])
            await browseFs(path: parentDir)
            showToast("Folder \(name) dibuat")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func uploadFileToPc(fileUrl: URL, targetDir: String? = nil) async {
        guard !viaRelay else {
            showToast("Upload file membutuhkan satu jaringan Wi-Fi", error: true)
            return
        }
        guard let prof = profile else { return }
        let accessed = fileUrl.startAccessingSecurityScopedResource()
        defer { if accessed { fileUrl.stopAccessingSecurityScopedResource() } }

        guard let bytes = try? Data(contentsOf: fileUrl) else {
            showToast("Gagal membaca file iPhone", error: true)
            return
        }
        let name = fileUrl.lastPathComponent
        let encodedName = name.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? name
        let path: String
        if let dir = targetDir, !dir.isEmpty, let encDir = dir.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            path = "/api/fs/upload?dir=\(encDir)"
        } else {
            path = "/api/files/upload"
        }
        guard let url = URL(string: "\(prof.httpBase(for: activeHost))\(path)") else { return }
        var req = URLRequest(url: url, timeoutInterval: 60)
        req.httpMethod = "POST"
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        req.setValue(encodedName, forHTTPHeaderField: "X-File-Name")
        req.httpBody = bytes
        do {
            let (_, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) {
                showToast("\(name) terupload ke PC")
                if let dir = targetDir, !dir.isEmpty { await browseFs(path: dir) }
                else { await refreshSnapshot() }
            } else {
                showToast("Upload gagal", error: true)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func downloadFileToTemp(apiPath: String, suggestedName: String) async -> URL? {
        guard !viaRelay else {
            showToast("Download file membutuhkan satu jaringan Wi-Fi", error: true)
            return nil
        }
        guard let prof = profile,
              let url = URL(string: "\(prof.httpBase(for: activeHost))\(apiPath)")
        else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 60)
        req.setValue("Bearer \(prof.token)", forHTTPHeaderField: "Authorization")
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard let http = resp as? HTTPURLResponse, http.statusCode == 200 else {
                showToast("Download gagal", error: true)
                return nil
            }
            let dest = FileManager.default.temporaryDirectory.appendingPathComponent(suggestedName)
            try data.write(to: dest)
            return dest
        } catch {
            showToast(error.localizedDescription, error: true)
            return nil
        }
    }

    // MARK: - PC Tools (Ports, Quick Actions, Color Picker, Power Mode)

    func loadPcTools() async {
        if let res = try? await apiRequest(method: "GET", path: "/api/ports") {
            ports = PcPortItem.parseList(res)
        }
        if let res = try? await apiRequest(method: "GET", path: "/api/command/actions") {
            quickActions = QuickCommandAction.parseList(res)
        }
    }

    func killPort(pid: Int) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/ports/kill", body: ["pid": pid])
            await loadPcTools()
            showToast("Proses PID \(pid) dihentikan")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runQuickAction(id: String, title: String) async {
        do {
            let res = try await apiRequest(method: "POST", path: "/api/command/run", body: ["id": id]) as? [String: Any]
            let msg = (res?["message"] as? String)
            showToast((msg?.isEmpty == false) ? msg! : "\(title) dijalankan")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func pickColorOnPc() async {
        do {
            let res = try await apiRequest(method: "POST", path: "/api/capture/color") as? [String: Any]
            let hex = ((res?["color"] as? [String: Any])?["hex"] as? String) ?? ""
            if !hex.isEmpty {
                UIPasteboard.general.string = hex
                showToast("Warna \(hex) disalin ke iPhone")
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func setPcPowerMode(_ mode: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/system/quick", body: ["action": "power_mode", "value": mode])
            showToast("Mode daya PC: \(mode)")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    // MARK: - Live Screen & Live Mic

    func startScreenStream(preset: ScreenQualityPreset? = nil) {
        let q = preset ?? screenStore.quality
        screenStore.quality = q
        screenStore.active = true
        let fps = viaRelay ? min(3, q.fps) : q.fps
        let width = viaRelay ? min(720, q.maxWidth) : q.maxWidth
        sendWs("screen_start", data: ["fps": fps, "maxWidth": width, "quality": q.jpegQuality])
    }

    func stopScreenStream() {
        guard screenStore.active else { return }
        screenStore.active = false
        sendWs("screen_stop")
    }

    func sendScreenPointer(action: String, nx: Double, ny: Double) {
        sendWs("pointer_abs", data: ["action": action, "x": nx, "y": ny])
    }

    func setVoiceGain(_ gain: Double) {
        voiceGain = min(2.5, max(0.3, gain))
        if liveTalkActive {
            sendWs("voice_gain", data: ["gain": voiceGain])
        }
    }

    func startLiveTalk() async {
        guard !viaRelay else {
            showToast("Live Mic membutuhkan satu jaringan Wi-Fi", error: true)
            return
        }
        do {
            sendWs("voice_start", data: ["sampleRate": 16_000, "gain": voiceGain, "speakerName": deviceName])
            liveTalkActive = true
            try await audioMic.startLivePcmStream { [weak self] b64, rms in
                Task { @MainActor in
                    guard let self, self.liveTalkActive else { return }
                    self.micLevelStore.level = rms
                    self.sendWs("voice_chunk", data: ["pcmBase64": b64, "gain": self.voiceGain])
                }
            }
        } catch {
            liveTalkActive = false
            showToast(error.localizedDescription, error: true)
        }
    }

    func stopLiveTalk() {
        guard liveTalkActive else { return }
        liveTalkActive = false
        micLevelStore.level = 0
        audioMic.stopAll()
        sendWs("voice_stop")
    }

    func startSpeechBrief(locale: String) async {
        do {
            liveTranscript = ""
            speechListening = true
            try await audioMic.startSpeechRecognition(
                localeId: locale,
                onPartial: { [weak self] txt in
                    Task { @MainActor in self?.liveTranscript = txt }
                },
                onError: { [weak self] msg in
                    Task { @MainActor in
                        if self?.speechListening == true {
                            self?.speechListening = false
                            self?.showToast(msg, error: true)
                        }
                    }
                }
            )
        } catch {
            speechListening = false
            showToast(error.localizedDescription, error: true)
        }
    }

    func stopSpeechBrief() {
        speechListening = false
        audioMic.stopAll()
    }
}
