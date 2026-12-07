import type { MediaNowPlaying } from './types';

export type MusicMood =
  | 'in_love'
  | 'music_pop'
  | 'music_rock'
  | 'music_edm'
  | 'music_hiphop'
  | 'music_chill'
  | 'music_sad'
  | 'music_party';

export const MUSIC_MOOD_SET: ReadonlySet<string> = new Set<MusicMood>([
  'in_love',
  'music_pop',
  'music_rock',
  'music_edm',
  'music_hiphop',
  'music_chill',
  'music_sad',
  'music_party',
]);

export function isMusicMood(mood: string): mood is MusicMood {
  return MUSIC_MOOD_SET.has(mood);
}

export interface MusicMoodMatch {
  mood: MusicMood;
  genreLabel: string;
}

const CHILL_TEXT_RE =
  /\b(lo[\s-]?fi|chill|chillhop|study\s*beats|ambient|sleep|rain\s*sounds|acoustic|unplugged|piano\s*(cover|solo|version)|bossa\s*nova|jazz|classical|orchestra|symphony|instrumental|sholawat|shalawat|murottal|murattal|tilawah|quran|nasyid|nasheed)\b/i;

const ROCK_TEXT_RE =
  /\b(phonk|metal|heavy\s*metal|metalcore|deathcore|hardcore|punk|pop[\s-]?punk|grunge|hard\s*rock|alt[\s-]?rock|rock\s*version|guitar\s*solo|screamo)\b/i;

const EDM_TEXT_RE =
  /\b(edm|dubstep|electro|electronic|techno|trance|hardstyle|synthwave|retrowave|vaporwave|future\s*bass|drum\s*&?\s*bass|dnb|house\s*music|deep\s*house|progressive\s*house|club\s*mix|remix|jedag\s*jedug|jj\s*viral|bass\s*boosted|\bdj\s+[a-z0-9])\b/i;

const PARTY_TEXT_RE =
  /\b(dangdut|koplo|campursari|funkot|reggaeton|salsa|bachata|samba|afrobeat|afropop|dancehall|ska|reggae|party\s*mix)\b/i;

const HIPHOP_TEXT_RE =
  /\b(hip[\s-]?hop|rap|trap|drill|freestyle|cypher|boom\s*bap|gangsta|bars|mixtape)\b/i;

const SAD_TEXT_RE =
  /\b(sad|galau|heartbreak|broken\s*heart|slowed|reverb|ballad|melancholy|cry(ing)?|tears|lonely|goodbye|farewell|luka|patah\s*hati|sakit\s*hati|menangis|air\s*mata|sendiri|kehilangan|terluka|tak\s*ingin\s*usai|sisa\s*rasa|komang|mesin\s*waktu|hampa|resah|sepi|rindu\s*sendiri)\b/i;

const LOVE_TEXT_RE =
  /\b(love|cinta|sayang|rindu|romantic|romance|valentine|darling|sweetheart|forever\s*with\s*you|fall(ing)?\s*in\s*love|my\s*heart|kasih|asmara|jatuh\s*cinta|kekasih|soulmate|kiss\s*me)\b/i;

const POP_TEXT_RE =
  /\b(k[\s-]?pop|j[\s-]?pop|anime|opening|ending|\bost\b|soundtrack|disco|funk|idol|dance\s*pop|synth[\s-]?pop|blackpink|jennie|jisoo|ros[eé]|lisa|bts|newjeans|aespa|twice|ive|le\s*sserafim|stray\s*kids|seventeen|exo|nct|yoasobi|ado|kenshi\s*yonezu|liSA|babymonster|illit)\b/i;

