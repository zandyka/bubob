import PhotosUI
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct HubView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var section = 0 // 0 AI, 1 Briefs, 2 Files, 3 Tools

    // AI Console & Ask PC Screen state
    @State private var selectedCli = "antigravity"
    @State private var selectedWorkspace = ""
    @State private var agentPrompt = ""
    @State private var sendingAgent = false
    @State private var askQuestion = ""
    @State private var askingScreen = false

    // Briefs state
    @State private var briefTitle = ""
    @State private var briefDraft = ""
    @State private var briefLocale = "id-ID"
    @State private var briefStartTime: Date?
    @State private var savingBrief = false
    @State private var expandedMeetingId: String?
    @State private var newActionDraft = ""

    // Files, Explorer & Photos state
    @State private var filesSubTab = 0 // 0 Drop & SS, 1 Explorer PC
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var uploadingPhoto = false
    @State private var showFileImporter = false
    @State private var importToFsDir: String?
    @State private var fsSearchQuery = ""
    @State private var showNewFolderAlert = false
    @State private var newFolderName = ""
    @State private var shareFileUrl: URL?

    // Tools & Terminal state
    @State private var terminalCmd = ""
    @State private var runningTerminal = false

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
            if newSection == 2 && ctrl.fsRoots.isEmpty {
                Task {
                    await ctrl.loadFsRoots()
                    if let first = ctrl.fsRoots.first {
                        await ctrl.browseFs(path: first.path)
                    }
                }
            }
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
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.item],
            allowsMultipleSelection: false
        ) { result in
            if case .success(let urls) = result, let url = urls.first {
                let target = importToFsDir
                importToFsDir = nil
                Task { await ctrl.uploadFileToPc(fileUrl: url, targetDir: target) }
            }
        }
        .sheet(isPresented: Binding(
            get: { shareFileUrl != nil },
            set: { if !$0 { shareFileUrl = nil } }
        )) {
            if let url = shareFileUrl {
                ShareSheet(items: [url])
            }
        }
        .alert("Buat Folder Baru", isPresented: $showNewFolderAlert) {
            TextField("Nama folder", text: $newFolderName)
            Button("Batal", role: .cancel) { newFolderName = "" }
            Button("Buat") {
                let name = newFolderName.trimmingCharacters(in: .whitespacesAndNewlines)
                newFolderName = ""
                if !name.isEmpty && !ctrl.fsListing.currentPath.isEmpty {
                    Task { await ctrl.createFsFolder(parentDir: ctrl.fsListing.currentPath, name: name) }
                }
            }
        }
    }

    // MARK: - 1. AI Console & Ask About Your PC Screen

    private var aiConsoleSection: some View {
        VStack(spacing: 14) {
            // Ask About Your PC Screen (Vision AI)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Image(systemName: "eye.circle.fill")
                        .foregroundColor(preset.accentLight)
                    Text("Tanya Tentang Layar PC")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                }

                HStack(spacing: 8) {
                    TextField("Tanya apa yang ada di layar PC sekarang...", text: $askQuestion)
                        .textFieldStyle(.plain)
                        .padding(10)
                        .background(Color.white.opacity(0.08))
                        .cornerRadius(11)
                        .foregroundColor(.white)

                    Button {
                        let q = askQuestion.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !q.isEmpty else { return }
                        askingScreen = true
                        askQuestion = ""
                        Task {
                            await ctrl.askPcScreen(question: q, includeScreen: true)
                            askingScreen = false
                        }
                    } label: {
                        if askingScreen {
                            ProgressView().tint(.black)
                                .frame(width: 36, height: 36)
                                .background(preset.accent)
                                .clipShape(Circle())
                        } else {
                            Image(systemName: "sparkles")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.black)
                                .frame(width: 36, height: 36)
                                .background(preset.accent)
                                .clipShape(Circle())
                        }
                    }
                    .disabled(askingScreen || askQuestion.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }

                if !ctrl.lastAskAnswer.isEmpty {
                    Text(ctrl.lastAskAnswer)
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.9))
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.white.opacity(0.06))
                        .cornerRadius(10)
                }
            }
            .glassCard()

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

                                    HStack(spacing: 6) {
                                        TextField("+ Tambah langkah...", text: $newActionDraft)
                                            .textFieldStyle(.plain)
                                            .font(.caption)
                                            .padding(7)
                                            .background(Color.white.opacity(0.07))
                                            .cornerRadius(8)
                                            .foregroundColor(.white)
                                        Button("+") {
                                            let txt = newActionDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                                            guard !txt.isEmpty else { return }
                                            newActionDraft = ""
                                            Task { await ctrl.addBriefAction(meetingId: note.id, text: txt) }
                                        }
                                        .font(.caption.weight(.bold))
                                        .buttonStyle(.borderedProminent)
                                        .tint(preset.accent)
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

    // MARK: - 3. Files, Drop, Screenshots, Clipboard & Remote PC Explorer

    private var filesSection: some View {
        VStack(spacing: 14) {
            Picker("Files Sub", selection: $filesSubTab) {
                Text("Drop & Clipboard").tag(0)
                Text("Explorer PC").tag(1)
            }
            .pickerStyle(.segmented)

            if filesSubTab == 0 {
                dropAndClipboardSection
            } else {
                pcExplorerSection
            }
        }
    }

    private var dropAndClipboardSection: some View {
        VStack(spacing: 14) {
            // Quick Send Photo, File & Clipboard
            VStack(alignment: .leading, spacing: 10) {
                Text("Transfer Cepat iPhone ↔ PC")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    PhotosPicker(selection: $selectedPhoto, matching: .images) {
                        HStack {
                            if uploadingPhoto { ProgressView() }
                            else { Image(systemName: "photo.on.rectangle.angled") }
                            Text("Kirim Foto").font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(preset.accent.opacity(0.22))
                        .foregroundColor(.white)
                        .cornerRadius(11)
                    }
                    .disabled(uploadingPhoto)

                    Button {
                        importToFsDir = nil
                        showFileImporter = true
                    } label: {
                        HStack {
                            Image(systemName: "doc.badge.plus")
                            Text("Upload File").font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Color.white.opacity(0.09))
                        .foregroundColor(.white)
                        .cornerRadius(11)
                    }

                    Button {
                        if let clip = UIPasteboard.general.string, !clip.isEmpty {
                            Task { await ctrl.copyTextToPcClipboard(clip) }
                        } else {
                            ctrl.showToast("Clipboard iPhone kosong", error: true)
                        }
                    } label: {
                        HStack {
                            Image(systemName: "arrow.up.doc.on.clipboard")
                            Text("Paste ke PC").font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Color.white.opacity(0.09))
                        .foregroundColor(.white)
                        .cornerRadius(11)
                    }

                    Button {
                        Task { await ctrl.pullClipboardFromPc() }
                    } label: {
                        HStack {
                            Image(systemName: "arrow.down.doc.on.clipboard")
                            Text("Tarik dari PC").font(.caption.weight(.bold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Color.white.opacity(0.09))
                        .foregroundColor(.white)
                        .cornerRadius(11)
                    }
                }
            }
            .glassCard()

            // Live PC Screenshot Capture
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Screenshot PC")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)
                    Spacer()
                    Button {
                        Task { await ctrl.capturePcScreenshotNow() }
                    } label: {
                        Label("Ambil Sekarang", systemImage: "camera.viewfinder")
                            .font(.caption2.weight(.bold))
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(preset.accent)
                }

                if let captured = ctrl.lastCapturedScreenshot {
                    VStack(spacing: 8) {
                        Image(uiImage: captured)
                            .resizable()
                            .aspectRatio(contentMode: .fit)
                            .cornerRadius(10)
                        Button {
                            UIImageWriteToSavedPhotosAlbum(captured, nil, nil, nil)
                            ctrl.showToast("Disimpan ke Photos")
                        } label: {
                            Label("Simpan ke Photos", systemImage: "square.and.arrow.down")
                                .font(.caption.weight(.bold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(.white)
                    }
                }

                if !ctrl.snapshot.screenshots.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            ForEach(ctrl.snapshot.screenshots.prefix(10)) { shot in
                                VStack(spacing: 6) {
                                    if let img = decodeDataUrl(shot.thumbnailDataUrl) {
                                        Image(uiImage: img)
                                            .resizable()
                                            .aspectRatio(contentMode: .fill)
                                            .frame(width: 136, height: 86)
                                            .clipped()
                                            .cornerRadius(10)
                                    } else {
                                        RoundedRectangle(cornerRadius: 10)
                                            .fill(Color.white.opacity(0.08))
                                            .frame(width: 136, height: 86)
                                            .overlay(Image(systemName: "photo").foregroundColor(.white.opacity(0.4)))
                                    }
                                    HStack(spacing: 6) {
                                        Button {
                                            Task { await ctrl.saveFullSyncedScreenshot(item: shot) }
                                        } label: {
                                            Image(systemName: "square.and.arrow.down")
                                                .font(.caption2)
                                        }
                                        .buttonStyle(.bordered)
                                        .tint(.white)

                                        Button(role: .destructive) {
                                            Task { await ctrl.deleteSyncedScreenshot(id: shot.id) }
                                        } label: {
                                            Image(systemName: "trash")
                                                .font(.caption2)
                                        }
                                        .buttonStyle(.bordered)
                                    }
                                }
                            }
                        }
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

            // Synced Drop Files (with Download to iPhone!)
            if !ctrl.snapshot.files.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Bubob Drop (\(ctrl.snapshot.files.count))")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    ForEach(ctrl.snapshot.files.prefix(12)) { file in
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
                            Button {
                                Task {
                                    if let local = await ctrl.downloadFileToTemp(apiPath: "/api/files/\(file.id)/download", suggestedName: file.name) {
                                        shareFileUrl = local
                                    }
                                }
                            } label: {
                                Image(systemName: "arrow.down.circle.fill")
                                    .foregroundColor(preset.accent)
                            }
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

    private var pcExplorerSection: some View {
        VStack(spacing: 12) {
            // Root Bookmarks (C:\, D:\, Desktop, Documents, Downloads)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(ctrl.fsRoots) { root in
                        Button {
                            fsSearchQuery = ""
                            Task { await ctrl.browseFs(path: root.path) }
                        } label: {
                            HStack(spacing: 5) {
                                Image(systemName: root.kind == "drive" ? "internaldrive.fill" : "folder.fill")
                                    .font(.caption2)
                                Text(root.label)
                                    .font(.caption.weight(.semibold))
                            }
                            .padding(.horizontal, 11)
                            .padding(.vertical, 7)
                            .background(ctrl.fsListing.currentPath == root.path ? preset.accent : Color.white.opacity(0.08))
                            .foregroundColor(ctrl.fsListing.currentPath == root.path ? .black : .white)
                            .cornerRadius(14)
                        }
                    }
                }
            }

            // Path bar + actions
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    if let parent = ctrl.fsListing.parentPath {
                        Button {
                            Task { await ctrl.browseFs(path: parent) }
                        } label: {
                            Image(systemName: "arrow.up.left.square.fill")
                                .foregroundColor(preset.accentLight)
                        }
                    }
                    Text(ctrl.fsListing.currentPath.isEmpty ? "Pilih drive atau folder PC" : ctrl.fsListing.currentPath)
                        .font(.caption2.monospaced())
                        .foregroundColor(.white.opacity(0.75))
                        .lineLimit(1)
                    Spacer()
                    Button {
                        showNewFolderAlert = true
                    } label: {
                        Image(systemName: "folder.badge.plus").font(.caption)
                    }
                    Button {
                        importToFsDir = ctrl.fsListing.currentPath.isEmpty ? nil : ctrl.fsListing.currentPath
                        showFileImporter = true
                    } label: {
                        Image(systemName: "arrow.up.doc").font(.caption)
                    }
                }

                HStack(spacing: 6) {
                    TextField("Cari file di folder ini...", text: $fsSearchQuery)
                        .textFieldStyle(.plain)
                        .font(.caption)
                        .padding(8)
                        .background(Color.white.opacity(0.07))
                        .cornerRadius(9)
                        .foregroundColor(.white)
                        .onSubmit {
                            Task { await ctrl.browseFs(path: ctrl.fsListing.currentPath, query: fsSearchQuery) }
                        }
                    Button("Cari") {
                        Task { await ctrl.browseFs(path: ctrl.fsListing.currentPath, query: fsSearchQuery) }
                    }
                    .font(.caption2.weight(.bold))
                    .buttonStyle(.bordered)
                    .tint(preset.accent)
                }

                if ctrl.fsLoading {
                    ProgressView().frame(maxWidth: .infinity).padding()
                } else if ctrl.fsListing.entries.isEmpty {
                    Text("Folder kosong.")
                        .font(.caption)
                        .foregroundColor(.white.opacity(0.5))
                } else {
                    ForEach(ctrl.fsListing.entries.prefix(60)) { entry in
                        HStack(spacing: 10) {
                            Image(systemName: entry.isDir ? "folder.fill" : "doc.text.fill")
                                .foregroundColor(entry.isDir ? preset.accent : .white.opacity(0.7))
                            VStack(alignment: .leading, spacing: 1) {
                                Text(entry.name)
                                    .font(.caption.weight(.medium))
                                    .foregroundColor(.white)
                                    .lineLimit(1)
                                if !entry.isDir {
                                    Text(ByteCountFormatter.string(fromByteCount: entry.sizeBytes, countStyle: .file))
                                        .font(.caption2)
                                        .foregroundColor(.white.opacity(0.5))
                                }
                            }
                            Spacer()
                            if entry.isDir {
                                Image(systemName: "chevron.right")
                                    .font(.caption2)
                                    .foregroundColor(.white.opacity(0.4))
                            } else {
                                Menu {
                                    Button("Buka di PC Windows") {
                                        Task { await ctrl.openFsOnPc(path: entry.path) }
                                    }
                                    Button("Download ke iPhone") {
                                        Task {
                                            if let enc = entry.path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
                                               let local = await ctrl.downloadFileToTemp(apiPath: "/api/fs/download?path=\(enc)", suggestedName: entry.name) {
                                                shareFileUrl = local
                                            }
                                        }
                                    }
                                } label: {
                                    Image(systemName: "ellipsis.circle")
                                        .foregroundColor(preset.accentLight)
                                }
                            }
                        }
                        .padding(8)
                        .background(Color.white.opacity(0.05))
                        .cornerRadius(9)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            if entry.isDir {
                                fsSearchQuery = ""
                                Task { await ctrl.browseFs(path: entry.path) }
                            } else {
                                Task { await ctrl.openFsOnPc(path: entry.path) }
                            }
                        }
                    }
                }
            }
            .glassCard()
        }
    }

    private func decodeDataUrl(_ dataUrl: String?) -> UIImage? {
        guard let dataUrl, let comma = dataUrl.firstIndex(of: ",") else { return nil }
        let b64 = String(dataUrl[dataUrl.index(after: comma)...])
        guard let raw = Data(base64Encoded: b64) else { return nil }
        return UIImage(data: raw)
    }

    // MARK: - 4. PC Tools, Terminal, Ports & Quick Actions

    private var toolsSection: some View {
        VStack(spacing: 14) {
            // Quick Terminal Runner
            VStack(alignment: .leading, spacing: 10) {
                Text("Terminal Cepat PC")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                HStack(spacing: 8) {
                    TextField("Misal: git status, ipconfig, dir...", text: $terminalCmd)
                        .textFieldStyle(.plain)
                        .font(.system(.caption, design: .monospaced))
                        .padding(10)
                        .background(Color.white.opacity(0.08))
                        .cornerRadius(10)
                        .foregroundColor(.white)
                        .autocapitalization(.none)
                        .disableAutocorrection(true)

                    Button {
                        let cmd = terminalCmd.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !cmd.isEmpty else { return }
                        runningTerminal = true
                        Task {
                            await ctrl.runTerminalCommand(cmd)
                            runningTerminal = false
                        }
                    } label: {
                        if runningTerminal { ProgressView() }
                        else { Text("Run").font(.caption.weight(.bold)) }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(preset.accent)
                    .disabled(runningTerminal || terminalCmd.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }

                if !ctrl.lastTerminalOutput.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        Text(ctrl.lastTerminalOutput)
                            .font(.system(.caption2, design: .monospaced))
                            .foregroundColor(.green.opacity(0.9))
                            .padding(10)
                    }
                    .frame(maxHeight: 160)
                    .background(Color.black.opacity(0.55))
                    .cornerRadius(10)
                }
            }
            .glassCard()

            // System Utilities (Color Picker & Power Mode)
            VStack(alignment: .leading, spacing: 10) {
                Text("Utilitas Windows")
                    .font(.subheadline.weight(.bold))
                    .foregroundColor(.white)

                HStack(spacing: 8) {
                    Button {
                        Task { await ctrl.pickColorOnPc() }
                    } label: {
                        Label("Color Picker", systemImage: "eyedropper.halffull")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(Color.white.opacity(0.08))
                            .foregroundColor(.white)
                            .cornerRadius(10)
                    }

                    Menu {
                        Button("Power Saver") { Task { await ctrl.setPcPowerMode("power_saver") } }
                        Button("Balanced") { Task { await ctrl.setPcPowerMode("balanced") } }
                        Button("High Performance") { Task { await ctrl.setPcPowerMode("high_performance") } }
                    } label: {
                        Label("Power Mode", systemImage: "bolt.fill")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(Color.white.opacity(0.08))
                            .foregroundColor(.white)
                            .cornerRadius(10)
                    }
                }
            }
            .glassCard()

            // Listening Ports (FIXED!)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Listening Ports PC (\(ctrl.ports.count))")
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
                    Text("Tidak ada port dev aktif (ketuk refresh untuk cek ulang).")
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
                                Text("PID \(p.pid) · \(p.protocolName)")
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

            // Quick Actions (FIXED!)
            if !ctrl.quickActions.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Quick Actions (\(ctrl.quickActions.count))")
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(.white)

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        ForEach(ctrl.quickActions.prefix(14)) { act in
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

private struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
