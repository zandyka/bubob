import Foundation

/// Minimal Supabase Realtime Broadcast client speaking Phoenix v1.0.0 directly over
/// `URLSessionWebSocketTask` (zero external SDKs). Includes heartbeat ACK watchdog.
final class PhoenixChannel {
    enum Event {
        case joined
        case message(sealed: String)
        case disconnected(reason: String)
    }

    static let broadcastEvent = "bubob"

    private let url: String
    private let anonKey: String
    private let topic: String
    private let onEvent: (Event) -> Void

    private var session: URLSession?
    private var task: URLSessionWebSocketTask?
    private var refCounter = 0
    private var joinRef = ""
    private var pendingHeartbeatRef: String?
    private var joined = false
    private var running = false
    private var attempt = 0
    private var heartbeatTimer: Timer?
    private var joinTimer: Timer?
    private var reconnectTimer: Timer?
    private let reconnectDelays: [TimeInterval] = [1, 2, 5, 10, 30]

    var isJoined: Bool { joined }

    init(url: String, anonKey: String, channel: String, onEvent: @escaping (Event) -> Void) {
        self.url = url
        self.anonKey = anonKey
        self.topic = "realtime:\(channel)"
        self.onEvent = onEvent
    }

    static func socketURL(baseUrl: String, anonKey: String) -> URL? {
        guard var comps = URLComponents(string: baseUrl) else { return nil }
        comps.scheme = (comps.scheme?.lowercased() == "http") ? "ws" : "wss"
        comps.path = "/realtime/v1/websocket"
        comps.queryItems = [
            URLQueryItem(name: "apikey", value: anonKey),
            URLQueryItem(name: "vsn", value: "1.0.0"),
        ]
        return comps.url
    }

    func start() {
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.running else { return }
            self.running = true
            self.connect()
        }
    }

    func stop() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.running = false
            self.invalidateTimers()
            let t = self.task
            self.task = nil
            t?.cancel(with: .normalClosure, reason: nil)
            self.session?.invalidateAndCancel()
            self.session = nil
            if self.joined {
                self.joined = false
                self.onEvent(.disconnected(reason: "stopped"))
            }
        }
    }

    @discardableResult
    func send(sealed: String) -> Bool {
        guard joined, let task else { return false }
        let frame: [String: Any] = [
            "topic": topic,
            "event": "broadcast",
            "ref": nextRef(),
            "join_ref": joinRef,
            "payload": [
                "type": "broadcast",
                "event": Self.broadcastEvent,
                "payload": ["s": sealed],
            ],
        ]
        sendJSON(frame, on: task)
        return true
    }

    private func connect() {
        guard running, let wsUrl = Self.socketURL(baseUrl: url, anonKey: anonKey) else { return }
        let cfg = URLSessionConfiguration.default
        cfg.waitsForConnectivity = false
        let sess = URLSession(configuration: cfg)
        let ws = sess.webSocketTask(with: wsUrl)
        self.session = sess
        self.task = ws
        self.joinRef = nextRef()
        self.pendingHeartbeatRef = nil
        ws.resume()

        let joinFrame: [String: Any] = [
            "topic": topic,
            "event": "phx_join",
            "ref": joinRef,
            "join_ref": joinRef,
            "payload": [
                "config": [
                    "broadcast": ["self": false, "ack": false],
                    "presence": ["key": ""],
                    "private": false,
                ],
                "access_token": anonKey,
            ],
        ]
        sendJSON(joinFrame, on: ws)

        joinTimer?.invalidate()
        joinTimer = Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { [weak self] _ in
            guard let self, self.task === ws, !self.joined else { return }
            self.lost(ws, reason: "join timed out")
        }

        heartbeatTimer?.invalidate()
        heartbeatTimer = Timer.scheduledTimer(withTimeInterval: 25, repeats: true) { [weak self] _ in
            guard let self, self.task === ws else { return }
            if self.pendingHeartbeatRef != nil {
                self.lost(ws, reason: "heartbeat timeout")
                return
            }
            let hbRef = self.nextRef()
            self.pendingHeartbeatRef = hbRef
            self.sendJSON(["topic": "phoenix", "event": "heartbeat", "payload": [:], "ref": hbRef], on: ws)
        }

        receiveLoop(on: ws)
    }

    private func receiveLoop(on ws: URLSessionWebSocketTask) {
        ws.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self, self.task === ws else { return }
                switch result {
                case .success(let msg):
                    switch msg {
                    case .string(let text):
                        self.handle(text, on: ws)
                    case .data(let data):
                        if let text = String(data: data, encoding: .utf8) {
                            self.handle(text, on: ws)
                        }
                    @unknown default:
                        break
                    }
                    self.receiveLoop(on: ws)
                case .failure(let err):
                    self.lost(ws, reason: err.localizedDescription)
                }
            }
        }
    }

    private func handle(_ text: String, on ws: URLSessionWebSocketTask) {
        guard let data = text.data(using: .utf8),
              let frame = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let frameTopic = frame["topic"] as? String,
              let event = frame["event"] as? String
        else { return }

        if frameTopic == "phoenix" && event == "phx_reply" {
            if let ref = frame["ref"] as? String, ref == pendingHeartbeatRef {
                pendingHeartbeatRef = nil
            }
            return
        }
        guard frameTopic == topic else { return }

        let payload = frame["payload"] as? [String: Any]
        switch event {
        case "phx_reply":
            guard (frame["ref"] as? String) == joinRef else { return }
            if (payload?["status"] as? String) == "ok" {
                guard !joined else { return }
                joined = true
                attempt = 0
                joinTimer?.invalidate()
                joinTimer = nil
                onEvent(.joined)
            } else {
                let reason = ((payload?["response"] as? [String: Any])?["reason"] as? String) ?? "join refused"
                lost(ws, reason: reason)
            }
        case "broadcast":
            if (payload?["event"] as? String) == Self.broadcastEvent,
               let inner = payload?["payload"] as? [String: Any],
               let sealed = inner["s"] as? String {
                onEvent(.message(sealed: sealed))
            }
        case "phx_close", "phx_error":
            lost(ws, reason: event)
        default:
            break
        }
    }

    private func lost(_ ws: URLSessionWebSocketTask, reason: String) {
        guard self.task === ws else { return }
        self.task = nil
        ws.cancel(with: .goingAway, reason: nil)
        session?.invalidateAndCancel()
        session = nil
        invalidateTimers()
        joined = false
        onEvent(.disconnected(reason: reason))
        guard running else { return }
        let delay = reconnectDelays[min(attempt, reconnectDelays.count - 1)]
        attempt += 1
        reconnectTimer = Timer.scheduledTimer(withTimeInterval: delay, repeats: false) { [weak self] _ in
            self?.connect()
        }
    }

    private func invalidateTimers() {
        heartbeatTimer?.invalidate()
        heartbeatTimer = nil
        joinTimer?.invalidate()
        joinTimer = nil
        reconnectTimer?.invalidate()
        reconnectTimer = nil
        pendingHeartbeatRef = nil
    }

    private func sendJSON(_ obj: [String: Any], on ws: URLSessionWebSocketTask) {
        guard let data = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: data, encoding: .utf8)
        else { return }
        ws.send(.string(str)) { _ in }
    }

    private func nextRef() -> String {
        refCounter += 1
        return "\(refCounter)"
    }
}
