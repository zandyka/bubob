import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/prefs.dart';
import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/backdrop.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/segmented.dart';
import '../../ui/toast.dart';

/// Settings > Appearance: colour theme, glass strength and "Match my PC".
class AppearancePage extends StatelessWidget {
  const AppearancePage({super.key});

  @override
  Widget build(BuildContext context) {
    final prefs = context.watch<AppPrefs>();
    final s = context.select<RemoteController, (PcAppearance?, String)>(
      (c) => (c.snapshot.appearance, c.profile?.pcName ?? 'your PC'),
    );
    final (pc, pcName) = s;
    final active = resolveActiveTheme(
      matchPc: prefs.matchPc,
      phoneTheme: prefs.themeId,
      phoneGlass: prefs.glassStrength,
      pcTheme: pc?.theme,
      pcGlass: pc?.glassStrength,
      lastPcTheme: prefs.lastPcTheme,
      lastPcGlass: prefs.lastPcGlass,
    );
    final followingPc = prefs.matchPc && (pc != null || prefs.lastPcTheme != null);

    // Picking something yourself stops following the PC.
    Future<void> takeOver() async {
      if (!prefs.matchPc) return;
      await prefs.setMatchPc(false);
      if (context.mounted) BubobToast.show(context, 'Match my PC is off. This phone keeps its own look.');
    }

    return BubobScaffold(
      title: 'Appearance',
      subtitle: 'Glass themes, shared with Bubob on your PC.',
      children: [
        const SizedBox(height: BubobSpace.s),
        BubobGroup(
          children: [
            ToggleRow(
              icon: Icons.devices_rounded,
              title: 'Match my PC',
              subtitle: !prefs.matchPc
                  ? 'Off: this phone uses its own theme.'
                  : followingPc
                  ? 'Using ${themePresetById(active.theme).name} from $pcName.'
                  : '$pcName has not shared a theme yet.',
              value: prefs.matchPc,
              onChanged: prefs.setMatchPc,
            ),
          ],
        ),
        const SectionHeader('Theme'),
        LayoutBuilder(
          builder: (context, box) {
            const gap = BubobSpace.s + 2;
            final cols = box.maxWidth >= 520 ? 4 : 2;
            final w = (box.maxWidth - gap * (cols - 1)) / cols;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                for (final p in themePresets)
                  SizedBox(
                    width: w,
                    child: _ThemeSwatch(
                      preset: p,
                      glass: active.glass,
                      selected: p.id == active.theme,
                      onTap: () async {
                        Haptics.selection();
                        await prefs.setTheme(p.id);
                        await takeOver();
                      },
                    ),
                  ),
              ],
            );
          },
        ),
        const SectionHeader('Glass'),
        BubobSegmented<String>(
          selected: active.glass,
          onChanged: (id) async {
            await prefs.setGlassStrength(id);
            if (prefs.matchPc) await takeOver();
          },
          options: [for (final g in GlassStrength.values) SegmentOption(g.id, g.label)],
        ),
        const Padding(
          padding: EdgeInsets.fromLTRB(4, BubobSpace.s, 4, 0),
          child: Text('How strongly the colours glow behind the frosted glass.', style: NexoText.caption),
        ),
      ],
    );
  }
}

/// Live preview: the theme's blobs with a mini glass card on top.
class _ThemeSwatch extends StatelessWidget {
  final ThemePreset preset;
  final String glass;
  final bool selected;
  final VoidCallback onTap;

  const _ThemeSwatch({required this.preset, required this.glass, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.fromIds(preset.id, glass);
    final ring = BubobTheme.of(context).accent;
    return Semantics(
      button: true,
      selected: selected,
      label: '${preset.name} theme',
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(BubobRadii.l + 3),
                border: Border.all(color: selected ? ring : Colors.transparent, width: 2),
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(BubobRadii.l),
                child: AspectRatio(
                  aspectRatio: 1.25,
                  child: BubobBackdrop(
                    theme: t,
                    child: Padding(
                      padding: const EdgeInsets.all(BubobSpace.m),
                      child: DecoratedBox(
                        decoration: t.glassBox(radius: BubobRadii.m),
                        child: Padding(
                          padding: const EdgeInsets.all(BubobSpace.s + 2),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    width: 8,
                                    height: 8,
                                    decoration: BoxDecoration(color: t.accent, shape: BoxShape.circle),
                                  ),
                                  const Spacer(),
                                  Container(
                                    width: 22,
                                    height: 8,
                                    decoration: BoxDecoration(
                                      color: t.accentSoft.withValues(alpha: 0.5),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                  ),
                                ],
                              ),
                              FractionallySizedBox(
                                widthFactor: 0.7,
                                child: Container(
                                  height: 6,
                                  decoration: BoxDecoration(
                                    color: const Color(0x40FFFFFF),
                                    borderRadius: BorderRadius.circular(3),
                                  ),
                                ),
                              ),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(3),
                                child: SizedBox(
                                  height: 5,
                                  child: Row(
                                    children: [
                                      Expanded(flex: 3, child: ColoredBox(color: t.accent)),
                                      Expanded(flex: 2, child: ColoredBox(color: t.glassFillStrong)),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (selected) ...[Icon(Icons.check_rounded, size: 15, color: ring), const SizedBox(width: 4)],
                Text(
                  preset.name,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    color: selected ? NexoColors.textPrimary : NexoColors.textSecondary,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
