import SwiftUI

struct DeckView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var mode = 0 // 0 Pad, 1 Keys, 2 Mic, 3 Screen

    // Trackpad state
    @State private var lastDrag: CGPoint?
    @State private var sensitivity: Double = 1.6

    // Keyboard state
    @State private var textInput = ""

    // Dictation-to-PC state
    @State private var dictateLocale = "id-ID"

    var body: some View {
        VStack(spacing: 12) {
            Picker("Deck Mode", selection: $mode) {
                Text("Pad").tag(0)
                Text("Keys").tag(1)
                Text("Mic").tag(2)
                Text("Screen").tag(3)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.top, 10)

            switch mode {
            case 0: trackpadPanel
            case 1: keyboardPanel
            case 2: micPanel
            default: LiveScreenPanel(ctrl: ctrl, screenStore: ctrl.screenStore, preset: preset)
            }
        }
        .onChange(of: mode) { newMode in
            if newMode != 3 && ctrl.screenStore.active {
                ctrl.stopScreenStream()
            }
            if newMode != 2 {
                if ctrl.liveTalkActive { ctrl.stopLiveTalk() }
                if ctrl.speechListening { ctrl.stopSpeechBrief() }
            }
        }
        .onDisappear {
            if ctrl.screenStore.active { ctrl.stopScreenStream() }
            if ctrl.liveTalkActive { ctrl.stopLiveTalk() }
            if ctrl.speechListening { ctrl.stopSpeechBrief() }
        }
    }

    // MARK: - 1. Trackpad

    private var trackpadPanel: some View {
        VStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .fill(Color.white.opacity(0.05))
                    .overlay(
                        RoundedRectangle(cornerRadius: 22, style: .continuous)
                            .strokeBorder(preset.accent.opacity(0.28), lineWidth: 1)
                    )

                VStack(spacing: 8) {
                    Image(systemName: "hand.draw.fill")
                        .font(.system(size: 30))
                        .foregroundColor(preset.accent.opacity(0.6))
                    Text("Geser untuk gerakkan kursor PC")
                        .font(.caption.weight(.medium))
                        .foregroundColor(.white.opacity(0.55))
                    Text("Ketuk 1x = Klik kiri · 2x = Double klik")
                        .font(.caption2)
                        .foregroundColor(.white.opacity(0.38))
                }
                .allowsHitTesting(false)
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 2)
                    .onChanged { value in
                        let loc = value.location
                        if let prev = lastDrag {
                            let dx = Int((loc.x - prev.x) * sensitivity)
                            let dy = Int((loc.y - prev.y) * sensitivity)
                            if dx != 0 || dy != 0 {
                                ctrl.sendWs("mouse_move", data: ["dx": dx, "dy": dy])
                            }
                        }
                        lastDrag = loc
                    }
                    .onEnded { _ in
                        lastDrag = nil
                    }
            )
            .onTapGesture(count: 2) {
                ctrl.sendWs("mouse_click", data: ["button": "left", "action": "double"])
            }
            .onTapGesture(count: 1) {
                ctrl.sendWs("mouse_click", data: ["button": "left", "action": "click"])
            }
            .padding(.horizontal, 16)

            // Mouse buttons + scroll
            HStack(spacing: 10) {
                Button {
                    ctrl.sendWs("mouse_click", data: ["button": "left", "action": "click"])
                } label: {
                    Text("Klik Kiri")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
                .tint(.white)

                Button {
                    ctrl.sendWs("mouse_click", data: ["button": "right", "action": "click"])
                } label: {
                    Text("Klik Kanan")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
                .tint(.white)

                Button {
                    ctrl.sendWs("mouse_scroll", data: ["deltaY": 240, "deltaX": 0])
                } label: {
                    Image(systemName: "chevron.up")
                        .font(.subheadline.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
                .tint(preset.accent)

                Button {
                    ctrl.sendWs("mouse_scroll", data: ["deltaY": -240, "deltaX": 0])
                } label: {
                    Image(systemName: "chevron.down")
                        .font(.subheadline.weight(.bold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
                .tint(preset.accent)
            }
            .padding(.horizontal, 16)

            HStack(spacing: 10) {
                Text("Kecepatan")
                    .font(.caption)
                    .foregroundColor(.white.opacity(0.6))
                Slider(value: $sensitivity, in: 0.8...3.0, step: 0.2)
                    .tint(preset.accent)
                Text(String(format: "%.1fx", sensitivity))
                    .font(.caption.monospacedDigit())
                    .foregroundColor(.white.opacity(0.7))
                    .frame(width: 34)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
    }

    // MARK: - 2. Wireless Keyboard

    private var keyboardPanel: some View {
        ScrollView {
            VStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Ketik ke PC Windows")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    HStack(spacing: 8) {
                        TextField("Tulis teks untuk diketik di PC...", text: $textInput)
                            .textFieldStyle(.plain)
                            .padding(11)
                            .background(Color.white.opacity(0.08))
                            .cornerRadius(12)
                            .foregroundColor(.white)
                            .submitLabel(.send)
                            .onSubmit { sendTypedText() }

                        Button {
                            sendTypedText()
                        } label: {
                            Image(systemName: "paperplane.fill")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.black)
                                .padding(12)
                                .background(preset.accent)
                                .cornerRadius(12)
                        }
                        .disabled(textInput.isEmpty)
                    }
                }
                .glassCard()

                VStack(alignment: .leading, spacing: 10) {
                    Text("Tombol Khusus")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        keyButton("Enter", combo: "enter")
                        keyButton("Back", combo: "backspace")
                        keyButton("Tab", combo: "tab")
                        keyButton("Esc", combo: "escape")
                        keyButton("←", combo: "left")
                        keyButton("↑", combo: "up")
                        keyButton("↓", combo: "down")
                        keyButton("→", combo: "right")
                    }
                }
                .glassCard()

                VStack(alignment: .leading, spacing: 10) {
                    Text("Shortcut Cepat")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        keyButton("Ctrl+C", combo: "ctrl+c")
                        keyButton("Ctrl+V", combo: "ctrl+v")
                        keyButton("Ctrl+Z", combo: "ctrl+z")
                        keyButton("Ctrl+A", combo: "ctrl+a")
                        keyButton("Alt+Tab", combo: "alt+tab")
                        keyButton("Win+D", combo: "win+d")
                        keyButton("Win+L", combo: "win+l")
                        keyButton("Snip", combo: "win+shift+s")
                        keyButton("Ctrl+S", combo: "ctrl+s")
                        keyButton("Space", combo: "space")
                        keyButton("Alt+F4", combo: "alt+f4")
                        keyButton("TaskMgr", combo: "ctrl+shift+escape")
                    }
                }
                .glassCard()
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
    }

    private func sendTypedText() {
        guard !textInput.isEmpty else { return }
        ctrl.sendWs("key_text", data: ["text": textInput])
        textInput = ""
    }

    private func keyButton(_ label: String, combo: String) -> some View {
        Button {
            ctrl.sendWs("key_combo", data: ["combo": combo])
        } label: {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundColor(.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.08))
                .cornerRadius(10)
        }
    }

    // MARK: - 3. Live Mic & Voice Typing

    private var micPanel: some View {
        ScrollView {
            VStack(spacing: 14) {
                // Live PCM16 Phone-to-PC Mic
                VStack(spacing: 12) {
                    HStack {
                        Image(systemName: "mic.fill")
                            .foregroundColor(ctrl.liveTalkActive ? .red : preset.accent)
                        Text("Live Mic ke PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        Spacer()
                        Text(ctrl.viaRelay ? "Khusus Wi-Fi" : "16kHz PCM")
                            .font(.caption2.weight(.semibold))
                            .foregroundColor(.white.opacity(0.55))
                    }

                    Text("Suara dari mic iPhone diteruskan langsung ke speaker / VB-Cable PC Windows.")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.65))
                        .frame(maxWidth: .infinity, alignment: .leading)

                    LiveMicMeterBar(store: ctrl.micLevelStore, active: ctrl.liveTalkActive, accent: preset.accent)

                    HStack(spacing: 8) {
                        Text("Gain")
                            .font(.caption)
                            .foregroundColor(.white.opacity(0.6))
                        Slider(
                            value: Binding(
                                get: { ctrl.voiceGain },
                                set: { ctrl.setVoiceGain($0) }
                            ),
                            in: 0.4...2.4,
                            step: 0.1
                        )
                        .tint(preset.accent)
                        Text(String(format: "%.1fx", ctrl.voiceGain))
                            .font(.caption2.monospacedDigit())
                            .foregroundColor(.white.opacity(0.7))
                            .frame(width: 32)
                    }

                    Button {
                        if ctrl.liveTalkActive {
                            ctrl.stopLiveTalk()
                        } else {
                            Task { await ctrl.startLiveTalk() }
                        }
                    } label: {
                        HStack {
                            Image(systemName: ctrl.liveTalkActive ? "stop.circle.fill" : "waveform")
                            Text(ctrl.liveTalkActive ? "Hentikan Live Mic" : "Mulai Live Mic")
                                .fontWeight(.bold)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(ctrl.liveTalkActive ? .red : preset.accent)
                    .disabled(ctrl.viaRelay)
                }
                .glassCard(borderColor: ctrl.liveTalkActive ? Color.red.opacity(0.5) : Color.white.opacity(0.09))

                // Voice Typing & Voice Ask PC Screen
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Image(systemName: "text.bubble.fill")
                            .foregroundColor(preset.accentLight)
                        Text("Dikte Suara ke PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        Spacer()
                        Picker("Bahasa", selection: $dictateLocale) {
                            Text("ID").tag("id-ID")
                            Text("EN").tag("en-US")
                        }
                        .pickerStyle(.segmented)
                        .frame(width: 100)
                    }

                    Text(ctrl.liveTranscript.isEmpty ? "Tekan tombol Rekam lalu bicara. Hasil transkrip bisa diketik ke PC atau dipakai untuk tanya layar PC." : ctrl.liveTranscript)
                        .font(.footnote)
                        .foregroundColor(ctrl.liveTranscript.isEmpty ? .white.opacity(0.5) : .white)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(10)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(10)

                    HStack(spacing: 8) {
                        Button {
                            if ctrl.speechListening {
                                ctrl.stopSpeechBrief()
                            } else {
                                Task { await ctrl.startSpeechBrief(locale: dictateLocale) }
                            }
                        } label: {
                            Label(ctrl.speechListening ? "Stop" : "Rekam", systemImage: ctrl.speechListening ? "stop.fill" : "mic.fill")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(ctrl.speechListening ? .red : preset.accent)

                        Button {
                            guard !ctrl.liveTranscript.isEmpty else { return }
                            ctrl.sendWs("key_text", data: ["text": ctrl.liveTranscript])
                            ctrl.showToast("Dikte diketik ke PC")
                            ctrl.liveTranscript = ""
                        } label: {
                            Label("Ketik", systemImage: "keyboard")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(.white)
                        .disabled(ctrl.liveTranscript.isEmpty)

                        Button {
                            guard !ctrl.liveTranscript.isEmpty else { return }
                            let q = ctrl.liveTranscript
                            ctrl.liveTranscript = ""
                            Task { await ctrl.askPcScreen(question: q, includeScreen: true) }
                        } label: {
                            Label("Tanya AI", systemImage: "sparkles")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(preset.accentLight)
                        .disabled(ctrl.liveTranscript.isEmpty)
                    }

                    if !ctrl.lastAskAnswer.isEmpty {
                        Text(ctrl.lastAskAnswer)
                            .font(.caption)
                            .foregroundColor(.white.opacity(0.9))
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(preset.accent.opacity(0.14))
                            .cornerRadius(10)
                    }
                }
                .glassCard()
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
    }
}

// MARK: - Isolated Subviews (Zero-Lag High Frequency Updates)

private struct LiveMicMeterBar: View {
    @ObservedObject var store: LiveMicLevelStore
    let active: Bool
    let accent: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.08))
                Capsule()
                    .fill(active ? Color.red : accent)
                    .frame(width: max(6, geo.size.width * CGFloat(min(1, store.level * 2.5))))
                    .animation(.linear(duration: 0.08), value: store.level)
            }
        }
        .frame(height: 8)
    }
}

private struct LiveScreenPanel: View {
    let ctrl: BubobController
    @ObservedObject var screenStore: ScreenStreamStore
    let preset: BubobThemePreset

    @State private var tapAction = "click" // click | right | double

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Layar PC Live")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    Text(screenStore.active ? "Ketuk layar = \(tapActionLabel)" : "Streaming mati untuk hemat baterai")
                        .font(.caption2)
                        .foregroundColor(.white.opacity(0.6))
                }
                Spacer()

                Picker("Kualitas", selection: $screenStore.quality) {
                    ForEach(ScreenQualityPreset.allCases) { q in
                        Text(q.rawValue).tag(q)
                    }
                }
                .pickerStyle(.menu)
                .tint(preset.accentLight)
                .onChange(of: screenStore.quality) { newQ in
                    if screenStore.active {
                        ctrl.startScreenStream(preset: newQ)
                    }
                }

                Button {
                    if screenStore.active {
                        ctrl.stopScreenStream()
                    } else {
                        ctrl.startScreenStream()
                    }
                } label: {
                    Label(screenStore.active ? "Stop" : "Mulai", systemImage: screenStore.active ? "stop.fill" : "play.fill")
                        .font(.caption.weight(.bold))
                }
                .buttonStyle(.borderedProminent)
                .tint(screenStore.active ? .red : preset.accent)
            }
            .padding(.horizontal, 16)

            // Tap mode + quick scroll bar
            HStack(spacing: 8) {
                Picker("Tap", selection: $tapAction) {
                    Text("Klik Kiri").tag("click")
                    Text("Klik Kanan").tag("right")
                    Text("Double").tag("double")
                }
                .pickerStyle(.segmented)

                Button {
                    ctrl.sendWs("mouse_scroll", data: ["deltaY": 240, "deltaX": 0])
                } label: {
                    Image(systemName: "chevron.up").font(.caption.weight(.bold))
                }
                .buttonStyle(.bordered)
                .tint(preset.accent)

                Button {
                    ctrl.sendWs("mouse_scroll", data: ["deltaY": -240, "deltaX": 0])
                } label: {
                    Image(systemName: "chevron.down").font(.caption.weight(.bold))
                }
                .buttonStyle(.bordered)
                .tint(preset.accent)
            }
            .padding(.horizontal, 16)

            GeometryReader { geo in
                ZStack {
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .fill(Color.black.opacity(0.55))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .strokeBorder(Color.white.opacity(0.12), lineWidth: 1)
                        )

                    if let frame = screenStore.frame {
                        Image(uiImage: frame.image)
                            .resizable()
                            .aspectRatio(contentMode: .fit)
                            .cornerRadius(14)
                            .overlay(
                                GeometryReader { imgGeo in
                                    ZStack(alignment: .topLeading) {
                                        Color.clear
                                            .contentShape(Rectangle())
                                            .gesture(
                                                DragGesture(minimumDistance: 0)
                                                    .onEnded { val in
                                                        let nx = min(1, max(0, Double(val.location.x / max(1, imgGeo.size.width))))
                                                        let ny = min(1, max(0, Double(val.location.y / max(1, imgGeo.size.height))))
                                                        ctrl.sendScreenPointer(action: tapAction, nx: nx, ny: ny)
                                                    }
                                            )

                                        if let cx = frame.cursorX, let cy = frame.cursorY {
                                            Circle()
                                                .fill(preset.accent)
                                                .frame(width: 8, height: 8)
                                                .overlay(Circle().stroke(Color.white, lineWidth: 1.5))
                                                .position(
                                                    x: CGFloat(min(1, max(0, cx))) * imgGeo.size.width,
                                                    y: CGFloat(min(1, max(0, cy))) * imgGeo.size.height
                                                )
                                                .allowsHitTesting(false)
                                        }
                                    }
                                }
                            )
                    } else {
                        VStack(spacing: 8) {
                            Image(systemName: "display")
                                .font(.system(size: 36))
                                .foregroundColor(.white.opacity(0.35))
                            Text(screenStore.active ? "Menunggu frame dari PC…" : "Tekan Mulai untuk melihat layar Windows")
                                .font(.caption)
                                .foregroundColor(.white.opacity(0.5))
                        }
                    }
                }
                .frame(width: geo.size.width, height: geo.size.height)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 14)
        }
    }

    private var tapActionLabel: String {
        switch tapAction {
        case "right": return "Klik Kanan"
        case "double": return "Double Klik"
        default: return "Klik Kiri"
        }
    }
}
