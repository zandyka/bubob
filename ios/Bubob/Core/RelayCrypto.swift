import Compression
import CryptoKit
import Foundation

/// Bubob Relay v1 end-to-end cryptography — byte-for-byte compatible with
/// `desktop/electron/services/relay/relayCrypto.ts` (RFC 8439 ChaCha20-Poly1305 + RFC 1950 zlib).
///
/// Wire format:
///   base64( nonce[12] || ciphertext || tag[16] )
///   plaintext = RFC 1950 zlib( utf8 JSON envelope )
///   AAD       = "bubob-relay/v1/aad/" + purpose ("live" or "box/<id>")
enum RelayCrypto {
    static let aadPrefix = "bubob-relay/v1/aad/"
    static let derivePrefix = "bubob-relay/v1/"
    static let livePurpose = "live"

    struct Envelope {
        let id: String
        let at: Int64
        let from: String // "phone" | "pc"
        let body: Any?

        static func create(from: String, body: Any, now: Date = Date()) -> Envelope {
            Envelope(
                id: UUID().uuidString.lowercased(),
                at: Int64(now.timeIntervalSince1970 * 1000.0),
                from: from,
                body: body
            )
        }

        func toJSONObject() -> [String: Any] {
            ["id": id, "at": at, "from": from, "body": body ?? NSNull()]
        }

        static func parse(_ obj: Any) -> Envelope? {
            guard let dict = obj as? [String: Any],
                  let id = dict["id"] as? String,
                  let atNum = dict["at"] as? NSNumber,
                  let from = dict["from"] as? String,
                  (from == "pc" || from == "phone")
            else { return nil }
            return Envelope(id: id, at: atNum.int64Value, from: from, body: dict["body"])
        }
    }

    // MARK: - Base64url helpers

    static func base64UrlEncode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func base64UrlDecode(_ text: String) -> Data? {
        var s = text.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
            .replacingOccurrences(of: "=", with: "")
        let rem = s.count % 4
        if rem > 0 { s += String(repeating: "=", count: 4 - rem) }
        return Data(base64Encoded: s)
    }

    // MARK: - Derivation (matches relayCrypto.ts derive / channelName / boxId)

