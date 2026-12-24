import SwiftUI

struct ControlView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var volumeSlider: Double = 50
    @State private var brightSlider: Double = 70
    @State private var customTimerMin = 15

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                // Volume & Brightness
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
                            if !editing { ctrl.setMasterVolume(Int(volumeSlider)) }
                        }
                        Text("\(Int(volumeSlider))%")
                            .font(.caption.monospacedDigit())
                            .foregroundColor(.white.opacity(0.75))
                            .frame(width: 36, alignment: .trailing)
                    }

                    if ctrl.snapshot.brightness.supported {
                        HStack {
                            Image(systemName: "sun.max.fill")
                                .foregroundColor(preset.accentLight)
                                .frame(width: 28)
                            Slider(value: $brightSlider, in: 0...100, step: 1) { editing in
                                if !editing { ctrl.setBrightness(Int(brightSlider)) }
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
                }
                .onChange(of: ctrl.snapshot.audio.masterVolume) { volumeSlider = Double($0) }
                .onChange(of: ctrl.snapshot.brightness.brightness) { brightSlider = Double($0) }

                // Quick Toggles Grid
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    toggleTile(
                        title: "Keep Awake",
                        subtitle: ctrl.snapshot.keepAwakeUntil != nil ? "Aktif" : "Mati",
                        icon: "cup.and.saucer.fill",
                        active: ctrl.snapshot.keepAwakeUntil != nil
                    ) {
                        ctrl.setKeepAwake(minutes: ctrl.snapshot.keepAwakeUntil != nil ? nil : 0)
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

                // Pomodoro & Quick Timer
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
                    HStack(spacing: 10) {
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
                            Task { await ctrl.pomodoroAction("reset") }
                        } label: {
                            Text("Reset")
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 16)
                                .padding(.vertical, 9)
                                .background(Color.white.opacity(0.1))
                                .foregroundColor(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                        Button {
                            ctrl.startTimer(minutes: customTimerMin, label: "Timer \(customTimerMin)m")
                        } label: {
                            Text("+\(customTimerMin)m")
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .background(Color.white.opacity(0.1))
                                .foregroundColor(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }
                .glassCard()

                // Per-App Volume Mixer
                if !ctrl.snapshot.audio.apps.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Mixer Aplikasi PC")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        ForEach(ctrl.snapshot.audio.apps) { app in
                            HStack(spacing: 10) {
                                Text(app.displayName)
                                    .font(.caption.weight(.medium))
                                    .foregroundColor(.white.opacity(0.85))
                                    .lineLimit(1)
                                    .frame(width: 90, alignment: .leading)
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

                // Power Actions
                VStack(alignment: .leading, spacing: 10) {
                    Text("Power PC")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        powerBtn("Lock PC", icon: "lock.fill", action: "lock")
                        powerBtn("Screen Off", icon: "display.trianglebadge.exclamationmark", action: "screen_off")
                        powerBtn("Wake Screen", icon: "sun.horizon.fill", action: "wake_screen")
                        powerBtn("Sleep PC", icon: "moon.zzz.fill", action: "sleep")
                    }
                }
                .glassCard()
            }
            .padding(16)
        }
    }

    private func toggleTile(title: String, subtitle: String, icon: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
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
