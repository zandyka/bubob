import SwiftUI

struct PulseView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset
    let onOpenHub: () -> Void

    @State private var showCalibrateQuota = false
    @State private var quotaPercentInput = 100.0
    @State private var monevNotes = ""
    @State private var showAddReminder = false
    @State private var reminderTitle = ""
    @State private var reminderMinutes = 30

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

                // Active Shutdown / Power Timer Banner
                if ctrl.snapshot.shutdownTimer.active {
                    HStack(spacing: 10) {
                        Image(systemName: "power.circle.fill")
                            .font(.title3)
                            .foregroundColor(.red)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Jadwal \((ctrl.snapshot.shutdownTimer.action ?? "Power").capitalized)")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)
                            Text("Sisa \(formatClock(ctrl.snapshot.shutdownTimer.remainingSec))")
                                .font(.caption.monospacedDigit())
                                .foregroundColor(.white.opacity(0.7))
                        }
                        Spacer()
                        Button("Batal") {
                            Task { await ctrl.cancelPowerTimer() }
                        }
                        .font(.caption.weight(.bold))
                        .buttonStyle(.bordered)
                        .tint(.red)
                    }
                    .glassCard(borderColor: Color.red.opacity(0.45))
                }

                // Now Playing + Synced Lyrics
                if ctrl.snapshot.media.active {
                    nowPlayingCard
                }

                // Coding + Antigravity Quota Metrics Grid (Tap Antigravity to calibrate!)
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

                    Button {
                        quotaPercentInput = Double(ctrl.snapshot.ai.antigravityQuota.remainingPercent)
                        showCalibrateQuota = true
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Label("Antigravity 5h", systemImage: "sparkles")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.white.opacity(0.65))
                                Spacer()
                                Image(systemName: "slider.horizontal.3")
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.4))
                            }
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
                }

                // PC Telemetry Strip
                HStack(spacing: 10) {
                    telemetryPill("CPU", "\(Int(ctrl.snapshot.telemetry.cpuPercent))%", "cpu")
                    telemetryPill("RAM", String(format: "%.1fG", ctrl.snapshot.telemetry.ramUsedGb), "memorychip")
                    if ctrl.snapshot.telemetry.hasBattery {
                        telemetryPill("BAT", "\(ctrl.snapshot.telemetry.batteryPercent)%", ctrl.snapshot.telemetry.isCharging ? "battery.100.bolt" : "battery.75")
                    } else {
                        telemetryPill("NET", formatNet(ctrl.snapshot.telemetry.netDownKbps), "arrow.down.circle")
                    }
                }

                // Active PC Downloads
                if !ctrl.snapshot.downloads.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Download Aktif di PC", systemImage: "arrow.down.circle.fill")
                            .font(.caption.weight(.bold))
                            .foregroundColor(preset.accentLight)
                        ForEach(ctrl.snapshot.downloads.prefix(4)) { dl in
                            HStack {
                                Text(dl.name)
                                    .font(.caption)
                                    .foregroundColor(.white)
                                    .lineLimit(1)
                                Spacer()
                                Text(ByteCountFormatter.string(fromByteCount: dl.sizeBytes, countStyle: .file))
                                    .font(.caption2.monospacedDigit())
                                    .foregroundColor(.white.opacity(0.6))
                            }
                        }
                    }
                    .glassCard()
                }

                // Prayer Times Card
                if let prayer = ctrl.snapshot.prayer {
                    prayerCard(prayer)
                }

                // Monev Card (with optional AI notes & Sudah Absen button!)
                monevCard

                // Reminders Card
                remindersCard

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
        .sheet(isPresented: $showCalibrateQuota) {
            NavigationStack {
                VStack(spacing: 20) {
                    Text("Kalibrasi Kuota Antigravity 5 Jam")
                        .font(.headline)
                        .foregroundColor(.white)
                    Text("\(Int(quotaPercentInput))%")
                        .font(.system(size: 42, weight: .bold, design: .rounded))
                        .foregroundColor(preset.accent)
                    Slider(value: $quotaPercentInput, in: 0...100, step: 5)
                        .tint(preset.accent)
                    Button("Simpan ke PC") {
                        showCalibrateQuota = false
                        Task { await ctrl.calibrateAntigravityQuota(remainingPercent: quotaPercentInput) }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(preset.accent)
                    Spacer()
                }
                .padding(24)
                .background(preset.bg.ignoresSafeArea())
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Tutup") { showCalibrateQuota = false }
                    }
                }
            }
            .presentationDetents([.medium])
        }
    }

    private func prayerCard(_ prayer: PrayerTimesState) -> some View {
        let keys = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: "moon.stars.fill")
                    .foregroundColor(preset.accentLight)
                Text("Jadwal Sholat\(prayer.label.isEmpty ? "" : " · \(prayer.label)")")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)
                Spacer()
                if let nxt = prayer.next {
                    Text("\(PrayerTimesState.labelIndo(nxt.name)) \(PrayerTimesState.formatTime(nxt.atMs))")
                        .font(.caption.weight(.bold).monospacedDigit())
                        .foregroundColor(preset.accent)
                }
            }
            HStack(spacing: 6) {
                ForEach(keys, id: \.self) { id in
                    let isNext = prayer.next?.name == id
                    VStack(spacing: 3) {
                        Text(PrayerTimesState.labelIndo(id))
                            .font(.caption2)
                            .foregroundColor(isNext ? preset.accentLight : .white.opacity(0.6))
                        Text(prayer.times[id].map(PrayerTimesState.formatTime) ?? "--:--")
                            .font(.caption.weight(isNext ? .bold : .semibold).monospacedDigit())
                            .foregroundColor(isNext ? .white : .white.opacity(0.85))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(isNext ? preset.accent.opacity(0.18) : Color.white.opacity(0.04))
                    .cornerRadius(9)
                }
            }
        }
        .glassCard()
    }

    private var remindersCard: some View {
        let activeReminders = ctrl.snapshot.reminders.filter { !$0.done }
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Pengingat PC", systemImage: "bell.badge.fill")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)
                Spacer()
                Button {
                    withAnimation { showAddReminder.toggle() }
                } label: {
                    Image(systemName: showAddReminder ? "xmark" : "plus")
                        .font(.caption.weight(.bold))
                        .foregroundColor(.white)
                        .padding(6)
                        .background(Color.white.opacity(0.1))
                        .clipShape(Circle())
                }
            }

            if showAddReminder {
                VStack(spacing: 8) {
                    TextField("Judul pengingat...", text: $reminderTitle)
                        .textFieldStyle(.plain)
                        .padding(9)
                        .background(Color.white.opacity(0.08))
                        .cornerRadius(10)
                        .foregroundColor(.white)
                    HStack(spacing: 8) {
                        ForEach([15, 30, 60, 120], id: \.self) { m in
                            Button("\(m >= 60 ? "\(m / 60)j" : "\(m)m")") {
                                reminderMinutes = m
                            }
                            .font(.caption2.weight(.bold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(reminderMinutes == m ? preset.accent : Color.white.opacity(0.08))
                            .foregroundColor(reminderMinutes == m ? .black : .white)
                            .cornerRadius(8)
                        }
                        Spacer()
                        Button("Tambah") {
                            let clean = reminderTitle.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !clean.isEmpty else { return }
                            reminderTitle = ""
                            showAddReminder = false
                            Task { await ctrl.addReminder(title: clean, minutesFromNow: reminderMinutes) }
                        }
                        .font(.caption.weight(.bold))
                        .buttonStyle(.borderedProminent)
                        .tint(preset.accent)
                    }
                }
            }

            if activeReminders.isEmpty {
                Text("Tidak ada pengingat aktif di PC.")
                    .font(.caption)
                    .foregroundColor(.white.opacity(0.55))
            } else {
                ForEach(activeReminders.prefix(5)) { rem in
                    HStack(spacing: 8) {
                        Button {
                            Task { await ctrl.completeReminder(id: rem.id) }
                        } label: {
                            Image(systemName: "circle")
                                .foregroundColor(preset.accentLight)
                        }
                        Text(rem.title)
                            .font(.caption)
                            .foregroundColor(.white)
                            .lineLimit(1)
                        Spacer()
                        Text(PrayerTimesState.formatTime(rem.dueAt))
                            .font(.caption2.monospacedDigit())
                            .foregroundColor(.white.opacity(0.55))
                    }
                }
            }
        }
        .glassCard()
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
                if monev.connected {
                    TextField("Catatan aktivitas hari ini untuk AI (opsional)...", text: $monevNotes)
                        .textFieldStyle(.plain)
                        .font(.caption)
                        .padding(9)
                        .background(Color.white.opacity(0.07))
                        .cornerRadius(9)
                        .foregroundColor(.white)
                }

                HStack(spacing: 8) {
                    Button {
                        let notes = monevNotes.trimmingCharacters(in: .whitespacesAndNewlines)
                        Task {
                            await ctrl.runMonev(
                                "generate_ai_and_fill",
                                payload: ["notes": notes, "autoSubmit": false, "checkConfirmation": true],
                                successMsg: "AI selesai mengisi form Monev di PC"
                            )
                            monevNotes = ""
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
        HStack(spacing: 5) {
            Image(systemName: icon).font(.caption2).foregroundColor(preset.accentLight)
            Text(label).font(.caption2).foregroundColor(.white.opacity(0.6))
            Spacer()
            Text(val).font(.caption.weight(.bold).monospacedDigit()).foregroundColor(.white)
        }
        .padding(.horizontal, 9)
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

    private func formatClock(_ sec: Int) -> String {
        let s = max(0, sec)
        let h = s / 3600
        let m = (s % 3600) / 60
        let rem = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, rem) : String(format: "%02d:%02d", m, rem)
    }

    private func formatNet(_ kbps: Double) -> String {
        if kbps >= 1024 { return String(format: "%.1fM", kbps / 1024.0) }
        return "\(Int(kbps))K"
    }
}
