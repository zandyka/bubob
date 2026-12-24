import SwiftUI

struct MainTabView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var tab = 0
    @State private var showSettings = false

    var body: some View {
        VStack(spacing: 0) {
            // Persistent Glass Connection Header
            HStack(spacing: 10) {
                BubobFaceView(
                    accent: preset.accent,
                    online: ctrl.isConnected,
                    playingMusic: ctrl.snapshot.media.active && ctrl.snapshot.media.status == "playing",
                    size: 32
                )

                VStack(alignment: .leading, spacing: 1) {
                    Text(ctrl.profile?.pcName ?? ctrl.snapshot.pcName)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    HStack(spacing: 5) {
                        Circle()
                            .fill(ctrl.isConnected ? Color.green : (ctrl.isConnecting ? preset.accent : Color.red))
                            .frame(width: 7, height: 7)
                        Text(connectionSubtitle)
                            .font(.caption2.weight(.medium))
                            .foregroundColor(.white.opacity(0.68))
                            .lineLimit(1)
                    }
                }

                Spacer()

                if !ctrl.isConnected {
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
            .background(Color.black.opacity(0.25))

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

    private var connectionSubtitle: String {
        if ctrl.isConnected {
            return ctrl.viaRelay ? "Internet Relay (Supabase)" : "Wi-Fi Lokal"
        }
        if let seen = ctrl.pcLastSeen {
            return seen.describe(fallbackName: ctrl.profile?.pcName ?? "PC")
        }
        return ctrl.lastError ?? (ctrl.isConnecting ? "Menghubungkan…" : "Offline")
    }
}