function matchExplicitGenre(rawGenre: string): MusicMoodMatch | null {
  const g = rawGenre.trim();
  if (!g) return null;
  const low = g.toLowerCase();

  if (/(metal|rock|punk|grunge|hardcore|emo|post-punk|alternative)/.test(low)) {
    return { mood: 'music_rock', genreLabel: g };
  }
  if (/(electronic|edm|dance|house|techno|trance|dubstep|electro|club|synthwave|breakbeat)/.test(low)) {
    return { mood: 'music_edm', genreLabel: g };
  }
  if (/(hip[\s-]?hop|rap|trap|drill|grime)/.test(low)) {
    return { mood: 'music_hiphop', genreLabel: g };
  }
  if (/(r&b|rhythm\s*&?\s*blues|soul|motown|neo[\s-]?soul)/.test(low)) {
    return { mood: 'in_love', genreLabel: g };
  }
  if (/(jazz|classical|ambient|acoustic|folk|blues|lo[\s-]?fi|chill|new\s*age|easy\s*listening|instrumental|singer\/songwriter|indie|islamic|religious|christian|gospel|devotional)/.test(low)) {
    return { mood: 'music_chill', genreLabel: g };
  }
  if (/(dangdut|koplo|latin|reggae|reggaeton|ska|salsa|world|afrobeat|brazilian|cumbia|tropical)/.test(low)) {
    return { mood: 'music_party', genreLabel: g };
  }
  if (/(k[\s-]?pop|j[\s-]?pop|pop|anime|soundtrack|disco|funk|vocal|mandopop|cantopop|indonesian\s*pop|indo\s*pop)/.test(low)) {
    return { mood: 'music_pop', genreLabel: g };
  }
  return null;
}

/**
 * Picks Bubob's music-listening avatar expression from real genre metadata (SMTC / iTunes)
 * plus track title/artist/album vibe cues — so Bubob reacts to the music's genre instead of
 * always showing heart eyes.
 */
export function classifyMusicMood(
  media: Pick<MediaNowPlaying, 'genre' | 'title' | 'artist' | 'album'>,
): MusicMoodMatch {
  const rawGenre = (media.genre ?? '').trim();
  const text = `${media.title ?? ''} ${media.artist ?? ''} ${media.album ?? ''}`.trim();

  // 1. Specific vibe cues in title/artist/album (e.g. Lo-Fi, Phonk, Remix, Galau/Sad, Dangdut)
  //    override generic "Pop"/"Music" buckets so the avatar matches the actual song feel.
  if (CHILL_TEXT_RE.test(text)) return { mood: 'music_chill', genreLabel: rawGenre || 'Chill / Lo-Fi' };
  if (ROCK_TEXT_RE.test(text)) return { mood: 'music_rock', genreLabel: rawGenre || 'Rock / Phonk' };
  if (PARTY_TEXT_RE.test(text)) return { mood: 'music_party', genreLabel: rawGenre || 'Party / Groove' };
  if (EDM_TEXT_RE.test(text)) return { mood: 'music_edm', genreLabel: rawGenre || 'EDM / Remix' };
  if (SAD_TEXT_RE.test(text)) return { mood: 'music_sad', genreLabel: rawGenre || 'Ballad / Sad' };
  if (HIPHOP_TEXT_RE.test(text)) return { mood: 'music_hiphop', genreLabel: rawGenre || 'Hip-Hop / Rap' };

  // 2. Explicit genre metadata from Windows SMTC or iTunes Search API
  const fromGenre = matchExplicitGenre(rawGenre);
  if (fromGenre) {
    // If genre is generic Pop, still let explicit love songs keep the classic heart eyes.
    if (fromGenre.mood === 'music_pop' && LOVE_TEXT_RE.test(text)) {
      return { mood: 'in_love', genreLabel: rawGenre || 'Romance' };
    }
    return fromGenre;
  }

  // 3. Remaining title/artist heuristics when offline / no explicit genre tag
  if (LOVE_TEXT_RE.test(text)) return { mood: 'in_love', genreLabel: 'Romance' };
  if (POP_TEXT_RE.test(text)) return { mood: 'music_pop', genreLabel: 'Pop / K-Pop' };

  // 4. Neutral musical fallback (musical notes ♪ ♪) instead of always showing hearts
  return { mood: 'music_party', genreLabel: rawGenre || 'Music' };
}
