import SwiftUI

@main
struct BubobApp: App {
    @StateObject private var controller = BubobController()
    @StateObject private var themeStore = ThemeStore()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootContainerView()
                .environmentObject(controller)
                .environmentObject(themeStore)
                .preferredColorScheme(.dark)
                .onChange(of: scenePhase) { phase in
                    controller.setForeground(phase == .active)
                }
        }
    }
}

private struct RootContainerView: View {
    @EnvironmentObject var ctrl: BubobController
    @EnvironmentObject var theme: ThemeStore

    var body: some View {
        let preset = theme.activePreset(pcAppearance: ctrl.snapshot.appearance)
        ZStack(alignment: .top) {
            BubobBackdrop(preset: preset, alpha: theme.blobAlpha)

            if ctrl.isPaired {
                MainTabView(preset: preset)
            } else {
                OnboardingView(preset: preset)
            }

            if let toast = ctrl.toastMessage {
                Text(toast)
                    .font(.footnote.weight(.semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(
                        Capsule()
                            .fill(ctrl.toastIsError ? Color.red.opacity(0.88) : Color.black.opacity(0.85))
                            .overlay(Capsule().strokeBorder(Color.white.opacity(0.16), lineWidth: 1))
                    )
                    .padding(.top, 10)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .zIndex(50)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: ctrl.toastMessage)
        .tint(preset.accent)
    }
}
