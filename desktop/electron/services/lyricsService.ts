import { LyricLine, MediaNowPlaying, SyncedLyricsState } from '../../shared/types';

const EMPTY_LYRICS: SyncedLyricsState = {
  trackKey: '',
  synced: false,
  lines: [],
  plainLyrics: '',
  activeLineIndex: -1,
  activeLineText: '',
  nextLineText: '',
  source: 'none',
};

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const rowRegex = /^((?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\])+)(.*)$/;
  const tsRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = rowRegex.exec(rawLine.trim());
    if (!match) continue;
    const text = match[2].trim();
    if (!text) continue;
    let m: RegExpExecArray | null;
    tsRegex.lastIndex = 0;
    while ((m = tsRegex.exec(match[1])) !== null) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const fracRaw = m[3] ?? '0';
      const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
      lines.push({
        timeSec: Math.round((min * 60 + sec + frac) * 100) / 100,
        text,
      });
    }
  }

  lines.sort((a, b) => a.timeSec - b.timeSec);
  return lines;
}

export function findActiveLyricIndex(lines: LyricLine[], positionSec: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeSec <= positionSec + 0.35) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

interface CachedTrackLyrics {
  trackKey: string;
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string;
  source: 'lrclib' | 'none';
}

export class LyricsService {
  private cache = new Map<string, CachedTrackLyrics>();
  private inFlightKey: string | null = null;
  private current: SyncedLyricsState = { ...EMPTY_LYRICS };

  getState(): SyncedLyricsState {
    return this.current;
  }

  updateForMedia(media: MediaNowPlaying): SyncedLyricsState {
    if (!media.active || !media.title.trim()) {
      this.current = { ...EMPTY_LYRICS };
      return this.current;
    }

    const key = `${media.artist.trim().toLowerCase()}::${media.title.trim().toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached) {
      const idx = cached.synced ? findActiveLyricIndex(cached.lines, media.positionSec) : -1;
      this.current = {
        trackKey: key,
        synced: cached.synced,
        lines: cached.lines,
        plainLyrics: cached.plainLyrics,
        activeLineIndex: idx,
        activeLineText: idx >= 0 ? cached.lines[idx].text : '',
        nextLineText: idx >= 0 && idx + 1 < cached.lines.length ? cached.lines[idx + 1].text : '',
        source: cached.source,
      };
      return this.current;
    }

    if (this.inFlightKey !== key) {
      this.inFlightKey = key;
      void this.fetchFromLrclib(key, media);
    }

    if (this.current.trackKey !== key) {
      this.current = { ...EMPTY_LYRICS, trackKey: key };
    }
    return this.current;
  }

  private async fetchFromLrclib(key: string, media: MediaNowPlaying): Promise<void> {
    try {
      const params = new URLSearchParams({
        track_name: media.title.trim(),
        artist_name: media.artist.trim(),
      });
      if (media.album.trim()) params.set('album_name', media.album.trim());
      if (media.durationSec > 0) params.set('duration', String(Math.round(media.durationSec)));

      let data: { syncedLyrics?: string | null; plainLyrics?: string | null } | null = null;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
          headers: { 'User-Agent': 'Bubob/1.0 (Windows Dynamic Island)' },
          signal: controller.signal,
        });
        if (res.ok) {
          data = (await res.json()) as { syncedLyrics?: string | null; plainLyrics?: string | null };
        } else if (res.status === 404) {
          const searchParams = new URLSearchParams({
            q: `${media.title.trim()} ${media.artist.trim()}`.trim(),
          });
          const sRes = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
            headers: { 'User-Agent': 'Bubob/1.0 (Windows Dynamic Island)' },
            signal: controller.signal,
          });
          if (sRes.ok) {
            const list = (await sRes.json()) as Array<{ syncedLyrics?: string | null; plainLyrics?: string | null }>;
            data = list.find((item) => item.syncedLyrics) ?? list[0] ?? null;
          }
        }
      } finally {
        clearTimeout(timer);
      }

      if (data && (data.syncedLyrics || data.plainLyrics)) {
        const parsed = data.syncedLyrics ? parseLrc(data.syncedLyrics) : [];
        const entry: CachedTrackLyrics = {
          trackKey: key,
          synced: parsed.length > 0,
          lines: parsed,
          plainLyrics: (data.plainLyrics ?? '').trim(),
          source: 'lrclib',
        };
        this.remember(key, entry);
      } else {
        this.remember(key, {
          trackKey: key,
          synced: false,
          lines: [],
          plainLyrics: '',
          source: 'none',
        });
      }
    } catch {
      // Transient network error — don't permanently poison cache
    } finally {
      if (this.inFlightKey === key) {
        this.inFlightKey = null;
      }
    }
  }

  private remember(key: string, entry: CachedTrackLyrics): void {
    if (this.cache.size > 60) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, entry);
  }
}
