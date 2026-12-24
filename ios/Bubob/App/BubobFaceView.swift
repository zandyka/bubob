import SwiftUI

/// Bubob's signature notch-pill mascot face rendered in pure SwiftUI.
struct BubobFaceView: View {
    var accent: Color = Color(hex: 0xF97316)
    var online: Bool = true
    var playingMusic: Bool = false
    var size: CGFloat = 44

    @State private var blinking = false
    @State private var bobbing = false

    var body: some View {
        ZStack {
            Capsule(style: .continuous)
                .fill(Color(hex: 0x111113))
                .overlay(
                    Capsule(style: .continuous)
                        .strokeBorder(online ? accent.opacity(0.45) : Color.white.opacity(0.14), lineWidth: 1.2)
                )

            HStack(spacing: size * 0.16) {
                eyeView
                eyeView
            }
            .offset(y: (playingMusic && bobbing) ? -1.5 : 0)
        }
        .frame(width: size * 1.45, height: size * 0.72)
        .onAppear {
            withAnimation(.easeInOut(duration: 0.55).repeatForever(autoreverses: true)) {
                bobbing = true
            }
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_800_000_000)
                guard !Task.isCancelled else { break }
                blinking = true
                try? await Task.sleep(nanoseconds: 130_000_000)
                blinking = false
            }
        }
    }

    @ViewBuilder
    private var eyeView: some View {
        if playingMusic {
            Image(systemName: "sparkles")
                .font(.system(size: size * 0.24, weight: .bold))
                .foregroundColor(accent)
        } else if !online {
            Capsule()
                .fill(Color.white.opacity(0.4))
                .frame(width: size * 0.17, height: max(2, size * 0.05))
        } else {
            Capsule()
                .fill(Color(hex: 0xFDE7C8))
                .frame(width: size * 0.15, height: blinking ? max(2, size * 0.05) : size * 0.28)
                .animation(.easeInOut(duration: 0.09), value: blinking)
        }
    }
}
