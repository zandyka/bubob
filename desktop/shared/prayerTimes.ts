import type { PrayerName, PrayerSettings, PrayerTimesState } from './types';

/**
 * Prayer times computed offline (no API) with the PrayTimes.org astronomy,
 * the same idea as Zenith's "next prayer time" live activity.
 * Default method is Kemenag RI: Fajr 20°, Isha 18°, Asr Shafi'i, +2 min ihtiyat.
 */

const METHODS: Record<PrayerSettings['method'], { fajr: number; isha: number | { minutesAfterMaghrib: number } }> = {
  kemenag: { fajr: 20, isha: 18 },
  mwl: { fajr: 18, isha: 17 },
  isna: { fajr: 15, isha: 15 },
  makkah: { fajr: 18.5, isha: { minutesAfterMaghrib: 90 } },
};

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const sin = (d: number) => Math.sin(rad(d));
const cos = (d: number) => Math.cos(rad(d));
const tan = (d: number) => Math.tan(rad(d));
const arcsin = (x: number) => deg(Math.asin(x));
const arccos = (x: number) => deg(Math.acos(Math.max(-1, Math.min(1, x))));
const arctan2 = (y: number, x: number) => deg(Math.atan2(y, x));
const arccot = (x: number) => deg(Math.atan(1 / x));
const fix = (a: number, b: number) => {
  const r = a - b * Math.floor(a / b);
  return r < 0 ? r + b : r;
};
const fixAngle = (a: number) => fix(a, 360);
const fixHour = (a: number) => fix(a, 24);

function julian(year: number, month: number, day: number): number {
  if (month <= 2) {
    year -= 1;
    month += 12;
  }
  const A = Math.floor(year / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
}

function sunPosition(jd: number): { declination: number; equation: number } {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * sin(g) + 0.02 * sin(2 * g));
  const e = 23.439 - 0.00000036 * D;
  const RA = arctan2(cos(e) * sin(L), cos(L)) / 15;
  return { declination: arcsin(sin(e) * sin(L)), equation: q / 15 - fixHour(RA) };
}

/** Local clock times (ms epoch) for one calendar day at a place, in the machine's timezone. */
export function computePrayerTimes(
  date: Date,
  lat: number,
  lng: number,
  method: PrayerSettings['method'] = 'kemenag',
): Record<PrayerName, number> {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const tzHours = -new Date(y, m - 1, d, 12).getTimezoneOffset() / 60;
  const jDate = julian(y, m, d) - lng / (15 * 24);
  const cfg = METHODS[method];

  const midDay = (t: number) => fixHour(12 - sunPosition(jDate + t).equation);
  const sunAngleTime = (angle: number, t: number, ccw: boolean) => {
    const decl = sunPosition(jDate + t).declination;
    const noon = midDay(t);
    const T = arccos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (factor: number, t: number) => {
    const decl = sunPosition(jDate + t).declination;
    const angle = -arccot(factor + tan(Math.abs(lat - decl)));
    return sunAngleTime(angle, t, false);
  };

  // Two passes refine the guesses (start from typical hours as day portions).
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, maghrib: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const p = (h: number) => h / 24;
    t = {
      fajr: sunAngleTime(cfg.fajr, p(t.fajr), true),
      sunrise: sunAngleTime(0.833, p(t.sunrise), true),
      dhuhr: midDay(p(t.dhuhr)),
      asr: asrTime(1, p(t.asr)),
      maghrib: sunAngleTime(0.833, p(t.maghrib), false),
      isha: typeof cfg.isha === 'number' ? sunAngleTime(cfg.isha, p(t.isha), false) : t.isha,
    };
  }
  if (typeof cfg.isha !== 'number') t.isha = t.maghrib + cfg.isha.minutesAfterMaghrib / 60;

  // Solar time → local clock, plus Kemenag's 2-minute ihtiyat (safety margin).
  const ihtiyat = method === 'kemenag' ? 2 / 60 : 0;
  const shift = (h: number, extra = ihtiyat) => h + tzHours - lng / 15 + extra;
  const hours: Record<PrayerName, number> = {
    fajr: shift(t.fajr),
    sunrise: shift(t.sunrise, -ihtiyat),
    dhuhr: shift(t.dhuhr),
    asr: shift(t.asr),
    maghrib: shift(t.maghrib),
    isha: shift(t.isha),
  };
  const midnight = new Date(y, m - 1, d).getTime();
  const out = {} as Record<PrayerName, number>;
  for (const k of Object.keys(hours) as PrayerName[]) out[k] = midnight + Math.round(hours[k] * 60) * 60_000;
  return out;
}

const ORDER: PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABEL: Record<PrayerName, string> = {
  fajr: 'Subuh',
  sunrise: 'Terbit',
  dhuhr: 'Dzuhur',
  asr: 'Ashar',
  maghrib: 'Maghrib',
  isha: 'Isya',
};

/** Today's times and the next prayer (sunrise is shown but never "next"). Rolls over to tomorrow's Fajr. */
export function prayerState(now: Date, lat: number, lng: number, label: string, method: PrayerSettings['method']): PrayerTimesState {
  const times = computePrayerTimes(now, lat, lng, method);
  const t = now.getTime();
  let next: PrayerTimesState['next'] = null;
  for (const name of ORDER) {
    if (name === 'sunrise') continue;
    if (times[name] > t) {
      next = { name, at: times[name] };
      break;
    }
  }
  if (!next) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    next = { name: 'fajr', at: computePrayerTimes(tomorrow, lat, lng, method).fajr };
  }
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { label, date: iso, times, next };
}
