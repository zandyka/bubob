import XCTest
@testable import Bubob

/// Verifies byte-for-byte wire compatibility with Bubob Windows Desktop
/// (`desktop/electron/services/relay/relayCrypto.ts`, REST payload parsers,
/// Smart Wi-Fi priority, and `MonevSchedule`).
/// Run with Cmd+U in Xcode on Mac or `./ios/mac-sync-and-run.sh test`.
final class RelayInteropTests: XCTestCase {
    // Generated directly from Desktop's `desktop/dist-electron/electron/services/relay/relayCrypto.js`
    private let pairIdB64u = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
    private let keyB64u = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc"
    private let expectedChannel = "bubob-5a4e686de8fc4c11cf0c6c8b1d1b564e1b97885c"
    private let expectedBoxPc = "13f4eddbfa32b3ae251693cd2b2a7379a6d62a5321b462d5985559cd14166e8a"
    private let expectedBoxPhone = "343c00c0fee141ccb23c4bd40e74fd7a3d1ff0fb4013090af9e9da9a45090843"
    private let desktopSealedLive = "AsKu1yRAx/uPTn5W6SOL+UzPET6eUFzAkldNaDD+i8okJTm5ZFp1d0KXL5JO3R2XVrDkR6bqVcej/ZgM9y7cJsdr6KsVdf3DAwPioE0oSOG5m1+fb6mjQ5ao/eI968UjRDWGNcv45RR22w8eXFpPRKsFI2Q0ACSzpeSzPZ31N/DxUoKSgWOa5HVeZR/9qArYG7qKiSGKy5OC0OMaXYrDIKIeEMEwn6Zu"

    func testChannelAndBoxDerivationMatchesDesktop() throws {
        let pairId = try XCTUnwrap(RelayCrypto.base64UrlDecode(pairIdB64u))
        XCTAssertEqual(pairId.count, 32)
        XCTAssertEqual(RelayCrypto.channelName(pairId: pairId), expectedChannel)
        XCTAssertEqual(RelayCrypto.boxId(pairId: pairId, who: "pc"), expectedBoxPc)
        XCTAssertEqual(RelayCrypto.boxId(pairId: pairId, who: "phone"), expectedBoxPhone)
    }

    func testOpenRealDesktopSealedPayload() throws {
        let key = try XCTUnwrap(RelayCrypto.base64UrlDecode(keyB64u))
        let env = try XCTUnwrap(RelayCrypto.open(key: key, sealed: desktopSealedLive, purpose: RelayCrypto.livePurpose))
        XCTAssertEqual(env.id, "vec-001")
        XCTAssertEqual(env.at, 1_796_000_000_000)
        XCTAssertEqual(env.from, "pc")
        let body = try XCTUnwrap(env.body as? [String: Any])
        XCTAssertEqual(body["t"] as? String, "hello")
        XCTAssertEqual(body["msg"] as? String, "Halo Bubob Windows ke iPhone XS Max!")
    }

    func testSealAndOpenRoundTripRejectsWrongPurpose() throws {
        let key = try XCTUnwrap(RelayCrypto.base64UrlDecode(keyB64u))
        let env = RelayCrypto.Envelope.create(from: "phone", body: ["t": "ws", "e": ["type": "volume_master"]])
        let sealed = try XCTUnwrap(RelayCrypto.seal(key: key, envelope: env, purpose: RelayCrypto.livePurpose))
        let opened = try XCTUnwrap(RelayCrypto.open(key: key, sealed: sealed, purpose: RelayCrypto.livePurpose))
        XCTAssertEqual(opened.id, env.id)
        XCTAssertEqual(opened.from, "phone")

        // Wrong AAD purpose must fail authentication
        XCTAssertNil(RelayCrypto.open(key: key, sealed: sealed, purpose: "box/pc"))
    }

    func testAnonKeyValidation() {
        XCTAssertEqual(RelayCrypto.anonKeyProblem(""), "empty")
        XCTAssertEqual(RelayCrypto.anonKeyProblem("sb_secret_abc1234567890"), "secret")
        XCTAssertNil(RelayCrypto.anonKeyProblem("sb_publishable_abc1234567890XYZ"))
    }

    func testSmartWifiHostPrioritization() {
        let profile = PcProfile(
            host: "100.88.12.34",
            port: 47821,
            token: "tok",
            pcName: "WinPC",
            fallbackHosts: ["192.168.1.15", "https://bubob.example.com"],
            relay: nil
        )
        // On Wi-Fi: local LAN IP must come FIRST!
        let wifiOrder = profile.prioritizedHosts(onWifi: true)
        XCTAssertEqual(wifiOrder.first, "192.168.1.15")
        XCTAssertEqual(wifiOrder.count, 3)

        // On Cellular: local RFC1918 IP must be skipped completely!
        let cellOrder = profile.prioritizedHosts(onWifi: false)
        XCTAssertFalse(cellOrder.contains("192.168.1.15"))
        XCTAssertEqual(cellOrder, ["100.88.12.34", "https://bubob.example.com"])
    }

    func testDesktopObjectWrappedParsers() {
        let portsPayload: [String: Any] = [
            "ports": [
                ["port": 5173, "pid": 1234, "process": "node.exe", "protocol": "tcp"],
                ["port": 3000, "pid": 5678, "process": "next", "protocol": "tcp"],
            ]
        ]
        let ports = PcPortItem.parseList(portsPayload)
        XCTAssertEqual(ports.count, 2)
        XCTAssertEqual(ports.first?.port, 3000)

        let actionsPayload: [String: Any] = [
            "actions": [
                ["id": "dark_mode", "title": "Toggle Dark Mode", "group": "Windows"]
            ]
        ]
        let actions = QuickCommandAction.parseList(actionsPayload)
        XCTAssertEqual(actions.count, 1)
        XCTAssertEqual(actions.first?.id, "dark_mode")
    }

    func testMonevSubmittedOverridesOffline() {
        var state = MonevBridgeState()
        state.connected = false
        state.submittedToday = true
        let weekdayAt1730 = ISO8601DateFormatter().date(from: "2026-04-06T17:30:00+07:00")!
        XCTAssertEqual(MonevSchedule.dayStatus(state, now: weekdayAt1730), .submitted)
    }

    func testMonevDueAfter1700OnWorkingDay() {
        var state = MonevBridgeState()
        state.connected = true
        state.submittedToday = false
        let weekdayAt1659 = ISO8601DateFormatter().date(from: "2026-04-06T16:59:00+07:00")!
        let weekdayAt1700 = ISO8601DateFormatter().date(from: "2026-04-06T17:00:00+07:00")!
        let sundayAt1800 = ISO8601DateFormatter().date(from: "2026-04-05T18:00:00+07:00")!
        XCTAssertEqual(MonevSchedule.dayStatus(state, now: weekdayAt1659), .pending)
        XCTAssertEqual(MonevSchedule.dayStatus(state, now: weekdayAt1700), .due)
        XCTAssertEqual(MonevSchedule.dayStatus(state, now: sundayAt1800), .dayOff)
    }
}
