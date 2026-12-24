import Foundation

/// Phone-side Bubob Relay v1 transport over the owner's Supabase project.
/// Tunnels WebSocket frames (`{k:'ws'}`) and JSON REST calls (`{k:'http'}`), end-to-end encrypted.
final class RelayLink {
    struct Status {
        let joined: Bool
        let ready: Bool
        let error: String?
        let pcName: String?
    }

    struct HttpResult {
        let status: Int
        let body: Any?
    }

    struct PairResult {
        let token: String
        let deviceId: String?
        let pcName: String?
    }

    enum RelayError: LocalizedError {
        case unavailable(String)
        case timeout
        case pairFailed(String)

        var errorDescription: String? {
            switch self {
            case .unavailable(let m): return m
            case .timeout: return "Your PC didn't answer over the internet."
            case .pairFailed(let m): return m
            }
        }
    }

    private let config: RelayConfig
    private let token: String?
    private let deviceName: String
    private let onEvents: ([[String: Any]]) -> Void
    private let onStatus: (Status) -> Void

    private var channel: PhoenixChannel?
    private var stopped = false
    private var active = true
    private var ready = false
    private var lastError: String?
    private var pcName: String?
    private var lastAckAt: Date?
    private var seenIds = Set<String>()
    private var seenOrder: [String] = []
    private var helloTimer: Timer?
    private var coalesceTimer: Timer?
    private var pendingHttp: [String: CheckedContinuation<HttpResult, Error>] = [:]
    private var pendingPair: CheckedContinuation<PairResult, Error>?
    private var joinWaiters: [CheckedContinuation<Void, Error>] = []

    private var moveDx = 0
    private var moveDy = 0
    private var scrollDx = 0
    private var scrollDy = 0

    var isJoined: Bool { channel?.isJoined ?? false }
    var isReady: Bool { ready && isJoined }

    init(
        config: RelayConfig,
        token: String?,
        deviceName: String,
        onEvents: @escaping ([[String: Any]]) -> Void,
        onStatus: @escaping (Status) -> Void
    ) {
        self.config = config
        self.token = token
        self.deviceName = deviceName
        self.onEvents = onEvents
        self.onStatus = onStatus
    }

