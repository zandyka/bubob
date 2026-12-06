// Monev schedule, mirrored from desktop/shared/monevSchedule.ts.
// Reminders are silent on Saturday, Sunday and Indonesian national holidays,
// and on working days only start at 17:00 (or the configured time if later).

import 'hub_models.dart';

const Map<String, String> _fixedAnnualHolidays = {
  '01-01': 'Tahun Baru Masehi',
  '05-01': 'Hari Buruh Internasional',
  '06-01': 'Hari Lahir Pancasila',
  '08-17': 'Hari Kemerdekaan RI',
  '12-25': 'Hari Raya Natal',
};

const Map<String, String> _nationalHolidays = {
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
  // 2026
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
  // 2027 (provisional)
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

String _pad2(int n) => n.toString().padLeft(2, '0');

/// Name of today's Indonesian national holiday, or null.
String? monevHolidayName(DateTime d) {
  final md = '${_pad2(d.month)}-${_pad2(d.day)}';
  return _nationalHolidays['${d.year}-$md'] ?? _fixedAnnualHolidays[md];
}

bool isMonevWorkingDay(DateTime d) =>
    d.weekday != DateTime.saturday && d.weekday != DateTime.sunday && monevHolidayName(d) == null;

/// Minutes after midnight when today's reminder starts (never before 17:00).
int monevReminderStartMinute(MonevBridgeState monev) {
  const floor = 17 * 60;
  final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(monev.todayReminderTime.trim());
  final configured = m == null ? floor : int.parse(m.group(1)!) * 60 + int.parse(m.group(2)!);
  return configured > floor ? configured : floor;
}

/// Same as the desktop: connected, reminders on, not submitted, a working day, after 17:00.
bool isMonevReminderWindow(MonevBridgeState monev, DateTime now) {
  if (!monev.connected || monev.submittedToday || !monev.reminderEnabled) return false;
  if (!isMonevWorkingDay(now)) return false;
  return now.hour * 60 + now.minute >= monevReminderStartMinute(monev);
}

/// Where today's Monev stands, for the Pulse card.
enum MonevDayStatus {
  /// The Chrome extension isn't talking to the PC.
  helperOffline,
  submitted,

  /// Weekend or national holiday: nothing to fill.
  dayOff,

  /// Not submitted yet, before the reminder time.
  pending,

  /// Not submitted and the reminder window is open.
  due,
}

MonevDayStatus monevDayStatus(MonevBridgeState monev, DateTime now) {
  if (!monev.connected) return MonevDayStatus.helperOffline;
  if (monev.submittedToday) return MonevDayStatus.submitted;
  if (!isMonevWorkingDay(now)) return MonevDayStatus.dayOff;
  return now.hour * 60 + now.minute >= monevReminderStartMinute(monev) ? MonevDayStatus.due : MonevDayStatus.pending;
}
