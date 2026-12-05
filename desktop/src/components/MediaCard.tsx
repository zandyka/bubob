import React, { useEffect, useState } from 'react';
import { Disc3, FileText, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type {
  MediaNowPlaying,
  MediaProgressStyle,
  SyncedLyricsState,
  VisualizerStyle,
} from '../../shared/types';
import { formatClock } from '../utils/format';

interface MediaCardProps {
  media: MediaNowPlaying;
  lyrics: SyncedLyricsState;
  albumTint: boolean;
  progressStyle: MediaProgressStyle;
  visualizerStyle: VisualizerStyle;
  showLyrics: boolean;
  onControl: (action: 'play_pause' | 'next' | 'prev') => void;
}

function useAlbumTintColor(thumbnailDataUrl: string | null, enabled: boolean): string | null {
  const [tint, setTint] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !thumbnailDataUrl) {
      setTint(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] + data[i + 1] + data[i + 2] < 45) continue;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count++;
        }
        if (count > 0) {
          setTint(`rgba(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)}, 0.12)`);
        }
      } catch {
        setTint(null);
      }
    };
    img.src = thumbnailDataUrl;
  }, [thumbnailDataUrl, enabled]);

  return tint;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  media,
  lyrics,
  albumTint,
  progressStyle,
  visualizerStyle,
  showLyrics,
  onControl,
}) => {
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [vinylMode, setVinylMode] = useState(false);
  const tintBg = useAlbumTintColor(media.thumbnailDataUrl, albumTint);

  if (!media.active) return null;

  const isPlaying = media.status === 'playing';
  const pct =
    media.durationSec > 0
      ? Math.max(0, Math.min(100, (media.positionSec / media.durationSec) * 100))
      : 0;

  return (
    <section
      style={tintBg ? { backgroundColor: tintBg } : undefined}
      className="my-3 glass-card rounded-xl p-3 transition-colors duration-300"
    >
      <div className="flex items-center gap-3">
        {/* Album Cover or Spinning Vinyl Record */}
        <button
          type="button"
          onClick={() => setVinylMode((v) => !v)}
          title="Toggle spinning vinyl"
          className={`w-11 h-11 shrink-0 overflow-hidden border border-white/15 bg-black/40 flex items-center justify-center relative ${
            vinylMode ? 'rounded-full' : 'rounded-lg'
          }`}
        >
          {media.thumbnailDataUrl ? (
            <img
              src={media.thumbnailDataUrl}
              alt={media.title}
              className={`w-full h-full object-cover ${vinylMode && isPlaying ? 'vinyl-spin' : ''}`}
            />
          ) : (
            <Music2 className="w-4 h-4 text-zinc-400" strokeWidth={1.6} />
          )}
          {vinylMode && (
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-950 border border-white/30 absolute" />
          )}
        </button>

        {/* Track Info + Visualizer */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-100 truncate">{media.title}</span>
            {isPlaying && (
              <span className="inline-flex items-end gap-[2px] h-2.5 shrink-0">
                {visualizerStyle === 'pixel' ? (
                  <>
                    <span className="w-[3px] h-full bg-orange-400 eq-bar-1" />
                    <span className="w-[3px] h-full bg-orange-400 eq-bar-2" />
                    <span className="w-[3px] h-full bg-orange-400 eq-bar-3" />
                    <span className="w-[3px] h-full bg-orange-400 eq-bar-4" />
                  </>
                ) : visualizerStyle === 'wave' ? (
                  <>
                    <span className="w-[2px] h-full rounded-full bg-zinc-200 eq-bar-2" />
                    <span className="w-[2px] h-full rounded-full bg-orange-400 eq-bar-1" />
                    <span className="w-[2px] h-full rounded-full bg-zinc-200 eq-bar-3" />
                    <span className="w-[2px] h-full rounded-full bg-orange-400 eq-bar-4" />
                  </>
                ) : (
                  <>
                    <span className="w-[2px] h-full rounded-full bg-orange-400 eq-bar-1" />
                    <span className="w-[2px] h-full rounded-full bg-orange-400 eq-bar-2" />
                    <span className="w-[2px] h-full rounded-full bg-orange-400 eq-bar-3" />
                  </>
                )}
              </span>
            )}
          </div>
          <div className="text-[11px] text-zinc-400 truncate">
            {media.artist || media.sourceApp}
            {media.sourceApp ? ` · ${media.sourceApp}` : ''}
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onControl('prev')}
            title="Previous"
            className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => onControl('play_pause')}
            title={isPlaying ? 'Pause' : 'Play'}
            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 transition-colors"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onControl('next')}
            title="Next"
            className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      {/* Synced Lyrics Line (LRCLIB) */}
      {showLyrics && (lyrics.activeLineText || lyrics.plainLyrics) && (
        <div className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-black/25 border border-white/6 px-2.5 py-1.5">
          <div className="min-w-0 flex-1">
            {lyrics.synced && lyrics.activeLineText ? (
              <>
                <div className="text-[11px] text-zinc-100 truncate">{lyrics.activeLineText}</div>
                {lyrics.nextLineText && (
                  <div className="text-[10px] text-zinc-500 truncate">{lyrics.nextLineText}</div>
                )}
              </>
            ) : (
              <div className="text-[11px] text-zinc-400 truncate">
                {lyrics.plainLyrics.split('\n')[0]}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setLyricsOpen((o) => !o)}
            title="Toggle full lyrics"
            className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 shrink-0"
          >
            <FileText className="w-3 h-3" strokeWidth={1.6} />
          </button>
        </div>
      )}

      {lyricsOpen && (
        <div className="mt-2 max-h-28 overflow-y-auto island-scroll rounded-lg bg-black/35 border border-white/8 p-2 space-y-1 text-[11px]">
          {lyrics.synced && lyrics.lines.length > 0 ? (
            lyrics.lines.map((line, idx) => (
              <div
                key={`${line.timeSec}-${idx}`}
                className={idx === lyrics.activeLineIndex ? 'text-orange-400 font-medium' : 'text-zinc-400'}
              >
                {line.text}
              </div>
            ))
          ) : (
            <div className="whitespace-pre-line text-zinc-300">{lyrics.plainLyrics || 'No lyrics available'}</div>
          )}
        </div>
      )}

      {/* 5 Progress Bar Styles */}
      {media.durationSec > 0 && (
        <div className="mt-2.5 flex items-center gap-2 font-mono-num text-[10px] text-zinc-500">
          <span>{formatClock(media.positionSec)}</span>
          <div className="flex-1">
            {progressStyle === 'segmented' ? (
              <div className="grid grid-cols-16 gap-0.5 h-1.5">
                {Array.from({ length: 16 }).map((_, idx) => {
                  const filled = ((idx + 1) / 16) * 100 <= pct;
                  return (
                    <span
                      key={idx}
                      className={`rounded-xs ${filled ? 'bg-orange-400' : 'bg-white/12'}`}
                    />
                  );
                })}
              </div>
            ) : progressStyle === 'waveform' ? (
              <div className="flex items-center gap-[2px] h-2.5">
                {[35, 65, 90, 50, 80, 40, 100, 60, 75, 45, 88, 55, 70, 95, 50, 65, 80, 40, 70, 55].map((h, idx) => {
                  const filled = ((idx + 1) / 20) * 100 <= pct;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${h}%` }}
                      className={`flex-1 rounded-full ${filled ? 'bg-orange-400' : 'bg-white/15'}`}
                    />
                  );
                })}
              </div>
            ) : progressStyle === 'pixel' ? (
              <div className="h-1.5 bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${Math.round(pct / 4) * 4}%` }}
                  className="h-full bg-zinc-100"
                />
              </div>
            ) : progressStyle === 'minimal' ? (
              <div className="h-[1px] bg-white/12 overflow-hidden">
                <div style={{ width: `${pct}%` }} className="h-full bg-orange-400" />
              </div>
            ) : (
              <div className="h-1 bg-white/12 rounded-full overflow-hidden">
                <div
                  style={{ width: `${pct}%` }}
                  className={`h-full rounded-full ${isPlaying ? 'bg-zinc-100' : 'bg-zinc-500'}`}
                />
              </div>
            )}
          </div>
          <span>{formatClock(media.durationSec)}</span>
          <button
            type="button"
            onClick={() => setVinylMode((v) => !v)}
            title="Vinyl mode"
            className={`p-0.5 rounded ${vinylMode ? 'text-orange-400' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            <Disc3 className="w-3 h-3" strokeWidth={1.5} />
          </button>
        </div>
      )}
    </section>
  );
};
