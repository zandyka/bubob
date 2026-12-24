import SwiftUI

struct ControlView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var volumeSlider: Double = 50
    @State private var brightSlider: Double = 70
    @State private var isDraggingVolume = false
    @State private var isDraggingBright = false
    @State private var customTimerLabel = ""
    @State private var showPowerSchedule = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                // Volume & Brightness (real-time throttled while sliding!)
                VStack(spacing: 14) {
                    HStack {
                        Button {
                            ctrl.setMasterVolume(muted: !ctrl.snapshot.audio.masterMuted)
                        } label: {
                            Image(systemName: ctrl.snapshot.audio.masterMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                                .foregroundColor(ctrl.snapshot.audio.masterMuted ? .red : preset.accent)
                                .frame(width: 28)
                        }
                        Slider(value: $volumeSlider, in: 0...100, step: 1) { editing in
                            isDraggingVolume = editing
                            if !editing { ctrl.setMasterVolume(Int(volumeSlider), throttled: false) }
                        }
                        .onChange(of: volumeSlider) { val in
                            if isDraggingVolume { ctrl.setMasterVolume(Int(val), throttled: true) }
                        }
                        Text("\(Int(volumeSlider))%")
                            .font(.caption.monospacedDigit())
                            .foregroundColor(.white.opacity(0.75))
                            .frame(width: 36, alignment: .trailing)
                    }

                    // Audio Output Device Switcher
                    Menu {
                        ForEach(ctrl.audioOutputs) { dev in
                            Button {
                                Task { await ctrl.setAudioOutputDevice(deviceId: dev.id, name: dev.name) }
                            } label: {
                                Label(dev.name, systemImage: dev.isDefault ? "checkmark" : "speaker.wave.2")
                            }
                        }
                        Button("Refresh daftar audio") {
                            Task { await ctrl.loadAudioDevices() }
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "hifispeaker.fill")
                                .font(.caption)
                                .foregroundColor(preset.accentLight)
                            Text(ctrl.snapshot.audio.deviceName)
                                .font(.caption.weight(.medium))
                                .foregroundColor(.white.opacity(0.85))
                                .lineLimit(1)
                            Spacer()
                            Text("Ganti Output")
                                .font(.caption2.weight(.semibold))
                                .foregroundColor(preset.accentLight)
                            Image(systemName: "chevron.down")
                                .font(.caption2)
                                .foregroundColor(.white.opacity(0.5))
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(Color.white.opacity(0.06))
                        .cornerRadius(10)
                    }

                    if ctrl.snapshot.brightness.supported {
                        HStack {
                            Image(systemName: "sun.max.fill")
                                .foregroundColor(preset.accentLight)
                                .frame(width: 28)
                            Slider(value: $brightSlider, in: 0...100, step: 1) { editing in
                                isDraggingBright = editing
                                if !editing { ctrl.setBrightness(Int(brightSlider), throttled: false) }
                            }
                            .onChange(of: brightSlider) { val in
                                if isDraggingBright { ctrl.setBrightness(Int(val), throttled: true) }
                            }
                            Text("\(Int(brightSlider))%")
                                .font(.caption.monospacedDigit())
                                .foregroundColor(.white.opacity(0.75))
                                .frame(width: 36, alignment: .trailing)
                        }
                    }
                }
                .glassCard()
                .onAppear {
                    volumeSlider = Double(ctrl.snapshot.audio.masterVolume)
                    brightSlider = Double(ctrl.snapshot.brightness.brightness)
                    Task { await ctrl.loadAudioDevices() }
                }
                .onChange(of: ctrl.snapshot.audio.masterVolume) { if !isDraggingVolume { volumeSlider = Double($0) } }
                .onChange(of: ctrl.snapshot.brightness.brightness) { if !isDraggingBright { brightSlider = Double($0) } }

                // Quick Toggles Grid
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    // Keep Awake with Duration Menu
                    Menu {
                        Button("30 Menit") { ctrl.setKeepAwake(minutes: 30) }
                        Button("1 Jam") { ctrl.setKeepAwake(minutes: 60) }
                        Button("2 Jam") { ctrl.setKeepAwake(minutes: 120) }
                        Button("Tanpa Batas") { ctrl.setKeepAwake(minutes: 0) }
                        if ctrl.snapshot.keepAwakeUntil != nil {
                            Button("Matikan Keep Awake", role: .destructive) { ctrl.setKeepAwake(minutes: nil) }
                        }
                    } label: {
                        toggleTileBody(
                            title: "Keep Awake",
                            subtitle: keepAwakeSubtitle,
                            icon: "cup.and.saucer.fill",
                            active: ctrl.snapshot.keepAwakeUntil != nil
                        )
                    }

                    toggleTile(
                        title: "Privacy Blur",
                        subtitle: ctrl.snapshot.privacyBlur ? "Layar tertutup" : "Normal",
                        icon: "eye.slash.fill",
                        active: ctrl.snapshot.privacyBlur
                    ) {
                        ctrl.togglePrivacyBlur()
                    }

                    toggleTile(
                        title: "Mic PC",
                        subtitle: ctrl.snapshot.mic.muted ? "Muted" : "Aktif",
                        icon: ctrl.snapshot.mic.muted ? "mic.slash.fill" : "mic.fill",
                        active: ctrl.snapshot.mic.muted
                    ) {
                        Task { await ctrl.toggleMicMute() }
                    }

                    toggleTile(
                        title: "Standby",
                        subtitle: ctrl.snapshot.standbyActive ? "Aktif" : "Mati",
                        icon: "moon.stars.fill",
                        active: ctrl.snapshot.standbyActive
                    ) {
                        Task { await ctrl.toggleStandby() }
                    }
                }

                // Pomodoro & PC Timers Manager
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Label("Pomodoro · \(ctrl.snapshot.pomodoro.phase.capitalized)", systemImage: "timer")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        Spacer()
                        Text(formatClock(ctrl.snapshot.pomodoro.remainingSec))
                            .font(.title3.weight(.bold).monospacedDigit())
                            .foregroundColor(preset.accentLight)
                    }
                    HStack(spacing: 8) {
                        Button {
                            Task { await ctrl.pomodoroAction("toggle") }
                        } label: {
                            Text(ctrl.snapshot.pomodoro.running ? "Pause" : "Start")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 9)
                                .background(preset.accent)
                                .foregroundColor(.black)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                        Button {
                            Task { await ctrl.pomodoroAction("skip") }
                        } label: {
                            Text("Skip")
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .background(Color.white.opacity(0.1))
                                .foregroundColor(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                        Button {
                            Task { await ctrl.pomodoroAction("reset") }
                        } label: {
                            Text("Reset")
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .background(Color.white.opacity(0.1))
                                .foregroundColor(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }

                    Divider().overlay(Color.white.opacity(0.08))

                    Text("Timer PC")
                        .font(.caption.weight(.bold))
                        .foregroundColor(.white.opacity(0.75))

                    HStack(spacing: 8) {
                        ForEach([5, 10, 15, 30, 60], id: \.self) { m in
                            Button("+\(m)m") {
                                let lbl = customTimerLabel.trimmingCharacters(in: .whitespacesAndNewlines)
                                ctrl.startTimer(minutes: m, label: lbl.isEmpty ? "Timer \(m)m" : lbl)
                                customTimerLabel = ""
                            }
                            .font(.caption2.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 7)
                            .background(Color.white.opacity(0.08))
                            .foregroundColor(.white)
                            .cornerRadius(9)
                        }
                    }

                    if !ctrl.snapshot.timers.isEmpty {
                        ForEach(ctrl.snapshot.timers) { t in
                            HStack(spacing: 8) {
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(t.label)
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(.white)
                                    Text(formatClock(t.remainingAt()) + (t.paused ? " (Dijeda)" : ""))
                                        .font(.caption2.monospacedDigit())
                                        .foregroundColor(preset.accentLight)
                                }
                                Spacer()
                                Button {
                                    ctrl.pauseTimer(id: t.id, paused: !t.paused)
                                } label: {
                                    Image(systemName: t.paused ? "play.fill" : "pause.fill")
                                        .font(.caption)
                                        .foregroundColor(.white)
                                        .padding(7)
                                        .background(Color.white.opacity(0.1))
                                        .clipShape(Circle())
                                }
                                Button {
                                    ctrl.cancelTimer(id: t.id)
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.caption)
                                        .foregroundColor(.red)
                                        .padding(7)
                                        .background(Color.red.opacity(0.15))
                                        .clipShape(Circle())
                                }
                            }
                            .padding(8)
                            .background(Color.white.opacity(0.05))
                            .cornerRadius(10)
                        }
                    }
                }
                .glassCard()

                // Per-App Volume Mixer (with Mute button per app)
                if !ctrl.snapshot.audio.apps.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Mixer Aplikasi PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        ForEach(ctrl.snapshot.audio.apps) { app in
                            HStack(spacing: 8) {
                                Button {
                                    ctrl.setAppVolume(pid: app.pid, muted: !app.muted)
                                } label: {
                                    Image(systemName: app.muted ? "speaker.slash.fill" : "speaker.wave.1.fill")
                                        .font(.caption)
                                        .foregroundColor(app.muted ? .red : preset.accentLight)
                                }
                                Text(app.displayName)
                                    .font(.caption.weight(.medium))
                                    .foregroundColor(.white.opacity(0.85))
                                    .lineLimit(1)
                                    .frame(width: 82, alignment: .leading)
                                Slider(
                                    value: Binding(
                                        get: { Double(app.volume) },
                                        set: { ctrl.setAppVolume(pid: app.pid, volume: Int($0)) }
                                    ),
                                    in: 0...100,
                                    step: 2
                                )
                                Text("\(app.volume)%")
                                    .font(.caption2.monospacedDigit())
                                    .foregroundColor(.white.opacity(0.6))
                                    .frame(width: 32, alignment: .trailing)
                            }
                        }
                    }
                    .glassCard()
                }

                // Quick Launch Shortcuts
                if !ctrl.snapshot.shortcuts.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Quick Launch PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                            ForEach(ctrl.snapshot.shortcuts) { sc in
                                Button {
                                    Task { await ctrl.runShortcut(sc.id, name: sc.name) }
                                } label: {
                                    Text(sc.name)
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(.white)
                                        .lineLimit(1)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 10)
                                        .background(Color.white.opacity(0.08))
                                        .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                    }
                    .glassCard()
                }

                // Power Actions & Scheduled Shutdown/Sleep Timer
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Power PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        Spacer()
                        Button(showPowerSchedule ? "Tutup Jadwal" : "Jadwalkan Timer") {
                            withAnimation { showPowerSchedule.toggle() }
                        }
                        .font(.caption2.weight(.bold))
                        .foregroundColor(preset.accentLight)
                    }

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        powerBtn("Lock PC", icon: "lock.fill", action: "lock")
                        powerBtn("Screen Off", icon: "display.trianglebadge.exclamationmark", action: "screen_off")
                        powerBtn("Wake Screen", icon: "sun.horizon.fill", action: "wake_screen")
                        powerBtn("Sleep PC", icon: "moon.zzz.fill", action: "sleep")
                    }

                    if showPowerSchedule {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Jadwalkan Shutdown otomatis:")
                                .font(.caption2)
                                .foregroundColor(.white.opacity(0.65))
                            HStack(spacing: 8) {
                                ForEach([15, 30, 60, 120], id: \.self) { mins in
                                    Button(mins >= 60 ? "\(mins / 60) Jam" : "\(mins)m") {
                                        Task { await ctrl.schedulePowerTimer(action: "shutdown", minutes: mins) }
                                    }
                                    .font(.caption2.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 8)
                                    .background(Color.red.opacity(0.18))
                                    .foregroundColor(.red)
                                    .cornerRadius(9)
                                }
                            }
                            Text("Jadwalkan Sleep otomatis:")
                                .font(.caption2)
                                .foregroundColor(.white.opacity(0.65))
                            HStack(spacing: 8) {
                                ForEach([15, 30, 60, 120], id: \.self) { mins in
                                    Button(mins >= 60 ? "\(mins / 60) Jam" : "\(mins)m") {
                                        Task { await ctrl.schedulePowerTimer(action: "sleep", minutes: mins) }
                                    }
                                    .font(.caption2.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 8)
                                    .background(Color.white.opacity(0.08))
                                    .foregroundColor(.white)
                                    .cornerRadius(9)
                                }
                            }
                        }
                        .padding(.top, 4)
                    }
                }
                .glassCard()
            }
            .padding(16)
        }
    }

    private var keepAwakeSubtitle: String {
        guard let until = ctrl.snapshot.keepAwakeUntil else { return "Mati" }
        if until == 0 { return "Aktif terus" }
        let remMin = max(1, Int((Double(until) / 1000.0 - Date().timeIntervalSince1970) / 60.0))
        return "Sisa \(remMin)m"
    }

    private func toggleTile(title: String, subtitle: String, icon: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            toggleTileBody(title: title, subtitle: subtitle, icon: icon, active: active)
        }
    }

    private func toggleTileBody(title: String, subtitle: String, icon: String, active: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon)
                .font(.headline)
                .foregroundColor(active ? preset.accent : .white.opacity(0.75))
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundColor(.white)
            Text(subtitle)
                .font(.caption2)
                .foregroundColor(.white.opacity(0.6))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard(borderColor: active ? preset.accent.opacity(0.55) : Color.white.opacity(0.09))
    }

    private func powerBtn(_ label: String, icon: String, action: String) -> some View {
        Button {
            Task { await ctrl.powerAction(action, label: label) }
        } label: {
            Label(label, systemImage: icon)
                .font(.caption.weight(.semibold))
                .foregroundColor(.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private func formatClock(_ sec: Int) -> String {
        String(format: "%02d:%02d", max(0, sec) / 60, max(0, sec) % 60)
    }
}
