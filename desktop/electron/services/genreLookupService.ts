import type { MediaNowPlaying } from '../../shared/types';

function cleanTrackToken(raw: string): string {
  return raw
    .replace(/\((official|music|lyric|audio|live|hd|4k|mv|feat\.?|ft\.?)[^)]*\)/gi, ' ')
    .replace(/\[(official|music|lyric|audio|live|hd|4k|mv|feat\.?|ft\.?)[^\]]*\]/gi, ' ')
    .replace(/\b(feat\.?|ft\.?)\s+[^-|/]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTrackGenreKey(media: Pick<MediaNowPlaying, 'title' | 'artist'>): string {
  const artist = (media.artist || '').trim().toLowerCase();
  const title = (media.title || '').trim().toLowerCase();
  return `${artist}::${title}`;
}

/**
 * Lightweight, cached, keyless track-genre resolver (Apple iTunes Search API).
 * Runs at most once per unique playing track when Windows SMTC leaves `Genres` empty
 * (e.g. Spotify Desktop / Chrome / YouTube Music).
 */
export class GenreLookupService {
  private readonly cache = new Map<string, string>();
  private readonly inFlight = new Set<string>();
  private readonly maxCache = 250;

  constructor(
    private readonly onGenreResolved?: (trackKey: string, genre: string) => void,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** Synchronously attaches any known genre (SMTC or cache) and kicks off a single background lookup if missing. */
  attachAndResolve(media: MediaNowPlaying): MediaNowPlaying {
    if (!media.active) return media;
    const key = buildTrackGenreKey(media);
    if (!key || key === '::') return media;

    const smtcGenre = (media.genre || '').trim();
    if (smtcGenre) {
      this.remember(key, smtcGenre);
      return media;
    }

    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached ? { ...media, genre: cached } : media;
    }

    if (!this.inFlight.has(key) && media.status === 'playing') {
      void this.lookupTrack(key, media.artist, media.title);
    }
    return media;
  }

  private remember(key: string, genre: string): void {
    if (this.cache.size >= this.maxCache && !this.cache.has(key)) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, genre);
  }

  private async lookupTrack(key: string, rawArtist: string, rawTitle: string): Promise<void> {
    this.inFlight.add(key);
    try {
      const artist = cleanTrackToken(rawArtist);
      const title = cleanTrackToken(rawTitle);
      const term = [artist, title].filter(Boolean).join(' ').trim();
      if (term.length < 2) {
        this.remember(key, '');
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=3`;
        const res = await this.fetchFn(url, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) {
          this.remember(key, '');
          return;
        }
        const json = (await res.json()) as {
          results?: Array<{ primaryGenreName?: string; artistName?: string; trackName?: string }>;
        };
        const results = Array.isArray(json?.results) ? json.results : [];
        const lowArtist = artist.toLowerCase();
        const best =
          results.find(
            (r) =>
              r.primaryGenreName &&
              lowArtist &&
              (r.artistName || '').toLowerCase().includes(lowArtist.split(/[,&]/)[0].trim()),
          ) ?? results.find((r) => Boolean(r.primaryGenreName));

        const genre = (best?.primaryGenreName || '').trim();
        this.remember(key, genre);
        if (genre) {
          this.onGenreResolved?.(key, genre);
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Offline or transient network error — do not cache failure permanently? Cache empty to avoid hammering.
      this.remember(key, '');
    } finally {
      this.inFlight.delete(key);
    }
  }
}
