import SwiftUI

/// 8 glassmorphic themes mirroring `desktop/shared/themes.ts`.
struct BubobThemePreset: Identifiable, Equatable {
    let id: String
    let name: String
    let bgHex: UInt32
    let blobAHex: UInt32
    let blobBHex: UInt32
    let blobCHex: UInt32
    let accentHex: UInt32
    let accentLightHex: UInt32

    var bg: Color { Color(hex: bgHex) }
    var blobA: Color { Color(hex: blobAHex) }
    var blobB: Color { Color(hex: blobBHex) }
    var blobC: Color { Color(hex: blobCHex) }
    var accent: Color { Color(hex: accentHex) }
    var accentLight: Color { Color(hex: accentLightHex) }

    static let all: [BubobThemePreset] = [
        BubobThemePreset(id: "obsidian", name: "Obsidian", bgHex: 0x09090B, blobAHex: 0xF97316, blobBHex: 0xFB923C, blobCHex: 0x3F3F46, accentHex: 0xF97316, accentLightHex: 0xFDBA74),
        BubobThemePreset(id: "aurora", name: "Aurora", bgHex: 0x050B14, blobAHex: 0x14B8A6, blobBHex: 0x8B5CF6, blobCHex: 0x2563EB, accentHex: 0x14B8A6, accentLightHex: 0x5EEAD4),
        BubobThemePreset(id: "sunset", name: "Sunset", bgHex: 0x120707, blobAHex: 0xF97316, blobBHex: 0xEC4899, blobCHex: 0xF59E0B, accentHex: 0xF43F5E, accentLightHex: 0xFDA4AF),
        BubobThemePreset(id: "ocean", name: "Ocean", bgHex: 0x03101C, blobAHex: 0x3B82F6, blobBHex: 0x14B8A6, blobCHex: 0x1E3A8A, accentHex: 0x3B82F6, accentLightHex: 0x93C5FD),
        BubobThemePreset(id: "forest", name: "Forest", bgHex: 0x04110B, blobAHex: 0x22C55E, blobBHex: 0x84CC16, blobCHex: 0x14B8A6, accentHex: 0x84CC16, accentLightHex: 0xBEF264),
        BubobThemePreset(id: "sakura", name: "Sakura", bgHex: 0x13070D, blobAHex: 0xEC4899, blobBHex: 0xFDA4AF, blobCHex: 0xF97316, accentHex: 0xEC4899, accentLightHex: 0xF9A8D4),
        BubobThemePreset(id: "lavender", name: "Lavender", bgHex: 0x0B0816, blobAHex: 0x8B5CF6, blobBHex: 0xC084FC, blobCHex: 0x3B82F6, accentHex: 0x8B5CF6, accentLightHex: 0xC4B5FD),
        BubobThemePreset(id: "graphite", name: "Graphite", bgHex: 0x0A0A0B, blobAHex: 0x71717A, blobBHex: 0x3F3F46, blobCHex: 0xA1A1AA, accentHex: 0xD4D4D8, accentLightHex: 0xF4F4F5),
    ]

    static func byId(_ id: String) -> BubobThemePreset {
        all.first { $0.id == id } ?? all[0]
    }
}

final class ThemeStore: ObservableObject {
    @AppStorage("bubob_ios_theme_id") var themeId: String = "obsidian" {
        willSet { objectWillChange.send() }
    }
    @AppStorage("bubob_ios_glass_strength") var glassStrength: String = "medium" {
        willSet { objectWillChange.send() }
    }
    @AppStorage("bubob_ios_match_pc") var matchPcTheme: Bool = true {
        willSet { objectWillChange.send() }
    }

    func activePreset(pcAppearance: AppearanceConfig?) -> BubobThemePreset {
        if matchPcTheme, let pc = pcAppearance {
            return BubobThemePreset.byId(pc.theme)
        }
        return BubobThemePreset.byId(themeId)
    }

    var blobAlpha: Double {
        switch glassStrength {
        case "subtle": return 0.18
        case "vivid": return 0.44
        default: return 0.30
        }
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0,
            opacity: alpha
        )
    }
}

struct BubobBackdrop: View {
    let preset: BubobThemePreset
    let alpha: Double

    var body: some View {
        ZStack {
            preset.bg.ignoresSafeArea()
            RadialGradient(colors: [preset.blobA.opacity(alpha), .clear], center: .topLeading, startRadius: 10, endRadius: 340)
                .ignoresSafeArea()
            RadialGradient(colors: [preset.blobB.opacity(alpha * 0.8), .clear], center: .trailing, startRadius: 10, endRadius: 300)
                .ignoresSafeArea()
            RadialGradient(colors: [preset.blobC.opacity(alpha * 0.65), .clear], center: .bottomLeading, startRadius: 10, endRadius: 320)
                .ignoresSafeArea()
        }
    }
}

struct GlassCardModifier: ViewModifier {
    var borderColor: Color = Color.white.opacity(0.09)
    var radius: CGFloat = 18

    func body(content: Content) -> some View {
        content
            .padding(14)
            .background(
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(Color.white.opacity(0.055))
                    .background(.ultraThinMaterial.opacity(0.45), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            )
            .overlay(
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
    }
}

extension View {
    func glassCard(borderColor: Color = Color.white.opacity(0.09), radius: CGFloat = 18) -> some View {
        modifier(GlassCardModifier(borderColor: borderColor, radius: radius))
    }
}
