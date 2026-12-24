import PhotosUI
import SwiftUI
import UIKit

struct HubView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var section = 0 // 0 AI, 1 Briefs, 2 Files, 3 Tools

    // AI Console state
    @State private var selectedCli = "antigravity"
    @State private var selectedWorkspace = ""
    @State private var agentPrompt = ""
    @State private var sendingAgent = false

    // Briefs state
    @State private var briefTitle = ""
    @State private var briefDraft = ""
    @State private var briefLocale = "id-ID"
    @State private var briefStartTime: Date?
    @State private var savingBrief = false
    @State private var expandedMeetingId: String?

    // Files & Photos state
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var uploadingPhoto = false

    private let cliOptions: [(id: String, label: String)] = [
        ("antigravity", "Antigravity"),
        ("claude_code", "Claude Code"),
        ("codex", "Codex"),
        ("gemini", "Gemini"),
    ]

    var body: some View {
        VStack(spacing: 12) {
            Picker("Hub Section", selection: $section) {
                Text("AI").tag(0)
                Text("Briefs").tag(1)
                Text("Files").tag(2)
                Text("Tools").tag(3)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.top, 10)

            ScrollView {
                VStack(spacing: 14) {
                    switch section {
                    case 0: aiConsoleSection
                    case 1: briefsSection
                    case 2: filesSection
                    default: toolsSection
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 28)
            }
        }
        .onAppear {
            if !ctrl.snapshot.defaultAgentCli.isEmpty {
                selectedCli = ctrl.snapshot.defaultAgentCli
            }
            if selectedWorkspace.isEmpty, let first = ctrl.snapshot.agentWorkspaces.first {
                selectedWorkspace = first
            }
        }
        .onChange(of: section) { newSection in
            if newSection == 3 {
                Task { await ctrl.loadPcTools() }
            }
        }
        .onChange(of: ctrl.liveTranscript) { text in
            if section == 1 && !text.isEmpty {
                briefDraft = text
            }
        }
        .onChange(of: selectedPhoto) { newItem in
            guard let newItem else { return }
            uploadingPhoto = true
            Task {
                defer {
                    uploadingPhoto = false
                    selectedPhoto = nil
                }
                if let data = try? await newItem.loadTransferable(type: Data.self),
                   let img = UIImage(data: data) {
                    await ctrl.sendScreenshotToPc(img)
                }
            }
        }
    }

    // MARK: - 1. AI Console

    private var aiConsoleSection: some View {
        VStack(spacing: 14) {
            // Live Vibecode / Agent Feed
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Image(systemName: "sparkles")
                        .foregroundColor(preset.accent)
                    Text(ctrl.snapshot.agentFeed.label.isEmpty ? "AI Activity" : ctrl.snapshot.agentFeed.label)
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    Spacer()
                    Text("\(ctrl.snapshot.agents.count) aktif")
                        .font(.caption2.weight(.semibold))
                        .foregroundColor(.white.opacity(0.6))
                }

                if ctrl.snapshot.agentFeed.lines.isEmpty && ctrl.snapshot.agents.isEmpty {
                    Text("Belum ada aktivitas AI agent di PC. Ketika Antigravity, Claude Code, Codex, atau Gemini sedang jalan, progresnya tampil di sini.")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.55))
                } else {
                    ForEach(ctrl.snapshot.agents) { ag in
                        HStack(spacing: 8) {
                            Circle()
                                .fill(ag.status == "running" ? Color.green : preset.accent)
                                .frame(width: 7, height: 7)
                            VStack(alignment: .leading, spacing: 1) {
                                Text("\(ag.label) \(ag.project.isEmpty ? "" : "• \(ag.project)")")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.white)
                                if !ag.latestSummary.isEmpty {
                                    Text(ag.latestSummary)
                                        .font(.caption2)
                                        .foregroundColor(.white.opacity(0.65))
                                        .lineLimit(2)
                                }
                            }
                            Spacer()
                        }
                        .padding(8)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(10)
                    }

                    ForEach(ctrl.snapshot.agentFeed.lines.suffix(8)) { line in
                        Text(line.text)
                            .font(.system(.caption2, design: .monospaced))
                            .foregroundColor(feedColor(for: line.kind))
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .lineLimit(3)
                    }
                }
            }
            .glassCard()

            // Prompt Launcher
            VStack(alignment: .leading, spacing: 10) {
                Text("Kirim Tugas ke Agent PC")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(cliOptions, id: \.id) { opt in
                            Button {
                                selectedCli = opt.id
                            } label: {
                                Text(opt.label)
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(selectedCli == opt.id ? preset.accent : Color.white.opacity(0.08))
                                    .foregroundColor(selectedCli == opt.id ? .black : .white)
                                    .cornerRadius(16)
                            }
                        }
                    }
                }

                if !ctrl.snapshot.agentWorkspaces.isEmpty {
                    Menu {
                        ForEach(ctrl.snapshot.agentWorkspaces, id: \.self) { ws in
                            Button(shortFolderName(ws)) {
                                selectedWorkspace = ws
                            }
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "folder.fill")
                                .font(.caption)
                            Text(selectedWorkspace.isEmpty ? "Pilih Workspace" : shortFolderName(selectedWorkspace))
                                .font(.caption.weight(.medium))
                                .lineLimit(1)
                            Spacer()
                            Image(systemName: "chevron.down")
                                .font(.caption2)
                        }
                        .foregroundColor(.white.opacity(0.85))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 9)
                        .background(Color.white.opacity(0.07))
                        .cornerRadius(10)
                    }
                }

                HStack(alignment: .bottom, spacing: 8) {
                    TextField("Minta \(cliLabel(selectedCli)) kerjakan sesuatu...", text: $agentPrompt, axis: .vertical)
                        .lineLimit(1...4)
                        .textFieldStyle(.plain)
                        .padding(11)
                        .background(Color.white.opacity(0.08))
                        .cornerRadius(12)
                        .foregroundColor(.white)

                    Button {
                        let p = agentPrompt.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !p.isEmpty else { return }
                        sendingAgent = true
                        agentPrompt = ""
                        Task {
                            await ctrl.runAgent(cli: selectedCli, prompt: p, cwd: selectedWorkspace.isEmpty ? nil : selectedWorkspace)
                            sendingAgent = false
                        }
                    } label: {
                        Image(systemName: "arrow.up")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(.black)
                            .frame(width: 38, height: 38)
                            .background(preset.accent)
                            .clipShape(Circle())
                    }
                    .disabled(sendingAgent || agentPrompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .glassCard()

            // Active / Recent Runs
            if !ctrl.snapshot.agentRuns.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Riwayat Run")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    ForEach(ctrl.snapshot.agentRuns.prefix(6)) { run in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(cliLabel(run.cli))
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(preset.accentLight)
                                Text("• \(run.status)")
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.6))
                                Spacer()
                                if run.status == "running" {
                                    Button("Stop") {
                                        Task { await ctrl.stopAgentRun(id: run.id) }
                                    }
                                    .font(.caption2.weight(.bold))
                                    .buttonStyle(.bordered)
                                    .tint(.red)
                                }
                            }
                            Text(run.prompt)
                                .font(.caption)
                                .foregroundColor(.white)
                                .lineLimit(2)
                            if !run.output.isEmpty {
                                Text(run.output)
                                    .font(.system(.caption2, design: .monospaced))
                                    .foregroundColor(.white.opacity(0.65))
                                    .lineLimit(4)
                            }
                        }
                        .padding(10)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(12)
                    }
                }
                .glassCard()
            }
        }
    }

    private func cliLabel(_ id: String) -> String {
        cliOptions.first(where: { $0.id == id })?.label ?? id
    }

    private func shortFolderName(_ path: String) -> String {
        let normalized = path.replacingOccurrences(of: "\\", with: "/")
        return normalized.split(separator: "/").last.map(String.init) ?? path
    }

    private func feedColor(for kind: String) -> Color {
        switch kind {
        case "diff_add": return .green
        case "diff_del": return .red
        case "cmd": return preset.accentLight
        default: return .white.opacity(0.75)
        }
    }

    // MARK: - 2. Briefs & Meeting Recorder

    private var briefsSection: some View {
        VStack(spacing: 14) {
            // Voice Brief Recorder
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Image(systemName: "mic.badge.plus")
                        .foregroundColor(ctrl.speechListening ? .red : preset.accent)
                    Text("Rekam Brief Baru")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    Spacer()
                    Picker("Bahasa", selection: $briefLocale) {
                        Text("ID").tag("id-ID")
                        Text("EN").tag("en-US")
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 96)
                }

                TextField("Judul brief (opsional)", text: $briefTitle)
                    .textFieldStyle(.plain)
                    .padding(10)
                    .background(Color.white.opacity(0.07))
                    .cornerRadius(10)
                    .foregroundColor(.white)

                TextEditor(text: $briefDraft)
                    .scrollContentBackground(.hidden)
                    .font(.footnote)
                    .foregroundColor(.white)
                    .frame(minHeight: 84, maxHeight: 140)
                    .padding(8)
                    .background(Color.white.opacity(0.06))
                    .cornerRadius(10)

                HStack(spacing: 10) {
                    Button {
                        if ctrl.speechListening {
                            ctrl.stopSpeechBrief()
                        } else {
                            briefStartTime = Date()
                            Task { await ctrl.startSpeechBrief(locale: briefLocale) }
                        }
                    } label: {
                        Label(ctrl.speechListening ? "Stop Rekam" : "Mulai Rekam", systemImage: ctrl.speechListening ? "stop.fill" : "mic.fill")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(ctrl.speechListening ? .red : preset.accent)

                    Button {
                        let text = briefDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !text.isEmpty else { return }
                        if ctrl.speechListening { ctrl.stopSpeechBrief() }
                        let dur = briefStartTime.map { max(1, Int(Date().timeIntervalSince($0))) } ?? 15
                        savingBrief = true
                        Task {
                            await ctrl.submitBriefTranscript(title: briefTitle, transcript: text, durationSec: dur)
                            briefTitle = ""
                            briefDraft = ""
                            briefStartTime = nil
                            savingBrief = false
                        }
                    } label: {
                        if savingBrief {
                            ProgressView().frame(maxWidth: .infinity)
                        } else {
                            Label("Simpan ke PC", systemImage: "square.and.arrow.up")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                        }
                    }
                    .buttonStyle(.bordered)
                    .tint(.white)
                    .disabled(savingBrief || briefDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .glassCard(borderColor: ctrl.speechListening ? Color.red.opacity(0.45) : Color.white.opacity(0.09))

            // Saved Meetings List
            VStack(alignment: .leading, spacing: 10) {
                Text("Daftar Brief (\(ctrl.snapshot.meetings.count))")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                if ctrl.snapshot.meetings.isEmpty {
                    Text("Belum ada brief tersimpan.")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.55))
                } else {
                    ForEach(ctrl.snapshot.meetings) { note in
                        let isExpanded = expandedMeetingId == note.id
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(note.title)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundColor(.white)
                                        .lineLimit(2)
                                    Text("\(formatDuration(note.durationSec)) • \(note.actionPlan.count) action plan")
                                        .font(.caption2)
                                        .foregroundColor(.white.opacity(0.55))
                                }
                                Spacer()
                                Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                                    .font(.caption)
                                    .foregroundColor(.white.opacity(0.5))
                            }
                            .contentShape(Rectangle())
                            .onTapGesture {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    expandedMeetingId = isExpanded ? nil : note.id
                                }
                            }

                            if isExpanded {
                                if !note.summary.isEmpty {
                                    Text(note.summary)
                                        .font(.caption)
                                        .foregroundColor(.white.opacity(0.85))
                                }

                                if !note.keyPoints.isEmpty {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text("Poin Penting")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(preset.accentLight)
                                        ForEach(note.keyPoints, id: \.self) { pt in
                                            Text("• \(pt)")
                                                .font(.caption)
                                                .foregroundColor(.white.opacity(0.75))
                                        }
                                    }
                                }

                                if !note.actionPlan.isEmpty {
                                    VStack(alignment: .leading, spacing: 6) {
                                        Text("Rencana Kerja")
                                            .font(.caption2.weight(.bold))
                                            .foregroundColor(preset.accentLight)
                                        ForEach(note.actionPlan) { item in
                                            Button {
                                                Task { await ctrl.toggleBriefAction(meetingId: note.id, actionId: item.id) }
                                            } label: {
                                                HStack(alignment: .top, spacing: 8) {
                                                    Image(systemName: item.done ? "checkmark.square.fill" : "square")
                                                        .foregroundColor(item.done ? .green : .white.opacity(0.55))
                                                    Text(item.text)
                                                        .font(.caption)
                                                        .strikethrough(item.done)
                                                        .foregroundColor(item.done ? .white.opacity(0.45) : .white)
                                                        .multilineTextAlignment(.leading)
                                                    Spacer()
                                                }
                                            }
                                        }
                                    }
                                }

                                HStack {
                                    Spacer()
                                    Button(role: .destructive) {
                                        Task { await ctrl.deleteMeeting(id: note.id) }
                                    } label: {
                                        Label("Hapus", systemImage: "trash")
                                            .font(.caption2.weight(.semibold))
                                    }
                                    .buttonStyle(.bordered)
                                }
                            }
                        }
                        .padding(11)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(12)
                    }
                }
            }
            .glassCard()
        }
    }

    private func formatDuration(_ sec: Int) -> String {
        String(format: "%02d:%02d", sec / 60, sec % 60)
    }

    // MARK: - 3. Files, Photos & Clipboard Sync

    private var filesSection: some View {
        VStack(spacing: 14) {
            // Quick Send Photo & Clipboard
            VStack(alignment: .leading, spacing: 10) {
                Text("Kirim ke PC Windows")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                HStack(spacing: 10) {
                    PhotosPicker(selection: $selectedPhoto, matching: .images) {
                        HStack {
                            if uploadingPhoto {
                                ProgressView()
                            } else {
                                Image(systemName: "photo.on.rectangle.angled")
                            }
                            Text("Kirim Foto")
                                .font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(preset.accent.opacity(0.22))
                        .foregroundColor(.white)
                        .cornerRadius(12)
                    }
                    .disabled(uploadingPhoto)

                    Button {
                        if let clip = UIPasteboard.general.string, !clip.isEmpty {
                            Task { await ctrl.copyTextToPcClipboard(clip) }
                        } else {
                            ctrl.showToast("Clipboard iPhone kosong", error: true)
                        }
                    } label: {
                        HStack {
                            Image(systemName: "doc.on.clipboard.fill")
                            Text("Paste ke PC")
                                .font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Color.white.opacity(0.09))
                        .foregroundColor(.white)
                        .cornerRadius(12)
                    }
                }
            }
            .glassCard()

            // PC Clipboard History
            VStack(alignment: .leading, spacing: 10) {
                Text("Clipboard PC")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                if ctrl.snapshot.clipboard.items.isEmpty {
                    Text("Belum ada riwayat clipboard dari PC.")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.55))
                } else {
                    ForEach(ctrl.snapshot.clipboard.items.prefix(8)) { item in
                        if let text = item.text, !text.isEmpty {
                            Button {
                                UIPasteboard.general.string = text
                                ctrl.showToast("Disalin ke clipboard iPhone")
                            } label: {
                                HStack(spacing: 8) {
                                    Text(text)
                                        .font(.caption)
                                        .foregroundColor(.white)
                                        .lineLimit(2)
                                        .multilineTextAlignment(.leading)
                                    Spacer()
                                    Image(systemName: "doc.on.doc")
                                        .font(.caption)
                                        .foregroundColor(preset.accentLight)
                                }
                                .padding(9)
                                .background(Color.white.opacity(0.05))
                                .cornerRadius(10)
                            }
                        }
                    }
                }
            }
            .glassCard()

            // Synced Screenshots
            if !ctrl.snapshot.screenshots.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Screenshot PC")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            ForEach(ctrl.snapshot.screenshots.prefix(10)) { shot in
                                VStack(spacing: 6) {
                                    if let img = decodeDataUrl(shot.thumbnailDataUrl) {
                                        Image(uiImage: img)
                                            .resizable()
                                            .aspectRatio(contentMode: .fill)
                                            .frame(width: 130, height: 84)
                                            .clipped()
                                            .cornerRadius(10)
                                            .onTapGesture {
                                                UIImageWriteToSavedPhotosAlbum(img, nil, nil, nil)
                                                ctrl.showToast("Screenshot disimpan ke Photos")
                                            }
                                    } else {
                                        RoundedRectangle(cornerRadius: 10)
                                            .fill(Color.white.opacity(0.08))
                                            .frame(width: 130, height: 84)
                                            .overlay(Image(systemName: "photo").foregroundColor(.white.opacity(0.4)))
                                    }
                                    Text(shot.name)
                                        .font(.caption2)
                                        .foregroundColor(.white.opacity(0.65))
                                        .lineLimit(1)
                                        .frame(width: 130)
                                }
                            }
                        }
                    }
                }
                .glassCard()
            }

            // Synced Files
            if !ctrl.snapshot.files.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("File Tersinkron")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    ForEach(ctrl.snapshot.files.prefix(10)) { file in
                        HStack {
                            Image(systemName: "doc.fill")
                                .foregroundColor(preset.accentLight)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(file.name)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.white)
                                    .lineLimit(1)
                                Text(ByteCountFormatter.string(fromByteCount: file.sizeBytes, countStyle: .file))
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.5))
                            }
                            Spacer()
                        }
                        .padding(8)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(10)
                    }
                }
                .glassCard()
            }
        }
    }

    private func decodeDataUrl(_ dataUrl: String?) -> UIImage? {
        guard let dataUrl, let comma = dataUrl.firstIndex(of: ",") else { return nil }
        let b64 = String(dataUrl[dataUrl.index(after: comma)...])
        guard let raw = Data(base64Encoded: b64) else { return nil }
        return UIImage(data: raw)
    }

    // MARK: - 4. PC Ports & Quick Actions

    private var toolsSection: some View {
        VStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Listening Ports PC")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    Spacer()
                    Button {
                        Task { await ctrl.loadPcTools() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.caption)
                    }
                }

                if ctrl.ports.isEmpty {
                    Text("Tidak ada port dev aktif (atau belum dimuat).")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.55))
                } else {
                    ForEach(ctrl.ports.prefix(15)) { p in
                        HStack {
                            Text(":\(p.port)")
                                .font(.caption.weight(.bold).monospacedDigit())
                                .foregroundColor(preset.accentLight)
                                .frame(width: 56, alignment: .leading)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(p.process)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.white)
                                Text("PID \(p.pid)")
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.5))
                            }
                            Spacer()
                            Button("Kill") {
                                Task { await ctrl.killPort(pid: p.pid) }
                            }
                            .font(.caption2.weight(.bold))
                            .buttonStyle(.bordered)
                            .tint(.red)
                        }
                        .padding(8)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(10)
                    }
                }
            }
            .glassCard()

            if !ctrl.quickActions.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Quick Actions")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        ForEach(ctrl.quickActions.prefix(12)) { act in
                            Button {
                                Task { await ctrl.runQuickAction(id: act.id, title: act.title) }
                            } label: {
                                Text(act.title)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.white)
                                    .lineLimit(2)
                                    .frame(maxWidth: .infinity, minHeight: 40)
                                    .padding(.horizontal, 8)
                                    .background(Color.white.opacity(0.07))
                                    .cornerRadius(10)
                            }
                        }
                    }
                }
                .glassCard()
            }
        }
    }
}
