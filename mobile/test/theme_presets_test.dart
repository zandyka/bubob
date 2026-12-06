import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/app/theme_presets.dart';
import 'package:nexo_remote/core/models/hub_models.dart';

void main() {
  test('the eight themes match the desktop table', () {
    expect(themePresets.map((t) => t.id).toList(), [
      'obsidian',
      'aurora',
      'sunset',
      'ocean',
      'forest',
      'sakura',
      'lavender',
      'graphite',
    ]);
    final aurora = themePresetById('aurora');
    expect(aurora.bg, 0xFF050B14);
    expect(aurora.blobs, [0xFF14B8A6, 0xFF8B5CF6, 0xFF2563EB]);
    expect(aurora.accent, 0xFF14B8A6);
    expect(aurora.accentSoft, 0xFF5EEAD4);
    expect(themePresetById('sunset').accent, 0xFFF43F5E);
    expect(themePresetById('graphite').accentSoft, 0xFFF4F4F5);
  });

  test('unknown ids fall back to obsidian / medium', () {
    expect(themePresetById('neon').id, 'obsidian');
    expect(themePresetById(null).id, 'obsidian');
    expect(GlassStrength.byId('ultra'), GlassStrength.medium);
    expect(GlassStrength.byId(null), GlassStrength.medium);
  });

  test('glass maths follows the desktop formulas', () {
    expect(GlassStrength.subtle.blobAlpha, 0.2);
    expect(GlassStrength.medium.blobAlpha, 0.36);
    expect(GlassStrength.vivid.blobAlpha, 0.55);
    final g = GlassLevels.of(GlassStrength.medium);
    expect(g.blobA, closeTo(0.36, 1e-9));
    expect(g.blobB, closeTo(0.36 * 0.85, 1e-9));
    expect(g.blobC, closeTo(0.36 * 0.7, 1e-9));
    expect(g.fill, closeTo(0.035 + 0.36 * 0.06, 1e-9));
    expect(g.fillStrong, closeTo(0.06 + 0.36 * 0.08, 1e-9));
    expect(g.border, closeTo(0.07 + 0.36 * 0.08, 1e-9));
    expect(g.highlight, closeTo(0.1 + 0.36 * 0.15, 1e-9));
    expect(argbWithAlpha(0xFFF97316, 0.5), 0x80F97316);
    expect(argbWithAlpha(0x00FFFFFF, 2), 0xFFFFFFFF);
  });

  test('Match my PC prefers the PC, then the last PC theme, then the phone', () {
    final fromPc = resolveActiveTheme(
      matchPc: true,
      phoneTheme: 'forest',
      phoneGlass: 'subtle',
      pcTheme: 'aurora',
      pcGlass: 'vivid',
      lastPcTheme: 'ocean',
      lastPcGlass: 'medium',
    );
    expect((fromPc.theme, fromPc.glass), ('aurora', 'vivid'));
    final offline = resolveActiveTheme(
      matchPc: true,
      phoneTheme: 'forest',
      phoneGlass: 'subtle',
      lastPcTheme: 'ocean',
      lastPcGlass: 'medium',
    );
    expect((offline.theme, offline.glass), ('ocean', 'medium'));
    final own = resolveActiveTheme(matchPc: false, phoneTheme: 'forest', phoneGlass: 'subtle', pcTheme: 'aurora');
    expect((own.theme, own.glass), ('forest', 'subtle'));
    final never = resolveActiveTheme(matchPc: true, phoneTheme: 'bogus', phoneGlass: 'bogus');
    expect((never.theme, never.glass), ('obsidian', 'medium'));
  });

  test('snapshot appearance parses null-safely', () {
    final snap = HubSnapshot.fromJson({
      'appearance': {
        'accent': 'lagoon',
        'eyeStyle': 'round',
        'notchScale': 1.2,
        'standbyPixelShift': true,
        'theme': 'sakura',
        'glassStrength': 'vivid',
      },
    });
    expect(snap.appearance?.theme, 'sakura');
    expect(snap.appearance?.glassStrength, 'vivid');
    expect(snap.appearance?.notchScale, 1.2);
    final odd = HubSnapshot.fromJson({
      'appearance': {'theme': 42, 'glassStrength': 'huge'},
    });
    expect(odd.appearance?.theme, 'obsidian');
    expect(odd.appearance?.glassStrength, 'medium');
    expect(HubSnapshot.fromJson(const {}).appearance, isNull);
    // Partial updates keep the appearance.
    expect(snap.copyWith(privacyBlur: true).appearance?.theme, 'sakura');
  });
}
