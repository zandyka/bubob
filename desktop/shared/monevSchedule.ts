import type { MonevBridgeState } from './types';

/**
 * Official Indonesian National Holidays (Hari Libur Nasional RI) by YYYY-MM-DD,
 * plus fixed annual national holidays (MM-DD) for future-proofing.
 * Monev reminders are completely silenced on Saturday, Sunday, and these dates,
 * and on working weekdays only become active starting at 17:00 (5:00 PM).
 */
const FIXED_ANNUAL_HOLIDAYS: Record<string, string> = {
  '01-01': 'Tahun Baru Masehi',
  '05-01': 'Hari Buruh Internasional',
  '06-01': 'Hari Lahir Pancasila',
  '08-17': 'Hari Kemerdekaan RI',
  '12-25': 'Hari Raya Natal',
};

const NATIONAL_HOLIDAYS_BY_DATE: Record<string, string> = {
  // 2025
  '2025-01-27': 'Isra Mikraj Nabi Muhammad SAW',
  '2025-01-29': 'Tahun Baru Imlek 2576',
  '2025-03-29': 'Hari Suci Nyepi 1947',
  '2025-03-31': 'Hari Raya Idul Fitri 1446 H',
  '2025-04-01': 'Hari Raya Idul Fitri 1446 H',
  '2025-04-18': 'Wafat Yesus Kristus',
  '2025-04-20': 'Hari Paskah',
  '2025-05-12': 'Hari Raya Waisak 2569',
  '2025-05-29': 'Kenaikan Yesus Kristus',
  '2025-06-06': 'Hari Raya Idul Adha 1446 H',
  '2025-06-27': 'Tahun Baru Islam 1447 H',
  '2025-09-05': 'Maulid Nabi Muhammad SAW',
  // 2026 (SKB 3 Menteri Hari Libur Nasional)
  '2026-01-16': 'Isra Mikraj Nabi Muhammad SAW',
  '2026-02-17': 'Tahun Baru Imlek 2577',
  '2026-03-19': 'Hari Suci Nyepi 1948',
  '2026-03-21': 'Hari Raya Idul Fitri 1447 H',
  '2026-03-22': 'Hari Raya Idul Fitri 1447 H',
  '2026-04-03': 'Wafat Yesus Kristus',
  '2026-04-05': 'Hari Paskah',
  '2026-05-14': 'Kenaikan Yesus Kristus',
  '2026-05-27': 'Hari Raya Idul Adha 1447 H',
  '2026-05-31': 'Hari Raya Waisak 2570',
  '2026-06-16': 'Tahun Baru Islam 1448 H',
  '2026-08-25': 'Maulid Nabi Muhammad SAW',
  // 2027 (provisional national holidays)
  '2027-01-05': 'Isra Mikraj Nabi Muhammad SAW',
  '2027-02-06': 'Tahun Baru Imlek 2578',
  '2027-03-09': 'Hari Suci Nyepi 1949',
  '2027-03-10': 'Hari Raya Idul Fitri 1448 H',
  '2027-03-11': 'Hari Raya Idul Fitri 1448 H',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Hari Paskah',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-16': 'Hari Raya Idul Adha 1448 H',
  '2027-05-20': 'Hari Raya Waisak 2571',
  '2027-06-06': 'Tahun Baru Islam 1449 H',
  '2027-08-15': 'Maulid Nabi Muhammad SAW',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getIndonesianHolidayName(d: Date): string | null {
  const ymd = formatLocalYmd(d);
  if (NATIONAL_HOLIDAYS_BY_DATE[ymd]) return NATIONAL_HOLIDAYS_BY_DATE[ymd];
  const md = ymd.slice(5);
  return FIXED_ANNUAL_HOLIDAYS[md] ?? null;
}

export function isWeekend(d: Date): boolean {
  const day = d.getDay();
  return day === 0 || day === 6;
}

export function isMonevWorkingDay(d: Date): boolean {
  return !isWeekend(d) && !getIndonesianHolidayName(d);
}

/** Human-readable reason why Monev notifications are silent right now, or null if in active window. */
export function monevQuietReason(nowMs = Date.now()): string | null {
  const d = new Date(nowMs);
  if (isWeekend(d)) return 'Nonaktif di akhir pekan (Sabtu/Minggu)';
  const holiday = getIndonesianHolidayName(d);
  if (holiday) return `Nonaktif · Libur Nasional (${holiday})`;
  if (d.getHours() < 17) return 'Pengingat mulai aktif pukul 17:00';
  return null;
}

/**
 * True ONLY when:
 * 1) Monev extension is connected, reminderEnabled is true, and today is NOT submitted yet
 * 2) Today is a weekday (Mon–Fri) and NOT an Indonesian National Holiday
 * 3) Local time is >= 17:00 (and >= configured `todayReminderTime` if later than 17:00)
 */
export function isMonevReminderWindow(monev: MonevBridgeState, nowMs = Date.now()): boolean {
  if (!monev.connected || monev.submittedToday || !monev.reminderEnabled) return false;
  const d = new Date(nowMs);
  if (!isMonevWorkingDay(d)) return false;

  const nowMin = d.getHours() * 60 + d.getMinutes();
  const minAllowedStart = 17 * 60; // Hard floor: never nag before 17:00 (5:00 PM)

  const match = /^(\d{1,2}):(\d{2})$/.exec((monev.todayReminderTime || '').trim());
  const configuredMin = match ? Number(match[1]) * 60 + Number(match[2]) : minAllowedStart;
  const effectiveStart = Math.max(minAllowedStart, configuredMin);

  return nowMin >= effectiveStart;
}
