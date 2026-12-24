import Foundation
import SwiftUI
import UIKit

/// Main iPhone-to-Windows Bubob state & transport controller.
/// Connects directly over LAN Wi-Fi (`ws://<ip>:47821/ws`) and fails over in ~2.5s
/// to Bubob Relay v1 (end-to-end encrypted over the owner's Supabase project).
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
    @Published var lastError: String?
    @Published var pcLastSeen: PcLastSeen?
    @Published var toastMessage: String?
    @Published var toastIsError = false

    // Live screen & mic state
    @Published var screenImage: UIImage?
    @Published var screenActive = false
    @Published var liveTalkActive = false
    @Published var liveTalkLevel: Double = 0
    @Published var speechListening = false
    @Published var liveTranscript = ""

    // Loaded on demand
    @Published var ports: [PcPortItem] = []
    @Published var quickActions: [QuickCommandAction] = []

    let audioMic = AudioMicService()

    private var wsSession: URLSession?
    private var wsTask: URLSessionWebSocketTask?
    private var relay: RelayLink?
    private var connectGen = 0
    private var reconnectTimer: Timer?
    private var directProbeTimer: Timer?
    private var foreground = true
    private var activeHost: String?
    private var toastTimer: Timer?

    init() {
        if let savedName = UserDefaults.standard.string(forKey: Self.deviceNameKey), !savedName.isEmpty {
            self.deviceName = savedName
        }
        if let data = UserDefaults.standard.data(forKey: Self.profileKey),
           let decoded = try? JSONDecoder().decode(PcProfile.self, from: data) {
            self.profile = decoded
            Task { await connect() }
        }
    }

    var isPaired: Bool { profile != nullProfile }
    private var nullProfile: PcProfile? { nil }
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

        var lastErr: Error?
        for host in hosts {
            do {
                let others = hosts.filter { $0 != host }
                try await pairManual(host: host, port: port, pin: pin, fallbackHosts: others, relay: relayCfg)
                return
            } catch {
                lastErr = error
            }
        }

        // Different network (4G/5G): pair directly over Supabase Relay!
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

    // MARK: - Connection Lifecycle (LAN first, 2.5s failover to Supabase Relay)

    func setForeground(_ fg: Bool) {
        guard foreground != fg else { return }
        foreground = fg
        if let relay {
            if fg { relay.resume() } else { relay.pause() }
        }
        if fg && !isConnected && profile != nil {
            Task { await connect() }
        }
    }

    func connect(backgroundProbe: Bool = false) async {
        guard let prof = profile else { return }
        connectGen += 1
        let gen = connectGen

        disconnectLanWs()
        if !viaRelay {
            isConnecting = true
            lastError = nil
        }

        let candidates = prof.allCandidateHosts
        let timeoutSec: TimeInterval = (prof.relay != nil) ? 2.5 : 4.5

        var winningHost: String?
        if !candidates.isEmpty {
            winningHost = await probeLanHosts(candidates: candidates, prof: prof, timeoutSec: timeoutSec)
        }

        guard gen == connectGen, profile?.token == prof.token else { return }

        if let host = winningHost {
            stopRelay()
            activeHost = host
            if host != prof.host {
                var updated = prof
                updated.host = host
                updated.fallbackHosts = candidates.filter { $0 != host }
                saveProfile(updated)
            }
            openLanWebSocket(host: host, prof: profile ?? prof)
            Task { await syncRelayConfigFromLan(host: host, prof: profile ?? prof) }
        } else if prof.relay != nil {
            startRelay(prof, forceRestart: !backgroundProbe && relay != nil && !(relay?.isReady ?? false))
        } else {
            isConnected = false
            isConnecting = false
            lastError = "Tidak bisa menjangkau \(prof.host)"
            scheduleReconnect()
        }
    }

    private func probeLanHosts(candidates: [String], prof: PcProfile, timeoutSec: TimeInterval) async -> String? {
        await withTaskGroup(of: String?.self) { group in
            for host in candidates {
                group.addTask {
                    guard let url = URL(string: "\(prof.httpBase(for: host))/api/health") else { return nil }
                    var req = URLRequest(url: url, timeoutInterval: timeoutSec)
                    req.cachePolicy = .reloadIgnoringLocalCacheData
                    do {
                        let (_, resp) = try await URLSession.shared.data(for: req)
                        if let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                            return host
                        }
                    } catch {}
                    return nil
                }
            }
            for await found in group {
                if let host = found {
                    group.cancelAll()
                    return host
                }
            }
            return nil
        }
    }

    private func openLanWebSocket(host: String, prof: PcProfile) {
        guard let url = URL(string: prof.wsUrl(for: host)) else { return }
        let cfg = URLSessionConfiguration.default
        cfg.waitsForConnectivity = false
        let sess = URLSession(configuration: cfg)
        let task = sess.webSocketTask(with: url)
        self.wsSession = sess
        self.wsTask = task
        task.resume()

        isConnected = true
        isConnecting = false
        viaRelay = false
        lastError = nil
        pcLastSeen = nil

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
                    self.disconnectLanWs()
                    self.isConnected = false
                    self.isConnecting = false
                    self.screenActive = false
                    self.stopLiveTalk()
                    if let prof = self.profile, prof.relay != nil {
                        self.startRelay(prof, forceRestart: true)
                    } else {
                        self.lastError = "Koneksi Wi-Fi terputus"
                        self.scheduleReconnect()
                    }
                }
            }
        }
    }

    private func disconnectLanWs() {
        wsTask?.cancel(with: .normalClosure, reason: nil)
        wsTask = nil
        wsSession?.invalidateAndCancel()
        wsSession = nil
    }

    private func scheduleReconnect() {
        reconnectTimer?.invalidate()
        reconnectTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: false) { [weak self] _ in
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
        lastError = "Menghubungkan via internet (Supabase Relay)…"

        let link = RelayLink(
            config: cfg,
            token: prof.token,
            deviceName: deviceName,
            onEvents: { [weak self] items in
                Task { @MainActor in
                    guard let self, self.viaRelay else { return }
                    for item in items {
                        self.handleWsObject(item)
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
                        self.screenActive = false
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

    private func startDirectProbe() {
        guard directProbeTimer == nil else { return }
        directProbeTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.viaRelay, self.foreground, self.profile != nil else { return }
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

    // MARK: - Inbound WS / Relay Frame Handling

    private func handleWsPayload(_ raw: String) {
        guard let data = raw.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return }
        handleWsObject(obj)
    }

    private func handleWsObject(_ map: [String: Any]) {
        guard let type = map["type"] as? String else { return }
        let data = map["data"]

        if type == "screen_frame", let d = data as? [String: Any],
           let b64 = d["dataBase64"] as? String,
           let imgData = Data(base64Encoded: b64),
           let img = UIImage(data: imgData) {
            self.screenImage = img
            self.screenActive = true
            return
        }

        switch type {
        case "snapshot":
            if let d = data as? [String: Any] { snapshot = HubSnapshot.parse(d) }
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
            if let arr = data as? [[String: Any]] { snapshot.timers = arr.map(TimerItem.parse) }
        case "keep_awake":
            if let d = data as? [String: Any] { snapshot.keepAwakeUntil = (d["until"] as? NSNumber)?.int64Value }
        case "privacy_blur":
            if let d = data as? [String: Any] { snapshot.privacyBlur = (d["active"] as? Bool) ?? false }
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
        guard let wsTask,
              let json = try? JSONSerialization.data(withJSONObject: ["type": type, "data": data]),
              let str = String(data: json, encoding: .utf8)
        else { return }
        wsTask.send(.string(str)) { _ in }
    }

    @discardableResult
    func apiRequest(method: String, path: String, body: [String: Any]? = nil) async throws -> Any? {
        if viaRelay, let relay {
            let res = try await relay.request(method: method, path: path, body: body)
            if res.status >= 400 {
                let err = ((res.body as? [String: Any])?["error"] as? String) ?? "Request failed (\(res.status))"
                throw NSError(domain: "BubobAPI", code: res.status, userInfo: [NSLocalizedDescriptionKey: err])
            }
            return res.body
        }

        guard let prof = profile else {
            throw NSError(domain: "BubobAPI", code: 0, userInfo: [NSLocalizedDescriptionKey: "Belum terhubung ke PC."])
        }
        let base = prof.httpBase(for: activeHost)
        guard let url = URL(string: "\(base)\(path)") else {
            throw NSError(domain: "BubobAPI", code: 0, userInfo: [NSLocalizedDescriptionKey: "Invalid URL"])
        }

        var req = URLRequest(url: url, timeoutInterval: 15)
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
            let err = ((parsed as? [String: Any])?["error"] as? String) ?? "Request failed (\(status))"
            throw NSError(domain: "BubobAPI", code: status, userInfo: [NSLocalizedDescriptionKey: err])
        }
        return parsed
    }

    // MARK: - High-Level Actions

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
            let res = try await apiRequest(method: "POST", path: "/api/monev/command", body: ["action": action, "payload": payload])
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

    func setMasterVolume(_ volume: Int? = nil, muted: Bool? = nil) {
        var payload: [String: Any] = [:]
        if let volume { payload["volume"] = volume; snapshot.audio.masterVolume = volume }
        if let muted { payload["muted"] = muted; snapshot.audio.masterMuted = muted }
        sendWs("volume_master", data: payload)
    }

    func setAppVolume(pid: Int, volume: Int? = nil, muted: Bool? = nil) {
        var payload: [String: Any] = ["pid": pid]
        if let volume { payload["volume"] = volume }
        if let muted { payload["muted"] = muted }
        sendWs("volume_app", data: payload)
    }

    func setBrightness(_ value: Int) {
        snapshot.brightness.brightness = value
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

    func setKeepAwake(minutes: Int?) {
        sendWs("keep_awake", data: ["minutes": minutes ?? NSNull()])
        showToast(minutes == nil ? "Keep awake dimatikan" : "Keep awake aktif")
    }

    func togglePrivacyBlur() {
        let next = !snapshot.privacyBlur
        snapshot.privacyBlur = next
        sendWs("privacy_blur", data: ["active": next])
    }

    func toggleStandby() async {
        let next = !snapshot.standbyActive
        _ = try? await apiRequest(method: "POST", path: "/api/standby", body: ["active": next])
        snapshot.standbyActive = next
    }

    func pomodoroAction(_ action: String) async {
        if let d = try? await apiRequest(method: "POST", path: "/api/pomodoro", body: ["action": action]) as? [String: Any] {
            snapshot.pomodoro = PomodoroState.parse(d)
        }
    }

    func startTimer(minutes: Int, label: String) {
        sendWs("timer_start", data: ["minutes": minutes, "label": label])
        showToast("Timer \(minutes)m dimulai di PC")
    }

    func cancelTimer(id: String) {
        sendWs("timer_cancel", data: ["id": id])
    }

    func powerAction(_ action: String, label: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/power", body: ["action": action])
            showToast("\(label) dikirim ke PC")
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
            _ = try await apiRequest(method: "POST", path: "/api/meetings/from-transcript", body: body)
            await refreshSnapshot()
            showToast("Brief tersimpan & sinkron ke PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func toggleBriefAction(meetingId: String, actionId: String) async {
        _ = try? await apiRequest(method: "PATCH", path: "/api/meetings/\(meetingId)", body: ["toggleActionId": actionId])
        await refreshSnapshot()
    }

    func deleteMeeting(id: String) async {
        _ = try? await apiRequest(method: "DELETE", path: "/api/meetings/\(id)")
        snapshot.meetings.removeAll { $0.id == id }
    }

    func copyTextToPcClipboard(_ text: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/clipboard", body: ["text": text])
            showToast("Teks disalin ke clipboard PC")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func sendScreenshotToPc(_ image: UIImage) async {
        guard !viaRelay else {
            showToast("Upload gambar hanya tersedia di satu jaringan Wi-Fi", error: true)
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
        req.setValue("iphone-\(Int(Date().timeIntervalSince1970)).jpg", forHTTPHeaderField: "X-File-Name")
        req.httpBody = jpeg
        do {
            let (_, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) {
                showToast("Gambar terkirim & siap Ctrl+V di PC")
            } else {
                showToast("Gagal mengirim gambar", error: true)
            }
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func loadPcTools() async {
        if let arr = try? await apiRequest(method: "GET", path: "/api/ports") as? [[String: Any]] {
            ports = arr.map(PcPortItem.parse)
        }
        if let arr = try? await apiRequest(method: "GET", path: "/api/command/actions") as? [[String: Any]] {
            quickActions = arr.map(QuickCommandAction.parse)
        }
    }

    func killPort(pid: Int) async {
        do {
            if let arr = try await apiRequest(method: "POST", path: "/api/ports/kill", body: ["pid": pid]) as? [[String: Any]] {
                ports = arr.map(PcPortItem.parse)
            }
            showToast("Proses PID \(pid) dihentikan")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    func runQuickAction(id: String, title: String) async {
        do {
            _ = try await apiRequest(method: "POST", path: "/api/command/run", body: ["id": id])
            showToast("\(title) dijalankan")
        } catch {
            showToast(error.localizedDescription, error: true)
        }
    }

    // MARK: - Live Screen & Live Mic

    func startScreenStream() {
        screenActive = true
        sendWs("screen_start", data: ["fps": viaRelay ? 4 : 8, "maxWidth": viaRelay ? 720 : 960, "quality": 55])
    }

    func stopScreenStream() {
        guard screenActive else { return }
        screenActive = false
        sendWs("screen_stop")
    }

    func sendScreenPointer(action: String, nx: Double, ny: Double) {
        sendWs("pointer_abs", data: ["action": action, "x": nx, "y": ny])
    }

    func startLiveTalk() async {
        guard !viaRelay else {
            showToast("Live Mic hanya tersedia saat satu jaringan Wi-Fi", error: true)
            return
        }
        do {
            sendWs("voice_start", data: ["sampleRate": 16_000, "gain": 1.2])
            liveTalkActive = true
            try await audioMic.startLivePcmStream { [weak self] b64, rms in
                Task { @MainActor in
                    guard let self, self.liveTalkActive else { return }
                    self.liveTalkLevel = rms
                    self.sendWs("voice_chunk", data: ["pcmBase64": b64, "gain": 1.2])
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
        liveTalkLevel = 0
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