    static func derive(pairId: Data, purpose: String) -> String {
        var hasher = SHA256()
        hasher.update(data: Data(derivePrefix.utf8))
        hasher.update(data: Data(purpose.utf8))
        hasher.update(data: pairId)
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    static func channelName(pairId: Data) -> String {
        let hex = derive(pairId: pairId, purpose: "channel")
        return "bubob-\(hex.prefix(40))"
    }

    static func boxId(pairId: Data, who: String) -> String {
        derive(pairId: pairId, purpose: "box/\(who)")
    }

    // MARK: - Key validation (public keys only)

    static func anonKeyProblem(_ key: String) -> String? {
        let k = key.replacingOccurrences(of: "\\s+|[\"']", with: "", options: .regularExpression)
        if k.isEmpty { return "empty" }
        if k.hasPrefix("sb_secret_") { return "secret" }
        if k.hasPrefix("sb_publishable_") {
            let ok = k.range(of: "^sb_publishable_[A-Za-z0-9_-]{10,200}$", options: .regularExpression) != nil
            return ok ? nil : "shape"
        }
        let parts = k.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3, !parts.contains(where: { $0.isEmpty }), k.count <= 2048 else {
            return "shape"
        }
        guard let payloadData = base64UrlDecode(String(parts[1])),
              let payload = try? JSONSerialization.jsonObject(with: payloadData) as? [String: Any]
        else { return "shape" }
        if (payload["role"] as? String) == "service_role" { return "secret" }
        return nil
    }

    // MARK: - Seal & Open (ChaCha20-Poly1305 + RFC 1950 zlib)

    static func seal(key: Data, envelope: Envelope, purpose: String) -> String? {
        guard key.count == 32,
              let jsonData = try? JSONSerialization.data(withJSONObject: envelope.toJSONObject(), options: []),
              let compressed = deflateRFC1950(jsonData)
        else { return nil }

        let symKey = SymmetricKey(data: key)
        let nonce = ChaChaPoly.Nonce()
        let aad = Data((aadPrefix + purpose).utf8)
        guard let sealed = try? ChaChaPoly.seal(compressed, using: symKey, nonce: nonce, authenticating: aad) else {
            return nil
        }
        // sealed.combined is nonce[12] || ciphertext || tag[16] — exact wire match!
        return sealed.combined.base64EncodedString()
    }

    static func open(key: Data, sealed: String, purpose: String) -> Envelope? {
        guard key.count == 32,
              let raw = Data(base64Encoded: sealed.trimmingCharacters(in: .whitespacesAndNewlines)),
              raw.count >= 12 + 16 + 1
        else { return nil }

        let symKey = SymmetricKey(data: key)
        let aad = Data((aadPrefix + purpose).utf8)
        guard let box = try? ChaChaPoly.SealedBox(combined: raw),
              let compressed = try? ChaChaPoly.open(box, using: symKey, authenticating: aad),
              let plain = inflateRFC1950(compressed),
              let obj = try? JSONSerialization.jsonObject(with: plain, options: [])
        else { return nil }

        return Envelope.parse(obj)
    }

    // MARK: - RFC 1950 zlib framing around Apple Compression's raw DEFLATE

    static func adler32(_ data: Data) -> UInt32 {
        let mod: UInt32 = 65521
        var s1: UInt32 = 1
        var s2: UInt32 = 0
        for byte in data {
            s1 = (s1 + UInt32(byte)) % mod
            s2 = (s2 + s1) % mod
        }
        return (s2 << 16) | s1
    }

    static func deflateRFC1950(_ data: Data) -> Data? {
        let rawDeflate: Data
        if data.isEmpty {
            rawDeflate = Data([0x03, 0x00])
        } else {
            let cap = data.count + max(128, data.count / 10)
            var outBuf = [UInt8](repeating: 0, count: cap)
            let written: Int = data.withUnsafeBytes { srcPtr in
                guard let base = srcPtr.bindMemory(to: UInt8.self).baseAddress else { return 0 }
                return compression_encode_buffer(&outBuf, cap, base, data.count, nil, COMPRESSION_ZLIB)
            }
            guard written > 0 else { return nil }
            rawDeflate = Data(outBuf[0..<written])
        }

        var result = Data(capacity: 2 + rawDeflate.count + 4)
        result.append(0x78) // CMF: DEFLATE, 32K window
        result.append(0x9C) // FLG: default compression, check bits valid (0x789C % 31 == 0)
        result.append(rawDeflate)
        let checksum = adler32(data)
        result.append(UInt8((checksum >> 24) & 0xFF))
        result.append(UInt8((checksum >> 16) & 0xFF))
        result.append(UInt8((checksum >> 8) & 0xFF))
        result.append(UInt8(checksum & 0xFF))
        return result
    }

    static func inflateRFC1950(_ data: Data) -> Data? {
        guard data.count >= 6 else { return nil }
        let cmf = data[0]
        let flg = data[1]
        guard (cmf & 0x0F) == 8, ((UInt16(cmf) << 8) | UInt16(flg)) % 31 == 0 else { return nil }
        let hasDict = (flg & 0x20) != 0
        let headerLen = hasDict ? 6 : 2
        guard data.count > headerLen + 4 else { return nil }

        let rawDeflate = data.subdata(in: headerLen..<(data.count - 4))
        let tail = data.count - 4
        let expectedAdler: UInt32 =
            (UInt32(data[tail]) << 24) |
            (UInt32(data[tail + 1]) << 16) |
            (UInt32(data[tail + 2]) << 8) |
            UInt32(data[tail + 3])

        // Grow output buffer dynamically for large snapshots (up to 4 MB).
        var dstSize = max(4096, rawDeflate.count * 6)
        let maxDstSize = 4 * 1024 * 1024
        while dstSize <= maxDstSize {
            var outBuf = [UInt8](repeating: 0, count: dstSize)
            let decoded: Int = rawDeflate.withUnsafeBytes { srcPtr in
                guard let base = srcPtr.bindMemory(to: UInt8.self).baseAddress else { return 0 }
                return compression_decode_buffer(&outBuf, dstSize, base, rawDeflate.count, nil, COMPRESSION_ZLIB)
            }
            if decoded > 0 && decoded < dstSize {
                let out = Data(outBuf[0..<decoded])
                return adler32(out) == expectedAdler ? out : nil
            }
            dstSize *= 2
        }
        return nil
    }
}
