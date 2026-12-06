import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/connection_chip.dart';
import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/haptics.dart';
import '../../ui/now_playing.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/sheets.dart';
import '../../ui/toast.dart';
import 'keep_awake_sheet.dart';

/// Control: quick toggles, sound, display, media and power.
class ControlTab extends StatelessWidget {
  const ControlTab({super.key});

  @override
  Widget build(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    return BubobPage(
      title: 'Control',
      actions: const [ConnectionChip()],
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshSnapshot);
      },
      children: const [
        _QuickGrid(),
        _SoundSection(),
        _DisplaySection(),
        _MediaSection(),
        _PowerSection(),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Quick toggles
// ---------------------------------------------------------------------------

class _QuickGrid extends StatelessWidget {
  const _QuickGrid();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (bool, bool, bool, int?)>(
      (c) => (c.snapshot.standbyActive, c.snapshot.mic.muted, c.snapshot.privacyBlur, c.snapshot.keepAwakeUntil),
    );
    final (standby, micMuted, privacy, keepAwakeUntil) = s;
    final ctrl = context.read<RemoteController>();
    final keepAwakeOn = keepAwakeUntil != null &&
        (keepAwakeUntil == 0 || keepAwakeUntil > DateTime.now().millisecondsSinceEpoch);

    final tiles = <Widget>[
      _QuickTile(
        icon: Icons.lock_outline_rounded,
        label: 'Lock PC',
        onTap: () => runGuarded(context, () => ctrl.executePower('lock'), success: 'Your PC is locked'),
      ),
      _QuickTile(
        icon: Icons.lock_open_rounded,
        label: 'Unlock PC',
        onTap: () => _openUnlockSheet(context),
      ),
      _QuickTile(
        icon: Icons.desktop_access_disabled_rounded,
        label: 'Screen off',
        onTap: () => runGuarded(context, () => ctrl.executePower('screen_off')),
      ),
      _QuickTile(
        icon: privacy ? Icons.visibility_off_rounded : Icons.visibility_outlined,
        label: privacy ? 'Screen covered' : 'Cover screen',
        active: privacy,
        onTap: () => tryLive(context, () => ctrl.setPrivacyBlur(!privacy)),
      ),
      _QuickTile(
        icon: Icons.coffee_outlined,
        label: keepAwakeOn ? 'Staying awake' : 'Keep awake',
        active: keepAwakeOn,
        onTap: () => showKeepAwakeSheet(context),
      ),
      _QuickTile(
        icon: standby ? Icons.tv_off_rounded : Icons.nightlight_round,
        label: standby ? 'Standby on' : 'Standby',
        active: standby,
        onTap: () => runGuarded(context, () => ctrl.toggleStandbyDisplay()),
      ),
      _QuickTile(
        icon: micMuted ? Icons.mic_off_rounded : Icons.mic_none_rounded,
        label: micMuted ? 'PC mic muted' : 'Mute PC mic',
        active: micMuted,
        danger: micMuted,
        onTap: () => runGuarded(context, ctrl.togglePcMicMute),
      ),
      _QuickTile(
        icon: Icons.content_cut_rounded,
        label: 'Snip',
        onTap: () => runGuarded(context, () => ctrl.openPcSystemUri('ms-screenclip:')),
      ),
      _QuickTile(
        icon: Icons.colorize_rounded,
        label: 'Pick color',
        onTap: () async {
          final hex = await runGuardedValue(context, ctrl.pickColorOnPc);
          if (hex != null && hex.isNotEmpty && context.mounted) {
            BubobToast.success(context, 'Picked $hex. It is on the PC clipboard.');
          }
        },
      ),
    ];

    return LayoutBuilder(
      builder: (context, box) {
        const gap = BubobSpace.s;
        final w = (box.maxWidth - gap * 2) / 3;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [for (final t in tiles) SizedBox(width: w, child: t)],
        );
      },
    );
  }

  static void _openUnlockSheet(BuildContext context) {
    final ctrl = context.read<RemoteController>();
    showBubobSheet<void>(
      context,
      title: 'Unlock your PC',
      subtitle: 'Bubob wakes the PC screen, then opens a remote app so you can type your Windows PIN safely.',
      builder: (sheetCtx) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          BubobButton(
            label: 'Chrome Remote Desktop',
            icon: Icons.desktop_windows_rounded,
            expand: true,
            onPressed: () {
              Navigator.pop(sheetCtx);
              ctrl.launchRemoteUnlockApp('crd');
            },
          ),
          const SizedBox(height: BubobSpace.s),
          BubobButton.secondary(
            label: 'Moonlight (Sunshine)',
            icon: Icons.cast_connected_rounded,
            expand: true,
            onPressed: () {
              Navigator.pop(sheetCtx);
              ctrl.launchRemoteUnlockApp('moonlight');
            },
          ),
          const SizedBox(height: BubobSpace.m),
          const Text(
            'Bubob never stores your Windows password. The remote app must run as a Windows service on the PC.',
            style: NexoText.caption,
          ),
        ],
      ),
    );
  }
}