    func start() {
        guard !stopped, channel == nil else { return }
        let name = RelayCrypto.channelName(pairId: config.pairIdBytes)
        let ch = PhoenixChannel(url: config.url, anonKey: config.anonKey, channel: name) { [weak self] event in
            self?.handleChannelEvent(event)
        }
        self.channel = ch
        helloTimer = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in
            self?.helloTick()
        }
        ch.start()
    }

    func stop(sayBye: Bool = true) {
        guard !stopped else { return }
        let shouldBye = sayBye && isJoined && token != nullToken
        if shouldBye {
            flushCoalesced()
            sendSealed(["k": "bye"])
        }
        stopped = true
        helloTimer?.invalidate()
        helloTimer = nil
        coalesceTimer?.invalidate()
        coalesceTimer = nil
        ready = false
        failPending(RelayError.unavailable("Not connected to your PC over the internet"))
        channel?.stop()
        channel = nil
    }

    func pause() {
        guard active else { return }
        active = false
        if isJoined && token != nil {
            flushCoalesced()
            sendSealed(["k": "bye"])
        }
    }

    func resume() {
        guard !active else { return }
        active = true
        sendHello()
    }

    func waitJoined(timeoutSec: TimeInterval = 12) async throws {
        if isJoined { return }
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            DispatchQueue.main.async {
                if self.isJoined {
                    cont.resume()
                    return
                }
                if self.stopped {
                    cont.resume(throwing: RelayError.unavailable("Relay stopped"))
                    return
                }
                self.joinWaiters.append(cont)
                DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSec) {
                    if let idx = self.joinWaiters.firstIndex(where: { _ in true }), !self.isJoined {
                        let waiter = self.joinWaiters.remove(at: idx)
                        waiter.resume(throwing: RelayError.timeout)
                    }
                }
            }
        }
    }

    func sendWs(type: String, data: [String: Any]) {
        guard !stopped else { return }
        if type == "mouse_move" {
            moveDx += (data["dx"] as? Int) ?? 0
            moveDy += (data["dy"] as? Int) ?? 0
            scheduleCoalesce()
            return
        }
        if type == "mouse_scroll" {
            scrollDx += (data["deltaX"] as? Int) ?? 0
            scrollDy += (data["deltaY"] as? Int) ?? 0
            scheduleCoalesce()
            return
        }
        flushCoalesced()
        sendSealed(["k": "ws", "msg": ["type": type, "data": data]])
    }

    func request(method: String, path: String, body: Any? = nil, timeoutSec: TimeInterval = 15) async throws -> HttpResult {
        guard !stopped, isJoined else {
            throw RelayError.unavailable("Not connected to your PC over the internet")
        }
        let rid = UUID().uuidString.lowercased()
        return try await withCheckedThrowingContinuation { cont in
            DispatchQueue.main.async {
                self.pendingHttp[rid] = cont
                var msg: [String: Any] = [
                    "k": "http",
                    "rid": rid,
                    "method": method,
                    "path": path,
                    "token": self.token ?? "",
                ]
                if let body { msg["body"] = body }
                self.sendSealed(msg)

                DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSec) {
                    if let pending = self.pendingHttp.removeValue(forKey: rid) {
                        pending.resume(throwing: RelayError.timeout)
                    }
                }
            }
        }
    }

    func pair(pin: String, deviceName: String, timeoutSec: TimeInterval = 15) async throws -> PairResult {
        guard !stopped, isJoined else {
            throw RelayError.unavailable("Relay not connected")
        }
        return try await withCheckedThrowingContinuation { cont in
            DispatchQueue.main.async {
                self.pendingPair = cont
                self.sendSealed(["k": "pair", "pin": pin, "deviceName": deviceName])
                DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSec) {
                    if let pending = self.pendingPair {
                        self.pendingPair = nil
                        pending.resume(throwing: RelayError.timeout)
                    }
                }
            }
        }
    }

    static func fetchPcLastSeen(config: RelayConfig) async -> PcLastSeen? {
        let boxId = RelayCrypto.boxId(pairId: config.pairIdBytes, who: "pc")
        guard let url = URL(string: "\(config.url)/rest/v1/rpc/bubob_get") else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 8)
        req.httpMethod = "POST"
        req.setValue(config.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(config.anonKey)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["p_id": boxId])

        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  let arr = try JSONSerialization.jsonObject(with: data) as? [[String: Any]],
                  let row = arr.first,
                  let sealed = row["box"] as? String,
                  let env = RelayCrypto.open(key: config.keyBytes, sealed: sealed, purpose: "box/\(boxId)"),
                  env.from == "pc",
                  let body = env.body as? [String: Any]
            else { return nil }

            let atMs = (body["at"] as? NSNumber)?.int64Value ?? env.at
            let online = (body["online"] as? Bool) ?? false
            let name = (body["pcName"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return PcLastSeen(online: online, pcName: name, at: Date(timeIntervalSince1970: Double(atMs) / 1000.0))
        } catch {
            return nil
        }
    }

    // MARK: - Internal

    private var nullToken: String? { nil }

    private func handleChannelEvent(_ event: PhoenixChannel.Event) {
        guard !stopped else { return }
        switch event {
        case .joined:
            let waiters = joinWaiters
            joinWaiters.removeAll()
            for w in waiters { w.resume() }
            emitStatus()
            sendHello()
        case .disconnected:
            ready = false
            emitStatus()
        case .message(let sealed):
            handleSealed(sealed)
        }
    }

    private func handleSealed(_ sealed: String) {
        guard let env = RelayCrypto.open(key: config.keyBytes, sealed: sealed, purpose: RelayCrypto.livePurpose),
              env.from == "pc", !stopped
        else { return }

        guard seenIds.insert(env.id).inserted else { return }
        seenOrder.append(env.id)
        if seenOrder.count > 512 {
            let old = seenOrder.removeFirst()
            seenIds.remove(old)
        }

        guard let body = env.body as? [String: Any], let kind = body["k"] as? String else { return }
        switch kind {
        case "events":
            if let items = body["items"] as? [[String: Any]], !items.isEmpty {
                onEvents(items)
            }
        case "hello_ack":
            if let name = body["pcName"] as? String { pcName = name }
            if (body["ok"] as? Bool) == true {
                ready = true
                lastError = nil
                lastAckAt = Date()
            } else {
                ready = false
                lastError = (body["error"] as? String) ?? "Your PC did not accept this phone. Scan the QR again."
            }
            emitStatus()
        case "http_res":
            if let rid = body["rid"] as? String, let cont = pendingHttp.removeValue(forKey: rid) {
                let status = (body["status"] as? NSNumber)?.intValue ?? 502
                cont.resume(returning: HttpResult(status: status, body: body["body"]))
            }
        case "paired":
            guard let cont = pendingPair else { return }
            pendingPair = nil
            if (body["ok"] as? Bool) == true, let tok = body["token"] as? String, !tok.isEmpty {
                cont.resume(returning: PairResult(
                    token: tok,
                    deviceId: body["deviceId"] as? String,
                    pcName: body["pcName"] as? String
                ))
            } else {
                let err = (body["error"] as? String) ?? "Pairing over the internet failed"
                cont.resume(throwing: RelayError.pairFailed(err))
            }
        default:
            break
        }
    }

    private func helloTick() {
        guard !stopped, active, isJoined else { return }
        if ready, let last = lastAckAt, Date().timeIntervalSince(last) > 50 {
            ready = false
            emitStatus()
        }
        sendHello()
    }

    private func sendHello() {
        guard let token, !stopped, active, isJoined else { return }
        sendSealed(["k": "hello", "token": token, "deviceName": deviceName])
    }

    private func sendSealed(_ body: [String: Any]) {
        guard let channel, channel.isJoined else { return }
        let env = RelayCrypto.Envelope.create(from: "phone", body: body)
        if let sealed = RelayCrypto.seal(key: config.keyBytes, envelope: env, purpose: RelayCrypto.livePurpose) {
            channel.send(sealed: sealed)
        }
    }

    private func scheduleCoalesce() {
        guard coalesceTimer == nil else { return }
        coalesceTimer = Timer.scheduledTimer(withTimeInterval: 0.07, repeats: false) { [weak self] _ in
            self?.flushCoalesced()
        }
    }

    private func flushCoalesced() {
        coalesceTimer?.invalidate()
        coalesceTimer = nil
        if moveDx != 0 || moveDy != 0 {
            sendSealed(["k": "ws", "msg": ["type": "mouse_move", "data": ["dx": moveDx, "dy": moveDy]]])
            moveDx = 0
            moveDy = 0
        }
        if scrollDx != 0 || scrollDy != 0 {
            sendSealed(["k": "ws", "msg": ["type": "mouse_scroll", "data": ["deltaX": scrollDx, "deltaY": scrollDy]]])
            scrollDx = 0
            scrollDy = 0
        }
    }

    private func emitStatus() {
        onStatus(Status(joined: isJoined, ready: isReady, error: lastError, pcName: pcName))
    }

    private func failPending(_ err: Error) {
        let httpMap = pendingHttp
        pendingHttp.removeAll()
        for (_, cont) in httpMap { cont.resume(throwing: err) }
        if let p = pendingPair {
            pendingPair = nil
            p.resume(throwing: err)
        }
        let waiters = joinWaiters
        joinWaiters.removeAll()
        for w in waiters { w.resume(throwing: err) }
    }
}
