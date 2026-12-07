import { describe, expect, it } from 'vitest';
import { classifyMusicMood, isMusicMood } from '../shared/musicGenre';
import { GenreLookupService, buildTrackGenreKey } from '../electron/services/genreLookupService';
import { moodForActivity, resolveActivity } from '../src/notch/activity';
import { FALLBACK_SNAPSHOT } from '../src/shared/fallbackSnapshot';
import type { MediaNowPlaying } from '../shared/types';

function media(partial: Partial<MediaNowPlaying>): MediaNowPlaying {
  return {
    active: true,
    isSpotify: true,
    sourceApp: 'Spotify',
    title: '',
    artist: '',
    album: '',
    genre: '',
    status: 'playing',
    positionSec: 12,
    durationSec: 180,
    thumbnailDataUrl: null,
    timestamp: 0,
    ...partial,
  };
}

describe('music genre avatar classifier', () => {
  it('maps explicit genres to distinct avatar moods (not only hearts)', () => {
    expect(classifyMusicMood({ genre: 'K-Pop', title: 'SOLO', artist: 'JENNIE', album: 'SOLO' }).mood).toBe('music_pop');
    expect(classifyMusicMood({ genre: 'Hard Rock', title: 'Numb', artist: 'Linkin Park', album: 'Meteora' }).mood).toBe('music_rock');
    expect(classifyMusicMood({ genre: 'Electronic', title: 'Clarity', artist: 'Zedd', album: 'Clarity' }).mood).toBe('music_edm');
    expect(classifyMusicMood({ genre: 'Hip-Hop/Rap', title: 'HUMBLE.', artist: 'Kendrick Lamar', album: 'DAMN.' }).mood).toBe('music_hiphop');
    expect(classifyMusicMood({ genre: 'Jazz', title: 'Autumn Leaves', artist: 'Bill Evans', album: '' }).mood).toBe('music_chill');
    expect(classifyMusicMood({ genre: 'R&B/Soul', title: 'Best Part', artist: 'Daniel Caesar', album: '' }).mood).toBe('in_love');
    expect(classifyMusicMood({ genre: 'Dangdut', title: 'Ojo Dibandingke', artist: 'Denny Caknan', album: '' }).mood).toBe('music_party');
  });

  it('infers mood from title/artist/album cues when SMTC genre is blank', () => {
    expect(classifyMusicMood({ title: 'Lofi Hip Hop Beats to Study', artist: 'Lofi Girl', album: '' }).mood).toBe('music_chill');
    expect(classifyMusicMood({ title: 'METAMORPHOSIS (Phonk)', artist: 'INTERWORLD', album: '' }).mood).toBe('music_rock');
    expect(classifyMusicMood({ title: 'Tak Ingin Usai', artist: 'Keisya Levronka', album: '' }).mood).toBe('music_sad');
    expect(classifyMusicMood({ title: 'DJ Jedag Jedug Viral Remix', artist: 'DJ Opus', album: '' }).mood).toBe('music_edm');
    expect(classifyMusicMood({ title: 'SOLO', artist: 'JENNIE', album: '' }).mood).toBe('music_pop');
    expect(classifyMusicMood({ title: 'Jatuh Cinta', artist: 'Tulus', album: '' }).mood).toBe('in_love');
    // Generic unknown track falls back to musical notes instead of forcing hearts
    expect(classifyMusicMood({ title: 'Track 01', artist: 'Unknown Artist', album: '' }).mood).toBe('music_party');
  });

  it('drives notch resolveActivity and moodForActivity from the playing track genre', () => {
    const snap = {
      ...FALLBACK_SNAPSHOT,
      media: media({ title: 'SOLO', artist: 'JENNIE', genre: 'K-Pop' }),
    };
    const act = resolveActivity(snap);
    expect(act.kind).toBe('media');
    const mood = moodForActivity(act, { hovered: false, sleeping: false });
    expect(mood).toBe('music_pop');
    expect(isMusicMood(mood)).toBe(true);
  });
});

describe('GenreLookupService', () => {
  it('resolves genre once via iTunes API, notifies callback, and caches subsequent calls', async () => {
    let calls = 0;
    const resolved: Array<[string, string]> = [];
    const fakeFetch = (async () => {
      calls++;
      return {
        ok: true,
        json: async () => ({
          results: [{ artistName: 'JENNIE', trackName: 'SOLO', primaryGenreName: 'K-Pop' }],
        }),
      } as unknown as Response;
    }) as typeof fetch;

    const svc = new GenreLookupService((k, g) => resolved.push([k, g]), fakeFetch);
    const track = media({ title: 'SOLO (Official Video)', artist: 'JENNIE' });

    const first = svc.attachAndResolve(track);
    expect(first.genre).toBe('');
    await new Promise((r) => setTimeout(r, 20));

    expect(calls).toBe(1);
    expect(resolved).toEqual([[buildTrackGenreKey(track), 'K-Pop']]);

    const second = svc.attachAndResolve(track);
    expect(second.genre).toBe('K-Pop');
    expect(calls).toBe(1);
  });
});
