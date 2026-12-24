import AVFoundation
import Foundation
import Speech

/// Native iOS audio engine for:
/// 1) Live Phone-to-PC Mic Talk (16 kHz mono PCM16 base64 frames over LAN WebSocket)
/// 2) Live Speech-to-Text (`id-ID` / `en-US`) for Office Briefs and Voice Typing
final class AudioMicService: NSObject {
    private let audioEngine = AVAudioEngine()
    private var recognitionTask: SFSpeechRecognitionTask?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var isStreamingPcm = false
    private var isListeningSpeech = false

    func requestMicPermission() async -> Bool {
        await withCheckedContinuation { cont in
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                cont.resume(returning: granted)
            }
        }
    }

    func requestSpeechPermission() async -> Bool {
        await withCheckedContinuation { cont in
            SFSpeechRecognizer.requestAuthorization { status in
                cont.resume(returning: status == .authorized)
            }
        }
    }

    /// Streams 16kHz mono signed 16-bit PCM frames as base64 strings (~100ms chunks).
    func startLivePcmStream(
        onChunk: @escaping (_ base64Pcm: String, _ rmsLevel: Double) -> Void
    ) async throws {
        stopAll()
        let allowed = await requestMicPermission()
        guard allowed else {
            throw NSError(domain: "BubobAudio", code: 1, userInfo: [NSLocalizedDescriptionKey: "Izin mikrofon ditolak. Aktifkan di Pengaturan iPhone → Bubob."])
        }

        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetooth])
        try session.setActive(true)

        let input = audioEngine.inputNode
        let inputFmt = input.outputFormat(forBus: 0)
        guard let targetFmt = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true),
              let converter = AVAudioConverter(from: inputFmt, to: targetFmt)
        else {
            throw NSError(domain: "BubobAudio", code: 2, userInfo: [NSLocalizedDescriptionKey: "Audio format tidak didukung."])
        }

        isStreamingPcm = true
        input.installTap(onBus: 0, bufferSize: 2048, format: inputFmt) { [weak self] buffer, _ in
            guard let self, self.isStreamingPcm else { return }
            let ratio = targetFmt.sampleRate / max(1.0, inputFmt.sampleRate)
            let outCap = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
            guard let outBuf = AVAudioPCMBuffer(pcmFormat: targetFmt, frameCapacity: outCap) else { return }

            var consumed = false
            var convErr: NSError?
            let status = converter.convert(to: outBuf, error: &convErr) { _, outStatus in
                if consumed {
                    outStatus.pointee = .noDataNow
                    return nil
                }
                consumed = true
                outStatus.pointee = .haveData
                return buffer
            }
            guard status != .error, convErr == nil, outBuf.frameLength > 0,
                  let ch = outBuf.int16ChannelData?[0]
            else { return }

            let count = Int(outBuf.frameLength)
            var sumSq: Double = 0
            for i in 0..<count {
                let v = Double(ch[i]) / 32768.0
                sumSq += v * v
            }
            let rms = min(1.0, sqrt(sumSq / Double(max(1, count))) * 3.5)
            let data = Data(bytes: ch, count: count * MemoryLayout<Int16>.size)
            onChunk(data.base64EncodedString(), rms)
        }

        audioEngine.prepare()
        try audioEngine.start()
    }

    /// Continuous live speech transcription using Apple Speech framework (`id-ID` / `en-US`).
    func startSpeechRecognition(
        localeId: String,
        onPartial: @escaping (String) -> Void,
        onError: @escaping (String) -> Void
    ) async throws {
        stopAll()
        let micOk = await requestMicPermission()
        let speechOk = await requestSpeechPermission()
        guard micOk && speechOk else {
            throw NSError(domain: "BubobSpeech", code: 1, userInfo: [NSLocalizedDescriptionKey: "Aktifkan izin Mikrofon & Pengenalan Ucapan di Pengaturan iPhone."])
        }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeId)), recognizer.isAvailable else {
            throw NSError(domain: "BubobSpeech", code: 2, userInfo: [NSLocalizedDescriptionKey: "Pengenalan ucapan tidak tersedia untuk \(localeId)."])
        }

        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .measurement, options: .duckOthers)
        try session.setActive(true, options: .notifyOthersOnDeactivation)

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        self.recognitionRequest = req
        self.isListeningSpeech = true

        let input = audioEngine.inputNode
        let fmt = input.outputFormat(forBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: fmt) { buffer, _ in
            req.append(buffer)
        }

        audioEngine.prepare()
        try audioEngine.start()

        recognitionTask = recognizer.recognitionTask(with: req) { [weak self] result, error in
            guard let self, self.isListeningSpeech else { return }
            if let result {
                onPartial(result.bestTranscription.formattedString)
            }
            if let error {
                onError(error.localizedDescription)
            }
        }
    }

    func stopAll() {
        isStreamingPcm = false
        isListeningSpeech = false
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask?.cancel()
        recognitionTask = nil
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
