import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/core/models/hub_models.dart';
import 'package:nexo_remote/core/models/monev_schedule.dart';

void main() {
  const open = MonevBridgeState(connected: true, todayReminderTime: '17:00');

  test('weekends and national holidays are days off', () {
    expect(isMonevWorkingDay(DateTime(2026, 12, 5)), isFalse); // Saturday
    expect(isMonevWorkingDay(DateTime(2026, 12, 25)), isFalse); // Natal
    expect(isMonevWorkingDay(DateTime(2026, 8, 17)), isFalse); // Kemerdekaan
    expect(isMonevWorkingDay(DateTime(2026, 12, 7)), isTrue); // Monday
    expect(monevHolidayName(DateTime(2026, 3, 21)), 'Hari Raya Idul Fitri 1447 H');
  });

  test('the reminder window opens at 17:00 at the earliest', () {
    expect(isMonevReminderWindow(open, DateTime(2026, 12, 7, 16, 59)), isFalse);
    expect(isMonevReminderWindow(open, DateTime(2026, 12, 7, 17, 0)), isTrue);
    const early = MonevBridgeState(connected: true, todayReminderTime: '09:00');
    expect(isMonevReminderWindow(early, DateTime(2026, 12, 7, 12, 0)), isFalse);
    const late = MonevBridgeState(connected: true, todayReminderTime: '18:30');
    expect(isMonevReminderWindow(late, DateTime(2026, 12, 7, 18, 0)), isFalse);
    expect(isMonevReminderWindow(open, DateTime(2026, 12, 6, 18, 0)), isFalse); // Sunday
  });

  test('day status for the Pulse card', () {
    final mon = DateTime(2026, 12, 7, 18, 0);
    expect(monevDayStatus(const MonevBridgeState(), mon), MonevDayStatus.helperOffline);
    expect(
      monevDayStatus(const MonevBridgeState(connected: true, submittedToday: true), mon),
      MonevDayStatus.submitted,
    );
    expect(
      monevDayStatus(const MonevBridgeState(connected: false, submittedToday: true), mon),
      MonevDayStatus.submitted,
    );
    expect(monevDayStatus(open, DateTime(2026, 12, 6, 18, 0)), MonevDayStatus.dayOff);
    expect(monevDayStatus(open, DateTime(2026, 12, 7, 10, 0)), MonevDayStatus.pending);
    expect(monevDayStatus(open, mon), MonevDayStatus.due);
  });
}
