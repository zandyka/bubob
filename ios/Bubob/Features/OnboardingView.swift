import AVFoundation
import SwiftUI

struct OnboardingView: View {
    @EnvironmentObject var ctrl: BubobController
    let preset: BubobThemePreset

    @State private var showScanner = false
    @State private var showManual = false
    @State private var hostInput = ""
    @State private var pinInput = ""
    @State private var pairing = false
    @State private var errorText: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                Spacer(minLength: 36)

                BubobFaceView(accent: preset.accent, online: true, size: 62)

                VStack(spacing: 8) {
                    Text("Bubob untuk iPhone")
                        .font(.system(size: 30, weight: .bold, design: .rounded))
                        .foregroundColor(.white)
                    Text("Hubungkan iPhone XS Max ke Bubob di PC Windows kamu — langsung lewat Wi-Fi lokal atau dari mana saja via Supabase Relay.")
                        .font(.subheadline)
                        .foregroundColor(.white.opacity(0.68))
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, 12)

                VStack(spacing: 12) {
                    Button {
                        errorText = nil
                        showScanner = true
                    } label: {
                        HStack(spacing: 10) {
                            if pairing {
                                ProgressView().tint(.black)
                            } else {
                                Image(systemName: "qrcode.viewfinder")
                                    .font(.headline)
                            }
                            Text(pairing ? "Menghubungkan…" : "Scan QR Code dari PC Windows")
                                .font(.headline)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .background(preset.accent)
                        .foregroundColor(.black)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .disabled(pairing)

                    Button {
                        withAnimation { showManual.toggle() }
                    } label: {
                        Text(showManual ? "Tutup input manual" : "Masukkan alamat IP & PIN secara manual")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white.opacity(0.8))
                            .padding(.vertical, 10)
                    }
                }
                .glassCard()

                if showManual {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Pairing Manual (Wi-Fi lokal)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white)

                        TextField("IP PC Windows (misal 192.168.1.12)", text: $hostInput)
                            .keyboardType(.URL)
                            .autocapitalization(.none)
                            .disableAutocorrection(true)
                            .padding(12)
                            .background(Color.white.opacity(0.08))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .foregroundColor(.white)

                        TextField("PIN 6 digit dari Control Center → Phone", text: $pinInput)
                            .keyboardType(.numberPad)
                            .padding(12)
                            .background(Color.white.opacity(0.08))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .foregroundColor(.white)

                        Button {
                            Task { await submitManual() }
                        } label: {
                            Text(pairing ? "Memproses…" : "Hubungkan dengan PIN")
                                .font(.subheadline.weight(.bold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(Color.white)
                                .foregroundColor(.black)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                        }
                        .disabled(pairing || hostInput.trimmingCharacters(in: .whitespaces).isEmpty || pinInput.trimmingCharacters(in: .whitespaces).count < 6)
                    }
                    .glassCard()
                }

                if let errorText {
                    Text(errorText)
                        .font(.footnote)
                        .foregroundColor(.red.opacity(0.95))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text("Cara pairing di PC Windows:")
                        .font(.caption.weight(.bold))
                        .foregroundColor(.white.opacity(0.85))
                    Text("1. Buka Bubob Control Center → tab Phone.")
                    Text("2. Pastikan \"Connect from anywhere\" (Supabase) aktif jika ingin tetap terhubung pakai 4G/5G.")
                    Text("3. Scan QR code yang tampil di layar PC.")
                }
                .font(.caption)
                .foregroundColor(.white.opacity(0.6))
                .frame(maxWidth: .infinity, alignment: .leading)
                .glassCard()
            }
            .padding(20)
        }
        .sheet(isPresented: $showScanner) {
            QrScannerSheet(accent: preset.accent) { scanned in
                showScanner = false
                Task { await submitQr(scanned) }
            }
        }
    }

    private func submitQr(_ raw: String) async {
        pairing = true
        errorText = nil
        do {
            try await ctrl.pairWithQrJson(raw)
        } catch {
            errorText = error.localizedDescription
        }
        pairing = false
    }

    private func submitManual() async {
        pairing = true
        errorText = nil
        do {
            try await ctrl.pairManual(host: hostInput, pin: pinInput)
        } catch {
            errorText = error.localizedDescription
        }
        pairing = false
    }
}

// MARK: - Native AVFoundation QR Scanner

struct QrScannerSheet: View {
    @Environment(\.dismiss) var dismiss
    let accent: Color
    let onScan: (String) -> Void

    var body: some View {
        NavigationStack {
            ZStack {
                QrCameraPreview(onCode: onScan)
                    .ignoresSafeArea()

                RoundedRectangle(cornerRadius: 24)
                    .strokeBorder(accent, lineWidth: 3)
                    .frame(width: 240, height: 240)
                    .shadow(color: accent.opacity(0.45), radius: 12)
            }
            .navigationTitle("Scan QR Bubob")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Tutup") { dismiss() }
                }
            }
        }
    }
}

struct QrCameraPreview: UIViewControllerRepresentable {
    let onCode: (String) -> Void

    func makeUIViewController(context: Context) -> QrScannerViewController {
        let vc = QrScannerViewController()
        vc.onCode = onCode
        return vc
    }

    func updateUIViewController(_ uiViewController: QrScannerViewController, context: Context) {}
}

final class QrScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCode: ((String) -> Void)?
    private let session = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var didEmit = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input)
        else { return }
        session.addInput(input)

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        self.previewLayer = layer

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.startRunning()
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if session.isRunning {
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                self?.session.stopRunning()
            }
        }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !didEmit,
              let obj = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let val = obj.stringValue, !val.isEmpty
        else { return }
        didEmit = true
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        session.stopRunning()
        onCode?(val)
    }
}