class _QuickTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool active;
  final bool danger;

  const _QuickTile({
    required this.icon,
    required this.label,
    required this.onTap,
    this.active = false,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    final Color fg = danger
        ? NexoColors.danger
        : active
            ? NexoColors.bg
            : NexoColors.textPrimary;
    final Color bg = danger
        ? NexoColors.dangerMuted
        : active
            ? NexoColors.textPrimary
            : BubobTheme.of(context).glassFill;
    return Semantics(
      button: true,
      toggled: active ? true : null,
      label: label,
      excludeSemantics: true,
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(BubobRadii.l),
          side: BorderSide(
            color: danger
                ? NexoColors.dangerBorder
                : active
                    ? NexoColors.textPrimary
                    : NexoColors.border,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            Haptics.light();
            onTap();
          },
          child: SizedBox(
            height: 86,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(BubobSpace.m, BubobSpace.m, BubobSpace.s, BubobSpace.m),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Icon(icon, size: 22, color: fg),
                  Text(
                    label,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: fg, height: 1.15),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Sound
// ---------------------------------------------------------------------------

class _SoundSection extends StatelessWidget {
  const _SoundSection();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (AudioState, List<AudioDeviceItem>)>(
      (c) => (c.snapshot.audio, c.snapshot.audioOutputs),
    );
    final (audio, outputs) = s;
    final ctrl = context.read<RemoteController>();
    final current = outputs.where((d) => d.isDefault).firstOrNull ?? outputs.firstOrNull;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader('Sound', actionLabel: 'Refresh', onAction: () => runGuarded(context, ctrl.refreshAudio)),
        BubobGroup(
          children: [
            SliderRow(
              icon: audio.masterMuted ? Icons.volume_off_rounded : Icons.volume_up_rounded,
              title: audio.deviceName,
              value: audio.masterVolume.toDouble(),
              onChanged: (v) => ctrl.setMasterVolumeWs(volume: v.round()),
              trailing: BubobIconButton(
                icon: audio.masterMuted ? Icons.volume_off_rounded : Icons.volume_mute_rounded,
                label: audio.masterMuted ? 'Unmute the PC' : 'Mute the PC',
                active: audio.masterMuted,
                filled: false,
                color: audio.masterMuted ? NexoColors.danger : NexoColors.textSecondary,
                onPressed: () => ctrl.setMasterVolumeWs(muted: !audio.masterMuted),
              ),
            ),
            if (outputs.length > 1 && current != null)
              BubobRow(
                icon: Icons.speaker_outlined,
                title: 'Output',
                subtitle: current.name,
                subtitleLines: 1,
                chevron: true,
                onTap: () => _pickOutput(context, outputs, current),
              ),
          ],
        ),
        const SectionHeader('App volume'),
        if (audio.apps.isEmpty)
          const BubobCard(
            child: Text('No app is playing sound right now.', style: NexoText.secondary),
          )
        else
          BubobGroup(
            children: [
              for (final app in audio.apps.take(12))
                SliderRow(
                  key: ValueKey(app.pid),
                  title: app.displayName,
                  value: app.volume.toDouble(),
                  activeColor: BubobTheme.of(context).accent,
                  onChanged: (v) => ctrl.setAppVolumeWs(app.pid, volume: v.round()),
                  trailing: BubobIconButton(
                    icon: app.muted ? Icons.volume_off_rounded : Icons.volume_up_rounded,
                    label: app.muted ? 'Unmute ${app.displayName}' : 'Mute ${app.displayName}',
                    filled: false,
                    size: 40,
                    color: app.muted ? NexoColors.danger : NexoColors.textSecondary,
                    onPressed: () => ctrl.setAppVolumeWs(app.pid, muted: !app.muted),
                  ),
                ),
            ],
          ),
      ],
    );
  }

  static void _pickOutput(BuildContext context, List<AudioDeviceItem> outputs, AudioDeviceItem current) {
    final ctrl = context.read<RemoteController>();
    showBubobSheet<void>(
      context,
      title: 'Play sound through',
      builder: (sheetCtx) => BubobGroup(
        children: [
          for (final dev in outputs)
            BubobRow(
              icon: dev.id == current.id ? Icons.check_circle_rounded : Icons.speaker_outlined,
              iconColor: dev.id == current.id ? BubobTheme.of(context).accent : null,
              title: dev.name,
              onTap: () {
                Navigator.pop(sheetCtx);
                runGuarded(context, () => ctrl.setAudioOutputDevice(dev.id), success: 'Now playing through ${dev.name}');
              },
            ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

class _DisplaySection extends StatelessWidget {
  const _DisplaySection();

  @override
  Widget build(BuildContext context) {
    final b = context.select<RemoteController, BrightnessState>((c) => c.snapshot.brightness);
    final ctrl = context.read<RemoteController>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Display'),
        BubobGroup(
          children: [
            SliderRow(
              icon: Icons.light_mode_outlined,
              title: 'Brightness',
              value: b.brightness.toDouble(),
              onChanged: b.supported ? (v) => ctrl.setBrightnessWs(v.round()) : null,
            ),
          ],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

class _MediaSection extends StatelessWidget {
  const _MediaSection();

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (MediaNowPlaying, SyncedLyricsState)>(
      (c) => (c.snapshot.media, c.snapshot.lyrics),
    );
    final (media, lyrics) = s;
    final ctrl = context.read<RemoteController>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Media'),
        BubobCard(
          child: NowPlayingStrip(
            media: media,
            lyrics: lyrics,
            onControl: (a) => runGuarded(context, () => ctrl.mediaAction(a)),
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Power and the scheduled power timer
// ---------------------------------------------------------------------------

class _PowerSection extends StatelessWidget {
  const _PowerSection();

  static const _actions = [
    (id: 'sleep', label: 'Sleep', icon: Icons.bedtime_outlined, danger: false),
    (id: 'hibernate', label: 'Hibernate', icon: Icons.ac_unit_rounded, danger: false),
    (id: 'restart', label: 'Restart', icon: Icons.restart_alt_rounded, danger: true),
    (id: 'shutdown', label: 'Shut down', icon: Icons.power_settings_new_rounded, danger: true),
  ];

  static const _timers = [
    (action: 'sleep', minutes: 15, label: 'Sleep in 15 min'),
    (action: 'sleep', minutes: 30, label: 'Sleep in 30 min'),
    (action: 'shutdown', minutes: 30, label: 'Off in 30 min'),
    (action: 'shutdown', minutes: 60, label: 'Off in 1 hour'),
  ];

  Future<void> _confirm(BuildContext context, String id, String label, bool danger) async {
    final ok = await confirmAction(
      context,
      title: '$label your PC?',
      message: danger
          ? 'Unsaved work on the PC may be lost. This happens right away.'
          : 'This happens right away on your PC.',
      confirmLabel: label,
      destructive: danger,
    );
    if (!ok || !context.mounted) return;
    await runGuarded(
      context,
      () => context.read<RemoteController>().executePower(id),
      success: '$label sent to your PC',
    );
  }

  @override
  Widget build(BuildContext context) {
    final timer = context.select<RemoteController, ShutdownTimerState>((c) => c.snapshot.shutdownTimer);
    final ctrl = context.read<RemoteController>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Power'),
        BubobGroup(
          children: [
            for (final a in _actions)
              BubobRow(
                icon: a.icon,
                title: a.label,
                destructive: a.danger,
                onTap: () => _confirm(context, a.id, a.label, a.danger),
              ),
          ],
        ),
        const SectionHeader('Power timer'),
        if (timer.active)
          BubobCard(
            borderColor: BubobTheme.of(context).accentBorder,
            child: Row(
              children: [
                Icon(Icons.timer_outlined, color: BubobTheme.of(context).accent),
                const SizedBox(width: BubobSpace.m),
                Expanded(
                  child: Text(
                    '${timer.action ?? 'Power'} in ${formatClock(timer.remainingSec)}',
                    style: NexoText.metric(17),
                  ),
                ),
                BubobButton.secondary(
                  label: 'Cancel',
                  compact: true,
                  onPressed: () => ctrl.cancelPowerTimer(),
                ),
              ],
            ),
          )
        else
          Wrap(
            spacing: BubobSpace.s,
            runSpacing: BubobSpace.s,
            children: [
              for (final t in _timers)
                BubobChip(
                  label: t.label,
                  icon: Icons.schedule_rounded,
                  onTap: () => runGuarded(
                    context,
                    () => ctrl.schedulePowerTimer(t.action, t.minutes.toDouble()),
                    success: 'Timer set: ${t.label.toLowerCase()}',
                  ),
                ),
            ],
          ),
      ],
    );
  }
}
