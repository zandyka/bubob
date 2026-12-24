import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var ctrl: BubobController
    @EnvironmentObject var theme: ThemeStore
    @Environment(\.dismiss) private var dismiss

    let preset: BubobThemePreset

    @State private var nameDraft = ""
    @State private var remoteHostDraft = ""
    @State private var confirmUnpair = false

    var body: some View {
        NavigationStack {
            ZStack {
                BubobBackdrop(preset: preset, alpha: theme.blobAlpha)

                ScrollView {
                    VStack(spacing: 16) {
                        // Smart Network & Connection Diagnostics
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Image(systemName: ctrl.viaRelay ? "globe" : "wifi")
                                    .foregroundColor(ctrl.viaRelay ? preset.accent : .green)
                                Text("Jaringan Pintar (Wi-Fi Priority)")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundColor(.white)
                            }

                            infoRow("Nama PC", ctrl.profile?.pcName ?? ctrl.snapshot.pcName)
                            infoRow("Jaringan iPhone", ctrl.network.interfaceLabel)
                            infoRow("Alamat LAN", ctrl.profile?.host.isEmpty == false ? "\(ctrl.profile!.host):\(ctrl.profile!.port)" : "—")
                            infoRow("Jalur Aktif", activeRouteLabel)
                            infoRow("Supabase Relay", ctrl.hasRelay ? "Tersimpan (E2E Aktif)" : "Belum terkonfigurasi")

                            Text("Saat iPhone di Wi-Fi yang sama dengan PC, Bubob otomatis mengutamakan Wi-Fi Lokal (<20ms) dan langsung berpindah ke Supabase Relay saat keluar ke 4G/5G.")
                                .font(.caption2)
                                .foregroundColor(.white.opacity(0.6))

                            HStack(spacing: 10) {
                                Button {
                                    Task { await ctrl.preferWifiNow() }
                                    dismiss()
                                } label: {
                                    Label(ctrl.viaRelay && ctrl.network.isOnWifi ? "Pindah ke Wi-Fi" : "Hubungkan Ulang", systemImage: "wifi")
                                        .font(.caption.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(preset.accent)

                                Button {
                                    Task { await ctrl.refreshSnapshot() }
                                } label: {
                                    Label("Refresh", systemImage: "arrow.triangle.2.circlepath")
                                        .font(.caption.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(.white)
                            }
                            .padding(.top, 2)
                        }
                        .glassCard()

                        // Optional Tailscale / Remote Host
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Host Alternatif / Tailscale (Opsional)")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)

                            HStack(spacing: 8) {
                                TextField("IP LAN lain / Tailscale 100.x / https://...", text: $remoteHostDraft)
                                    .textFieldStyle(.plain)
                                    .autocapitalization(.none)
                                    .disableAutocorrection(true)
                                    .padding(10)
                                    .background(Color.white.opacity(0.08))
                                    .cornerRadius(10)
                                    .foregroundColor(.white)

                                Button("Tambah") {
                                    ctrl.saveRemoteHost(remoteHostDraft)
                                    remoteHostDraft = ""
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(preset.accent)
                                .disabled(remoteHostDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            }
                        }
                        .glassCard()

                        // Appearance & 8 Glass Themes
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Tampilan Glass")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)

                            Toggle("Ikuti tema PC Windows", isOn: $theme.matchPcTheme)
                                .font(.footnote)
                                .foregroundColor(.white)
                                .tint(preset.accent)

                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                                ForEach(BubobThemePreset.all) { item in
                                    let active = !theme.matchPcTheme && theme.themeId == item.id
                                    Button {
                                        theme.matchPcTheme = false
                                        theme.themeId = item.id
                                    } label: {
                                        VStack(spacing: 6) {
                                            Circle()
                                                .fill(
                                                    LinearGradient(
                                                        colors: [item.blobA, item.blobB],
                                                        startPoint: .topLeading,
                                                        endPoint: .bottomTrailing
                                                    )
                                                )
                                                .frame(width: 34, height: 34)
                                                .overlay(
                                                    Circle().strokeBorder(active ? Color.white : Color.clear, lineWidth: 2.5)
                                                )
                                            Text(item.name)
                                                .font(.caption2.weight(active ? .bold : .regular))
                                                .foregroundColor(.white.opacity(active ? 1 : 0.7))
                                        }
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 6)
                                        .background(active ? Color.white.opacity(0.1) : Color.clear)
                                        .cornerRadius(12)
                                    }
                                }
                            }

                            VStack(alignment: .leading, spacing: 6) {
                                Text("Intensitas Glass")
                                    .font(.caption)
                                    .foregroundColor(.white.opacity(0.65))
                                Picker("Glass", selection: $theme.glassStrength) {
                                    Text("Subtle").tag("subtle")
                                    Text("Medium").tag("medium")
                                    Text("Vivid").tag("vivid")
                                }
                                .pickerStyle(.segmented)
                            }
                        }
                        .glassCard()

                        // Device Name
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Nama Perangkat iPhone")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)

                            HStack(spacing: 8) {
                                TextField("iPhone XS Max", text: $nameDraft)
                                    .textFieldStyle(.plain)
                                    .padding(10)
                                    .background(Color.white.opacity(0.08))
                                    .cornerRadius(10)
                                    .foregroundColor(.white)

                                Button("Simpan") {
                                    ctrl.updateDeviceName(nameDraft)
                                    ctrl.showToast("Nama perangkat diperbarui")
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(preset.accent)
                            }
                        }
                        .glassCard()

                        // Unpair
                        Button(role: .destructive) {
                            confirmUnpair = true
                        } label: {
                            Label("Putuskan Pairing PC Ini", systemImage: "link.badge.minus")
                                .font(.subheadline.weight(.bold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                        .buttonStyle(.bordered)
                        .tint(.red)
                    }
                    .padding(16)
                }
            }
            .navigationTitle("Pengaturan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Selesai") { dismiss() }
                        .foregroundColor(preset.accentLight)
                }
            }
            .onAppear { nameDraft = ctrl.deviceName }
            .alert("Putuskan Pairing?", isPresented: $confirmUnpair) {
                Button("Batal", role: .cancel) {}
                Button("Putuskan", role: .destructive) {
                    ctrl.unpair()
                    dismiss()
                }
            } message: {
                Text("Kamu perlu scan QR Bubob dari PC Windows lagi untuk menyambungkan ulang.")
            }
        }
    }

    private var activeRouteLabel: String {
        if !ctrl.isConnected { return "Offline" }
        if ctrl.viaRelay { return "Internet (Supabase Relay)" }
        if let ms = ctrl.lanLatencyMs { return "Wi-Fi Lokal (\(ms)ms)" }
        return "Wi-Fi Lokal"
    }

    private func infoRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label)
                .font(.caption)
                .foregroundColor(.white.opacity(0.6))
            Spacer()
            Text(value)
                .font(.caption.weight(.semibold))
                .foregroundColor(.white)
                .lineLimit(1)
        }
    }
}
