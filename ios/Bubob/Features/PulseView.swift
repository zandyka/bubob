import SwiftUI

struct PulseView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset
    let onOpenHub: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                // Pending AI Approvals (urgent)
                if !ctrl.snapshot.pendingApprovals.isEmpty {
                    ForEach(ctrl.snapshot.pendingApprovals) { item in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Image(systemName: "exclamationmark.shield.fill")
                                    .foregroundColor(preset.accent)
                                Text("\(item.agent) · \(item.toolName)")
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(preset.accentLight)
                                Spacer()
                            }
                            Text(item.title)
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)
                            if !item.detail.isEmpty {
                                Text(item.detail)
                                    .font(.caption.monospaced())
                                    .foregroundColor(.white.opacity(0.7))
                                    .lineLimit(3)
                            }
                            HStack(spacing: 10) {
                                Button {
                                    Task { await ctrl.resolveApproval(id: item.id, decision: "allow") }
                                } label: {
                                    Text("Allow")
                                        .font(.footnote.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 9)
                                        .background(Color.green.opacity(0.85))
                                        .foregroundColor(.black)
                                        .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                                Button {
                                    Task { await ctrl.resolveApproval(id: item.id, decision: "deny") }
                                } label: {
                                    Text("Deny")
                                        .font(.footnote.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 9)
                                        .background(Color.red.opacity(0.25))
                                        .foregroundColor(.red)
                                        .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                        .glassCard(borderColor: preset.accent.opacity(0.55))
                    }
                }

                // Now Playing + Synced Lyrics
                if ctrl.snapshot.media.active {
                    nowPlayingCard
                }

                // Coding + Antigravity Quota Metrics Grid
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("Coding & WakaTime", systemImage: "chevron.left.forwardslash.chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(.white.opacity(0.65))
                        Text(formatDuration(ctrl.snapshot.coding.todaySeconds))
                            .font(.system(size: 24, weight: .bold, design: .rounded))
                            .foregroundColor(.white)
                        Text(ctrl.snapshot.coding.activeProject ?? "\(ctrl.snapshot.coding.streakDays)d streak")
                            .font(.caption2)
                            .foregroundColor(preset.accentLight)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .glassCard()

                    VStack(alignment: .leading, spacing: 6) {
                        Label("Antigravity 5h", systemImage: "sparkles")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(.white.opacity(0.65))
                        Text("\(ctrl.snapshot.ai.antigravityQuota.remainingPercent)%")
                            .font(.system(size: 24, weight: .bold, design: .rounded))
                            .foregroundColor(.white)
                        Text(ctrl.snapshot.ai.antigravityQuota.resetInMinutes > 0
                             ? "Reset \(ctrl.snapshot.ai.antigravityQuota.resetInMinutes)m"
                             : "Kuota penuh")
                            .font(.caption2)
                            .foregroundColor(.white.opacity(0.6))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .glassCard()
                }

                // PC Telemetry Strip
                HStack(spacing: 12) {
                    telemetryPill("CPU", "\(Int(ctrl.snapshot.telemetry.cpuPercent))%", "cpu")
                    telemetryPill("RAM", String(format: "%.1fG", ctrl.snapshot.telemetry.ramUsedGb), "memorychip")
                    if ctrl.snapshot.telemetry.hasBattery {
                        telemetryPill("BAT", "\(ctrl.snapshot.telemetry.batteryPercent)%", ctrl.snapshot.telemetry.isCharging ? "battery.100.bolt" : "battery.75")
                    }
                }

                // Monev Card (with Sudah Absen button!)
                monevCard

                // Quick Brief Card
                HStack(spacing: 12) {
                    Image(systemName: "mic.badge.plus")
                        .font(.title3)
                        .foregroundColor(preset.accent)
                        .frame(width: 38, height: 38)
                        .background(preset.accent.opacity(0.16))
                        .clipShape(RoundedRectangle(cornerRadius: 11))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Brief & Catatan Meeting")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.white)
                        Text("\(ctrl.snapshot.meetings.count) brief tersinkron dengan PC")
                            .font(.caption)
                            .foregroundColor(.white.opacity(0.62))
                    }
                    Spacer()
                    Button("Buka") { onOpenHub() }
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(Color.white.opacity(0.12))
                        .foregroundColor(.white)
                        .clipShape(Capsule())
                }
                .glassCard()
            }
            .padding(16)
        }
        .refreshable {
            await ctrl.refreshSnapshot()
        }
    }

    private var nowPlayingCard: some View {
        let m = ctrl.snapshot.media
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                if let b64 = m.thumbnailDataUrl?.components(separatedBy: ",").last,
                   let data = Data(base64Encoded: b64),
                   let uiImg = UIImage(data: data) {
                    Image(uiImage: uiImg)
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .frame(width: 48, height: 48)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                } else {
                    RoundedRectangle(cornerRadius: 10)
                        .fill(preset.accent.opacity(0.2))
                        .frame(width: 48, height: 48)
                        .overlay(Image(systemName: "music.note").foregroundColor(preset.accent))
                }

                VStack(alignment: .leading, spacing: 2) {
                    Text(m.title.isEmpty ? "Now Playing" : m.title)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    Text(m.artist.isEmpty ? m.album : m.artist)
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.65))
                        .lineLimit(1)
                    if !ctrl.snapshot.lyrics.activeLineText.isEmpty {
                        Text(ctrl.snapshot.lyrics.activeLineText)
                            .font(.caption2)
                            .foregroundColor(preset.accentLight)
                            .lineLimit(1)
                    }
                }
                Spacer()
            }

            HStack(spacing: 24) {
                Spacer()
                Button { Task { await ctrl.mediaAction("prev") } } label: {
                    Image(systemName: "backward.fill").font(.title3).foregroundColor(.white.opacity(0.85))
                }
                Button { Task { await ctrl.mediaAction("play_pause") } } label: {
                    Image(systemName: m.status == "playing" ? "pause.circle.fill" : "play.circle.fill")
                        .font(.system(size: 34))
                        .foregroundColor(.white)
                }
                Button { Task { await ctrl.mediaAction("next") } } label: {
                    Image(systemName: "forward.fill").font(.title3).foregroundColor(.white.opacity(0.85))
                }
                Spacer()
            }
        }
        .glassCard()
    }

    private var monevCard: some View {
        let monev = ctrl.snapshot.monev
        let status = MonevSchedule.dayStatus(monev)
        let title: String
        let sub: String
        let color: Color

        switch status {
        case .submitted:
            title = "Sudah absen hari ini"
            sub = "Notifikasi pengingat Monev mati sampai besok."
            color = .green
        case .helperOffline:
            title = "Monev Helper offline"
            sub = "Buka Chrome di PC, atau tandai sudah absen secara manual."
            color = .white.opacity(0.65)
        case .dayOff:
            title = "Libur hari ini"
            sub = MonevSchedule.holidayName(for: Date()) ?? "Akhir pekan — tidak ada Monev."
            color = .white.opacity(0.65)
        case .pending:
            title = "Belum absen hari ini"
            sub = "Pengingat mulai aktif pukul \(monev.todayReminderTime)."
            color = .white.opacity(0.8)
        case .due:
            title = "Belum absen hari ini"
            sub = monev.autoFallbackEnabled ? "Auto-isi jam \(monev.autoFallbackTime) jika lupa." : "Silakan isi laporan Monev."
            color = preset.accent
        }

        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: status == .submitted ? "checkmark.circle.fill" : "doc.text.fill")
                    .font(.title3)
                    .foregroundColor(color)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(status == .due || status == .submitted ? color : .white)
                    Text(sub)
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.65))
                }
                Spacer()
            }

            if status != .submitted && status != .dayOff {
                HStack(spacing: 8) {
                    Button {
                        Task {
                            await ctrl.runMonev(
                                "generate_ai_and_fill",
                                payload: ["notes": "", "autoSubmit": false, "checkConfirmation": true],
                                successMsg: "AI selesai mengisi form Monev di PC"
                            )
                        }
                    } label: {
                        Label("Isi dengan AI", systemImage: "sparkles")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(Color.white)
                            .foregroundColor(.black)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .disabled(!monev.connected)

                    Button {
                        Task { await ctrl.runMonev("open_monev", successMsg: "Tab Monev dibuka di PC") }
                    } label: {
                        Label("Buka Monev", systemImage: "safari")
                            .font(.caption.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(Color.white.opacity(0.1))
                            .foregroundColor(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .disabled(!monev.connected)
                }

                Button {
                    Task { await ctrl.runMonev("mark_submitted_today", successMsg: "Monev ditandai sudah absen hari ini") }
                } label: {
                    Label("Sudah absen hari ini", systemImage: "checkmark.circle")
                        .font(.caption.weight(.bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 9)
                        .background(Color.green.opacity(0.18))
                        .foregroundColor(.green)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            } else if status == .submitted {
                Button {
                    Task { await ctrl.runMonev("unmark_submitted_today", successMsg: "Tanda sudah absen dibatalkan") }
                } label: {
                    Text("Batalkan tanda sudah absen")
                        .font(.caption2.weight(.semibold))
                        .foregroundColor(.white.opacity(0.55))
                }
            }
        }
        .glassCard(borderColor: status == .due ? preset.accent.opacity(0.5) : Color.white.opacity(0.09))
    }

    private func telemetryPill(_ label: String, _ val: String, _ icon: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon).font(.caption2).foregroundColor(preset.accentLight)
            Text(label).font(.caption2).foregroundColor(.white.opacity(0.6))
            Spacer()
            Text(val).font(.caption.weight(.bold).monospacedDigit()).foregroundColor(.white)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .background(Color.white.opacity(0.055))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.white.opacity(0.08), lineWidth: 1))
    }

    private func formatDuration(_ sec: Int) -> String {
        let h = sec / 3600
        let m = (sec % 3600) / 60
        return h > 0 ? "\(h)j \(m)m" : "\(m)m"
    }
}
