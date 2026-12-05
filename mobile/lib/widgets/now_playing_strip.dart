import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/hub_models.dart';
import '../theme/nexo_theme.dart';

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

  Widget _buildArt() {
    final raw = media.thumbnailDataUrl;
    if (raw != null && raw.contains(',')) {
      try {
        final bytes = base64Decode(raw.split(',').last);
        return ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: Image.memory(bytes, width: 46, height: 46, fit: BoxFit.cover),
        );
      } catch (_) {}
    }
    return Container(
      width: 46,
      height: 46,
      decoration: BoxDecoration(
        color: NexoColors.surfaceRaised,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: NexoColors.border),
      ),
      child: const Icon(Icons.music_note_rounded, size: 20, color: NexoColors.textMuted),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pct = media.durationSec > 0 ? (media.positionSec / media.durationSec).clamp(0.0, 1.0) : 0.0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            _buildArt(),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      if (media.isPlaying)
                        Container(
                          width: 6,
                          height: 6,
                          margin: const EdgeInsets.only(right: 6),
                          decoration: const BoxDecoration(color: NexoColors.accent, shape: BoxShape.circle),
                        ),
                      Expanded(
                        child: Text(
                          media.active ? media.title : 'Nothing playing',
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: NexoColors.textPrimary,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    media.active
                        ? '${media.artist.isNotEmpty ? media.artist : media.sourceApp}${media.sourceApp.isNotEmpty ? ' · ${media.sourceApp}' : ''}'
                        : 'Spotify & system media sync',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: NexoColors.textSecondary, fontSize: 12),
                  ),
                ],
              ),
            ),
          ],
        ),
        if (media.active && (lyrics?.activeLineText.isNotEmpty ?? false)) ...[
          const SizedBox(height: 8),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: bubobGlassBox(radius: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  lyrics!.activeLineText,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: NexoColors.textPrimary, fontSize: 11.5, fontWeight: FontWeight.w500),
                ),
                if (lyrics!.nextLineText.isNotEmpty)
                  Text(
                    lyrics!.nextLineText,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: NexoColors.textMuted, fontSize: 10.5),
                  ),
              ],
            ),
          ),
        ],
        if (media.active && media.durationSec > 0) ...[
          const SizedBox(height: 10),
          Row(
            children: [
              Text(formatClock(media.positionSec), style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted)),
              const SizedBox(width: 8),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: LinearProgressIndicator(
                    minHeight: 2.5,
                    value: pct,
                    backgroundColor: NexoColors.border,
                    valueColor: AlwaysStoppedAnimation(media.isPlaying ? NexoColors.textPrimary : NexoColors.textMuted),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(formatClock(media.durationSec), style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted)),
            ],
          ),
        ],
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _Key(icon: Icons.skip_previous_rounded, onTap: () => onControl('prev')),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 2,
              child: _Key(
                icon: media.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                primary: true,
                onTap: () => onControl('play_pause'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _Key(icon: Icons.skip_next_rounded, onTap: () => onControl('next')),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _Key(icon: Icons.stop_rounded, onTap: () => onControl('stop')),
            ),
          ],
        ),
      ],
    );
  }
}

class _Key extends StatelessWidget {
  final IconData icon;
  final bool primary;
  final VoidCallback onTap;

  const _Key({required this.icon, required this.onTap, this.primary = false});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: primary ? NexoColors.textPrimary : NexoColors.surface,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        child: Container(
          height: 44,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: primary ? NexoColors.textPrimary : NexoColors.border),
          ),
          child: Icon(icon, size: 21, color: primary ? NexoColors.bg : NexoColors.textPrimary),
        ),
      ),
    );
  }
}
