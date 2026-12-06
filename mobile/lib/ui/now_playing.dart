import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../app/theme.dart';
import '../core/models/hub_models.dart';
import 'haptics.dart';

/// Now playing on the PC (Spotify / system media) with synced lyrics and transport keys.
class NowPlayingStrip extends StatelessWidget {
  final MediaNowPlaying media;
  final SyncedLyricsState? lyrics;
  final void Function(String action) onControl;

  const NowPlayingStrip({
    super.key,
    required this.media,
    required this.onControl,
    this.lyrics,
  });

  @override
  Widget build(BuildContext context) {
    final pct = media.durationSec > 0 ? (media.positionSec / media.durationSec).clamp(0.0, 1.0) : 0.0;
    final line = lyrics?.activeLineText ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            _AlbumArt(dataUrl: media.thumbnailDataUrl),
            const SizedBox(width: BubobSpace.m),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    media.active ? media.title : 'Nothing playing',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: NexoColors.textPrimary, fontSize: 15, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    media.active
                        ? [
                            if (media.artist.isNotEmpty) media.artist,
                            if (media.sourceApp.isNotEmpty) media.sourceApp,
                          ].join(' · ')
                        : 'Play something on your PC and it shows up here',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: NexoColors.textSecondary, fontSize: 12.5),
                  ),
                ],
              ),
            ),
          ],
        ),
        if (media.active && line.isNotEmpty) ...[
          const SizedBox(height: BubobSpace.m),
          Text(
            line,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: NexoText.display(17),
          ),
          if (lyrics!.nextLineText.isNotEmpty) ...[
            const SizedBox(height: 3),
            Text(
              lyrics!.nextLineText,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: NexoColors.textMuted, fontSize: 12.5),
            ),
          ],
        ],
        if (media.active && media.durationSec > 0) ...[
          const SizedBox(height: BubobSpace.m),
          Row(
            children: [
              Text(formatClock(media.positionSec),
                  style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted)),
              const SizedBox(width: BubobSpace.s),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: LinearProgressIndicator(
                    minHeight: 3,
                    value: pct,
                    backgroundColor: NexoColors.border,
                    valueColor: AlwaysStoppedAnimation(
                      media.isPlaying ? BubobTheme.of(context).accent : NexoColors.textMuted,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              Text(formatClock(media.durationSec),
                  style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted)),
            ],
          ),
        ],
        const SizedBox(height: BubobSpace.m),
        Row(
          children: [
            Expanded(child: _Key(icon: Icons.skip_previous_rounded, label: 'Previous', onTap: () => onControl('prev'))),
            const SizedBox(width: BubobSpace.s),
            Expanded(
              flex: 2,
              child: _Key(
                icon: media.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                label: media.isPlaying ? 'Pause' : 'Play',
                primary: true,
                onTap: () => onControl('play_pause'),
              ),
            ),
            const SizedBox(width: BubobSpace.s),
            Expanded(child: _Key(icon: Icons.skip_next_rounded, label: 'Next', onTap: () => onControl('next'))),
            const SizedBox(width: BubobSpace.s),
            Expanded(child: _Key(icon: Icons.stop_rounded, label: 'Stop', onTap: () => onControl('stop'))),
          ],
        ),
      ],
    );
  }
}

/// Decodes the album art once per URL instead of on every rebuild.
class _AlbumArt extends StatefulWidget {
  final String? dataUrl;

  const _AlbumArt({required this.dataUrl});

  @override
  State<_AlbumArt> createState() => _AlbumArtState();
}

class _AlbumArtState extends State<_AlbumArt> {
  String? _decodedFor;
  Uint8List? _bytes;

  Uint8List? _resolve() {
    final raw = widget.dataUrl;
    if (raw == _decodedFor) return _bytes;
    _decodedFor = raw;
    _bytes = null;
    if (raw != null && raw.contains(',')) {
      try {
        _bytes = base64Decode(raw.substring(raw.indexOf(',') + 1));
      } catch (_) {
        _bytes = null;
      }
    }
    return _bytes;
  }

  @override
  Widget build(BuildContext context) {
    final bytes = _resolve();
    if (bytes != null) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(BubobRadii.s),
        child: Image.memory(bytes, width: 52, height: 52, fit: BoxFit.cover, gaplessPlayback: true, cacheWidth: 156),
      );
    }
    return Container(
      width: 52,
      height: 52,
      decoration: BubobTheme.of(context).glassBox(radius: BubobRadii.s, strong: true),
      child: const Icon(Icons.music_note_rounded, size: 22, color: NexoColors.textMuted),
    );
  }
}

class _Key extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool primary;
  final VoidCallback onTap;

  const _Key({required this.icon, required this.label, required this.onTap, this.primary = false});

  @override
  Widget build(BuildContext context) {
    final t = BubobTheme.of(context);
    return Tooltip(
      message: label,
      child: Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        child: Material(
          color: primary ? NexoColors.textPrimary : t.glassFillStrong,
          shape: StadiumBorder(side: primary ? BorderSide.none : BorderSide(color: t.glassBorder)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () {
              Haptics.light();
              onTap();
            },
            child: SizedBox(
              height: 46,
              child: Icon(icon, size: 22, color: primary ? NexoColors.bg : NexoColors.textPrimary),
            ),
          ),
        ),
      ),
    );
  }
}
