import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/now_playing_strip.dart';

class ControlsTab extends StatefulWidget {
  const ControlsTab({super.key});

  @override
  State<ControlsTab> createState() => _ControlsTabState();
}

class _ControlsTabState extends State<ControlsTab> {
  double? _draggingMasterVol;
  double? _draggingBrightness;
  final Map<int, double> _draggingAppVol = {};

  Future<void> _confirmPower(BuildContext context, String action, String label) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: NexoColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: NexoColors.border),
        ),
        title: Text('$label PC?', style: const TextStyle(color: NexoColors.textPrimary, fontSize: 16)),
        content: Text(
          'This will immediately execute "$label" on your Windows PC.',
          style: const TextStyle(color: NexoColors.textSecondary, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: NexoColors.textSecondary)),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: (action == 'restart' || action == 'shutdown') ? NexoColors.danger : NexoColors.textPrimary,
              foregroundColor: (action == 'restart' || action == 'shutdown') ? Colors.white : NexoColors.bg,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(label),
          ),
        ],
      ),
    );
    if (ok == true && context.mounted) {
      await context.read<RemoteController>().executePower(action);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Sent $label command')));
      }
    }
  }

  void _openRemoteUnlockSheet(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 26),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Unlock Windows Lock Screen',
              style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w500, fontSize: 14),
            ),
            const SizedBox(height: 4),
            const Text(
              'Bubob akan membangunkan layar PC dulu, lalu membuka layanan remote resmi (mode Windows Service) untuk mengetik PIN di layar kunci.',
              style: TextStyle(color: NexoColors.textSecondary, fontSize: 12, height: 1.45),
            ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: () async {
                Navigator.pop(ctx);
                await ctrl.launchRemoteUnlockApp('crd');
              },
              style: FilledButton.styleFrom(
                backgroundColor: NexoColors.textPrimary,
                foregroundColor: NexoColors.bg,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              icon: const Icon(Icons.desktop_windows_rounded, size: 18),
              label: const Text('Chrome Remote Desktop', style: TextStyle(fontWeight: FontWeight.w600)),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: () async {
                Navigator.pop(ctx);
                await ctrl.launchRemoteUnlockApp('moonlight');
              },
              style: OutlinedButton.styleFrom(
                backgroundColor: NexoColors.surfaceRaised,
                foregroundColor: NexoColors.textPrimary,
                side: const BorderSide(color: NexoColors.border),
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              icon: const Icon(Icons.cast_connected_rounded, size: 18),
              label: const Text('Moonlight (Sunshine Service)', style: TextStyle(fontWeight: FontWeight.w500)),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();
    final audio = ctrl.snapshot.audio;
    final brightness = ctrl.snapshot.brightness;
    final timer = ctrl.snapshot.shutdownTimer;

    final masterVol = _draggingMasterVol ?? audio.masterVolume.toDouble();
    final brightVal = _draggingBrightness ?? brightness.brightness.toDouble();

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
      children: [
        // Primary Security Switches: Lock Windows (off-white primary CTA) & Screen Off / Wake
        Row(
          children: [
            Expanded(
              child: FilledButton.icon(
                onPressed: () async {
                  HapticFeedback.mediumImpact();
                  await ctrl.executePower('lock');
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Windows locked')));
                  }
                },
                style: FilledButton.styleFrom(
                  backgroundColor: NexoColors.textPrimary,
                  foregroundColor: NexoColors.bg,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: const Icon(Icons.lock_outline_rounded, size: 18),
                label: const Text('Lock Windows', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  HapticFeedback.lightImpact();
                  _openRemoteUnlockSheet(context);
                },
                style: OutlinedButton.styleFrom(
                  backgroundColor: NexoColors.surface,
                  foregroundColor: NexoColors.textPrimary,
                  side: const BorderSide(color: NexoColors.border),
                  padding: const EdgeInsets.symmetric(vertical: 15),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: const Icon(Icons.lock_open_rounded, size: 17),
                label: const Text('Unlock PC', style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
              ),
            ),
            const SizedBox(width: 8),
            SizedBox(
              height: 50,
              child: OutlinedButton(
                onPressed: () {
                  HapticFeedback.lightImpact();
                  ctrl.executePower('screen_off');
                },
                style: OutlinedButton.styleFrom(
                  backgroundColor: NexoColors.surface,
                  foregroundColor: NexoColors.textPrimary,
                  side: const BorderSide(color: NexoColors.border),
                  padding: const EdgeInsets.symmetric(horizontal: 13),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                child: const Icon(Icons.desktop_access_disabled_rounded, size: 18),
              ),
            ),
          ],
        ),

        const SizedBox(height: 12),

        // Bubob Quick Controls: Standby Display, Global PC Mic Mute, Color Picker, Windows Snip
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  HapticFeedback.lightImpact();
                  ctrl.toggleStandbyDisplay();
                },
                style: OutlinedButton.styleFrom(
                  backgroundColor: ctrl.snapshot.standbyActive ? NexoColors.accentMuted : NexoColors.surfaceGlass,
                  foregroundColor: ctrl.snapshot.standbyActive ? NexoColors.accent : NexoColors.textPrimary,
                  side: BorderSide(
                    color: ctrl.snapshot.standbyActive ? NexoColors.accentBorder : NexoColors.border,
                  ),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: Icon(
                  ctrl.snapshot.standbyActive ? Icons.tv_off_rounded : Icons.monitor_rounded,
                  size: 16,
                ),
                label: Text(
                  ctrl.snapshot.standbyActive ? 'Exit Standby' : 'Standby UI',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  HapticFeedback.lightImpact();
                  ctrl.togglePcMicMute();
                },
                style: OutlinedButton.styleFrom(
                  backgroundColor: ctrl.snapshot.mic.muted ? NexoColors.dangerMuted : NexoColors.surfaceGlass,
                  foregroundColor: ctrl.snapshot.mic.muted ? NexoColors.danger : NexoColors.textPrimary,
                  side: BorderSide(
                    color: ctrl.snapshot.mic.muted ? NexoColors.dangerBorder : NexoColors.border,
                  ),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: Icon(ctrl.snapshot.mic.muted ? Icons.mic_off_rounded : Icons.mic_rounded, size: 16),
                label: Text(
                  ctrl.snapshot.mic.muted ? 'Mic Muted' : 'Mute Mic',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500),
                ),
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              onPressed: () async {
                HapticFeedback.lightImpact();
                try {
                  final hex = await ctrl.pickColorOnPc();
                  if (context.mounted && hex.isNotEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Picked $hex (copied on PC)')));
                  }
                } catch (_) {}
              },
              style: OutlinedButton.styleFrom(
                backgroundColor: NexoColors.surfaceGlass,
                foregroundColor: NexoColors.textPrimary,
                side: const BorderSide(color: NexoColors.border),
                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              child: const Icon(Icons.colorize_rounded, size: 16, color: NexoColors.textSecondary),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              onPressed: () {
                HapticFeedback.lightImpact();
                ctrl.openPcSystemUri('ms-screenclip:');
              },
              style: OutlinedButton.styleFrom(
                backgroundColor: NexoColors.surfaceGlass,
                foregroundColor: NexoColors.textPrimary,
                side: const BorderSide(color: NexoColors.border),
                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              child: const Icon(Icons.content_cut_rounded, size: 16),
            ),
          ],
        ),

        const SizedBox(height: 16),
        const Divider(color: NexoColors.borderSubtle, height: 1),

        // Audio Master + Per-App Mixer
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      audio.deviceName,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w500, fontSize: 13),
                    ),
                  ),
                  Text('${masterVol.round()}%', style: NexoText.metric(14)),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () {
                      HapticFeedback.lightImpact();
                      ctrl.setMasterVolumeWs(muted: !audio.masterMuted);
                    },
                    child: Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: audio.masterMuted ? NexoColors.dangerMuted : NexoColors.surface,
                        borderRadius: BorderRadius.circular(7),
                        border: Border.all(
                          color: audio.masterMuted ? NexoColors.dangerBorder : NexoColors.border,
                        ),
                      ),
                      child: Icon(
                        audio.masterMuted ? Icons.volume_off_rounded : Icons.volume_up_rounded,
                        size: 16,
                        color: audio.masterMuted ? NexoColors.danger : NexoColors.textPrimary,
                      ),
                    ),
                  ),
                ],
              ),
              SliderTheme(
                data: _sliderTheme(context, activeColor: NexoColors.textPrimary),
                child: Slider(
                  value: masterVol.clamp(0, 100),
                  min: 0,
                  max: 100,
                  onChanged: (v) {
                    setState(() => _draggingMasterVol = v);
                    ctrl.setMasterVolumeWs(volume: v.round());
                  },
                  onChangeEnd: (_) => setState(() => _draggingMasterVol = null),
                ),
              ),

              if (ctrl.snapshot.audioOutputs.length > 1) ...[
                const SizedBox(height: 8),
                Builder(
                  builder: (ctx) {
                    final outputs = ctrl.snapshot.audioOutputs;
                    final current = outputs.where((d) => d.isDefault).firstOrNull ?? outputs.first;
                    return Material(
                      color: NexoColors.surfaceGlass,
                      borderRadius: BorderRadius.circular(10),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(10),
                        onTap: () {
                          showModalBottomSheet<void>(
                            context: ctx,
                            backgroundColor: NexoColors.surface,
                            shape: const RoundedRectangleBorder(
                              borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
                              side: BorderSide(color: NexoColors.border),
                            ),
                            builder: (sheetCtx) => SafeArea(
                              child: Padding(
                                padding: const EdgeInsets.fromLTRB(16, 14, 16, 18),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    const Text(
                                      'Output device',
                                      style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14),
                                    ),
                                    const SizedBox(height: 10),
                                    for (final dev in outputs)
                                      ListTile(
                                        dense: true,
                                        contentPadding: const EdgeInsets.symmetric(horizontal: 6),
                                        leading: Icon(
                                          dev.id == current.id ? Icons.check_circle_rounded : Icons.volume_up_outlined,
                                          size: 18,
                                          color: dev.id == current.id ? NexoColors.accent : NexoColors.textMuted,
                                        ),
                                        title: Text(
                                          dev.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: dev.id == current.id ? NexoColors.textPrimary : NexoColors.textSecondary,
                                          ),
                                        ),
                                        onTap: () {
                                          Navigator.pop(sheetCtx);
                                          ctrl.setAudioOutputDevice(dev.id);
                                        },
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: NexoColors.border),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.speaker_outlined, size: 16, color: NexoColors.textSecondary),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  current.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12.5, color: NexoColors.textPrimary),
                                ),
                              ),
                              const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: NexoColors.textMuted),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ],

              const SizedBox(height: 10),
              Row(
                children: [
                  const Text('App mixer', style: NexoText.sectionLabel),
                  const Spacer(),
                  GestureDetector(
                    onTap: () => ctrl.refreshAudio(),
                    child: const Text('Refresh', style: TextStyle(fontSize: 12, color: NexoColors.textSecondary)),
                  ),
                ],
              ),
              const SizedBox(height: 8),

              if (audio.apps.isEmpty)
                const Text('No active audio sessions.', style: TextStyle(fontSize: 12, color: NexoColors.textMuted))
              else
                ...audio.apps.map((app) {
                  final v = _draggingAppVol[app.pid] ?? app.volume.toDouble();
                  return Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                app.displayName,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 13, color: NexoColors.textPrimary),
                              ),
                            ),
                            Text('${v.round()}%', style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textSecondary)),
                            const SizedBox(width: 8),
                            GestureDetector(
                              onTap: () => ctrl.setAppVolumeWs(app.pid, muted: !app.muted),
                              child: Icon(
                                app.muted ? Icons.volume_off_rounded : Icons.volume_up_rounded,
                                size: 17,
                                color: app.muted ? NexoColors.accent : NexoColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                        SliderTheme(
                          data: _sliderTheme(context, activeColor: NexoColors.accent, trackHeight: 2.5),
                          child: Slider(
                            value: v.clamp(0, 100),
                            min: 0,
                            max: 100,
                            onChanged: (nv) {
                              setState(() => _draggingAppVol[app.pid] = nv);
                              ctrl.setAppVolumeWs(app.pid, volume: nv.round());
                            },
                            onChangeEnd: (_) => setState(() => _draggingAppVol.remove(app.pid)),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
            ],
          ),
        ),

        const Divider(color: NexoColors.borderSubtle, height: 1),

        // Live Spotify / Media Now Playing + Transport Bar
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Now playing', style: NexoText.sectionLabel),
              const SizedBox(height: 12),
              NowPlayingStrip(
                media: ctrl.snapshot.media,
                lyrics: ctrl.snapshot.lyrics,
                onControl: (act) => ctrl.mediaAction(act),
              ),
            ],
          ),
        ),

        const Divider(color: NexoColors.borderSubtle, height: 1),

        // Display Brightness
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Text('Display brightness', style: NexoText.sectionLabel),
                  const Spacer(),
                  Text(
                    brightness.supported ? '${brightVal.round()}%' : 'Unavailable',
                    style: NexoText.metric(13),
                  ),
                ],
              ),
              SliderTheme(
                data: _sliderTheme(context, activeColor: NexoColors.textPrimary),
                child: Slider(
                  value: brightVal.clamp(0, 100),
                  min: 0,
                  max: 100,
                  onChanged: brightness.supported
                      ? (v) {
                          setState(() => _draggingBrightness = v);
                          ctrl.setBrightnessWs(v.round());
                        }
                      : null,
                  onChangeEnd: (_) => setState(() => _draggingBrightness = null),
                ),
              ),
            ],
          ),
        ),

        const Divider(color: NexoColors.borderSubtle, height: 1),

        // Power & Scheduled Timer
        Padding(
          padding: const EdgeInsets.only(top: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Power', style: NexoText.sectionLabel),
              const SizedBox(height: 10),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                childAspectRatio: 3.1,
                children: [
                  _PowerBtn(
                    icon: Icons.bedtime_outlined,
                    label: 'Sleep',
                    onTap: () => _confirmPower(context, 'sleep', 'Sleep'),
                  ),
                  _PowerBtn(
                    icon: Icons.ac_unit_rounded,
                    label: 'Hibernate',
                    onTap: () => _confirmPower(context, 'hibernate', 'Hibernate'),
                  ),
                  _PowerBtn(
                    icon: Icons.restart_alt_rounded,
                    label: 'Restart',
                    danger: true,
                    onTap: () => _confirmPower(context, 'restart', 'Restart'),
                  ),
                  _PowerBtn(
                    icon: Icons.power_settings_new_rounded,
                    label: 'Shutdown',
                    danger: true,
                    onTap: () => _confirmPower(context, 'shutdown', 'Shutdown'),
                  ),
                ],
              ),

              const SizedBox(height: 16),
              if (timer.active)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: NexoColors.accentMuted,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: NexoColors.accentBorder),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.timer_outlined, size: 17, color: NexoColors.accent),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          '${timer.action} in ${formatClock(timer.remainingSec)}',
                          style: NexoText.mono.copyWith(fontSize: 13),
                        ),
                      ),
                      GestureDetector(
                        onTap: () => ctrl.cancelPowerTimer(),
                        child: const Text('Cancel', style: TextStyle(color: NexoColors.accent, fontWeight: FontWeight.w600, fontSize: 13)),
                      ),
                    ],
                  ),
                )
              else ...[
                const Text('Scheduled timer', style: NexoText.sectionLabel),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _TimerChip(label: 'Sleep 15m', onTap: () => ctrl.schedulePowerTimer('sleep', 15)),
                    _TimerChip(label: 'Sleep 30m', onTap: () => ctrl.schedulePowerTimer('sleep', 30)),
                    _TimerChip(label: 'Off 30m', onTap: () => ctrl.schedulePowerTimer('shutdown', 30)),
                    _TimerChip(label: 'Off 60m', onTap: () => ctrl.schedulePowerTimer('shutdown', 60)),
                  ],
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  SliderThemeData _sliderTheme(BuildContext context, {required Color activeColor, double trackHeight = 3.5}) {
    return SliderTheme.of(context).copyWith(
      trackHeight: trackHeight,
      activeTrackColor: activeColor,
      inactiveTrackColor: NexoColors.border,
      thumbColor: NexoColors.textPrimary,
      overlayColor: NexoColors.accentMuted,
      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
    );
  }
}

class _PowerBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool danger;
  final VoidCallback onTap;

  const _PowerBtn({
    required this.icon,
    required this.label,
    required this.onTap,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surface,
      borderRadius: BorderRadius.circular(9),
      child: InkWell(
        borderRadius: BorderRadius.circular(9),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: danger ? NexoColors.dangerBorder : NexoColors.border),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: danger ? NexoColors.danger : NexoColors.textSecondary),
              const SizedBox(width: 7),
              Text(
                label,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w500,
                  color: danger ? NexoColors.textPrimary : NexoColors.textPrimary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TimerChip extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _TimerChip({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surface,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: NexoColors.border),
          ),
          child: Text(label, style: NexoText.mono.copyWith(fontSize: 12, color: NexoColors.textPrimary)),
        ),
      ),
    );
  }
}
