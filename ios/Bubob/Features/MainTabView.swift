import SwiftUI

struct MainTabView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var tab = 0
    @State private var showSettings = false

    var body: some View {
        VStack(spacing: 0) {
            // Persistent Glass Connection Header with Smart Wi-Fi Priority Status
            HStack(spacing: 10) {
                BubobFaceView(
                    accent: preset.accent,
                    online: ctrl.isConnected,
                    playingMusic: ctrl.snapshot.media.active && ctrl.snapshot.media.status == "playing",
                    size: 32
                )

                VStack(alignment: .leading, spacing: 2) {
                    Text(ctrl.profile?.pcName ?? ctrl.snapshot.pcName)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    HStack(spacing: 5) {
                        Circle()
                            .fill(statusDotColor)
                            .frame(width: 7, height: 7)
                        Text(connectionSubtitle)
                            .font(.caption2.weight(.medium))
                            .foregroundColor(.white.opacity(0.72))
                            .lineLimit(1)
                    }
                }

                Spacer()

                // One-tap switch back to local Wi-Fi if iPhone is on Wi-Fi but currently using Relay
                if ctrl.isConnected && ctrl.viaRelay && ctrl.network.isOnWifi {
                    Button {
                        Task { await ctrl.preferWifiNow() }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "wifi")
                            Text("Ke Wi-Fi")
                        }
                        .font(.caption2.weight(.bold))
                        .foregroundColor(.black)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 6)
                        .background(preset.accent)
                        .clipShape(Capsule())
                    }
                } else if !ctrl.isConnected {
                    Button {
                        Task { await ctrl.connect() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.footnote.weight(.bold))
                            .foregroundColor(.white)
                            .padding(8)
                            .background(Color.white.opacity(0.1))
                            .clipShape(Circle())
                    }
                }

                Button {
                    showSettings = true
                } label: {
                    Image(systemName: "gearshape.fill")
                        .font(.footnote.weight(.semibold))
                        .foregroundColor(.white.opacity(0.85))
                        .padding(8)
                        .background(Color.white.opacity(0.08))
                        .clipShape(Circle())
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(Color.black.opacity(0.28))

            TabView(selection: $tab) {
                PulseView(preset: preset, onOpenHub: { tab = 3 })
                    .tabItem { Label("Pulse", systemImage: "waveform.path.ecg") }
                    .tag(0)

                ControlView(preset: preset)
                    .tabItem { Label("Control", systemImage: "slider.horizontal.3") }
                    .tag(1)

                DeckView(preset: preset)
                    .tabItem { Label("Deck", systemImage: "rectangle.and.hand.point.up.left") }
                    .tag(2)

                HubView(preset: preset)
                    .tabItem { Label("Hub", systemImage: "square.grid.2x2") }
                    .tag(3)
            }
        }
        .sheet(isPresented: $showSettings) {
            SettingsView(preset: preset)
        }
    }

    private var statusDotColor: Color {
        if ctrl.isConnected {
            return ctrl.viaRelay ? preset.accent : .green
        }
        return ctrl.isConnecting ? .yellow : .red
    }

    private var connectionSubtitle: String {
        if ctrl.isConnected {
            if ctrl.viaRelay {
                return "Relay Internet (\(ctrl.network.interfaceLabel))"
            }
            if let ms = ctrl.lanLatencyMs {
                return "Wi-Fi Lokal · \(ms)ms"
            }
            return "Wi-Fi Lokal"
        }
        if let seen = ctrl.pcLastSeen {
            return seen.describe(fallbackName: ctrl.profile?.pcName ?? "PC")
        }
        return ctrl.lastError ?? (ctrl.isConnecting ? "Menghubungkan…" : "Offline")
    }
}
